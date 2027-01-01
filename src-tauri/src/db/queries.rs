use chrono::{DateTime, Local, SecondsFormat};
use rusqlite::{params, Connection, OptionalExtension, Row, Transaction, TransactionBehavior};
use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};
use std::collections::{HashMap, HashSet};
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Tracker {
    pub id: String,
    pub name: String,
    pub ink: String,
    pub icon_key: String,
    pub traits: Value,
    pub vocabulary: Value,
    pub statuses: Value,
    pub custom_fields: Value,
    pub sla_rules: Value,
    pub next_seq: i64,
    pub sort_order: i64,
    pub is_archived: i64,
    pub deleted_at: Option<i64>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Item {
    pub id: String,
    pub tracker_id: String,
    pub code: String,
    pub title: String,
    pub status_id: String,
    pub priority: Option<String>,
    pub last_context_note: String,
    pub custom_values: Value,
    pub searchable_values_text: String,
    pub points: Option<f64>,
    pub sla_tier: Option<String>,
    pub sla_started_at: Option<String>,
    pub sla_due_at: Option<String>,
    pub sla_paused_at: Option<String>,
    pub sla_pause_intervals: Value,
    pub sla_completed_at: Option<String>,
    pub is_archived: i64,
    pub deleted_at: Option<i64>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Subtask {
    pub id: String,
    pub item_id: String,
    pub text: String,
    pub done: i64,
    pub sort_order: i64,
    pub deleted_at: Option<i64>,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct ItemEvent {
    pub id: String,
    pub item_id: String,
    pub tracker_id: String,
    pub event_type: String,
    pub message: String,
    pub actor_name: Option<String>,
    pub payload_json: Option<String>,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct FtsSearchHit {
    pub item_id: String,
    pub tracker_id: String,
    pub code: String,
    pub title: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PatchFile {
    pub format: String,
    pub schema_version: u32,
    pub exported_at: String,
    pub since_cursor: i64,
    pub trackers: Vec<Tracker>,
    pub items: Vec<Item>,
    pub subtasks: Vec<Subtask>,
    pub item_events: Vec<ItemEvent>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct CodeCollision {
    pub code: String,
    pub existing_item_id: String,
    pub incoming_item_id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PatchImportResult {
    pub trackers_upserted: usize,
    pub items_upserted: usize,
    pub subtasks_upserted: usize,
    pub events_inserted: usize,
    pub code_collisions: Vec<CodeCollision>,
}

fn now_iso_local() -> String {
    Local::now().to_rfc3339_opts(SecondsFormat::Secs, false)
}

fn iso_to_epoch_ms(iso: &str) -> i64 {
    DateTime::parse_from_rfc3339(iso)
        .map(|dt| dt.timestamp_millis())
        .unwrap_or(0)
}

fn parse_json_or(raw: &str, fallback: Value) -> Value {
    serde_json::from_str(raw).unwrap_or(fallback)
}

fn map_tracker(row: &Row<'_>) -> rusqlite::Result<Tracker> {
    let traits_json: String = row.get(4)?;
    let vocabulary_json: String = row.get(5)?;
    let statuses_json: String = row.get(6)?;
    let custom_fields_json: String = row.get(7)?;
    let sla_rules_json: String = row.get(8)?;
    Ok(Tracker {
        id: row.get(0)?,
        name: row.get(1)?,
        ink: row.get(2)?,
        icon_key: row.get(3)?,
        traits: parse_json_or(&traits_json, json!({})),
        vocabulary: parse_json_or(&vocabulary_json, json!({})),
        statuses: parse_json_or(&statuses_json, json!([])),
        custom_fields: parse_json_or(&custom_fields_json, json!([])),
        sla_rules: parse_json_or(&sla_rules_json, json!({})),
        next_seq: row.get(9)?,
        sort_order: row.get(10)?,
        is_archived: row.get(11)?,
        deleted_at: row.get(12)?,
        created_at: row.get(13)?,
        updated_at: row.get(14)?,
    })
}

fn map_item(row: &Row<'_>) -> rusqlite::Result<Item> {
    let custom_values_json: String = row.get(7)?;
    let pause_intervals_json: String = row.get(14)?;
    Ok(Item {
        id: row.get(0)?,
        tracker_id: row.get(1)?,
        code: row.get(2)?,
        title: row.get(3)?,
        status_id: row.get(4)?,
        priority: row.get(5)?,
        last_context_note: row.get(6)?,
        custom_values: parse_json_or(&custom_values_json, json!({})),
        searchable_values_text: row.get(8)?,
        points: row.get(9)?,
        sla_tier: row.get(10)?,
        sla_started_at: row.get(11)?,
        sla_due_at: row.get(12)?,
        sla_paused_at: row.get(13)?,
        sla_pause_intervals: parse_json_or(&pause_intervals_json, json!([])),
        sla_completed_at: row.get(15)?,
        is_archived: row.get(16)?,
        deleted_at: row.get(17)?,
        created_at: row.get(18)?,
        updated_at: row.get(19)?,
    })
}

fn map_subtask(row: &Row<'_>) -> rusqlite::Result<Subtask> {
    Ok(Subtask {
        id: row.get(0)?,
        item_id: row.get(1)?,
        text: row.get(2)?,
        done: row.get(3)?,
        sort_order: row.get(4)?,
        deleted_at: row.get(5)?,
        updated_at: row.get(6)?,
    })
}

fn map_event(row: &Row<'_>) -> rusqlite::Result<ItemEvent> {
    Ok(ItemEvent {
        id: row.get(0)?,
        item_id: row.get(1)?,
        tracker_id: row.get(2)?,
        event_type: row.get(3)?,
        message: row.get(4)?,
        actor_name: row.get(5)?,
        payload_json: row.get(6)?,
        created_at: row.get(7)?,
    })
}

pub fn get_all_settings(conn: &Connection) -> Result<Map<String, Value>, String> {
    let mut stmt = conn
        .prepare("SELECT key, value_json FROM app_settings")
        .map_err(|e| format!("Failed to prepare settings query: {e}"))?;
    let rows = stmt
        .query_map([], |row| {
            let k: String = row.get(0)?;
            let v: String = row.get(1)?;
            Ok((k, v))
        })
        .map_err(|e| format!("Failed to query settings: {e}"))?;

    let mut out = Map::new();
    for row in rows {
        let (key, raw_json) = row.map_err(|e| format!("Failed to read setting row: {e}"))?;
        let parsed: Value = serde_json::from_str(&raw_json).unwrap_or(Value::Null);
        if key == "local_lock" {
            let enabled = parsed
                .get("enabled")
                .and_then(|v| v.as_bool())
                .unwrap_or(false);
            let auto_lock_minutes = parsed
                .get("auto_lock_minutes")
                .and_then(|v| v.as_i64())
                .unwrap_or(15);
            out.insert(
                key,
                json!({
                    "enabled": enabled,
                    "auto_lock_minutes": auto_lock_minutes
                }),
            );
        } else {
            out.insert(key, parsed);
        }
    }
    Ok(out)
}

pub fn set_setting(conn: &Connection, key: &str, value_json: &Value) -> Result<(), String> {
    if key == "local_lock" {
        return Err(
            "Use set_local_lock or clear_local_lock to modify local_lock settings".to_string(),
        );
    }
    set_raw_setting(conn, key, value_json)
}

pub fn set_raw_setting(conn: &Connection, key: &str, value_json: &Value) -> Result<(), String> {
    let serialized = serde_json::to_string(value_json)
        .map_err(|e| format!("Failed to serialize setting '{key}': {e}"))?;
    conn.execute(
        "INSERT INTO app_settings (key, value_json, updated_at)
         VALUES (?1, ?2, ?3)
         ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at",
        params![key, serialized, now_iso_local()],
    )
    .map_err(|e| format!("Failed to write setting '{key}': {e}"))?;
    Ok(())
}

pub fn get_raw_setting(conn: &Connection, key: &str) -> Result<Option<Value>, String> {
    let raw: Option<String> = conn
        .query_row(
            "SELECT value_json FROM app_settings WHERE key = ?1",
            [key],
            |row| row.get(0),
        )
        .optional()
        .map_err(|e| format!("Failed to read setting '{key}': {e}"))?;
    Ok(raw.and_then(|s| serde_json::from_str(&s).ok()))
}

pub fn list_trackers(conn: &Connection, include_deleted: bool) -> Result<Vec<Tracker>, String> {
    let sql = if include_deleted {
        "SELECT id, name, ink, icon_key, traits_json, vocabulary_json, statuses_json, custom_fields_json, sla_rules_json, next_seq, sort_order, is_archived, deleted_at, created_at, updated_at
         FROM trackers ORDER BY sort_order ASC, created_at ASC"
    } else {
        "SELECT id, name, ink, icon_key, traits_json, vocabulary_json, statuses_json, custom_fields_json, sla_rules_json, next_seq, sort_order, is_archived, deleted_at, created_at, updated_at
         FROM trackers WHERE deleted_at IS NULL ORDER BY sort_order ASC, created_at ASC"
    };
    let mut stmt = conn
        .prepare(sql)
        .map_err(|e| format!("Failed to prepare list_trackers: {e}"))?;
    let rows = stmt
        .query_map([], map_tracker)
        .map_err(|e| format!("Failed to query trackers: {e}"))?;
    rows.collect::<Result<Vec<_>, _>>()
        .map_err(|e| format!("Failed to collect trackers: {e}"))
}

fn upsert_tracker_exec(conn: &Connection, tracker: &Tracker) -> Result<(), String> {
    let traits_json = serde_json::to_string(&tracker.traits).map_err(|e| e.to_string())?;
    let vocabulary_json =
        serde_json::to_string(&tracker.vocabulary).map_err(|e| e.to_string())?;
    let statuses_json = serde_json::to_string(&tracker.statuses).map_err(|e| e.to_string())?;
    let custom_fields_json =
        serde_json::to_string(&tracker.custom_fields).map_err(|e| e.to_string())?;
    let sla_rules_json = serde_json::to_string(&tracker.sla_rules).map_err(|e| e.to_string())?;

    conn.execute(
        "INSERT INTO trackers (
            id, name, ink, icon_key, traits_json, vocabulary_json, statuses_json,
            custom_fields_json, sla_rules_json, next_seq, sort_order, is_archived,
            deleted_at, created_at, updated_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15)
         ON CONFLICT(id) DO UPDATE SET
            name = excluded.name,
            ink = excluded.ink,
            icon_key = excluded.icon_key,
            traits_json = excluded.traits_json,
            vocabulary_json = excluded.vocabulary_json,
            statuses_json = excluded.statuses_json,
            custom_fields_json = excluded.custom_fields_json,
            sla_rules_json = excluded.sla_rules_json,
            next_seq = excluded.next_seq,
            sort_order = excluded.sort_order,
            is_archived = excluded.is_archived,
            deleted_at = excluded.deleted_at,
            updated_at = excluded.updated_at",
        params![
            tracker.id,
            tracker.name,
            tracker.ink,
            tracker.icon_key,
            traits_json,
            vocabulary_json,
            statuses_json,
            custom_fields_json,
            sla_rules_json,
            tracker.next_seq,
            tracker.sort_order,
            tracker.is_archived,
            tracker.deleted_at,
            tracker.created_at,
            tracker.updated_at,
        ],
    )
    .map_err(|e| format!("Failed to upsert tracker: {e}"))?;
    Ok(())
}

pub fn upsert_tracker(conn: &Connection, tracker: &Tracker) -> Result<(), String> {
    upsert_tracker_exec(conn, tracker)
}

pub fn soft_delete_tracker(
    conn: &Connection,
    id: &str,
    deleted_at_ms: i64,
    now_iso: &str,
) -> Result<(), String> {
    conn.execute(
        "UPDATE trackers SET is_archived = 1, deleted_at = ?1, updated_at = ?2 WHERE id = ?3",
        params![deleted_at_ms, now_iso, id],
    )
    .map_err(|e| format!("Failed to soft-delete tracker: {e}"))?;
    Ok(())
}

pub fn restore_tracker(conn: &Connection, id: &str, now_iso: &str) -> Result<(), String> {
    conn.execute(
        "UPDATE trackers SET is_archived = 0, deleted_at = NULL, updated_at = ?1 WHERE id = ?2",
        params![now_iso, id],
    )
    .map_err(|e| format!("Failed to restore tracker: {e}"))?;
    Ok(())
}

pub fn list_items(
    conn: &Connection,
    tracker_id: &str,
    include_archived: bool,
    include_deleted: bool,
) -> Result<Vec<Item>, String> {
    let mut sql = String::from(
        "SELECT id, tracker_id, code, title, status_id, priority, last_context_note,
                custom_values_json, searchable_values_text, points, sla_tier, sla_started_at,
                sla_due_at, sla_paused_at, sla_pause_intervals_json, sla_completed_at,
                is_archived, deleted_at, created_at, updated_at
         FROM items WHERE tracker_id = ?1",
    );
    if !include_deleted {
        sql.push_str(" AND deleted_at IS NULL");
    }
    if !include_archived {
        sql.push_str(" AND is_archived = 0");
    }
    sql.push_str(" ORDER BY created_at DESC");

    let mut stmt = conn
        .prepare(&sql)
        .map_err(|e| format!("Failed to prepare list_items: {e}"))?;
    let rows = stmt
        .query_map([tracker_id], map_item)
        .map_err(|e| format!("Failed to query items: {e}"))?;
    rows.collect::<Result<Vec<_>, _>>()
        .map_err(|e| format!("Failed to collect items: {e}"))
}

pub fn list_all_active_items(conn: &Connection) -> Result<Vec<Item>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT i.id, i.tracker_id, i.code, i.title, i.status_id, i.priority, i.last_context_note,
                    i.custom_values_json, i.searchable_values_text, i.points, i.sla_tier, i.sla_started_at,
                    i.sla_due_at, i.sla_paused_at, i.sla_pause_intervals_json, i.sla_completed_at,
                    i.is_archived, i.deleted_at, i.created_at, i.updated_at
             FROM items i
             INNER JOIN trackers t ON t.id = i.tracker_id
             WHERE i.deleted_at IS NULL AND i.is_archived = 0 AND t.deleted_at IS NULL
             ORDER BY i.updated_at DESC",
        )
        .map_err(|e| format!("Failed to prepare list_all_active_items: {e}"))?;
    let rows = stmt
        .query_map([], map_item)
        .map_err(|e| format!("Failed to query active items: {e}"))?;
    rows.collect::<Result<Vec<_>, _>>()
        .map_err(|e| format!("Failed to collect active items: {e}"))
}

fn sync_item_fts(tx: &Transaction<'_>, item: &Item) -> Result<(), String> {
    tx.execute("DELETE FROM items_fts WHERE item_id = ?1", [&item.id])
        .map_err(|e| format!("Failed to clear items_fts row: {e}"))?;
    if item.deleted_at.is_none() {
        tx.execute(
            "INSERT INTO items_fts (item_id, tracker_id, code, title, last_context_note, searchable_values_text)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![
                item.id,
                item.tracker_id,
                item.code,
                item.title,
                item.last_context_note,
                item.searchable_values_text,
            ],
        )
        .map_err(|e| format!("Failed to insert items_fts row: {e}"))?;
    }
    Ok(())
}

fn upsert_item_exec(tx: &Transaction<'_>, item: &Item) -> Result<(), String> {
    let custom_values_json =
        serde_json::to_string(&item.custom_values).map_err(|e| e.to_string())?;
    let pause_intervals_json =
        serde_json::to_string(&item.sla_pause_intervals).map_err(|e| e.to_string())?;

    tx.execute(
        "INSERT INTO items (
            id, tracker_id, code, title, status_id, priority, last_context_note,
            custom_values_json, searchable_values_text, points, sla_tier, sla_started_at,
            sla_due_at, sla_paused_at, sla_pause_intervals_json, sla_completed_at,
            is_archived, deleted_at, created_at, updated_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19, ?20)
         ON CONFLICT(id) DO UPDATE SET
            tracker_id = excluded.tracker_id,
            code = excluded.code,
            title = excluded.title,
            status_id = excluded.status_id,
            priority = excluded.priority,
            last_context_note = excluded.last_context_note,
            custom_values_json = excluded.custom_values_json,
            searchable_values_text = excluded.searchable_values_text,
            points = excluded.points,
            sla_tier = excluded.sla_tier,
            sla_started_at = excluded.sla_started_at,
            sla_due_at = excluded.sla_due_at,
            sla_paused_at = excluded.sla_paused_at,
            sla_pause_intervals_json = excluded.sla_pause_intervals_json,
            sla_completed_at = excluded.sla_completed_at,
            is_archived = excluded.is_archived,
            deleted_at = excluded.deleted_at,
            updated_at = excluded.updated_at",
        params![
            item.id,
            item.tracker_id,
            item.code,
            item.title,
            item.status_id,
            item.priority,
            item.last_context_note,
            custom_values_json,
            item.searchable_values_text,
            item.points,
            item.sla_tier,
            item.sla_started_at,
            item.sla_due_at,
            item.sla_paused_at,
            pause_intervals_json,
            item.sla_completed_at,
            item.is_archived,
            item.deleted_at,
            item.created_at,
            item.updated_at,
        ],
    )
    .map_err(|e| format!("Failed to upsert item: {e}"))?;

    sync_item_fts(tx, item)
}

fn insert_event_exec(conn: &Connection, event: &ItemEvent) -> Result<(), String> {
    conn.execute(
        "INSERT INTO item_events (id, item_id, tracker_id, event_type, message, actor_name, payload_json, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
        params![
            event.id,
            event.item_id,
            event.tracker_id,
            event.event_type,
            event.message,
            event.actor_name,
            event.payload_json,
            event.created_at,
        ],
    )
    .map_err(|e| format!("Failed to append item_event: {e}"))?;
    Ok(())
}

pub fn create_item(
    conn: &mut Connection,
    mut item: Item,
    initial_event: ItemEvent,
) -> Result<Item, String> {
    let tx = conn
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(|e| format!("Failed to begin create_item transaction: {e}"))?;

    if item.code.trim().is_empty() {
        let (traits_raw, vocab_raw, next_seq): (String, String, i64) = tx
            .query_row(
                "SELECT traits_json, vocabulary_json, next_seq FROM trackers WHERE id = ?1",
                [&item.tracker_id],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
            )
            .map_err(|e| format!("Tracker not found for create_item: {e}"))?;

        let traits = parse_json_or(&traits_raw, json!({}));
        let vocab = parse_json_or(&vocab_raw, json!({}));
        let has_physical = traits
            .get("physical")
            .and_then(|v| v.as_bool())
            .unwrap_or(false);
        let prefix = vocab
            .get("codePrefix")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .trim();

        if has_physical || !prefix.is_empty() {
            let effective_prefix = if prefix.is_empty() { "ITM" } else { prefix };
            item.code = format!("{effective_prefix}-{next_seq:03}");
            tx.execute(
                "UPDATE trackers SET next_seq = next_seq + 1 WHERE id = ?1",
                [&item.tracker_id],
            )
            .map_err(|e| format!("Failed to increment tracker next_seq: {e}"))?;
        }
    }

    upsert_item_exec(&tx, &item)?;
    insert_event_exec(&tx, &initial_event)?;
    tx.commit()
        .map_err(|e| format!("Failed to commit create_item: {e}"))?;

    Ok(item)
}

pub fn update_item(
    conn: &mut Connection,
    item: &Item,
    event: Option<&ItemEvent>,
) -> Result<(), String> {
    let tx = conn
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(|e| format!("Failed to begin update_item transaction: {e}"))?;
    upsert_item_exec(&tx, item)?;
    if let Some(evt) = event {
        insert_event_exec(&tx, evt)?;
    }
    tx.commit()
        .map_err(|e| format!("Failed to commit update_item: {e}"))
}

pub fn bulk_update_items(
    conn: &mut Connection,
    items: &[Item],
    events: &[ItemEvent],
) -> Result<(), String> {
    let tx = conn
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(|e| format!("Failed to begin bulk_update_items transaction: {e}"))?;
    for item in items {
        upsert_item_exec(&tx, item)?;
    }
    for evt in events {
        insert_event_exec(&tx, evt)?;
    }
    tx.commit()
        .map_err(|e| format!("Failed to commit bulk_update_items: {e}"))
}

pub fn soft_delete_items(
    conn: &mut Connection,
    ids: &[String],
    deleted_at_ms: i64,
    now_iso: &str,
    actor_name: Option<&str>,
) -> Result<(), String> {
    let tx = conn
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(|e| format!("Failed to begin soft_delete_items transaction: {e}"))?;

    for id in ids {
        let tracker_id: Option<String> = tx
            .query_row("SELECT tracker_id FROM items WHERE id = ?1", [id], |r| r.get(0))
            .optional()
            .map_err(|e| format!("Failed to lookup item '{id}': {e}"))?;

        let Some(tracker_id) = tracker_id else {
            continue;
        };

        tx.execute(
            "UPDATE items SET is_archived = 1, deleted_at = ?1, updated_at = ?2 WHERE id = ?3",
            params![deleted_at_ms, now_iso, id],
        )
        .map_err(|e| format!("Failed to soft-delete item '{id}': {e}"))?;

        tx.execute("DELETE FROM items_fts WHERE item_id = ?1", [id])
            .map_err(|e| format!("Failed to remove deleted item from FTS: {e}"))?;

        let evt = ItemEvent {
            id: Uuid::new_v4().to_string(),
            item_id: id.clone(),
            tracker_id,
            event_type: "archived".to_string(),
            message: "Moved to Trash".to_string(),
            actor_name: actor_name.map(|s| s.to_string()),
            payload_json: None,
            created_at: now_iso.to_string(),
        };
        insert_event_exec(&tx, &evt)?;
    }

    tx.commit()
        .map_err(|e| format!("Failed to commit soft_delete_items: {e}"))
}

pub fn restore_items(
    conn: &mut Connection,
    ids: &[String],
    now_iso: &str,
    actor_name: Option<&str>,
) -> Result<(), String> {
    let tx = conn
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(|e| format!("Failed to begin restore_items transaction: {e}"))?;

    for id in ids {
        tx.execute(
            "UPDATE items SET is_archived = 0, deleted_at = NULL, updated_at = ?1 WHERE id = ?2",
            params![now_iso, id],
        )
        .map_err(|e| format!("Failed to restore item '{id}': {e}"))?;

        let item_opt: Option<Item> = tx
            .query_row(
                "SELECT id, tracker_id, code, title, status_id, priority, last_context_note,
                        custom_values_json, searchable_values_text, points, sla_tier, sla_started_at,
                        sla_due_at, sla_paused_at, sla_pause_intervals_json, sla_completed_at,
                        is_archived, deleted_at, created_at, updated_at
                 FROM items WHERE id = ?1",
                [id],
                map_item,
            )
            .optional()
            .map_err(|e| format!("Failed to load restored item '{id}': {e}"))?;

        if let Some(item) = item_opt {
            sync_item_fts(&tx, &item)?;
            let evt = ItemEvent {
                id: Uuid::new_v4().to_string(),
                item_id: item.id.clone(),
                tracker_id: item.tracker_id.clone(),
                event_type: "restored".to_string(),
                message: "Restored from Trash".to_string(),
                actor_name: actor_name.map(|s| s.to_string()),
                payload_json: None,
                created_at: now_iso.to_string(),
            };
            insert_event_exec(&tx, &evt)?;
        }
    }

    tx.commit()
        .map_err(|e| format!("Failed to commit restore_items: {e}"))
}

pub fn list_subtasks(conn: &Connection, item_id: &str) -> Result<Vec<Subtask>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT id, item_id, text, done, sort_order, deleted_at, updated_at
             FROM subtasks WHERE item_id = ?1 AND deleted_at IS NULL
             ORDER BY sort_order ASC, id ASC",
        )
        .map_err(|e| format!("Failed to prepare list_subtasks: {e}"))?;
    let rows = stmt
        .query_map([item_id], map_subtask)
        .map_err(|e| format!("Failed to query subtasks: {e}"))?;
    rows.collect::<Result<Vec<_>, _>>()
        .map_err(|e| format!("Failed to collect subtasks: {e}"))
}

pub fn list_subtasks_for_tracker(
    conn: &Connection,
    tracker_id: &str,
) -> Result<Vec<Subtask>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT s.id, s.item_id, s.text, s.done, s.sort_order, s.deleted_at, s.updated_at
             FROM subtasks s
             INNER JOIN items i ON i.id = s.item_id
             WHERE i.tracker_id = ?1 AND i.deleted_at IS NULL AND i.is_archived = 0 AND s.deleted_at IS NULL
             ORDER BY s.item_id ASC, s.sort_order ASC, s.id ASC",
        )
        .map_err(|e| format!("Failed to prepare list_subtasks_for_tracker: {e}"))?;
    let rows = stmt
        .query_map([tracker_id], map_subtask)
        .map_err(|e| format!("Failed to query tracker subtasks: {e}"))?;
    rows.collect::<Result<Vec<_>, _>>()
        .map_err(|e| format!("Failed to collect tracker subtasks: {e}"))
}

pub fn upsert_subtask(conn: &Connection, subtask: &Subtask) -> Result<(), String> {
    conn.execute(
        "INSERT INTO subtasks (id, item_id, text, done, sort_order, deleted_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
         ON CONFLICT(id) DO UPDATE SET
            item_id = excluded.item_id,
            text = excluded.text,
            done = excluded.done,
            sort_order = excluded.sort_order,
            deleted_at = excluded.deleted_at,
            updated_at = excluded.updated_at",
        params![
            subtask.id,
            subtask.item_id,
            subtask.text,
            subtask.done,
            subtask.sort_order,
            subtask.deleted_at,
            subtask.updated_at,
        ],
    )
    .map_err(|e| format!("Failed to upsert subtask: {e}"))?;
    Ok(())
}

pub fn soft_delete_subtask(
    conn: &Connection,
    id: &str,
    deleted_at_ms: i64,
    now_iso: &str,
) -> Result<(), String> {
    conn.execute(
        "UPDATE subtasks SET deleted_at = ?1, updated_at = ?2 WHERE id = ?3",
        params![deleted_at_ms, now_iso, id],
    )
    .map_err(|e| format!("Failed to soft-delete subtask: {e}"))?;
    Ok(())
}

pub fn list_events(conn: &Connection, item_id: &str) -> Result<Vec<ItemEvent>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT id, item_id, tracker_id, event_type, message, actor_name, payload_json, created_at
             FROM item_events WHERE item_id = ?1
             ORDER BY created_at DESC, rowid DESC",
        )
        .map_err(|e| format!("Failed to prepare list_events: {e}"))?;
    let rows = stmt
        .query_map([item_id], map_event)
        .map_err(|e| format!("Failed to query events: {e}"))?;
    rows.collect::<Result<Vec<_>, _>>()
        .map_err(|e| format!("Failed to collect events: {e}"))
}

pub fn list_events_for_tracker(
    conn: &Connection,
    tracker_id: &str,
) -> Result<Vec<ItemEvent>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT e.id, e.item_id, e.tracker_id, e.event_type, e.message, e.actor_name, e.payload_json, e.created_at
             FROM item_events e
             INNER JOIN items i ON i.id = e.item_id
             WHERE e.tracker_id = ?1 AND i.deleted_at IS NULL AND i.is_archived = 0
             ORDER BY e.created_at DESC, e.rowid DESC",
        )
        .map_err(|e| format!("Failed to prepare list_events_for_tracker: {e}"))?;
    let rows = stmt
        .query_map([tracker_id], map_event)
        .map_err(|e| format!("Failed to query tracker events: {e}"))?;
    rows.collect::<Result<Vec<_>, _>>()
        .map_err(|e| format!("Failed to collect tracker events: {e}"))
}

pub fn append_event(conn: &Connection, event: &ItemEvent) -> Result<(), String> {
    insert_event_exec(conn, event)
}

fn escape_fts_query(raw: &str) -> Option<String> {
    let tokens: Vec<String> = raw
        .split_whitespace()
        .filter_map(|part| {
            let trimmed = part.trim();
            if trimmed.is_empty() {
                return None;
            }
            let escaped = trimmed.replace('"', "\"\"");
            Some(format!("\"{escaped}\"*"))
        })
        .collect();
    if tokens.is_empty() {
        None
    } else {
        Some(tokens.join(" "))
    }
}

pub fn search_fts(
    conn: &Connection,
    query: &str,
    tracker_id: Option<&str>,
) -> Result<Vec<FtsSearchHit>, String> {
    let Some(match_expr) = escape_fts_query(query) else {
        return Ok(Vec::new());
    };

    if let Some(tid) = tracker_id {
        let mut stmt = conn
            .prepare(
                "SELECT item_id, tracker_id, code, title
                 FROM items_fts
                 WHERE items_fts MATCH ?1 AND tracker_id = ?2
                 LIMIT 100",
            )
            .map_err(|e| format!("Failed to prepare search_fts: {e}"))?;
        let rows = stmt
            .query_map(params![match_expr, tid], |r| {
                Ok(FtsSearchHit {
                    item_id: r.get(0)?,
                    tracker_id: r.get(1)?,
                    code: r.get(2)?,
                    title: r.get(3)?,
                })
            })
            .map_err(|e| format!("Failed to run search_fts: {e}"))?;
        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|e| format!("Failed to collect search_fts hits: {e}"))
    } else {
        let mut stmt = conn
            .prepare(
                "SELECT item_id, tracker_id, code, title
                 FROM items_fts
                 WHERE items_fts MATCH ?1
                 LIMIT 100",
            )
            .map_err(|e| format!("Failed to prepare search_fts: {e}"))?;
        let rows = stmt
            .query_map(params![match_expr], |r| {
                Ok(FtsSearchHit {
                    item_id: r.get(0)?,
                    tracker_id: r.get(1)?,
                    code: r.get(2)?,
                    title: r.get(3)?,
                })
            })
            .map_err(|e| format!("Failed to run search_fts: {e}"))?;
        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|e| format!("Failed to collect search_fts hits: {e}"))
    }
}

pub fn purge_trash_older_than(
    conn: &mut Connection,
    cutoff_epoch_ms: i64,
) -> Result<usize, String> {
    let tx = conn
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(|e| format!("Failed to begin purge transaction: {e}"))?;

    let mut purged_count = 0usize;

    // 1. Collect eligible soft-deleted items
    let eligible_items: Vec<(String, i64)> = {
        let mut stmt = tx
            .prepare("SELECT id, deleted_at FROM items WHERE deleted_at IS NOT NULL AND deleted_at <= ?1")
            .map_err(|e| format!("Failed to query purgeable items: {e}"))?;
        let rows = stmt
            .query_map([cutoff_epoch_ms], |r| Ok((r.get(0)?, r.get(1)?)))
            .map_err(|e| format!("Failed to map purgeable items: {e}"))?;
        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|e| format!("Failed to collect purgeable items: {e}"))?
    };

    for (item_id, item_deleted_ms) in eligible_items {
        let child_subtasks: Vec<(String, i64)> = {
            let mut stmt = tx
                .prepare("SELECT id, COALESCE(deleted_at, ?1) FROM subtasks WHERE item_id = ?2")
                .map_err(|e| format!("Failed to query child subtasks: {e}"))?;
            let rows = stmt
                .query_map(params![item_deleted_ms, item_id], |r| Ok((r.get(0)?, r.get(1)?)))
                .map_err(|e| format!("Failed to map child subtasks: {e}"))?;
            rows.collect::<Result<Vec<_>, _>>()
                .map_err(|e| format!("Failed to collect child subtasks: {e}"))?
        };
        for (sub_id, sub_del_ms) in child_subtasks {
            tx.execute(
                "INSERT OR REPLACE INTO purged_tombstones (entity_type, entity_id, deleted_at_ms) VALUES ('subtask', ?1, ?2)",
                params![sub_id, sub_del_ms],
            )
            .map_err(|e| format!("Failed to write subtask tombstone: {e}"))?;
        }

        tx.execute("DELETE FROM subtasks WHERE item_id = ?1", [&item_id])
            .map_err(|e| format!("Failed to delete child subtasks: {e}"))?;
        tx.execute("DELETE FROM item_events WHERE item_id = ?1", [&item_id])
            .map_err(|e| format!("Failed to delete child item_events: {e}"))?;
        tx.execute("DELETE FROM items_fts WHERE item_id = ?1", [&item_id])
            .map_err(|e| format!("Failed to delete item from FTS: {e}"))?;
        tx.execute("DELETE FROM items WHERE id = ?1", [&item_id])
            .map_err(|e| format!("Failed to delete item: {e}"))?;
        tx.execute(
            "INSERT OR REPLACE INTO purged_tombstones (entity_type, entity_id, deleted_at_ms) VALUES ('item', ?1, ?2)",
            params![item_id, item_deleted_ms],
        )
        .map_err(|e| format!("Failed to write item tombstone: {e}"))?;
        purged_count += 1;
    }

    // 2. Standalone soft-deleted subtasks older than cutoff
    let eligible_subtasks: Vec<(String, i64)> = {
        let mut stmt = tx
            .prepare("SELECT id, deleted_at FROM subtasks WHERE deleted_at IS NOT NULL AND deleted_at <= ?1")
            .map_err(|e| format!("Failed to query purgeable subtasks: {e}"))?;
        let rows = stmt
            .query_map([cutoff_epoch_ms], |r| Ok((r.get(0)?, r.get(1)?)))
            .map_err(|e| format!("Failed to map purgeable subtasks: {e}"))?;
        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|e| format!("Failed to collect purgeable subtasks: {e}"))?
    };

    for (sub_id, sub_del_ms) in eligible_subtasks {
        tx.execute("DELETE FROM subtasks WHERE id = ?1", [&sub_id])
            .map_err(|e| format!("Failed to delete subtask: {e}"))?;
        tx.execute(
            "INSERT OR REPLACE INTO purged_tombstones (entity_type, entity_id, deleted_at_ms) VALUES ('subtask', ?1, ?2)",
            params![sub_id, sub_del_ms],
        )
        .map_err(|e| format!("Failed to write standalone subtask tombstone: {e}"))?;
        purged_count += 1;
    }

    // 3. Soft-deleted trackers older than cutoff with zero remaining items/events
    let eligible_trackers: Vec<(String, i64)> = {
        let mut stmt = tx
            .prepare("SELECT id, deleted_at FROM trackers WHERE deleted_at IS NOT NULL AND deleted_at <= ?1")
            .map_err(|e| format!("Failed to query purgeable trackers: {e}"))?;
        let rows = stmt
            .query_map([cutoff_epoch_ms], |r| Ok((r.get(0)?, r.get(1)?)))
            .map_err(|e| format!("Failed to map purgeable trackers: {e}"))?;
        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|e| format!("Failed to collect purgeable trackers: {e}"))?
    };

    for (tracker_id, tracker_del_ms) in eligible_trackers {
        let remaining_items: i64 = tx
            .query_row("SELECT COUNT(*) FROM items WHERE tracker_id = ?1", [&tracker_id], |r| r.get(0))
            .map_err(|e| format!("Failed to check tracker items: {e}"))?;
        let remaining_events: i64 = tx
            .query_row("SELECT COUNT(*) FROM item_events WHERE tracker_id = ?1", [&tracker_id], |r| r.get(0))
            .map_err(|e| format!("Failed to check tracker events: {e}"))?;
        if remaining_items == 0 && remaining_events == 0 {
            tx.execute("DELETE FROM trackers WHERE id = ?1", [&tracker_id])
                .map_err(|e| format!("Failed to delete tracker: {e}"))?;
            tx.execute(
                "INSERT OR REPLACE INTO purged_tombstones (entity_type, entity_id, deleted_at_ms) VALUES ('tracker', ?1, ?2)",
                params![tracker_id, tracker_del_ms],
            )
            .map_err(|e| format!("Failed to write tracker tombstone: {e}"))?;
            purged_count += 1;
        }
    }

    tx.commit()
        .map_err(|e| format!("Failed to commit purge transaction: {e}"))?;
    Ok(purged_count)
}

pub fn export_patch(
    conn: &Connection,
    since_epoch_ms: i64,
    exported_at: &str,
) -> Result<PatchFile, String> {
    let all_trackers = list_trackers(conn, true)?;
    let all_items: Vec<Item> = {
        let mut stmt = conn
            .prepare(
                "SELECT id, tracker_id, code, title, status_id, priority, last_context_note,
                        custom_values_json, searchable_values_text, points, sla_tier, sla_started_at,
                        sla_due_at, sla_paused_at, sla_pause_intervals_json, sla_completed_at,
                        is_archived, deleted_at, created_at, updated_at
                 FROM items",
            )
            .map_err(|e| format!("Failed to query items for patch export: {e}"))?;
        let rows = stmt
            .query_map([], map_item)
            .map_err(|e| format!("Failed to map items for patch export: {e}"))?;
        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|e| format!("Failed to collect items for patch export: {e}"))?
    };
    let all_subtasks: Vec<Subtask> = {
        let mut stmt = conn
            .prepare("SELECT id, item_id, text, done, sort_order, deleted_at, updated_at FROM subtasks")
            .map_err(|e| format!("Failed to query subtasks for patch export: {e}"))?;
        let rows = stmt
            .query_map([], map_subtask)
            .map_err(|e| format!("Failed to map subtasks for patch export: {e}"))?;
        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|e| format!("Failed to collect subtasks for patch export: {e}"))?
    };
    let all_events: Vec<ItemEvent> = {
        let mut stmt = conn
            .prepare("SELECT id, item_id, tracker_id, event_type, message, actor_name, payload_json, created_at FROM item_events")
            .map_err(|e| format!("Failed to query events for patch export: {e}"))?;
        let rows = stmt
            .query_map([], map_event)
            .map_err(|e| format!("Failed to map events for patch export: {e}"))?;
        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|e| format!("Failed to collect events for patch export: {e}"))?
    };

    let item_events: Vec<ItemEvent> = all_events
        .into_iter()
        .filter(|e| since_epoch_ms <= 0 || iso_to_epoch_ms(&e.created_at) >= since_epoch_ms)
        .collect();
    let subtasks: Vec<Subtask> = all_subtasks
        .into_iter()
        .filter(|s| {
            since_epoch_ms <= 0
                || iso_to_epoch_ms(&s.updated_at) >= since_epoch_ms
                || s.deleted_at.map(|d| d >= since_epoch_ms).unwrap_or(false)
        })
        .collect();

    let mut needed_item_ids: HashSet<String> = HashSet::new();
    for s in &subtasks {
        needed_item_ids.insert(s.item_id.clone());
    }
    for e in &item_events {
        needed_item_ids.insert(e.item_id.clone());
    }

    let items: Vec<Item> = all_items
        .into_iter()
        .filter(|i| {
            since_epoch_ms <= 0
                || iso_to_epoch_ms(&i.updated_at) >= since_epoch_ms
                || i.deleted_at.map(|d| d >= since_epoch_ms).unwrap_or(false)
                || needed_item_ids.contains(&i.id)
        })
        .collect();

    let mut needed_tracker_ids: HashSet<String> = HashSet::new();
    for i in &items {
        needed_tracker_ids.insert(i.tracker_id.clone());
    }
    for e in &item_events {
        needed_tracker_ids.insert(e.tracker_id.clone());
    }

    let trackers: Vec<Tracker> = all_trackers
        .into_iter()
        .filter(|t| {
            since_epoch_ms <= 0
                || iso_to_epoch_ms(&t.updated_at) >= since_epoch_ms
                || t.deleted_at.map(|d| d >= since_epoch_ms).unwrap_or(false)
                || needed_tracker_ids.contains(&t.id)
        })
        .collect();

    Ok(PatchFile {
        format: "folio-patch".to_string(),
        schema_version: 1,
        exported_at: exported_at.to_string(),
        since_cursor: since_epoch_ms,
        trackers,
        items,
        subtasks,
        item_events,
    })
}

pub fn import_patch(
    conn: &mut Connection,
    patch: &PatchFile,
) -> Result<PatchImportResult, String> {
    if patch.format != "folio-patch" {
        return Err(format!("Unsupported patch format: {}", patch.format));
    }
    if patch.schema_version != 1 {
        return Err(format!("Unsupported patch schema version: {}", patch.schema_version));
    }

    let tx = conn
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(|e| format!("Failed to begin import_patch transaction: {e}"))?;

    // Load purged tombstones
    let purged: HashMap<(String, String), i64> = {
        let mut stmt = tx
            .prepare("SELECT entity_type, entity_id, deleted_at_ms FROM purged_tombstones")
            .map_err(|e| format!("Failed to load purged_tombstones: {e}"))?;
        let rows = stmt
            .query_map([], |r| Ok(((r.get(0)?, r.get(1)?), r.get(2)?)))
            .map_err(|e| format!("Failed to map purged_tombstones: {e}"))?;
        rows.collect::<Result<HashMap<_, _>, _>>()
            .map_err(|e| format!("Failed to collect purged_tombstones: {e}"))?
    };

    // Merge trackers
    let mut existing_trackers: HashMap<String, i64> = {
        let mut stmt = tx
            .prepare("SELECT id, updated_at FROM trackers")
            .map_err(|e| format!("Failed to load existing trackers: {e}"))?;
        let rows = stmt
            .query_map([], |r| {
                let id: String = r.get(0)?;
                let updated: String = r.get(1)?;
                Ok((id, iso_to_epoch_ms(&updated)))
            })
            .map_err(|e| format!("Failed to map existing trackers: {e}"))?;
        rows.collect::<Result<HashMap<_, _>, _>>()
            .map_err(|e| format!("Failed to collect existing trackers: {e}"))?
    };

    let mut trackers_upserted = 0usize;
    for tracker in &patch.trackers {
        let incoming_ms = iso_to_epoch_ms(&tracker.updated_at);
        if let Some(&purged_ms) = purged.get(&("tracker".to_string(), tracker.id.clone())) {
            if purged_ms >= incoming_ms {
                continue;
            }
        }
        if let Some(&existing_ms) = existing_trackers.get(&tracker.id) {
            if existing_ms >= incoming_ms {
                continue;
            }
        }
        upsert_tracker_exec(&tx, tracker)?;
        existing_trackers.insert(tracker.id.clone(), incoming_ms);
        trackers_upserted += 1;
    }

    // Load existing items & code index for offline collision detection
    let mut existing_items: HashMap<String, i64> = HashMap::new();
    let mut code_map: HashMap<String, Vec<String>> = HashMap::new();
    {
        let mut stmt = tx
            .prepare("SELECT id, code, updated_at, deleted_at FROM items")
            .map_err(|e| format!("Failed to load existing items: {e}"))?;
        let rows = stmt
            .query_map([], |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, String>(1)?,
                    r.get::<_, String>(2)?,
                    r.get::<_, Option<i64>>(3)?,
                ))
            })
            .map_err(|e| format!("Failed to map existing items: {e}"))?;
        for row in rows {
            let (id, code, updated, deleted_at) =
                row.map_err(|e| format!("Failed to read existing item row: {e}"))?;
            existing_items.insert(id.clone(), iso_to_epoch_ms(&updated));
            if deleted_at.is_none() && !code.trim().is_empty() {
                code_map.entry(code).or_default().push(id);
            }
        }
    }

    let mut items_upserted = 0usize;
    let mut code_collisions: Vec<CodeCollision> = Vec::new();
    let mut seen_collisions: HashSet<(String, String, String)> = HashSet::new();

    for item in &patch.items {
        let incoming_ms = iso_to_epoch_ms(&item.updated_at);
        if let Some(&purged_ms) = purged.get(&("item".to_string(), item.id.clone())) {
            if purged_ms >= incoming_ms {
                continue;
            }
        }
        if !existing_trackers.contains_key(&item.tracker_id) {
            continue;
        }
        if let Some(&existing_ms) = existing_items.get(&item.id) {
            if existing_ms >= incoming_ms {
                continue;
            }
        }

        if item.deleted_at.is_none() && !item.code.trim().is_empty() {
            if let Some(existing_ids) = code_map.get(&item.code) {
                for existing_id in existing_ids {
                    if existing_id != &item.id {
                        let key = (item.code.clone(), existing_id.clone(), item.id.clone());
                        if seen_collisions.insert(key) {
                            code_collisions.push(CodeCollision {
                                code: item.code.clone(),
                                existing_item_id: existing_id.clone(),
                                incoming_item_id: item.id.clone(),
                            });
                        }
                    }
                }
            }
            let entry = code_map.entry(item.code.clone()).or_default();
            if !entry.contains(&item.id) {
                entry.push(item.id.clone());
            }
        }

        upsert_item_exec(&tx, item)?;
        existing_items.insert(item.id.clone(), incoming_ms);
        items_upserted += 1;
    }

    // Merge subtasks
    let mut existing_subtasks: HashMap<String, i64> = {
        let mut stmt = tx
            .prepare("SELECT id, updated_at FROM subtasks")
            .map_err(|e| format!("Failed to load existing subtasks: {e}"))?;
        let rows = stmt
            .query_map([], |r| {
                let id: String = r.get(0)?;
                let updated: String = r.get(1)?;
                Ok((id, iso_to_epoch_ms(&updated)))
            })
            .map_err(|e| format!("Failed to map existing subtasks: {e}"))?;
        rows.collect::<Result<HashMap<_, _>, _>>()
            .map_err(|e| format!("Failed to collect existing subtasks: {e}"))?
    };

    let mut subtasks_upserted = 0usize;
    for subtask in &patch.subtasks {
        let incoming_ms = iso_to_epoch_ms(&subtask.updated_at);
        if let Some(&purged_ms) = purged.get(&("subtask".to_string(), subtask.id.clone())) {
            if purged_ms >= incoming_ms {
                continue;
            }
        }
        if !existing_items.contains_key(&subtask.item_id) {
            continue;
        }
        if let Some(&existing_ms) = existing_subtasks.get(&subtask.id) {
            if existing_ms >= incoming_ms {
                continue;
            }
        }
        upsert_subtask(&tx, subtask)?;
        existing_subtasks.insert(subtask.id.clone(), incoming_ms);
        subtasks_upserted += 1;
    }

    // Append-only deduplicated item_events
    let mut events_inserted = 0usize;
    for evt in &patch.item_events {
        if !existing_items.contains_key(&evt.item_id)
            || !existing_trackers.contains_key(&evt.tracker_id)
        {
            continue;
        }
        let changes = tx
            .execute(
                "INSERT OR IGNORE INTO item_events (id, item_id, tracker_id, event_type, message, actor_name, payload_json, created_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
                params![
                    evt.id,
                    evt.item_id,
                    evt.tracker_id,
                    evt.event_type,
                    evt.message,
                    evt.actor_name,
                    evt.payload_json,
                    evt.created_at,
                ],
            )
            .map_err(|e| format!("Failed to insert patch event: {e}"))?;
        if changes > 0 {
            events_inserted += 1;
        }
    }

    tx.commit()
        .map_err(|e| format!("Failed to commit import_patch transaction: {e}"))?;

    Ok(PatchImportResult {
        trackers_upserted,
        items_upserted,
        subtasks_upserted,
        events_inserted,
        code_collisions,
    })
}
