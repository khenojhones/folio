use crate::crypto::{self, LockState};
use crate::db::queries::{
    self, FtsSearchHit, Item, ItemEvent, PatchImportResult, Subtask, Tracker,
};
use crate::vault::{self, StorageDiagnostics, VaultInfo, VaultSession};
use serde_json::{Map, Value};
use std::path::Path;
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager, State};

pub struct AppState {
    pub session: Mutex<VaultSession>,
    pub is_locked: Mutex<bool>,
}

pub fn ensure_unlocked(is_locked: bool) -> Result<(), String> {
    if is_locked {
        return Err("Folio is locked. Unlock before creating items.".to_string());
    }
    Ok(())
}

fn hide_capture_if_open(app: &AppHandle) {
    if let Some(cap) = app.get_webview_window("capture") {
        let _ = cap.hide();
    }
}

fn sync_runtime_after_vault_change(app: &AppHandle, state: &AppState, session: &VaultSession) {
    let enabled = session
        .db()
        .ok()
        .and_then(|db| queries::get_raw_setting(&db.conn, "local_lock").ok().flatten())
        .and_then(|v| v.get("enabled").and_then(|b| b.as_bool()))
        .unwrap_or(false);

    if let Ok(mut locked) = state.is_locked.lock() {
        *locked = enabled;
    }
    if enabled {
        hide_capture_if_open(app);
    }

    let hotkey = session
        .db()
        .ok()
        .and_then(|db| queries::get_raw_setting(&db.conn, "global_hotkey").ok().flatten())
        .and_then(|v| v.as_str().map(str::to_string))
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| crate::hotkey::DEFAULT_HOTKEY.to_string());
    if let Err(err) = crate::hotkey::register_or_rebind_hotkey(app, &hotkey) {
        eprintln!("[folio] Warning: {err}");
    }
}

#[tauri::command]
pub fn get_vault_info(state: State<'_, AppState>) -> Result<VaultInfo, String> {
    let session = state.session.lock().map_err(|_| "vault lock poisoned".to_string())?;
    Ok(session.vault_info())
}

#[tauri::command]
pub fn open_vault_folder(state: State<'_, AppState>) -> Result<(), String> {
    let session = state.session.lock().map_err(|_| "vault lock poisoned".to_string())?;
    vault::open_vault_folder(&session.vault_path)
}

#[tauri::command]
pub fn change_vault_folder(
    app: AppHandle,
    state: State<'_, AppState>,
    new_path: String,
    mode: String,
) -> Result<VaultInfo, String> {
    let mut session = state.session.lock().map_err(|_| "vault lock poisoned".to_string())?;
    let info = session.change_vault_folder(Path::new(&new_path), &mode)?;
    if !info.is_portable {
        vault::save_default_vault_pointer(Path::new(&info.vault_path))?;
    }
    sync_runtime_after_vault_change(&app, &state, &session);
    Ok(info)
}

#[tauri::command]
pub fn check_vault_exists(path: String) -> Result<bool, String> {
    Ok(Path::new(&path).join("core.sqlite").exists())
}

#[tauri::command]
pub fn get_all_settings(state: State<'_, AppState>) -> Result<Map<String, Value>, String> {
    let session = state.session.lock().map_err(|_| "vault lock poisoned".to_string())?;
    queries::get_all_settings(&session.db()?.conn)
}

#[tauri::command]
pub fn set_setting(
    state: State<'_, AppState>,
    key: String,
    value_json: Value,
) -> Result<(), String> {
    let session = state.session.lock().map_err(|_| "vault lock poisoned".to_string())?;
    queries::set_setting(&session.db()?.conn, &key, &value_json)
}

#[tauri::command]
pub fn list_trackers(
    state: State<'_, AppState>,
    include_deleted: bool,
) -> Result<Vec<Tracker>, String> {
    let session = state.session.lock().map_err(|_| "vault lock poisoned".to_string())?;
    queries::list_trackers(&session.db()?.conn, include_deleted)
}

#[tauri::command]
pub fn upsert_tracker(state: State<'_, AppState>, tracker: Tracker) -> Result<(), String> {
    let session = state.session.lock().map_err(|_| "vault lock poisoned".to_string())?;
    queries::upsert_tracker(&session.db()?.conn, &tracker)
}

#[tauri::command]
pub fn soft_delete_tracker(
    state: State<'_, AppState>,
    id: String,
    deleted_at_ms: i64,
    now_iso: String,
) -> Result<(), String> {
    let session = state.session.lock().map_err(|_| "vault lock poisoned".to_string())?;
    queries::soft_delete_tracker(&session.db()?.conn, &id, deleted_at_ms, &now_iso)
}

#[tauri::command]
pub fn restore_tracker(
    state: State<'_, AppState>,
    id: String,
    now_iso: String,
) -> Result<(), String> {
    let session = state.session.lock().map_err(|_| "vault lock poisoned".to_string())?;
    queries::restore_tracker(&session.db()?.conn, &id, &now_iso)
}

#[tauri::command]
pub fn list_items(
    state: State<'_, AppState>,
    tracker_id: String,
    include_archived: bool,
    include_deleted: bool,
) -> Result<Vec<Item>, String> {
    let session = state.session.lock().map_err(|_| "vault lock poisoned".to_string())?;
    queries::list_items(
        &session.db()?.conn,
        &tracker_id,
        include_archived,
        include_deleted,
    )
}

#[tauri::command]
pub fn list_all_active_items(state: State<'_, AppState>) -> Result<Vec<Item>, String> {
    let session = state.session.lock().map_err(|_| "vault lock poisoned".to_string())?;
    queries::list_all_active_items(&session.db()?.conn)
}

#[tauri::command]
pub fn create_item(
    state: State<'_, AppState>,
    item: Item,
    initial_event: ItemEvent,
) -> Result<Item, String> {
    let is_locked = *state.is_locked.lock().map_err(|_| "lock state poisoned".to_string())?;
    ensure_unlocked(is_locked)?;
    let mut session = state.session.lock().map_err(|_| "vault lock poisoned".to_string())?;
    queries::create_item(&mut session.db_mut()?.conn, item, initial_event)
}

#[tauri::command]
pub fn update_item(
    state: State<'_, AppState>,
    item: Item,
    event: Option<ItemEvent>,
) -> Result<(), String> {
    let mut session = state.session.lock().map_err(|_| "vault lock poisoned".to_string())?;
    queries::update_item(&mut session.db_mut()?.conn, &item, event.as_ref())
}

#[tauri::command]
pub fn bulk_update_items(
    state: State<'_, AppState>,
    items: Vec<Item>,
    events: Vec<ItemEvent>,
) -> Result<(), String> {
    let mut session = state.session.lock().map_err(|_| "vault lock poisoned".to_string())?;
    queries::bulk_update_items(&mut session.db_mut()?.conn, &items, &events)
}

#[tauri::command]
pub fn soft_delete_items(
    state: State<'_, AppState>,
    ids: Vec<String>,
    deleted_at_ms: i64,
    now_iso: String,
    actor_name: Option<String>,
) -> Result<(), String> {
    let mut session = state.session.lock().map_err(|_| "vault lock poisoned".to_string())?;
    queries::soft_delete_items(
        &mut session.db_mut()?.conn,
        &ids,
        deleted_at_ms,
        &now_iso,
        actor_name.as_deref(),
    )
}

#[tauri::command]
pub fn restore_items(
    state: State<'_, AppState>,
    ids: Vec<String>,
    now_iso: String,
    actor_name: Option<String>,
) -> Result<(), String> {
    let mut session = state.session.lock().map_err(|_| "vault lock poisoned".to_string())?;
    queries::restore_items(
        &mut session.db_mut()?.conn,
        &ids,
        &now_iso,
        actor_name.as_deref(),
    )
}

#[tauri::command]
pub fn list_subtasks(state: State<'_, AppState>, item_id: String) -> Result<Vec<Subtask>, String> {
    let session = state.session.lock().map_err(|_| "vault lock poisoned".to_string())?;
    queries::list_subtasks(&session.db()?.conn, &item_id)
}

#[tauri::command]
pub fn list_subtasks_for_tracker(
    state: State<'_, AppState>,
    tracker_id: String,
) -> Result<Vec<Subtask>, String> {
    let session = state.session.lock().map_err(|_| "vault lock poisoned".to_string())?;
    queries::list_subtasks_for_tracker(&session.db()?.conn, &tracker_id)
}

#[tauri::command]
pub fn upsert_subtask(state: State<'_, AppState>, subtask: Subtask) -> Result<(), String> {
    let session = state.session.lock().map_err(|_| "vault lock poisoned".to_string())?;
    queries::upsert_subtask(&session.db()?.conn, &subtask)
}

#[tauri::command]
pub fn soft_delete_subtask(
    state: State<'_, AppState>,
    id: String,
    deleted_at_ms: i64,
    now_iso: String,
) -> Result<(), String> {
    let session = state.session.lock().map_err(|_| "vault lock poisoned".to_string())?;
    queries::soft_delete_subtask(&session.db()?.conn, &id, deleted_at_ms, &now_iso)
}

#[tauri::command]
pub fn list_events(state: State<'_, AppState>, item_id: String) -> Result<Vec<ItemEvent>, String> {
    let session = state.session.lock().map_err(|_| "vault lock poisoned".to_string())?;
    queries::list_events(&session.db()?.conn, &item_id)
}

#[tauri::command]
pub fn list_events_for_tracker(
    state: State<'_, AppState>,
    tracker_id: String,
) -> Result<Vec<ItemEvent>, String> {
    let session = state.session.lock().map_err(|_| "vault lock poisoned".to_string())?;
    queries::list_events_for_tracker(&session.db()?.conn, &tracker_id)
}

#[tauri::command]
pub fn append_event(state: State<'_, AppState>, event: ItemEvent) -> Result<(), String> {
    let session = state.session.lock().map_err(|_| "vault lock poisoned".to_string())?;
    queries::append_event(&session.db()?.conn, &event)
}

#[tauri::command]
pub fn search_fts(
    state: State<'_, AppState>,
    query: String,
    tracker_id: Option<String>,
) -> Result<Vec<FtsSearchHit>, String> {
    let session = state.session.lock().map_err(|_| "vault lock poisoned".to_string())?;
    queries::search_fts(&session.db()?.conn, &query, tracker_id.as_deref())
}

#[tauri::command]
pub fn purge_trash_older_than(
    state: State<'_, AppState>,
    cutoff_epoch_ms: i64,
) -> Result<usize, String> {
    let mut session = state.session.lock().map_err(|_| "vault lock poisoned".to_string())?;
    queries::purge_trash_older_than(&mut session.db_mut()?.conn, cutoff_epoch_ms)
}

#[tauri::command]
pub fn export_folio_archive(
    state: State<'_, AppState>,
    dest_path: String,
    passphrase: Option<String>,
) -> Result<(), String> {
    let session = state.session.lock().map_err(|_| "vault lock poisoned".to_string())?;
    session.export_folio_archive(Path::new(&dest_path), passphrase.as_deref())
}

#[tauri::command]
pub fn import_folio_archive(
    app: AppHandle,
    state: State<'_, AppState>,
    src_path: String,
    passphrase: Option<String>,
) -> Result<(), String> {
    let mut session = state.session.lock().map_err(|_| "vault lock poisoned".to_string())?;
    session.import_folio_archive(Path::new(&src_path), passphrase.as_deref())?;
    sync_runtime_after_vault_change(&app, &state, &session);
    Ok(())
}

#[tauri::command]
pub fn export_patch_file(
    state: State<'_, AppState>,
    dest_path: String,
    since_epoch_ms: i64,
) -> Result<(), String> {
    let session = state.session.lock().map_err(|_| "vault lock poisoned".to_string())?;
    let exported_at = chrono::Local::now().to_rfc3339_opts(chrono::SecondsFormat::Secs, false);
    let patch = queries::export_patch(&session.db()?.conn, since_epoch_ms, &exported_at)?;
    let json = serde_json::to_string_pretty(&patch)
        .map_err(|e| format!("Failed to serialize patch file: {e}"))?;
    std::fs::write(&dest_path, json).map_err(|e| format!("Failed to write patch file: {e}"))
}

#[tauri::command]
pub fn import_patch_file(
    state: State<'_, AppState>,
    src_path: String,
) -> Result<PatchImportResult, String> {
    let raw = std::fs::read_to_string(&src_path)
        .map_err(|e| format!("Failed to read patch file: {e}"))?;
    let patch: queries::PatchFile = serde_json::from_str(&raw)
        .map_err(|e| format!("Invalid patch file JSON: {e}"))?;
    let mut session = state.session.lock().map_err(|_| "vault lock poisoned".to_string())?;
    queries::import_patch(&mut session.db_mut()?.conn, &patch)
}

#[tauri::command]
pub fn export_text_file(dest_path: String, content: String) -> Result<(), String> {
    std::fs::write(&dest_path, content).map_err(|e| format!("Failed to write file: {e}"))
}

#[tauri::command]
pub fn export_xlsx_file(
    dest_path: String,
    workbook: crate::excel::WorkbookSpec,
) -> Result<(), String> {
    if dest_path.trim().is_empty() {
        return Err("Export destination path cannot be empty.".to_string());
    }
    crate::excel::write_workbook_to_path(Path::new(&dest_path), &workbook)
}

#[tauri::command]
pub fn read_text_file(src_path: String) -> Result<String, String> {
    std::fs::read_to_string(&src_path).map_err(|e| format!("Failed to read file: {e}"))
}

#[tauri::command]
pub fn set_local_lock(
    state: State<'_, AppState>,
    passphrase: String,
    auto_lock_minutes: i64,
) -> Result<(), String> {
    if passphrase.trim().is_empty() {
        return Err("Passphrase cannot be empty".to_string());
    }
    let (salt_b64, verifier_b64) = crypto::hash_passphrase(&passphrase)?;
    let payload = serde_json::json!({
        "enabled": true,
        "salt_b64": salt_b64,
        "verifier_b64": verifier_b64,
        "auto_lock_minutes": auto_lock_minutes.max(1)
    });
    let session = state.session.lock().map_err(|_| "vault lock poisoned".to_string())?;
    queries::set_raw_setting(&session.db()?.conn, "local_lock", &payload)
}

#[tauri::command]
pub fn verify_local_lock(state: State<'_, AppState>, passphrase: String) -> Result<bool, String> {
    let session = state.session.lock().map_err(|_| "vault lock poisoned".to_string())?;
    let raw = queries::get_raw_setting(&session.db()?.conn, "local_lock")?;
    let Some(obj) = raw.as_ref().and_then(|v| v.as_object()) else {
        return Ok(false);
    };
    let enabled = obj.get("enabled").and_then(|v| v.as_bool()).unwrap_or(false);
    if !enabled {
        return Ok(true);
    }
    let salt = obj.get("salt_b64").and_then(|v| v.as_str()).unwrap_or("");
    let verifier = obj.get("verifier_b64").and_then(|v| v.as_str()).unwrap_or("");
    let ok = crypto::verify_passphrase(&passphrase, salt, verifier);
    if ok {
        let mut locked = state.is_locked.lock().map_err(|_| "lock state poisoned".to_string())?;
        *locked = false;
    }
    Ok(ok)
}

#[tauri::command]
pub fn lock_app(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    let enabled = {
        let session = state.session.lock().map_err(|_| "vault lock poisoned".to_string())?;
        let raw = queries::get_raw_setting(&session.db()?.conn, "local_lock")?;
        raw.as_ref()
            .and_then(|v| v.get("enabled"))
            .and_then(|v| v.as_bool())
            .unwrap_or(false)
    };
    if enabled {
        let mut locked = state.is_locked.lock().map_err(|_| "lock state poisoned".to_string())?;
        *locked = true;
        hide_capture_if_open(&app);
    }
    Ok(())
}

#[tauri::command]
pub fn clear_local_lock(state: State<'_, AppState>) -> Result<(), String> {
    let payload = serde_json::json!({
        "enabled": false,
        "auto_lock_minutes": 15
    });
    let session = state.session.lock().map_err(|_| "vault lock poisoned".to_string())?;
    queries::set_raw_setting(&session.db()?.conn, "local_lock", &payload)?;
    let mut locked = state.is_locked.lock().map_err(|_| "lock state poisoned".to_string())?;
    *locked = false;
    Ok(())
}

#[tauri::command]
pub fn get_lock_state(state: State<'_, AppState>) -> Result<LockState, String> {
    let session = state.session.lock().map_err(|_| "vault lock poisoned".to_string())?;
    let raw = queries::get_raw_setting(&session.db()?.conn, "local_lock")?;
    let enabled = raw
        .as_ref()
        .and_then(|v| v.get("enabled"))
        .and_then(|v| v.as_bool())
        .unwrap_or(false);
    let auto_lock_minutes = raw
        .as_ref()
        .and_then(|v| v.get("auto_lock_minutes"))
        .and_then(|v| v.as_i64())
        .unwrap_or(15);
    Ok(LockState {
        enabled,
        auto_lock_minutes,
    })
}

#[tauri::command]
pub fn get_storage_diagnostics(state: State<'_, AppState>) -> Result<StorageDiagnostics, String> {
    let session = state.session.lock().map_err(|_| "vault lock poisoned".to_string())?;
    session.storage_diagnostics()
}

#[tauri::command]
pub fn set_global_hotkey(
    app: AppHandle,
    state: State<'_, AppState>,
    hotkey: String,
) -> Result<(), String> {
    let trimmed = hotkey.trim().to_string();
    crate::hotkey::register_or_rebind_hotkey(&app, &trimmed)?;
    let session = state.session.lock().map_err(|_| "vault lock poisoned".to_string())?;
    queries::set_setting(&session.db()?.conn, "global_hotkey", &Value::String(trimmed.clone()))?;
    let _ = app.emit("folio://hotkey-changed", trimmed);
    Ok(())
}

#[tauri::command]
pub fn notify_items_changed(app: AppHandle) -> Result<(), String> {
    app.emit("folio://items-changed", ())
        .map_err(|e| format!("Failed to emit items-changed event: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_ensure_unlocked_blocks_when_locked() {
        assert!(ensure_unlocked(true).is_err());
        assert!(ensure_unlocked(false).is_ok());
    }

    #[test]
    fn test_export_xlsx_file_rejects_blank_dest_path() {
        let err = export_xlsx_file(
            "   ".to_string(),
            crate::excel::WorkbookSpec { sheets: vec![] },
        );
        assert!(err.is_err());
    }
}
