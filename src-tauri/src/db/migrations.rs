use crate::db::{backup_and_prune, DEFAULT_BACKUP_KEEP};
use rusqlite::Connection;
use std::path::Path;

pub const SCHEMA_VERSION: i64 = 1;

const SCHEMA_V1_SQL: &str = r#"
CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS trackers (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  ink TEXT NOT NULL,
  icon_key TEXT NOT NULL,
  traits_json TEXT NOT NULL,
  vocabulary_json TEXT NOT NULL,
  statuses_json TEXT NOT NULL,
  custom_fields_json TEXT NOT NULL,
  sla_rules_json TEXT NOT NULL,
  next_seq INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_archived INTEGER NOT NULL DEFAULT 0,
  deleted_at INTEGER,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS items (
  id TEXT PRIMARY KEY,
  tracker_id TEXT NOT NULL REFERENCES trackers(id),
  code TEXT NOT NULL,
  title TEXT NOT NULL,
  status_id TEXT NOT NULL,
  priority TEXT,
  last_context_note TEXT NOT NULL DEFAULT '',
  custom_values_json TEXT NOT NULL DEFAULT '{}',
  searchable_values_text TEXT NOT NULL DEFAULT '',
  points REAL,
  sla_tier TEXT,
  sla_started_at TEXT,
  sla_due_at TEXT,
  sla_paused_at TEXT,
  sla_pause_intervals_json TEXT NOT NULL DEFAULT '[]',
  sla_completed_at TEXT,
  is_archived INTEGER NOT NULL DEFAULT 0,
  deleted_at INTEGER,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_items_tracker_active ON items(tracker_id, deleted_at, is_archived);
CREATE INDEX IF NOT EXISTS idx_items_code ON items(code);
CREATE INDEX IF NOT EXISTS idx_items_sla_due ON items(sla_due_at) WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS subtasks (
  id TEXT PRIMARY KEY,
  item_id TEXT NOT NULL REFERENCES items(id),
  text TEXT NOT NULL,
  done INTEGER NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 0,
  deleted_at INTEGER,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_subtasks_item ON subtasks(item_id, deleted_at);

CREATE TABLE IF NOT EXISTS item_events (
  id TEXT PRIMARY KEY,
  item_id TEXT NOT NULL REFERENCES items(id),
  tracker_id TEXT NOT NULL REFERENCES trackers(id),
  event_type TEXT NOT NULL,
  message TEXT NOT NULL,
  actor_name TEXT,
  payload_json TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_events_item_time ON item_events(item_id, created_at DESC);

CREATE TABLE IF NOT EXISTS purged_tombstones (
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  deleted_at_ms INTEGER NOT NULL,
  PRIMARY KEY (entity_type, entity_id)
);

CREATE VIRTUAL TABLE IF NOT EXISTS items_fts USING fts5(
  item_id UNINDEXED,
  tracker_id UNINDEXED,
  code,
  title,
  last_context_note,
  searchable_values_text,
  tokenize = 'unicode61 remove_diacritics 2'
);
"#;

pub fn run_migrations(conn: &mut Connection, backups_dir: &Path) -> Result<(), String> {
    let current_version: i64 = conn
        .query_row("PRAGMA user_version;", [], |row| row.get(0))
        .map_err(|e| format!("Failed to read schema user_version: {e}"))?;

    if current_version >= SCHEMA_VERSION {
        return Ok(());
    }

    let existing_tables: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'",
            [],
            |row| row.get(0),
        )
        .map_err(|e| format!("Failed to inspect schema tables: {e}"))?;

    if current_version > 0 || existing_tables > 0 {
        backup_and_prune(conn, backups_dir, DEFAULT_BACKUP_KEEP)?;
    }

    let tx = conn
        .transaction()
        .map_err(|e| format!("Failed to begin migration transaction: {e}"))?;

    if current_version < 1 {
        tx.execute_batch(SCHEMA_V1_SQL)
            .map_err(|e| format!("Failed to apply schema v1: {e}"))?;
        tx.pragma_update(None, "user_version", SCHEMA_VERSION)
            .map_err(|e| format!("Failed to update user_version: {e}"))?;
    }

    tx.commit()
        .map_err(|e| format!("Failed to commit migration transaction: {e}"))?;

    Ok(())
}
