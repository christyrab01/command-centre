// Release builds are windowed apps: no console window behind the dashboard.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    command_centre_lib::run()
}
