use crate::commands::AppState;
use std::sync::{Mutex, OnceLock};
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, Position};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut};

pub const DEFAULT_HOTKEY: &str = "Alt+Shift+Space";

static REGISTERED_SHORTCUT: OnceLock<Mutex<Option<Shortcut>>> = OnceLock::new();

fn registered_slot() -> &'static Mutex<Option<Shortcut>> {
    REGISTERED_SHORTCUT.get_or_init(|| Mutex::new(None))
}

/// Pure lock-gate decision: Quick Capture is strictly blocked while locked.
pub fn should_allow_capture_window(is_locked: bool) -> bool {
    !is_locked
}

/// Register or live-rebind the global Quick-Capture hotkey.
/// Preserves the previously bound shortcut if the new shortcut conflicts with the OS.
pub fn register_or_rebind_hotkey(app: &AppHandle, shortcut_str: &str) -> Result<(), String> {
    let trimmed = shortcut_str.trim();
    if trimmed.is_empty() {
        return Err("Hotkey cannot be empty".to_string());
    }

    let next_shortcut: Shortcut = trimmed
        .parse()
        .map_err(|e| format!("Invalid hotkey '{trimmed}': {e}"))?;

    let mut slot = registered_slot()
        .lock()
        .map_err(|_| "hotkey state poisoned".to_string())?;

    if slot.as_ref() == Some(&next_shortcut) {
        return Ok(());
    }

    let gs = app.global_shortcut();
    let previous = slot.take();
    if let Some(prev) = previous {
        let _ = gs.unregister(prev);
    }

    match gs.register(next_shortcut) {
        Ok(()) => {
            *slot = Some(next_shortcut);
            Ok(())
        }
        Err(err) => {
            if let Some(prev) = previous {
                if gs.register(prev).is_ok() {
                    *slot = Some(prev);
                }
            }
            Err(format!(
                "Could not register global hotkey '{trimmed}': {err}"
            ))
        }
    }
}

/// Handle a pressed global hotkey event with strict Local Lock enforcement.
pub fn handle_hotkey_trigger(app: &AppHandle) {
    let is_locked = app
        .state::<AppState>()
        .is_locked
        .lock()
        .map(|g| *g)
        .unwrap_or(true);

    if !should_allow_capture_window(is_locked) {
        if let Some(main_win) = app.get_webview_window("main") {
            let _ = main_win.show();
            let _ = main_win.unminimize();
            let _ = main_win.set_focus();
        }
        let _ = app.emit("folio://prompt-unlock", ());
        return;
    }

    let Some(capture_win) = app.get_webview_window("capture") else {
        eprintln!("[folio] Warning: capture window not found");
        return;
    };

    if capture_win.is_visible().unwrap_or(false) {
        let _ = capture_win.hide();
        return;
    }

    position_capture_window(&capture_win);
    let _ = capture_win.show();
    let _ = capture_win.set_focus();
}

fn position_capture_window(capture_win: &tauri::WebviewWindow) {
    if let (Ok(Some(monitor)), Ok(win_size)) = (
        capture_win
            .current_monitor()
            .or_else(|_| capture_win.primary_monitor()),
        capture_win.outer_size(),
    ) {
        let mon_pos = monitor.position();
        let mon_size = monitor.size();
        let x = mon_pos.x + (mon_size.width as i32 - win_size.width as i32) / 2;
        let y = mon_pos.y + (mon_size.height as i32) / 5;
        let _ = capture_win.set_position(Position::Physical(PhysicalPosition::new(x, y)));
        return;
    }
    let _ = capture_win.center();
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_hotkey_blocked_when_local_lock_enabled_and_locked() {
        assert!(!should_allow_capture_window(true));
        assert!(should_allow_capture_window(false));
    }
}
