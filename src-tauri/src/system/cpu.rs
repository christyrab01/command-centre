//! Processor speed and temperature, and drive temperatures. The slow half of
//! the readings, so it has its own thread.

use super::{hardware::{self, Disk}, sources, watcher::Watcher};
use std::time::{Duration, Instant};

/// Asking a sensor app more often than it measures only costs both of us.
const HEAT_EVERY: Duration = Duration::from_secs(2);
const LOOK_AGAIN: Duration = Duration::from_secs(20);
const DISKS_EVERY: Duration = Duration::from_secs(30);

#[derive(Clone, Debug, Default)]
pub struct CpuReading {
    /// Megahertz across all threads, as Task Manager shows it.
    pub clock: Option<f32>,
    /// The fastest thread.
    pub clock_top: Option<f32>,
    pub heat: Option<sources::CpuHeat>,
    pub disks: Vec<Disk>,
}

pub fn watch() -> Watcher<CpuReading> {
    Watcher::new("sensors", || {
        let mut clocks = Clocks::new();
        let mut last = CpuReading::default();
        let (mut heat_at, mut disks_at): (Option<Instant>, Option<Instant>) = (None, None);
        move || {
            let due = |at: Option<Instant>, every: Duration| at.is_none_or(|t| t.elapsed() >= every);
            (last.clock, last.clock_top) = clocks.read();
            if due(heat_at, if last.heat.is_some() { HEAT_EVERY } else { LOOK_AGAIN }) {
                last.heat = sources::read();
                heat_at = Some(Instant::now());
            }
            if due(disks_at, DISKS_EVERY) {
                last.disks = hardware::disks();
                disks_at = Some(Instant::now());
            }
            last.clone()
        }
    })
}

#[cfg(windows)]
struct Clocks(Option<(super::counters::Counters, Option<windows::Win32::System::Performance::PDH_HCOUNTER>, Option<windows::Win32::System::Performance::PDH_HCOUNTER>)>);

#[cfg(windows)]
impl Clocks {
    fn new() -> Self {
        Self(super::counters::Counters::new().map(|c| {
            let speed = c.add(r"\Processor Information(*)\% Processor Performance");
            let base = c.add(r"\Processor Information(*)\Processor Frequency");
            c.collect();
            (c, speed, base)
        }))
    }

    fn read(&mut self) -> (Option<f32>, Option<f32>) {
        let Some((c, speed, base)) = self.0.as_mut() else { return (None, None) };
        c.collect();
        let (speed, base) = (c.values(*speed), c.values(*base));
        real_clock(&speed, &base)
    }
}

#[cfg(not(windows))]
struct Clocks(Option<sysinfo::System>);

#[cfg(not(windows))]
impl Clocks {
    fn new() -> Self {
        Self(sysinfo::System::new().ok())
    }
    fn read(&mut self) -> (Option<f32>, Option<f32>) {
        let Some(s) = self.0.as_mut() else { return (None, None) };
        s.refresh_cpu_all();
        let all: Vec<f32> = s.cpus().iter().map(|c| c.frequency() as f32).filter(|f| *f > 0.0).collect();
        if all.is_empty() {
            return (None, None);
        }
        (Some(all.iter().sum::<f32>() / all.len() as f32), all.iter().copied().reduce(f32::max))
    }
}

/// Windows gives the base speed in megahertz and the speed now as a percent
/// of it, so 120% of 4200 is 5040. Totals are named `_Total` or `0,_Total`.
#[cfg_attr(not(windows), allow(dead_code))]
fn real_clock(speed: &[(String, f64)], base: &[(String, f64)]) -> (Option<f32>, Option<f32>) {
    let nominal = base.iter().map(|b| b.1).fold(0.0, f64::max);
    if nominal <= 0.0 {
        return (None, None);
    }
    let mhz = |p: f64| (p > 0.0).then_some((p / 100.0 * nominal) as f32);
    let all = speed.iter().find(|(n, _)| n == "_Total").and_then(|s| mhz(s.1));
    let top = speed.iter().filter(|(n, _)| !n.contains("_Total")).map(|s| s.1).reduce(f64::max).and_then(mhz);
    (all, top)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn works_out_boost_speed() {
        let row = |n: &str, v: f64| (n.to_string(), v);
        let speed = [row("0,0", 121.0), row("0,1", 98.0), row("0,_Total", 109.0), row("_Total", 110.0)];
        let base = [row("0,0", 4200.0), row("_Total", 4200.0)];
        assert_eq!(real_clock(&speed, &base), (Some(4620.0), Some(5082.0)));
        assert_eq!(real_clock(&speed, &[]), (None, None));
    }

    #[test]
    fn the_watcher_answers() {
        let w = watch();
        w.read();
        std::thread::sleep(Duration::from_millis(1500));
        println!("{:?}", w.read());
    }
}
