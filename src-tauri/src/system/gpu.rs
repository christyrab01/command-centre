//! Graphics card readings.
//!
//! NVIDIA cards are read through NVIDIA's own library, which comes with the
//! driver and gives everything. Any other card uses the counters behind Task
//! Manager, plus the temperature its driver reports to Windows.

use super::watcher::Watcher;
use serde::Serialize;

#[derive(Serialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct GpuReading {
    pub name: String,
    pub usage: Option<f32>,
    pub mem_used: Option<u64>,
    pub mem_total: Option<u64>,
    pub temperature: Option<f32>,
    /// Megahertz.
    pub clock: Option<f32>,
    pub mem_clock: Option<f32>,
    /// Watts.
    pub power: Option<f32>,
    pub power_limit: Option<f32>,
    /// Percent of full speed.
    pub fan: Option<u32>,
    /// The hottest the card allows itself to run, from the card.
    pub limit: Option<f32>,
    /// What is holding its speed back right now: "heat" or "power".
    pub held_back: Option<&'static str>,
    pub driver: Option<String>,
}

pub type GpuWatcher = Watcher<Option<GpuReading>>;

pub fn watch() -> GpuWatcher {
    Watcher::new("gpu", || {
        let mut probe = GpuProbe::new();
        move || probe.read()
    })
}

/// Some cards answer this with a margin or a zero instead of a temperature.
#[cfg_attr(not(windows), allow(dead_code))]
fn sane_limit(t: u32) -> Option<f32> {
    (70..=110).contains(&t).then_some(t as f32)
}

/// Load per engine, as Task Manager shows it: add up every program on one
/// engine, then take the busiest engine. Names look like
/// `pid_4_luid_0x00000000_0x0000D3F4_phys_0_eng_3_engtype_3D`.
#[cfg_attr(not(windows), allow(dead_code))]
fn busiest_engine<'a>(items: impl Iterator<Item = (&'a str, f64)>, luid: &str) -> Option<f32> {
    let mut engines = std::collections::HashMap::<&str, f64>::new();
    let mut seen = false;
    for (name, value) in items {
        let Some(rest) = name.split_once("luid_").map(|x| x.1) else { continue };
        if !rest.to_lowercase().starts_with(luid) {
            continue;
        }
        seen = true;
        if let Some(engine) = rest.split_once("_eng_").map(|x| x.1) {
            *engines.entry(engine).or_default() += value;
        }
    }
    seen.then(|| engines.values().fold(0.0f64, |a, b| a.max(*b)).min(100.0) as f32)
}

#[cfg(not(windows))]
struct GpuProbe;

#[cfg(not(windows))]
impl GpuProbe {
    fn new() -> Self { Self }
    fn read(&mut self) -> Option<GpuReading> { None }
}

#[cfg(windows)]
use on_windows::GpuProbe;

#[cfg(windows)]
mod on_windows {
    use super::{busiest_engine, sane_limit, GpuReading};
    use crate::system::counters::Counters;
    use nvml_wrapper::{
        bitmasks::device::ThrottleReasons,
        enum_wrappers::device::{Clock, TemperatureSensor, TemperatureThreshold},
        Nvml,
    };
    use std::mem::size_of;
    use windows::{
        Wdk::Graphics::Direct3D::*,
        Win32::{
            Foundation::LUID,
            Graphics::Dxgi::{CreateDXGIFactory1, IDXGIFactory1, DXGI_ADAPTER_FLAG_SOFTWARE},
            System::Performance::PDH_HCOUNTER,
        },
    };

    const NVIDIA: u32 = 0x10DE;

    struct Adapter {
        name: String,
        vendor: u32,
        memory: u64,
        luid: LUID,
        /// As the counters write it: `0x00000000_0x0000d3f4`.
        luid_text: String,
    }

    /// The card with the most memory of its own: the graphics card, not the
    /// processor's built-in graphics.
    fn adapter() -> Option<Adapter> {
        let factory: IDXGIFactory1 = unsafe { CreateDXGIFactory1() }.ok()?;
        let mut best: Option<Adapter> = None;
        for i in 0.. {
            let Ok(a) = (unsafe { factory.EnumAdapters1(i) }) else { break };
            let Ok(d) = (unsafe { a.GetDesc1() }) else { continue };
            if d.Flags & DXGI_ADAPTER_FLAG_SOFTWARE.0 as u32 != 0 {
                continue;
            }
            let memory = d.DedicatedVideoMemory as u64;
            if best.as_ref().is_none_or(|b| memory > b.memory) {
                let end = d.Description.iter().position(|c| *c == 0).unwrap_or(d.Description.len());
                best = Some(Adapter {
                    name: String::from_utf16_lossy(&d.Description[..end]).trim().to_string(),
                    vendor: d.VendorId,
                    memory,
                    luid: d.AdapterLuid,
                    luid_text: format!("0x{:08x}_0x{:08x}", d.AdapterLuid.HighPart, d.AdapterLuid.LowPart),
                });
            }
        }
        best
    }

    /// What the driver tells Windows about any card's temperature.
    struct Driver(u32);

    impl Driver {
        fn open(luid: LUID) -> Option<Self> {
            let mut open = D3DKMT_OPENADAPTERFROMLUID { AdapterLuid: luid, hAdapter: 0 };
            unsafe { D3DKMTOpenAdapterFromLuid(&mut open) }.is_ok().then_some(Self(open.hAdapter))
        }

        fn temperature(&self) -> Option<f32> {
            let mut data = D3DKMT_ADAPTER_PERFDATA::default();
            let mut ask = D3DKMT_QUERYADAPTERINFO {
                hAdapter: self.0,
                Type: KMTQAITYPE_ADAPTERPERFDATA,
                pPrivateDriverData: &mut data as *mut _ as _,
                PrivateDriverDataSize: size_of::<D3DKMT_ADAPTER_PERFDATA>() as u32,
            };
            let ok = unsafe { D3DKMTQueryAdapterInfo(&mut ask) }.is_ok();
            // Tenths of a degree. Drivers that don't know leave it at zero.
            (ok && data.Temperature > 0).then(|| data.Temperature as f32 / 10.0)
        }
    }

    impl Drop for Driver {
        fn drop(&mut self) {
            let _ = unsafe { D3DKMTCloseAdapter(&D3DKMT_CLOSEADAPTER { hAdapter: self.0 }) };
        }
    }

    struct Generic {
        counters: Counters,
        engines: Option<PDH_HCOUNTER>,
        memory: Option<PDH_HCOUNTER>,
        driver: Option<Driver>,
    }

    impl Generic {
        fn open(adapter: &Adapter) -> Option<Self> {
            let counters = Counters::new()?;
            let engines = counters.add(r"\GPU Engine(*)\Utilization Percentage");
            let memory = counters.add(r"\GPU Adapter Memory(*)\Dedicated Usage");
            counters.collect();
            Some(Self { counters, engines, memory, driver: Driver::open(adapter.luid) })
        }
    }

    enum Source {
        Nvidia { nvml: Nvml, index: u32, driver: Option<String> },
        Generic(Generic),
        None,
    }

    /// The NVIDIA card with the most memory.
    fn nvidia() -> Option<Source> {
        let nvml = Nvml::init().ok()?;
        let index = (0..nvml.device_count().ok()?)
            .max_by_key(|i| nvml.device_by_index(*i).and_then(|d| d.memory_info()).map_or(0, |m| m.total))?;
        nvml.device_by_index(index).ok()?;
        let driver = nvml.sys_driver_version().ok();
        Some(Source::Nvidia { nvml, index, driver })
    }

    pub struct GpuProbe {
        adapter: Option<Adapter>,
        source: Source,
    }

    impl GpuProbe {
        pub fn new() -> Self {
            let adapter = adapter();
            let source = match &adapter {
                Some(a) => (a.vendor == NVIDIA)
                    .then(nvidia)
                    .flatten()
                    .or_else(|| Generic::open(a).map(Source::Generic))
                    .unwrap_or(Source::None),
                None => Source::None,
            };
            Self { adapter, source }
        }

        pub fn read(&mut self) -> Option<GpuReading> {
            let a = self.adapter.as_ref()?;
            let mut r = GpuReading {
                name: a.name.clone(),
                mem_total: (a.memory > 0).then_some(a.memory),
                ..Default::default()
            };
            match &mut self.source {
                Source::Nvidia { nvml, index, driver } => {
                    let d = nvml.device_by_index(*index).ok()?;
                    let mhz = |c| d.clock_info(c).ok().map(|v| v as f32);
                    if let Ok(name) = d.name() {
                        r.name = name;
                    }
                    r.usage = d.utilization_rates().ok().map(|u| u.gpu as f32);
                    if let Ok(m) = d.memory_info() {
                        r.mem_used = Some(m.used);
                        r.mem_total = Some(m.total);
                    }
                    r.temperature = d.temperature(TemperatureSensor::Gpu).ok().map(|t| t as f32);
                    r.clock = mhz(Clock::Graphics);
                    r.mem_clock = mhz(Clock::Memory);
                    r.power = d.power_usage().ok().map(|mw| mw as f32 / 1000.0);
                    r.power_limit = d.enforced_power_limit().ok().map(|mw| mw as f32 / 1000.0);
                    r.fan = d.fan_speed(0).ok();
                    r.limit = [TemperatureThreshold::GpuMax, TemperatureThreshold::Slowdown]
                        .into_iter()
                        .find_map(|t| d.temperature_threshold(t).ok().and_then(sane_limit));
                    r.held_back = d.current_throttle_reasons().ok().and_then(|why| {
                        if why.intersects(ThrottleReasons::SW_THERMAL_SLOWDOWN | ThrottleReasons::HW_SLOWDOWN) {
                            Some("heat")
                        } else {
                            why.contains(ThrottleReasons::SW_POWER_CAP).then_some("power")
                        }
                    });
                    r.driver = driver.clone();
                }
                Source::Generic(g) => {
                    g.counters.collect();
                    let engines = g.counters.values(g.engines);
                    r.usage = busiest_engine(engines.iter().map(|(n, v)| (n.as_str(), *v)), &a.luid_text);
                    r.mem_used = g
                        .counters
                        .values(g.memory)
                        .iter()
                        .find(|(n, _)| n.to_lowercase().contains(&a.luid_text))
                        .map(|(_, v)| *v as u64);
                    r.temperature = g.driver.as_ref().and_then(Driver::temperature);
                }
                Source::None => {}
            }
            Some(r)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn matches_how_task_manager_counts() {
        let rows = [
            ("pid_1_luid_0x00000000_0x0000D3F4_phys_0_eng_0_engtype_3D", 30.0),
            ("pid_2_luid_0x00000000_0x0000D3F4_phys_0_eng_0_engtype_3D", 25.0),
            ("pid_2_luid_0x00000000_0x0000D3F4_phys_0_eng_5_engtype_VideoDecode", 40.0),
            ("pid_2_luid_0x00000000_0x0000AAAA_phys_0_eng_0_engtype_3D", 99.0),
        ];
        assert_eq!(busiest_engine(rows.into_iter(), "0x00000000_0x0000d3f4"), Some(55.0));
        assert_eq!(busiest_engine(rows.into_iter(), "0x00000000_0x0000ffff"), None);
    }

    #[test]
    fn ignores_limits_that_are_not_temperatures() {
        assert_eq!(sane_limit(93), Some(93.0));
        assert_eq!(sane_limit(0), None);
        assert_eq!(sane_limit(12), None);
    }
}
