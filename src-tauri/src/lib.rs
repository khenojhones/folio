pub mod commands;
pub mod crypto;
pub mod db;
pub mod vault;

use commands::AppState;
use std::sync::Mutex;
use vault::{resolve_default_vault_path, VaultSession};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let vault_path = resolve_default_vault_path(false);
    let session = VaultSession::open_at(vault_path, false)
        .expect("Failed to initialize Folio vault");
    let initially_locked = session
        .db()
        .ok()
        .and_then(|db| db::queries::get_raw_setting(&db.conn, "local_lock").ok().flatten())
        .and_then(|v| v.get("enabled").and_then(|b| b.as_bool()))
        .unwrap_or(false);

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(
            tauri_plugin_window_state::Builder::default()
                .with_denylist(&["capture"])
                .build(),
        )
        .manage(AppState {
            session: Mutex::new(session),
            is_locked: Mutex::new(initially_locked),
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_vault_info,
            commands::open_vault_folder,
            commands::change_vault_folder,
            commands::check_vault_exists,
            commands::get_all_settings,
            commands::set_setting,
            commands::list_trackers,
            commands::upsert_tracker,
            commands::soft_delete_tracker,
            commands::restore_tracker,
            commands::list_items,
            commands::list_all_active_items,
            commands::create_item,
            commands::update_item,
            commands::bulk_update_items,
            commands::soft_delete_items,
            commands::restore_items,
            commands::list_subtasks,
            commands::upsert_subtask,
            commands::soft_delete_subtask,
            commands::list_events,
            commands::append_event,
            commands::search_fts,
            commands::purge_trash_older_than,
            commands::export_folio_archive,
            commands::import_folio_archive,
            commands::export_patch_file,
            commands::import_patch_file,
            commands::export_text_file,
            commands::read_text_file,
            commands::set_local_lock,
            commands::verify_local_lock,
            commands::clear_local_lock,
            commands::get_lock_state,
            commands::get_storage_diagnostics,
            commands::set_global_hotkey,
            commands::notify_items_changed,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Folio");
}
