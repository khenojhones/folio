pub mod migrations;
pub mod queries;

use chrono::Local;
use rusqlite::{backup::Backup, Connection, OpenFlags};
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime};

pub const DEFAULT_BACKUP_KEEP: usize = 5;
const REQUIRED_TABLES: &[&str] = &[
    "app_settings",
    "trackers",
    "items",
    "subtasks",
    "item_events",
    "purged_tombstones",
];

pub struct DbHandle {
    pub conn: Connection,
    pub path: PathBuf,
}

impl DbHandle {
    pub fn open(db_path: &Path, backups_dir: &Path) -> Result<Self, String> {
        if let Some(parent) = db_path.parent() {
            std::fs::create_dir_all(parent)
                .map_err(|e| format!("Failed to create vault directory: {e}"))?;
        }
        let mut conn = Connection::open(db_path)
            .map_err(|e| format!("Failed to open database at {}: {e}", db_path.display()))?;

        conn.execute_batch(
            "PRAGMA foreign_keys = ON;
             PRAGMA journal_mode = WAL;
             PRAGMA busy_timeout = 5000;",
        )
        .map_err(|e| format!("Failed to configure SQLite pragmas: {e}"))?;

        migrations::run_migrations(&mut conn, backups_dir)?;

        Ok(Self {
            conn,
            path: db_path.to_path_buf(),
        })
    }

    pub fn schema_version(&self) -> Result<i64, String> {
        self.conn
            .query_row("PRAGMA user_version;", [], |r| r.get(0))
            .map_err(|e| format!("Failed to read schema version: {e}"))
    }

    pub fn integrity_check(&self) -> Result<String, String> {
        self.conn
            .query_row("PRAGMA integrity_check;", [], |r| r.get(0))
            .map_err(|e| format!("Failed to run integrity check: {e}"))
    }

    pub fn checkpoint_truncate(&self) -> Result<(), String> {
        self.conn
            .execute_batch("PRAGMA wal_checkpoint(TRUNCATE);")
            .map_err(|e| format!("Failed to checkpoint WAL: {e}"))
    }

    pub fn backup_to(&self, dest_path: &Path) -> Result<(), String> {
        if let Some(parent) = dest_path.parent() {
            std::fs::create_dir_all(parent)
                .map_err(|e| format!("Failed to create backup parent directory: {e}"))?;
        }
        let mut dst = Connection::open(dest_path)
            .map_err(|e| format!("Failed to open backup destination: {e}"))?;
        let backup = Backup::new(&self.conn, &mut dst)
            .map_err(|e| format!("Failed to initialize SQLite backup: {e}"))?;
        backup
            .run_to_completion(100, Duration::from_millis(5), None)
            .map_err(|e| format!("Failed to complete SQLite backup: {e}"))
    }
}

pub fn backup_and_prune(
    conn: &Connection,
    backups_dir: &Path,
    keep_count: usize,
) -> Result<PathBuf, String> {
    std::fs::create_dir_all(backups_dir)
        .map_err(|e| format!("Failed to create backups directory: {e}"))?;

    let stamp = Local::now().format("%Y%m%d-%H%M%S-%3f").to_string();
    let mut candidate = backups_dir.join(format!("core-backup-{stamp}.sqlite"));
    let mut suffix = 1usize;
    while candidate.exists() {
        candidate = backups_dir.join(format!("core-backup-{stamp}-{suffix}.sqlite"));
        suffix += 1;
    }

    let mut dst = Connection::open(&candidate)
        .map_err(|e| format!("Failed to create backup file: {e}"))?;
    {
        let backup = Backup::new(conn, &mut dst)
            .map_err(|e| format!("Failed to start online backup: {e}"))?;
        backup
            .run_to_completion(100, Duration::from_millis(5), None)
            .map_err(|e| format!("Failed to write online backup: {e}"))?;
    }
    drop(dst);

    prune_backups(backups_dir, keep_count)?;
    Ok(candidate)
}

fn list_backup_files(backups_dir: &Path) -> Vec<(SystemTime, String, PathBuf)> {
    let Ok(entries) = std::fs::read_dir(backups_dir) else {
        return Vec::new();
    };
    let mut files = Vec::new();
    for entry in entries.flatten() {
        let path = entry.path();
        let is_sqlite = path
            .extension()
            .and_then(|e| e.to_str())
            .map(|e| e.eq_ignore_ascii_case("sqlite"))
            .unwrap_or(false);
        if !is_sqlite || !path.is_file() {
            continue;
        }
        let mtime = entry
            .metadata()
            .and_then(|m| m.modified())
            .unwrap_or(SystemTime::UNIX_EPOCH);
        let name = path
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("")
            .to_string();
        files.push((mtime, name, path));
    }
    files.sort_by(|a, b| b.0.cmp(&a.0).then_with(|| b.1.cmp(&a.1)));
    files
}

pub fn prune_backups(backups_dir: &Path, keep_count: usize) -> Result<(), String> {
    if !backups_dir.exists() {
        return Ok(());
    }
    let files = list_backup_files(backups_dir);
    for (_, _, path) in files.into_iter().skip(keep_count) {
        std::fs::remove_file(&path)
            .map_err(|e| format!("Failed to prune backup {}: {e}", path.display()))?;
    }
    Ok(())
}

pub fn count_backups(backups_dir: &Path) -> usize {
    list_backup_files(backups_dir).len()
}

pub fn check_sqlite_file_integrity(path: &Path) -> Result<(), String> {
    let conn = Connection::open_with_flags(path, OpenFlags::SQLITE_OPEN_READ_ONLY)
        .map_err(|e| format!("Restored file is not a valid SQLite database: {e}"))?;

    let result: String = conn
        .query_row("PRAGMA integrity_check;", [], |r| r.get(0))
        .map_err(|e| format!("SQLite integrity check failed: {e}"))?;
    if result.to_lowercase() != "ok" {
        return Err(format!("SQLite integrity check reported: {result}"));
    }

    for table in REQUIRED_TABLES {
        let exists: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = ?1",
                [table],
                |r| r.get(0),
            )
            .map_err(|e| format!("Failed to verify table {table}: {e}"))?;
        if exists == 0 {
            return Err(format!("Restored database is missing required table: {table}"));
        }
    }

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::queries::*;
    use serde_json::json;
    use tempfile::tempdir;

    fn sample_tracker(id: &str) -> Tracker {
        Tracker {
            id: id.to_string(),
            name: "Office Permits".to_string(),
            ink: "terracotta".to_string(),
            icon_key: "file-text".to_string(),
            traits: json!({
                "pipeline": true,
                "sla": true,
                "physical": true,
                "hierarchy": true,
                "metrics": false
            }),
            vocabulary: json!({
                "statusLabel": "Stage",
                "placeholder": "New request...",
                "secondaryLabel": "Desk",
                "codePrefix": "D1"
            }),
            statuses: json!([
                { "id": "st_new", "label": "Received", "color": "#475569", "category": "active" },
                { "id": "st_done", "label": "Released", "color": "#16a34a", "category": "done" }
            ]),
            custom_fields: json!([
                { "id": "fld_app", "label": "Applicant", "type": "text" }
            ]),
            sla_rules: json!({
                "tiers": [{ "key": "3d", "label": "Simple (3d)", "workDays": 3 }],
                "defaultTier": "3d",
                "warningPct": 20
            }),
            next_seq: 1,
            sort_order: 0,
            is_archived: 0,
            deleted_at: None,
            created_at: "2026-12-27T09:00:00+08:00".to_string(),
            updated_at: "2026-12-27T09:00:00+08:00".to_string(),
        }
    }

    fn sample_item(id: &str, tracker_id: &str, code: &str, title: &str, updated_at: &str) -> Item {
        Item {
            id: id.to_string(),
            tracker_id: tracker_id.to_string(),
            code: code.to_string(),
            title: title.to_string(),
            status_id: "st_new".to_string(),
            priority: Some("normal".to_string()),
            last_context_note: "Waiting review".to_string(),
            custom_values: json!({ "fld_app": "Maria Santos" }),
            searchable_values_text: "Maria Santos".to_string(),
            points: None,
            sla_tier: Some("3d".to_string()),
            sla_started_at: Some("2026-12-27T09:00:00+08:00".to_string()),
            sla_due_at: Some("2026-12-30T09:00:00+08:00".to_string()),
            sla_paused_at: None,
            sla_pause_intervals: json!([]),
            sla_completed_at: None,
            is_archived: 0,
            deleted_at: None,
            created_at: "2026-12-27T09:00:00+08:00".to_string(),
            updated_at: updated_at.to_string(),
        }
    }

    fn sample_event(id: &str, item_id: &str, tracker_id: &str, event_type: &str) -> ItemEvent {
        ItemEvent {
            id: id.to_string(),
            item_id: item_id.to_string(),
            tracker_id: tracker_id.to_string(),
            event_type: event_type.to_string(),
            message: "Created".to_string(),
            actor_name: Some("Maria S.".to_string()),
            payload_json: None,
            created_at: "2026-12-27T09:00:00+08:00".to_string(),
        }
    }

    #[test]
    fn test_schema_init_and_backup_pruning() {
        let dir = tempdir().unwrap();
        let db_path = dir.path().join("core.sqlite");
        let backups_dir = dir.path().join("backups");
        let handle = DbHandle::open(&db_path, &backups_dir).expect("open db");

        let mode: String = handle
            .conn
            .query_row("PRAGMA journal_mode;", [], |r| r.get(0))
            .unwrap();
        assert_eq!(mode.to_lowercase(), "wal");

        let fk: i64 = handle
            .conn
            .query_row("PRAGMA foreign_keys;", [], |r| r.get(0))
            .unwrap();
        assert_eq!(fk, 1);
        assert!(handle.schema_version().unwrap() >= 1);

        std::fs::create_dir_all(&backups_dir).unwrap();
        for i in 1..=7 {
            let p = backups_dir.join(format!("core-backup-20261227-00000{}.sqlite", i));
            std::fs::write(&p, b"fake").unwrap();
            std::thread::sleep(std::time::Duration::from_millis(15));
        }
        prune_backups(&backups_dir, 5).expect("prune");
        assert_eq!(count_backups(&backups_dir), 5);
    }

    #[test]
    fn test_fts5_values_only() {
        let dir = tempdir().unwrap();
        let mut handle =
            DbHandle::open(&dir.path().join("core.sqlite"), &dir.path().join("backups")).unwrap();
        let tracker = sample_tracker("tr-1");
        upsert_tracker(&handle.conn, &tracker).unwrap();

        let item = sample_item("it-1", "tr-1", "", "Business Permit", "2026-12-27T09:00:00+08:00");
        let evt = sample_event("ev-1", "it-1", "tr-1", "created");
        let created = create_item(&mut handle.conn, item, evt).unwrap();
        assert_eq!(created.code, "D1-001");

        let maria_hits = search_fts(&handle.conn, "Maria", None).unwrap();
        assert_eq!(maria_hits.len(), 1);
        assert_eq!(maria_hits[0].item_id, "it-1");

        let key_hits = search_fts(&handle.conn, "fld_app", None).unwrap();
        assert_eq!(key_hits.len(), 0);
    }

    #[test]
    fn test_soft_delete_and_30_day_purge() {
        let dir = tempdir().unwrap();
        let mut handle =
            DbHandle::open(&dir.path().join("core.sqlite"), &dir.path().join("backups")).unwrap();
        upsert_tracker(&handle.conn, &sample_tracker("tr-1")).unwrap();

        let old_item = sample_item("it-old", "tr-1", "D1-001", "Old Permit", "2026-10-01T09:00:00+08:00");
        create_item(
            &mut handle.conn,
            old_item,
            sample_event("ev-old", "it-old", "tr-1", "created"),
        )
        .unwrap();
        upsert_subtask(
            &handle.conn,
            &Subtask {
                id: "sub-old".to_string(),
                item_id: "it-old".to_string(),
                text: "Verify ID".to_string(),
                done: 1,
                sort_order: 0,
                deleted_at: None,
                updated_at: "2026-10-01T09:00:00+08:00".to_string(),
            },
        )
        .unwrap();

        let new_item = sample_item("it-new", "tr-1", "D1-002", "New Permit", "2026-12-20T09:00:00+08:00");
        create_item(
            &mut handle.conn,
            new_item,
            sample_event("ev-new", "it-new", "tr-1", "created"),
        )
        .unwrap();

        let day_ms = 86_400_000_i64;
        let now_ms = 1_766_826_000_000_i64;
        let old_deleted_ms = now_ms - 40 * day_ms;
        let new_deleted_ms = now_ms - 5 * day_ms;
        let cutoff_ms = now_ms - 30 * day_ms;

        soft_delete_items(
            &mut handle.conn,
            &["it-old".to_string()],
            old_deleted_ms,
            "2026-11-17T09:00:00+08:00",
            Some("Maria S."),
        )
        .unwrap();
        soft_delete_items(
            &mut handle.conn,
            &["it-new".to_string()],
            new_deleted_ms,
            "2026-12-22T09:00:00+08:00",
            Some("Maria S."),
        )
        .unwrap();

        // Confirm soft-delete keeps rows (zero cascade wipe)
        let sub_count_before: i64 = handle
            .conn
            .query_row("SELECT COUNT(*) FROM subtasks WHERE item_id = 'it-old'", [], |r| r.get(0))
            .unwrap();
        assert_eq!(sub_count_before, 1);

        let purged = purge_trash_older_than(&mut handle.conn, cutoff_ms).unwrap();
        assert!(purged >= 1);

        let old_exists: i64 = handle
            .conn
            .query_row("SELECT COUNT(*) FROM items WHERE id = 'it-old'", [], |r| r.get(0))
            .unwrap();
        let old_sub_exists: i64 = handle
            .conn
            .query_row("SELECT COUNT(*) FROM subtasks WHERE id = 'sub-old'", [], |r| r.get(0))
            .unwrap();
        let old_evt_exists: i64 = handle
            .conn
            .query_row("SELECT COUNT(*) FROM item_events WHERE item_id = 'it-old'", [], |r| r.get(0))
            .unwrap();
        let tombstone_exists: i64 = handle
            .conn
            .query_row(
                "SELECT COUNT(*) FROM purged_tombstones WHERE entity_type = 'item' AND entity_id = 'it-old'",
                [],
                |r| r.get(0),
            )
            .unwrap();
        let new_exists: i64 = handle
            .conn
            .query_row("SELECT COUNT(*) FROM items WHERE id = 'it-new'", [], |r| r.get(0))
            .unwrap();

        assert_eq!(old_exists, 0);
        assert_eq!(old_sub_exists, 0);
        assert_eq!(old_evt_exists, 0);
        assert_eq!(tombstone_exists, 1);
        assert_eq!(new_exists, 1);
    }

    #[test]
    fn test_patch_import_purged_tombstone_and_collision() {
        let dir = tempdir().unwrap();
        let mut handle =
            DbHandle::open(&dir.path().join("core.sqlite"), &dir.path().join("backups")).unwrap();
        upsert_tracker(&handle.conn, &sample_tracker("tr-1")).unwrap();

        let existing = sample_item(
            "it-existing",
            "tr-1",
            "D1-010",
            "Existing Permit",
            "2026-12-27T10:00:00+08:00",
        );
        create_item(
            &mut handle.conn,
            existing,
            sample_event("ev-1", "it-existing", "tr-1", "created"),
        )
        .unwrap();

        // Seed a purged tombstone at 2026-12-27T12:00:00+08:00
        let purged_ms = chrono::DateTime::parse_from_rfc3339("2026-12-27T12:00:00+08:00")
            .unwrap()
            .timestamp_millis();
        handle
            .conn
            .execute(
                "INSERT INTO purged_tombstones (entity_type, entity_id, deleted_at_ms) VALUES ('item', 'it-purged', ?1)",
                [purged_ms],
            )
            .unwrap();

        let patch = PatchFile {
            format: "folio-patch".to_string(),
            schema_version: 1,
            exported_at: "2026-12-27T13:00:00+08:00".to_string(),
            since_cursor: 0,
            trackers: vec![],
            items: vec![
                // Older active item matching purged tombstone -> MUST BE SKIPPED
                sample_item(
                    "it-purged",
                    "tr-1",
                    "D1-009",
                    "Should Not Resurrect",
                    "2026-12-27T09:00:00+08:00",
                ),
                // Duplicate code on different UUID -> BOTH KEPT + collision reported
                sample_item(
                    "it-incoming",
                    "tr-1",
                    "D1-010",
                    "Desk 2 Permit",
                    "2026-12-27T11:00:00+08:00",
                ),
            ],
            subtasks: vec![],
            item_events: vec![
                sample_event("ev-1", "it-existing", "tr-1", "created"), // duplicate ID -> deduped
                sample_event("ev-2", "it-incoming", "tr-1", "created"), // new -> inserted
            ],
        };

        let result = import_patch(&mut handle.conn, &patch).unwrap();
        assert_eq!(result.items_upserted, 1);
        assert_eq!(result.events_inserted, 1);
        assert_eq!(result.code_collisions.len(), 1);
        assert_eq!(result.code_collisions[0].code, "D1-010");
        assert_eq!(result.code_collisions[0].existing_item_id, "it-existing");
        assert_eq!(result.code_collisions[0].incoming_item_id, "it-incoming");

        let purged_count: i64 = handle
            .conn
            .query_row("SELECT COUNT(*) FROM items WHERE id = 'it-purged'", [], |r| r.get(0))
            .unwrap();
        assert_eq!(purged_count, 0);

        let all_active = list_all_active_items(&handle.conn).unwrap();
        assert_eq!(all_active.len(), 2);
    }
}
