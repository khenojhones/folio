pub mod commands;
pub mod crypto;
pub mod db;
pub mod excel;
pub mod hotkey;
pub mod vault;

use commands::AppState;
use std::sync::Mutex;
use tauri::{Manager, PhysicalPosition, PhysicalSize, WindowEvent};
use tauri_plugin_global_shortcut::ShortcutState;
use tauri_plugin_window_state::StateFlags;
use vault::{resolve_startup_vault_path, VaultSession};

fn compute_centered_rect(
    work_pos: (i32, i32),
    work_size: (u32, u32),
    win_size: (u32, u32),
) -> ((i32, i32), (u32, u32)) {
    let clamped_w = win_size.0.min(work_size.0);
    let clamped_h = win_size.1.min(work_size.1);
    let x = work_pos.0 + (work_size.0.saturating_sub(clamped_w) / 2) as i32;
    let y = work_pos.1 + (work_size.1.saturating_sub(clamped_h) / 2) as i32;
    ((x, y), (clamped_w, clamped_h))
}

fn center_and_show_main_window(app: &tauri::AppHandle) {
    let Some(win) = app.get_webview_window("main") else {
        return;
    };
    if !win.is_maximized().unwrap_or(false) {
        let monitor = win
            .current_monitor()
            .ok()
            .flatten()
            .or_else(|| win.primary_monitor().ok().flatten());
        if let Some(m) = monitor {
            let area = m.work_area();
            let cur_size = win.outer_size().or_else(|_| win.inner_size());
            if let Ok(size) = cur_size {
                let ((cx, cy), (cw, ch)) = compute_centered_rect(
                    (area.position.x, area.position.y),
                    (area.size.width, area.size.height),
                    (size.width, size.height),
                );
                if cw != size.width || ch != size.height {
                    let _ = win.set_size(PhysicalSize::new(cw, ch));
                }
                let _ = win.set_position(PhysicalPosition::new(cx, cy));
            } else {
                let _ = win.center();
            }
        } else {
            let _ = win.center();
        }
    }
    let _ = win.show();
    let _ = win.set_focus();
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let (vault_path, is_portable) = resolve_startup_vault_path();
    let session = VaultSession::open_at(vault_path, is_portable)
        .expect("Failed to initialize Folio vault");
    let initially_locked = session
        .db()
        .ok()
        .and_then(|db| db::queries::get_raw_setting(&db.conn, "local_lock").ok().flatten())
        .and_then(|v| v.get("enabled").and_then(|b| b.as_bool()))
        .unwrap_or(false);
    let initial_hotkey = session
        .db()
        .ok()
        .and_then(|db| db::queries::get_raw_setting(&db.conn, "global_hotkey").ok().flatten())
        .and_then(|v| v.as_str().map(str::to_string))
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| hotkey::DEFAULT_HOTKEY.to_string());

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, _shortcut, event| {
                    if event.state() == ShortcutState::Pressed {
                        hotkey::handle_hotkey_trigger(app);
                    }
                })
                .build(),
        )
        .plugin(
            tauri_plugin_window_state::Builder::default()
                .with_denylist(&["capture"])
                .with_state_flags(
                    StateFlags::SIZE | StateFlags::MAXIMIZED | StateFlags::FULLSCREEN,
                )
                .build(),
        )
        .on_window_event(|window, event| match (window.label(), event) {
            ("main", WindowEvent::CloseRequested { .. } | WindowEvent::Destroyed) => {
                if let Some(cap) = window.app_handle().get_webview_window("capture") {
                    let _ = cap.destroy();
                }
            }
            ("capture", WindowEvent::CloseRequested { api, .. }) => {
                if window.app_handle().get_webview_window("main").is_some() {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
            _ => {}
        })
        .setup(move |app| {
            center_and_show_main_window(app.handle());
            if let Err(err) = hotkey::register_or_rebind_hotkey(app.handle(), &initial_hotkey) {
                eprintln!("[folio] Warning: {err}");
            }
            Ok(())
        })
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
            commands::list_subtasks_for_tracker,
            commands::upsert_subtask,
            commands::soft_delete_subtask,
            commands::list_events,
            commands::list_events_for_tracker,
            commands::append_event,
            commands::search_fts,
            commands::purge_trash_older_than,
            commands::export_folio_archive,
            commands::import_folio_archive,
            commands::export_patch_file,
            commands::import_patch_file,
            commands::export_text_file,
            commands::export_xlsx_file,
            commands::read_text_file,
            commands::set_local_lock,
            commands::verify_local_lock,
            commands::lock_app,
            commands::clear_local_lock,
            commands::get_lock_state,
            commands::get_storage_diagnostics,
            commands::set_global_hotkey,
            commands::notify_items_changed,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Folio");
}

#[cfg(test)]
mod tests {
    use super::compute_centered_rect;

    #[test]
    fn test_compute_centered_rect_normal_monitor() {
        let (pos, size) = compute_centered_rect((0, 0), (1920, 1040), (1280, 820));
        assert_eq!(size, (1280, 820));
        assert_eq!(pos, (320, 110));
    }

    #[test]
    fn test_compute_centered_rect_secondary_monitor_offset() {
        let (pos, size) = compute_centered_rect((-1920, 40), (1920, 1000), (1280, 800));
        assert_eq!(size, (1280, 800));
        assert_eq!(pos, (-1600, 140));
    }

    #[test]
    fn test_compute_centered_rect_clamps_oversized_window() {
        let (pos, size) = compute_centered_rect((0, 0), (1024, 720), (1280, 820));
        assert_eq!(size, (1024, 720));
        assert_eq!(pos, (0, 0));
    }
}
