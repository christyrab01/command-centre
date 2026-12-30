use serde::Serialize;

const SERVICES: [(&str, &str); 5] = [
    ("Windows Audio", "Audiosrv"),
    ("Microsoft Defender Antivirus", "WinDefend"),
    ("Windows Defender Firewall", "MpsSvc"),
    ("Windows Update", "wuauserv"),
    ("Network Location Awareness", "NlaSvc"),
];

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ServiceDiagnostic {
    name: &'static str,
    service_name: &'static str,
    state: &'static str,
    detail: Option<String>,
}

fn diagnostic(
    name: &'static str,
    service_name: &'static str,
    result: Result<&'static str, String>,
) -> ServiceDiagnostic {
    match result {
        Ok(state) => ServiceDiagnostic {
            name,
            service_name,
            state,
            detail: None,
        },
        Err(detail) => ServiceDiagnostic {
            name,
            service_name,
            state: "Unavailable",
            detail: Some(detail),
        },
    }
}

fn state_name(state: u32) -> &'static str {
    match state {
        1 => "Stopped",
        2 => "Start pending",
        3 => "Stop pending",
        4 => "Running",
        5 => "Continue pending",
        6 => "Pause pending",
        7 => "Paused",
        _ => "Unknown",
    }
}

#[cfg(windows)]
fn read_services() -> Vec<ServiceDiagnostic> {
    use std::{mem::size_of, os::windows::ffi::OsStrExt, slice};
    use windows::{
        core::PCWSTR,
        Win32::System::Services::{
            CloseServiceHandle, OpenSCManagerW, OpenServiceW, SC_HANDLE, SC_MANAGER_CONNECT,
            SERVICE_QUERY_STATUS,
        },
    };

    struct Handle(SC_HANDLE);
    impl Drop for Handle {
        fn drop(&mut self) {
            unsafe {
                let _ = CloseServiceHandle(self.0);
            }
        }
    }

    fn current_state(service: SC_HANDLE, name: &str) -> Result<&'static str, String> {
        use windows::Win32::System::Services::{
            QueryServiceStatusEx, SC_STATUS_PROCESS_INFO, SERVICE_STATUS_PROCESS,
        };
        let mut status = std::mem::MaybeUninit::<SERVICE_STATUS_PROCESS>::zeroed();
        let bytes = unsafe {
            slice::from_raw_parts_mut(
                status.as_mut_ptr().cast::<u8>(),
                size_of::<SERVICE_STATUS_PROCESS>(),
            )
        };
        let mut needed = 0;
        unsafe {
            QueryServiceStatusEx(service, SC_STATUS_PROCESS_INFO, Some(bytes), &mut needed)
                .map_err(|error| format!("Could not read {name}: {}", error.message()))?;
        }
        let status = unsafe { status.assume_init() };
        Ok(state_name(status.dwCurrentState.0))
    }

    let manager = unsafe { OpenSCManagerW(None, None, SC_MANAGER_CONNECT) }
        .map(Handle)
        .map_err(|error| error.message().to_string());
    SERVICES
        .iter()
        .map(|(name, service_name)| {
            let result = manager
                .as_ref()
                .map_err(|error| error.clone())
                .and_then(|manager| {
                    let wide: Vec<u16> = std::ffi::OsStr::new(service_name)
                        .encode_wide()
                        .chain(Some(0))
                        .collect();
                    let service = unsafe {
                        OpenServiceW(manager.0, PCWSTR(wide.as_ptr()), SERVICE_QUERY_STATUS)
                    }
                    .map(Handle)
                    .map_err(|error| {
                        format!("Could not open {service_name}: {}", error.message())
                    })?;
                    current_state(service.0, service_name)
                });
            diagnostic(name, service_name, result)
        })
        .collect()
}

#[cfg(not(windows))]
fn read_services() -> Vec<ServiceDiagnostic> {
    SERVICES
        .iter()
        .map(|(name, service_name)| {
            diagnostic(
                *name,
                *service_name,
                Err("Windows service status is available only on Windows.".into()),
            )
        })
        .collect()
}

#[tauri::command]
pub fn system_services() -> Vec<ServiceDiagnostic> {
    read_services()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn service_states_are_reported_without_treating_stopped_as_failure() {
        assert_eq!(state_name(1), "Stopped");
        assert_eq!(state_name(4), "Running");
        assert_eq!(state_name(7), "Paused");
        assert_eq!(state_name(99), "Unknown");
    }

    #[test]
    fn unavailable_service_status_keeps_its_reason() {
        let result = diagnostic("Windows Audio", "Audiosrv", Err("Access is denied.".into()));
        assert_eq!(result.state, "Unavailable");
        assert_eq!(result.detail.as_deref(), Some("Access is denied."));
    }

    #[test]
    fn reads_status_for_each_requested_windows_service() {
        let services = read_services();
        assert_eq!(
            services
                .iter()
                .map(|service| service.service_name)
                .collect::<Vec<_>>(),
            SERVICES.map(|(_, service_name)| service_name),
        );
        assert!(services
            .iter()
            .all(|service| { service.state != "Unavailable" || service.detail.is_some() }));
    }
}
