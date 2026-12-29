//! One place that hands a target to Windows to open.

#[cfg(windows)]
pub fn open(target: &str, args: Option<&str>) -> Result<(), String> {
    use windows::{
        core::{w, HSTRING, PCWSTR},
        Win32::UI::{Shell::ShellExecuteW, WindowsAndMessaging::SW_SHOWNORMAL},
    };
    let _com = Com::new();
    let (file, args) = (HSTRING::from(target), args.map(HSTRING::from));
    let params = args.as_ref().map_or(PCWSTR::null(), |a| PCWSTR(a.as_ptr()));
    let code = unsafe { ShellExecuteW(None, w!("open"), &file, params, PCWSTR::null(), SW_SHOWNORMAL) };
    match code.0 as isize {
        33.. => Ok(()),
        2 | 3 => Err("Windows couldn't find it. It may have been moved or uninstalled.".into()),
        5 => Err("Windows refused to open it.".into()),
        31 => Err("No program is set to open this.".into()),
        n => Err(format!("Windows couldn't open it (code {n}).")),
    }
}

#[cfg(not(windows))]
pub fn open(target: &str, _args: Option<&str>) -> Result<(), String> {
    std::process::Command::new("xdg-open").arg(target).spawn().map(|_| ()).map_err(|e| e.to_string())
}

/// Shell calls need COM on the calling thread; this ends it when dropped.
#[cfg(windows)]
pub struct Com(bool);

#[cfg(windows)]
impl Com {
    pub fn new() -> Self {
        use windows::Win32::System::Com::{CoInitializeEx, COINIT_APARTMENTTHREADED};
        Com(unsafe { CoInitializeEx(None, COINIT_APARTMENTTHREADED) }.is_ok())
    }
}

#[cfg(windows)]
impl Drop for Com {
    fn drop(&mut self) {
        if self.0 {
            unsafe { windows::Win32::System::Com::CoUninitialize() }
        }
    }
}
