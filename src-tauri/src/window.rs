//! The window, the tray icon and how the app starts.

use crate::{store, AT_LOGIN};
use serde_json::Value;
use std::{sync::atomic::{AtomicBool, Ordering::Relaxed}, time::Duration};
use tauri::{
    menu::{Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    App, AppHandle, Manager, Runtime, WebviewWindow, Window, WindowEvent,
};
use tauri_plugin_window_state::{AppHandleExt, StateFlags};

/// What is remembered about the window between starts.
pub const KEPT: StateFlags = StateFlags::SIZE.union(StateFlags::POSITION);

pub fn remember<R: Runtime>(app: &AppHandle<R>) {
    let _ = app.save_window_state(KEPT);
}

#[derive(Default)]
pub struct Behaviour {
    close_to_tray: AtomicBool,
    start_hidden: AtomicBool,
    shown: AtomicBool,
}

pub fn main_window<R: Runtime>(app: &AppHandle<R>) -> Option<WebviewWindow<R>> {
    app.get_webview_window("main")
}

pub fn reveal<R: Runtime>(app: &AppHandle<R>) {
    if let Some(w) = main_window(app) {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
    }
}

fn setting<'a>(config: &'a Option<Value>, path: &str) -> Option<&'a Value> {
    config.as_ref()?.pointer(path)
}

pub fn set_up(app: &mut App) -> tauri::Result<()> {
    let handle = app.handle().clone();
    let config = store::peek(&handle, "config");
    let at_login = std::env::args().any(|a| a == AT_LOGIN);

    // Starting with Windows is the point of this app, so the first run turns
    // it on. After that only the switch in Settings changes it.
    #[cfg(not(debug_assertions))]
    if config.is_none() || (setting(&config, "/startup/atLogin").and_then(Value::as_str) == Some("on") && start_entry_gone(&handle)) {
        use tauri_plugin_autostart::ManagerExt;
        let _ = handle.autolaunch().enable();
    }

    let state = app.state::<Behaviour>();
    state.close_to_tray.store(
        setting(&config, "/window/closeToTray").and_then(Value::as_bool).unwrap_or(false),
        Relaxed,
    );
    let mode = setting(&config, "/startup/openAs").and_then(Value::as_str).unwrap_or("maximised");
    if let Some(w) = main_window(&handle) {
        match mode {
            "fullscreen" => { let _ = w.set_fullscreen(true); }
            "maximised" => { let _ = w.maximize(); }
            "tray" => state.start_hidden.store(at_login, Relaxed),
            _ => {}
        }
        let glass = setting(&config, "/appearance/glass").and_then(Value::as_str).unwrap_or("mica");
        apply_glass(&w, glass);
    }

    build_tray(app)?;

    // The interface says when it has drawn its first frame. If it never does,
    // show the window anyway so the person is not left with nothing.
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_secs(5));
        first_show(&handle);
    });
    Ok(())
}

/// Upgrading by hand uninstalls the old version first, and that removes the
/// start-up entry. An entry that is there but switched off in Task Manager is
/// the person's own choice and is left alone.
#[cfg(not(debug_assertions))]
fn start_entry_gone(app: &AppHandle) -> bool {
    #[cfg(windows)]
    {
        no_run_entry(&app.package_info().name)
    }
    #[cfg(not(windows))]
    {
        use tauri_plugin_autostart::ManagerExt;
        app.autolaunch().is_enabled().is_ok_and(|on| !on)
    }
}

#[cfg(all(windows, any(test, not(debug_assertions))))]
fn no_run_entry(name: &str) -> bool {
    use winreg::{enums::HKEY_CURRENT_USER, RegKey};
    RegKey::predef(HKEY_CURRENT_USER)
        .open_subkey(r"Software\Microsoft\Windows\CurrentVersion\Run")
        .is_ok_and(|run| run.get_raw_value(name).is_err_and(|e| e.kind() == std::io::ErrorKind::NotFound))
}

fn first_show(app: &AppHandle) {
    let state = app.state::<Behaviour>();
    if !state.shown.swap(true, Relaxed) && !state.start_hidden.load(Relaxed) {
        if let Some(w) = main_window(app) {
            let _ = w.show();
            let _ = w.set_focus();
        }
    }
}

fn build_tray(app: &App) -> tauri::Result<()> {
    let show = MenuItem::with_id(app, "show", "Show Command Centre", true, None::<&str>)?;
    let full = MenuItem::with_id(app, "full", "Toggle full screen", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&show, &full, &PredefinedMenuItem::separator(app)?, &quit])?;
    let mut tray = TrayIconBuilder::with_id("main")
        .tooltip("Command Centre")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "show" => reveal(app),
            "full" => {
                reveal(app);
                if let Some(w) = main_window(app) {
                    let _ = w.set_fullscreen(!w.is_fullscreen().unwrap_or(false));
                }
            }
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event {
                reveal(tray.app_handle());
            }
        });
    if let Some(icon) = app.default_window_icon() {
        tray = tray.icon(icon.clone());
    }
    tray.build(app)?;
    Ok(())
}

pub fn on_event(window: &Window, event: &WindowEvent) {
    if let WindowEvent::CloseRequested { api, .. } = event {
        if window.state::<Behaviour>().close_to_tray.load(Relaxed) {
            api.prevent_close();
            let _ = window.hide();
        }
    }
}

/// The glass is Windows' own material, drawn once by the desktop compositor,
/// not a live blur inside the page. That keeps the GPU idle.
fn apply_glass(window: &WebviewWindow, mode: &str) -> bool {
    #[cfg(windows)]
    {
        use tauri::window::{Effect, EffectsBuilder};
        let effect = match mode {
            "mica" => Effect::MicaDark,
            "acrylic" => Effect::Acrylic,
            _ => return window.set_effects(None).is_ok(),
        };
        window.set_effects(EffectsBuilder::new().effect(effect).build()).is_ok()
    }
    #[cfg(not(windows))]
    {
        let _ = (window, mode);
        false
    }
}

#[tauri::command]
pub fn ready(app: AppHandle) {
    first_show(&app);
}

#[tauri::command]
pub fn set_glass(window: WebviewWindow, mode: String) -> bool {
    apply_glass(&window, &mode)
}

#[tauri::command]
pub fn set_close_to_tray(app: AppHandle, on: bool) {
    app.state::<Behaviour>().close_to_tray.store(on, Relaxed);
}

#[tauri::command]
pub fn quit(app: AppHandle) {
    app.exit(0);
}

#[cfg(all(test, windows))]
mod tests {
    #[test]
    fn notices_a_missing_start_up_entry() {
        use winreg::{enums::HKEY_CURRENT_USER, RegKey};
        let name = format!("Command Centre test {}", std::process::id());
        let (run, _) = RegKey::predef(HKEY_CURRENT_USER).create_subkey(r"Software\Microsoft\Windows\CurrentVersion\Run").unwrap();
        assert!(super::no_run_entry(&name));
        run.set_value(&name, &"nothing.exe").unwrap();
        let there = !super::no_run_entry(&name);
        run.delete_value(&name).unwrap();
        assert!(there);
    }
}
