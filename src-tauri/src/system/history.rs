//! Past readings, from seconds to a week.
//!
//! Every reading goes into four sets of fixed-length steps. Short steps are
//! kept for a short time and long ones for longer, so a week of history stays
//! under half a megabyte. Each step keeps the average and the peak: a brief
//! spike still shows in a seven-day graph.

use serde::Serialize;
use std::{collections::{BTreeMap, VecDeque}, fs, path::Path};

pub const SERIES: [&str; 14] = [
    "cpu", "cpuTemp", "cpuClock", "cpuPower", "gpu", "gpuTemp", "gpuClock", "gpuPower", "memory", "vram", "down", "up", "read", "write",
];
const N: usize = SERIES.len();
pub type Sample = [Option<f32>; N];

/// Seconds per step, and how many steps to keep.
const TIERS: [(u32, usize); 4] = [(1, 600), (10, 720), (60, 1440), (600, 1008)];

#[derive(Clone, Copy, Debug, PartialEq)]
struct Step {
    at: u32,
    count: [u16; N],
    sum: [f32; N],
    peak: [f32; N],
}

pub struct History {
    tiers: [VecDeque<Step>; 4],
}

#[derive(Serialize)]
pub struct Slice {
    /// Seconds between points. A longer gap means nothing was recorded.
    step: u32,
    at: Vec<u32>,
    average: BTreeMap<&'static str, Vec<Option<f32>>>,
    peak: BTreeMap<&'static str, Vec<Option<f32>>>,
}

impl Default for History {
    fn default() -> Self {
        Self { tiers: std::array::from_fn(|_| VecDeque::new()) }
    }
}

/// Three figures are plenty for a graph and make the answer much smaller.
fn round(v: f32) -> f32 {
    if v.abs() >= 1000.0 { v.round() } else { (v * 10.0).round() / 10.0 }
}

impl History {
    pub fn add(&mut self, now: u32, sample: &Sample) {
        for (tier, (step, keep)) in self.tiers.iter_mut().zip(TIERS) {
            let at = now - now % step;
            match tier.back() {
                Some(last) if last.at == at => {}
                // The clock was set back. Drop what now lies in the future.
                Some(last) if last.at > at => {
                    while tier.back().is_some_and(|s| s.at >= at) {
                        tier.pop_back();
                    }
                    tier.push_back(Step { at, count: [0; N], sum: [0.0; N], peak: [0.0; N] });
                }
                _ => tier.push_back(Step { at, count: [0; N], sum: [0.0; N], peak: [0.0; N] }),
            }
            let s = tier.back_mut().unwrap();
            for (i, v) in sample.iter().enumerate() {
                let Some(v) = v.filter(|v| v.is_finite()) else { continue };
                s.peak[i] = if s.count[i] == 0 { v } else { s.peak[i].max(v) };
                s.sum[i] += v;
                s.count[i] = s.count[i].saturating_add(1);
            }
            while tier.len() > keep {
                tier.pop_front();
            }
        }
    }

    /// The last `range` seconds, starting no earlier than `since`.
    pub fn slice(&self, now: u32, range: u32, since: u32, wanted: &[String]) -> Slice {
        let i = TIERS.iter().position(|(step, keep)| step * *keep as u32 >= range).unwrap_or(TIERS.len() - 1);
        let from = now.saturating_sub(range).max(since);
        let steps: Vec<&Step> = self.tiers[i].iter().filter(|s| s.at >= from).collect();
        let pick = |f: &dyn Fn(&Step, usize) -> f32| {
            SERIES
                .iter()
                .enumerate()
                .filter(|(_, name)| wanted.iter().any(|w| w == *name))
                .map(|(k, name)| (*name, steps.iter().map(|s| (s.count[k] > 0).then(|| round(f(s, k)))).collect()))
                .collect()
        };
        Slice {
            step: TIERS[i].0,
            at: steps.iter().map(|s| s.at).collect(),
            average: pick(&|s, k| s.sum[k] / s.count[k] as f32),
            peak: pick(&|s, k| s.peak[k]),
        }
    }

    /* The file: a mark, then for each set its length and its steps. Seconds
       are not saved, since they are gone in ten minutes anyway. */

    const MARK: &'static [u8; 8] = b"CCHIST02";
    const STEP_BYTES: usize = 4 + N * 10;

    pub fn save(&self, path: &Path) -> std::io::Result<()> {
        let mut out = Self::MARK.to_vec();
        for tier in &self.tiers[1..] {
            out.extend((tier.len() as u32).to_le_bytes());
            for s in tier {
                out.extend(s.at.to_le_bytes());
                for k in 0..N {
                    out.extend(s.count[k].to_le_bytes());
                    out.extend(s.sum[k].to_le_bytes());
                    out.extend(s.peak[k].to_le_bytes());
                }
            }
        }
        let temp = path.with_extension("saving");
        fs::write(&temp, out)?;
        fs::rename(temp, path)
    }

    /// Anything unreadable simply starts a new history.
    pub fn load(path: &Path) -> Self {
        fs::read(path).ok().and_then(|d| Self::parse(&d)).unwrap_or_default()
    }

    fn parse(data: &[u8]) -> Option<Self> {
        let mut d = data.strip_prefix(Self::MARK)?;
        let mut take = |n: usize| {
            let (a, b) = d.split_at_checked(n)?;
            d = b;
            Some(a)
        };
        let mut h = Self::default();
        for (tier, (_, keep)) in h.tiers[1..].iter_mut().zip(&TIERS[1..]) {
            let len = u32::from_le_bytes(take(4)?.try_into().ok()?) as usize;
            if len > *keep {
                return None;
            }
            for _ in 0..len {
                let b = take(Self::STEP_BYTES)?;
                let mut s = Step { at: u32::from_le_bytes(b[..4].try_into().ok()?), count: [0; N], sum: [0.0; N], peak: [0.0; N] };
                for k in 0..N {
                    let f = &b[4 + k * 10..][..10];
                    s.count[k] = u16::from_le_bytes(f[..2].try_into().ok()?);
                    s.sum[k] = f32::from_le_bytes(f[2..6].try_into().ok()?);
                    s.peak[k] = f32::from_le_bytes(f[6..].try_into().ok()?);
                }
                tier.push_back(s);
            }
        }
        Some(h)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const T: u32 = 1_800_000_000;
    fn cpu(v: f32) -> Sample {
        let mut s = [None; N];
        s[0] = Some(v);
        s
    }
    fn get(h: &History, now: u32, range: u32) -> Slice {
        h.slice(now, range, 0, &["cpu".into(), "gpuTemp".into()])
    }

    #[test]
    fn keeps_averages_and_peaks() {
        let mut h = History::default();
        for (i, v) in [10.0, 20.0, 90.0].into_iter().enumerate() {
            h.add(T + i as u32, &cpu(v));
        }
        let s = get(&h, T + 2, 3600);
        assert_eq!((s.step, s.at.len()), (10, 1));
        assert_eq!(s.average["cpu"], [Some(40.0)]);
        assert_eq!(s.peak["cpu"], [Some(90.0)]);
        assert_eq!(s.average["gpuTemp"], [None], "a missing sensor is a gap, not a zero");
        assert!(!s.average.contains_key("up"), "only what was asked for");
    }

    #[test]
    fn a_week_stays_small_and_each_range_has_its_own_detail() {
        let mut h = History::default();
        for i in 0..(8 * 86_400 / 10) {
            h.add(T + i * 10, &cpu((i % 100) as f32));
        }
        let now = T + 8 * 86_400 - 10;
        assert_eq!(h.tiers.iter().map(|t| t.len()).collect::<Vec<_>>(), [600, 720, 1440, 1008]);
        assert_eq!([300, 3600, 86_400, 604_800].map(|r| get(&h, now, r).step), [1, 10, 60, 600]);
        let path = std::env::temp_dir().join(format!("cc-history-{}", std::process::id()));
        h.save(&path).unwrap();
        assert!(fs::metadata(&path).unwrap().len() < 512 * 1024);
        let back = History::load(&path);
        assert_eq!(back.tiers[1..], h.tiers[1..]);
        assert!(back.tiers[0].is_empty());
        fs::write(&path, b"CCHIST02 nonsense").unwrap();
        assert!(History::load(&path).tiers.iter().all(|t| t.is_empty()));
        fs::remove_file(path).unwrap();
    }

    #[test]
    fn sends_only_what_is_new() {
        let mut h = History::default();
        (0..60).for_each(|i| h.add(T + i, &cpu(1.0)));
        assert_eq!(h.slice(T + 59, 300, T + 57, &["cpu".into()]).at, [T + 57, T + 58, T + 59]);
    }

    #[test]
    fn copes_when_the_clock_goes_back() {
        let mut h = History::default();
        h.add(T + 7200, &cpu(5.0));
        h.add(T, &cpu(7.0));
        let s = get(&h, T, 3600);
        assert_eq!(s.at, [T]);
        assert_eq!(s.average["cpu"], [Some(7.0)]);
    }
}
