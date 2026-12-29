//! Running programs, grouped by name the way people think of them: one row
//! for a browser, not forty.

use serde::Serialize;
use std::collections::HashMap;
use sysinfo::{Pid, ProcessRefreshKind, ProcessesToUpdate, System};

/// Ending any of these would crash Windows or sign the person out.
const PROTECTED: [&str; 16] = [
    "system", "idle", "system idle process", "registry", "secure system", "memory compression", "smss.exe",
    "csrss.exe", "wininit.exe", "winlogon.exe", "services.exe", "lsass.exe", "lsaiso.exe", "svchost.exe",
    "dwm.exe", "fontdrvhost.exe",
];

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ProcessGroup {
    pub name: String,
    pub pids: Vec<u32>,
    pub cpu: f32,
    pub memory: u64,
    pub protected: bool,
}

pub struct ProcessTable {
    system: System,
    threads: f32,
}


pub fn protected(name: &str) -> bool {
    PROTECTED.contains(&name.to_lowercase().as_str())
}

impl ProcessTable {
    pub fn new() -> Option<Self> {
        let threads = std::thread::available_parallelism().map_or(1, |n| n.get()) as f32;
        Some(Self { system: System::new().ok()?, threads })
    }

    /// The busiest programs, by processor and by memory.
    pub fn read(&mut self) -> Vec<ProcessGroup> {
        self.system.refresh_processes_specifics(
            ProcessesToUpdate::All,
            true,
            ProcessRefreshKind::nothing().with_cpu().with_memory(),
        );
        let me = std::process::id();
        let mut groups: HashMap<String, ProcessGroup> = HashMap::new();
        for (pid, p) in self.system.processes() {
            let pid = pid.as_u32();
            let name = p.name().to_string_lossy().into_owned();
            if pid == 0 || name.is_empty() {
                continue;
            }
            let g = groups.entry(name.to_lowercase()).or_insert_with(|| ProcessGroup {
                protected: protected(&name),
                name,
                pids: vec![],
                cpu: 0.0,
                memory: 0,
            });
            g.protected |= pid == me;
            g.pids.push(pid);
            g.cpu += p.cpu_usage() / self.threads;
            g.memory += p.memory();
        }
        let mut all: Vec<_> = groups.into_values().collect();
        all.sort_by_key(|g| std::cmp::Reverse(g.memory));
        let mut top: Vec<_> = all.iter().take(30).cloned().collect();
        all.sort_by(|a, b| b.cpu.total_cmp(&a.cpu));
        for g in all.into_iter().take(30) {
            if !top.iter().any(|t| t.name == g.name) {
                top.push(g);
            }
        }
        top
    }
}

/// Ends a program. The name is checked again because Windows reuses numbers.
#[tauri::command]
pub async fn end_process(name: String, pids: Vec<u32>) -> Result<usize, String> {
    if protected(&name) || pids.contains(&std::process::id()) {
        return Err(format!("{name} is part of Windows and can't be ended from here."));
    }
    let pids: Vec<Pid> = pids.into_iter().map(Pid::from_u32).collect();
    let mut system = System::new().map_err(|e| e.to_string())?;
    system.refresh_processes_specifics(ProcessesToUpdate::Some(&pids), true, ProcessRefreshKind::nothing());
    let ended = pids
        .iter()
        .filter_map(|pid| system.process(*pid))
        .filter(|p| p.name().to_string_lossy().eq_ignore_ascii_case(&name))
        .filter(|p| p.kill())
        .count();
    if ended == 0 {
        return Err(format!("{name} couldn't be ended. It may need administrator rights, or it has already closed."));
    }
    Ok(ended)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn groups_programs_and_guards_windows() {
        let mut table = ProcessTable::new().unwrap();
        let rows = table.read();
        assert!(!rows.is_empty());
        println!("{:?}", &rows[..rows.len().min(4)]);
        assert!(rows.iter().all(|g| !g.pids.is_empty()));
        assert!(protected("CSRSS.EXE") && protected("svchost.exe") && !protected("chrome.exe"));
    }
}
