//! Live system readings.
//!
//! One thread takes every reading and passes it to three places: the window,
//! the history and the temperature warnings. Anything slow (graphics driver,
//! sensor apps, drives) is read on threads of its own; see `watcher`.
//!
//! While nobody is looking, readings drop to one every few seconds for the
//! history and warnings, or stop if both are off. Running programs are only
//! looked at while a widget that shows them is on screen.

mod counters;
mod cpu;
mod gpu;
mod hardware;
mod history;
pub mod processes;
mod sources;
mod warnings;
mod watcher;

use history::{History, Sample};
use serde::{Deserialize, Serialize};
use std::{
    path::PathBuf,
    sync::{Arc, Condvar, Mutex},
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};
use sysinfo::{DiskRefreshKind, Disks, Networks, System};
use tauri::{AppHandle, Emitter, Manager, State};
use warnings::{Heat, Part, Rules, Warning, Warnings};
use watcher::Watcher;

const DRIVES_EVERY: Duration = Duration::from_secs(20);
const PROCESSES_EVERY: Duration = Duration::from_secs(3);
const SAVE_EVERY: Duration = Duration::from_secs(10 * 60);

/// Used when neither the person nor the part itself gives a limit.
const GENERAL_LIMIT: (f32, f32, f32) = (90.0, 87.0, 70.0);

/// The `monitor` part of config.json.
#[derive(Deserialize, Clone, Copy, Debug)]
#[serde(default, rename_all = "camelCase")]
pub struct Monitor {
    /// Keep recording history while minimised or in the tray.
    record: bool,
    /// Seconds between readings while nobody is looking.
    every: u64,
    warnings: Rules,
}

impl Default for Monitor {
    fn default() -> Self {
        Self { record: true, every: 10, warnings: Rules::default() }
    }
}

impl Monitor {
    fn background(&self) -> Option<Duration> {
        (self.record || self.warnings.any()).then(|| Duration::from_secs(self.every.clamp(5, 300)))
    }
}

#[derive(Clone, Copy)]
struct Plan {
    /// Milliseconds between readings; 0 pauses.
    interval: u64,
    processes: bool,
    running: bool,
    monitor: Monitor,
}

pub struct Sampler(Arc<(Mutex<Plan>, Condvar)>);

/// What outlives the window: the history and the warnings log.
#[derive(Default, Clone)]
pub struct Records(Arc<Mutex<(History, Warnings)>>);

fn history_file(app: &AppHandle) -> Option<PathBuf> {
    Some(app.path().app_config_dir().ok()?.join("history.bin"))
}

impl Records {
    pub fn save(&self, app: &AppHandle) {
        if let Some(path) = history_file(app) {
            let _ = self.0.lock().unwrap().0.save(&path);
        }
    }
}

impl Default for Sampler {
    fn default() -> Self {
        Self(Arc::new((Mutex::new(Plan { interval: 0, processes: false, running: true, monitor: Monitor::default() }), Condvar::new())))
    }
}

impl Sampler {
    fn change(&self, f: impl FnOnce(&mut Plan)) {
        f(&mut self.0 .0.lock().unwrap());
        self.0 .1.notify_all();
    }
    pub fn stop(&self) {
        self.change(|p| p.running = false);
    }
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Drive {
    pub name: String,
    pub mount: String,
    pub total: u64,
    pub free: u64,
    pub removable: bool,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Reading {
    pub at: u64,
    pub cpu: f32,
    pub cores: Vec<f32>,
    /// Megahertz, on average and for the fastest thread.
    pub cpu_clock: Option<f32>,
    pub cpu_clock_top: Option<f32>,
    pub cpu_temp: Option<f32>,
    pub cpu_power: Option<f32>,
    /// Which app the processor temperature came from.
    pub cpu_temp_source: Option<&'static str>,
    pub mem_used: u64,
    pub mem_total: u64,
    pub net_name: Option<String>,
    pub net_down: f64,
    pub net_up: f64,
    pub disk_read: f64,
    pub disk_write: f64,
    pub gpu: Option<gpu::GpuReading>,
    /// Only sent when it was re-read.
    pub drives: Option<Vec<Drive>>,
    pub disks: Vec<hardware::Disk>,
    pub limits: Limits,
    /// Parts that are over their limit right now.
    pub hot: Vec<Part>,
}

#[derive(Serialize, Clone, Copy, Debug, Default)]
pub struct Limits {
    cpu: f32,
    gpu: f32,
    drive: f32,
}

impl Reading {
    fn sample(&self) -> Sample {
        let share = |used: u64, total: u64| (total > 0).then(|| used as f32 / total as f32 * 100.0);
        let g = self.gpu.as_ref();
        // In the order of `history::SERIES`.
        [
            Some(self.cpu), self.cpu_temp, self.cpu_clock, self.cpu_power,
            g.and_then(|g| g.usage), g.and_then(|g| g.temperature), g.and_then(|g| g.clock), g.and_then(|g| g.power),
            share(self.mem_used, self.mem_total), g.and_then(|g| share(g.mem_used?, g.mem_total?)),
            Some(self.net_down as f32), Some(self.net_up as f32), Some(self.disk_read as f32), Some(self.disk_write as f32),
        ]
    }

    fn hottest_disk(&self) -> Option<&hardware::Disk> {
        self.disks.iter().filter(|d| d.temperature.is_some()).max_by(|a, b| a.temperature.partial_cmp(&b.temperature).unwrap())
    }
}

/// Holds everything a reading needs. It stays on one thread.
pub struct Probe {
    system: System,
    networks: Option<Networks>,
    disks: Option<Disks>,
    gpu: gpu::GpuWatcher,
    sensors: Watcher<cpu::CpuReading>,
    chip_name: String,
    chip: hardware::Chip,
    last: Instant,
    drives_at: Option<Instant>,
}

impl Probe {
    pub fn new() -> Result<Self, sysinfo::Error> {
        let mut system = System::new()?;
        system.refresh_cpu_usage();
        let chip_name = system.cpus().first().map(|c| c.brand().trim().to_string()).unwrap_or_default();
        Ok(Self {
            sensors: cpu::watch(),
            chip: hardware::chip(&chip_name),
            chip_name,
            system,
            networks: Networks::new_with_refreshed_list().ok(),
            disks: Disks::new_with_refreshed_list().ok(),
            gpu: gpu::watch(),
            last: Instant::now(),
            drives_at: None,
        })
    }

    pub fn read(&mut self) -> Reading {
        let secs = self.last.elapsed().as_secs_f64().max(0.05);
        self.last = Instant::now();
        self.system.refresh_cpu_usage();
        self.system.refresh_memory();

        // Virtual adapters repeat the real one's traffic, so report the
        // busiest adapter and not the sum.
        let mut net = (None, 0.0, 0.0);
        if let Some(networks) = self.networks.as_mut() {
            networks.refresh(true);
            if let Some((name, data)) = networks
                .iter()
                .filter(|(name, _)| !virtual_adapter(&name.to_string_lossy()))
                .max_by_key(|(_, d)| d.total_received().saturating_add(d.total_transmitted()))
            {
                net = (Some(name.to_string_lossy().into_owned()), data.received() as f64 / secs, data.transmitted() as f64 / secs);
            }
        }

        let (mut read, mut written, mut drives) = (0u64, 0u64, None);
        if let Some(disks) = self.disks.as_mut() {
            let full = self.drives_at.is_none_or(|t| t.elapsed() > DRIVES_EVERY);
            let kind = DiskRefreshKind::nothing().with_io_usage();
            disks.refresh_specifics(full, if full { kind.with_storage() } else { kind });
            for d in disks.iter() {
                let u = d.usage();
                read += u.read_bytes;
                written += u.written_bytes;
            }
            if full {
                self.drives_at = Some(Instant::now());
                drives = Some(list_drives(disks));
            }
        }

        let sensors = self.sensors.read();
        let heat = sensors.heat.as_ref();
        Reading {
            cpu_clock: sensors.clock,
            cpu_clock_top: sensors.clock_top,
            cpu_temp: heat.map(|h| h.temperature),
            cpu_power: heat.and_then(|h| h.power),
            cpu_temp_source: heat.map(|h| h.source),
            disks: sensors.disks,
            limits: Limits {
                cpu: self.chip.limit.or(heat.and_then(|h| h.limit)).unwrap_or(0.0),
                ..Default::default()
            },
            hot: vec![],
            at: SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_millis() as u64),
            cpu: self.system.global_cpu_usage(),
            cores: self.system.cpus().iter().map(|c| c.usage()).collect(),
            mem_used: self.system.used_memory(),
            mem_total: self.system.total_memory(),
            net_name: net.0,
            net_down: net.1,
            net_up: net.2,
            disk_read: read as f64 / secs,
            disk_write: written as f64 / secs,
            gpu: self.gpu.read(),
            drives,
        }
    }
}

fn virtual_adapter(name: &str) -> bool {
    let n = name.to_lowercase();
    ["loopback", "vethernet", "npcap", "wfp", "qos packet", "filter driver", "teredo", "isatap"]
        .iter()
        .any(|x| n.contains(x))
        || n == "lo"
}

fn list_drives(disks: &Disks) -> Vec<Drive> {
    let mut out: Vec<Drive> = disks
        .iter()
        .filter(|d| d.total_space() > 0)
        .map(|d| Drive {
            name: d.name().to_string_lossy().into_owned(),
            mount: d.mount_point().to_string_lossy().trim_end_matches('\\').to_string(),
            total: d.total_space(),
            free: d.available_space(),
            removable: d.is_removable(),
        })
        .collect();
    out.sort_by(|a, b| a.mount.cmp(&b.mount));
    out.dedup_by(|a, b| a.mount == b.mount);
    out
}

/// Works out each part's limit, checks the warnings and fills in the result.
fn check_heat(app: &AppHandle, r: &mut Reading, rules: &Rules, log: &mut Warnings, chip: &str) {
    let own = |v: f32| (v > 0.0).then_some(v);
    let gpu = r.gpu.clone();
    let gpu = gpu.as_ref();
    let disk = r.hottest_disk().cloned();
    r.limits = Limits {
        cpu: warnings::limit(rules.cpu, own(r.limits.cpu), GENERAL_LIMIT.0),
        gpu: warnings::limit(rules.gpu, gpu.and_then(|g| g.limit).map(|l| l - 5.0), GENERAL_LIMIT.1),
        drive: warnings::limit(rules.drive, disk.as_ref().and_then(|d| d.limit), GENERAL_LIMIT.2),
    };
    let parts = [
        Heat { part: Part::Cpu, name: chip, rule: rules.cpu, temperature: r.cpu_temp, limit: r.limits.cpu },
        Heat { part: Part::Gpu, name: gpu.map_or("", |g| &g.name), rule: rules.gpu, temperature: gpu.and_then(|g| g.temperature), limit: r.limits.gpu },
        Heat { part: Part::Drive, name: disk.as_ref().map_or("", |d| &d.name), rule: rules.drive, temperature: disk.as_ref().and_then(|d| d.temperature), limit: r.limits.drive },
    ];
    let mut changed = false;
    for part in parts {
        let (tell, now_changed) = log.check(r.at, rules.seconds, part);
        changed |= now_changed;
        if let Some(w) = tell {
            if rules.notify {
                notify(app, &w, rules.seconds);
            }
            let _ = app.emit("warning", w);
        }
    }
    r.hot = log.active();
    if changed {
        crate::store::keep(app, "warnings", &log.log);
    }
}

fn notify(app: &AppHandle, w: &Warning, seconds: u64) {
    use tauri_plugin_notification::NotificationExt;
    let what = match w.part {
        Part::Cpu => "Processor",
        Part::Gpu => "Graphics card",
        Part::Drive => "Drive",
    };
    let _ = app
        .notification()
        .builder()
        .title(format!("{what} is at {:.0}°C", w.peak))
        .body(format!("{} has been at or over {:.0}°C for {seconds} seconds.", w.name, w.limit))
        .show();
}

pub fn start(app: AppHandle) {
    let shared = app.state::<Sampler>().0.clone();
    let records = app.state::<Records>().inner().clone();
    if let Some(path) = history_file(&app) {
        *records.0.lock().unwrap() = (History::load(&path), Warnings::load(crate::store::peek(&app, "warnings")));
    }
    if let Some(m) = crate::store::peek(&app, "config").and_then(|c| serde_json::from_value(c.get("monitor")?.clone()).ok()) {
        shared.0.lock().unwrap().monitor = m;
    }
    std::thread::Builder::new()
        .name("readings".into())
        .spawn(move || {
            let Ok(mut probe) = Probe::new() else { return };
            let mut table = processes::ProcessTable::new();
            let mut processes_at: Option<Instant> = None;
            let (mut read_at, mut saved_at) = (Instant::now(), Instant::now());
            loop {
                let plan = {
                    let guard = shared.0.lock().unwrap();
                    let idle = guard.monitor.background().unwrap_or(Duration::from_secs(60));
                    let wait = if guard.interval == 0 { idle } else { Duration::from_millis(guard.interval) };
                    let (guard, _) = shared.1.wait_timeout(guard, wait).unwrap();
                    *guard
                };
                if !plan.running {
                    return;
                }
                let watching = plan.interval > 0 && on_screen(&app);
                // Allow for the clock being a hair early.
                let due = plan.monitor.background().is_some_and(|every| read_at.elapsed() + Duration::from_millis(50) >= every);
                if !watching && !due {
                    continue;
                }
                read_at = Instant::now();
                let mut reading = probe.read();
                {
                    let mut kept = records.0.lock().unwrap();
                    let (history, log) = &mut *kept;
                    check_heat(&app, &mut reading, &plan.monitor.warnings, log, &probe.chip_name);
                    if watching || plan.monitor.record {
                        history.add((reading.at / 1000) as u32, &reading.sample());
                    }
                }
                if watching {
                    let _ = app.emit("metrics", &reading);
                    if plan.processes && processes_at.is_none_or(|t| t.elapsed() >= PROCESSES_EVERY) {
                        processes_at = Some(Instant::now());
                        if let Some(table) = table.as_mut() {
                            let _ = app.emit("processes", table.read());
                        }
                    }
                }
                if saved_at.elapsed() >= SAVE_EVERY {
                    saved_at = Instant::now();
                    records.save(&app);
                }
            }
        })
        .expect("readings thread");
}

fn on_screen(app: &AppHandle) -> bool {
    crate::window::main_window(app)
        .is_some_and(|w| w.is_visible().unwrap_or(true) && !w.is_minimized().unwrap_or(false))
}

#[tauri::command]
pub fn set_sampling(sampler: State<'_, Sampler>, interval: u64, processes: bool) {
    sampler.change(|p| {
        p.interval = if interval == 0 { 0 } else { interval.clamp(500, 60_000) };
        p.processes = processes;
    });
}

#[tauri::command]
pub fn set_monitor(sampler: State<'_, Sampler>, monitor: Monitor) {
    sampler.change(|p| p.monitor = monitor);
}

#[tauri::command]
pub async fn history(records: State<'_, Records>, range: u32, since: u32, series: Vec<String>) -> Result<history::Slice, String> {
    let now = SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_secs() as u32);
    Ok(records.0.lock().unwrap().0.slice(now, range, since, &series))
}

/// Newest first.
#[tauri::command]
pub async fn warnings_log(records: State<'_, Records>) -> Result<Vec<Warning>, String> {
    Ok(records.0.lock().unwrap().1.log.iter().rev().cloned().collect())
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SystemInfo {
    os: String,
    host: String,
    cpu: String,
    chip: hardware::Chip,
    cores: usize,
    threads: usize,
    memory: u64,
    board: hardware::Board,
    disks: Vec<hardware::Disk>,
    booted_at: u64,
    version: &'static str,
}

#[tauri::command]
pub async fn system_info() -> SystemInfo {
    describe()
}

pub fn describe() -> SystemInfo {
    let s = System::new().map(|mut s| {
        s.refresh_cpu_usage();
        s.refresh_memory();
        s
    });
    let cpus = s.as_ref().map(|s| s.cpus()).unwrap_or_default();
    let cpu = cpus.first().map(|c| c.brand().trim().to_string()).unwrap_or_default();
    SystemInfo {
        os: System::long_os_version().unwrap_or_else(|_| "Windows".into()),
        host: System::host_name().unwrap_or_default(),
        chip: hardware::chip(&cpu),
        cpu,
        cores: System::physical_core_count().unwrap_or(0),
        threads: cpus.len(),
        memory: s.as_ref().map_or(0, |s| s.total_memory()),
        board: hardware::board(),
        disks: hardware::disks(),
        booted_at: System::boot_time().unwrap_or(0) * 1000,
        version: env!("CARGO_PKG_VERSION"),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn takes_a_plausible_reading() {
        let mut probe = Probe::new().unwrap();
        std::thread::sleep(Duration::from_millis(400));
        let r = probe.read();
        println!("{}", serde_json::to_string(&r).unwrap());
        assert!((0.0..=100.0).contains(&r.cpu));
        assert!(!r.cores.is_empty());
        assert!(r.mem_total > r.mem_used && r.mem_used > 0);
        assert!(r.drives.is_some());
        assert!(probe.read().drives.is_none(), "drives are only re-read now and then");
        println!("{}", serde_json::to_string(&describe()).unwrap());
    }
}
