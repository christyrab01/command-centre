//! Command Centre, native side.
//!
//! Each folder is one capability with a small command surface. The interface
//! never touches Windows directly: it calls these commands through
//! `src/core/bridge` and listens for the `metrics` and `processes` events.

mod apps;
mod audio;
mod games;
mod power;
mod shell;
mod store;
mod services;
pub mod system;
mod updates;
mod window;

use tauri::Manager;

/// Passed by the Windows start-up entry so we can tell a sign-in launch
/// from the person opening the app themselves.
pub const AT_LOGIN: &str = "--at-login";

pub fn run() {
    tauri::Builder::default()
        // Must be first: a second launch only brings the first window forward.
        .plugin(tauri_plugin_single_instance::init(|app, _, _| window::reveal(app)))
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            Some(vec![AT_LOGIN]),
        ))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(
            tauri_plugin_window_state::Builder::default()
                .with_state_flags(window::KEPT)
                .build(),
        )
        .manage(system::Sampler::default())
        .manage(system::Records::default())
        .manage(apps::Catalogue::default())
        .manage(window::Behaviour::default())
        .manage(updates::Found::default())
        .setup(|app| {
            window::set_up(app)?;
            system::start(app.handle().clone());
            Ok(())
        })
        .on_window_event(window::on_event)
        .invoke_handler(tauri::generate_handler![
            audio::import_audio,
            audio::audio_path,
            audio::remove_audio,
            store::load_document,
            store::save_document,
            store::export_backup,
            store::import_backup,
            store::open_data_folder,
            system::set_sampling,
            system::set_monitor,
            system::history,
            system::warnings_log,
            system::system_info,
            services::system_services,
            system::processes::end_process,
            apps::list_apps,
            apps::icon,
            apps::launch,
            games::list_games,
            games::game_cover,
            power::power,
            updates::updates_ready,
            updates::check_update,
            updates::install_update,
            window::ready,
            window::set_glass,
            window::set_close_to_tray,
            window::quit,
        ])
        .build(tauri::generate_context!())
        .expect("Command Centre could not start")
        .run(|app, event| {
            if let tauri::RunEvent::Exit = event {
                app.state::<system::Sampler>().stop();
                app.state::<system::Records>().save(app);
            }
        });
}
