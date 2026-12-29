//! Quick actions. The interface asks for confirmation before anything that
//! would close the person's work.

use crate::shell::open;

#[tauri::command]
pub async fn power(action: String) -> Result<(), String> {
    match action.as_str() {
        "lock" => lock(),
        "sleep" => sleep(),
        "sign-out" => shutdown(&["/l"]),
        "restart" => shutdown(&["/r", "/t", "0"]),
        "shut-down" => shutdown(&["/s", "/t", "0"]),
        "task-manager" => open("taskmgr.exe", None),
        "settings" => open("ms-settings:", None),
        "screenshot" => open("ms-screenclip:", None),
        "files" => open("explorer.exe", None),
        other => Err(format!("Unknown action {other}")),
    }
}

#[cfg(windows)]
fn lock() -> Result<(), String> {
    unsafe { windows::Win32::System::Shutdown::LockWorkStation() }.map_err(|e| e.message())
}

#[cfg(windows)]
fn sleep() -> Result<(), String> {
    let slept = unsafe { windows::Win32::System::Power::SetSuspendState(false, false, false) };
    if slept { Ok(()) } else { Err("Windows wouldn't go to sleep. Another program may be keeping it awake.".into()) }
}

#[cfg(windows)]
fn shutdown(args: &[&str]) -> Result<(), String> {
    use std::os::windows::process::CommandExt;
    const NO_WINDOW: u32 = 0x0800_0000;
    std::process::Command::new("shutdown.exe")
        .args(args)
        .creation_flags(NO_WINDOW)
        .spawn()
        .map(|_| ())
        .map_err(|e| e.to_string())
}

#[cfg(not(windows))]
fn lock() -> Result<(), String> { Err("Available on Windows only.".into()) }
#[cfg(not(windows))]
fn sleep() -> Result<(), String> { Err("Available on Windows only.".into()) }
#[cfg(not(windows))]
fn shutdown(_: &[&str]) -> Result<(), String> { Err("Available on Windows only.".into()) }
