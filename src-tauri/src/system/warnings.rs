//! Temperature warnings.
//!
//! A part has to stay at its limit for a while before it counts, and has to
//! cool well below it before it can count again. Without both, one brief
//! spike, or a chip hovering at the line, would mean a stream of alerts.

use serde::{Deserialize, Serialize};

const COOL_BY: f32 = 5.0;
const TELL_AGAIN: u64 = 10 * 60_000;
const KEEP: usize = 50;

#[derive(Deserialize, Clone, Copy, Debug, PartialEq)]
#[serde(default, rename_all = "camelCase")]
pub struct Rule {
    pub on: bool,
    /// Degrees Celsius. 0 follows the part's own limit.
    pub limit: f32,
}
impl Default for Rule {
    fn default() -> Self {
        Self { on: true, limit: 0.0 }
    }
}

#[derive(Deserialize, Clone, Copy, Debug)]
#[serde(default, rename_all = "camelCase")]
pub struct Rules {
    /// Show a Windows notification as well as marking it in the app.
    pub notify: bool,
    /// How long it must stay hot, in seconds.
    pub seconds: u64,
    pub cpu: Rule,
    pub gpu: Rule,
    pub drive: Rule,
}
impl Default for Rules {
    fn default() -> Self {
        Self { notify: true, seconds: 10, cpu: Rule::default(), gpu: Rule::default(), drive: Rule::default() }
    }
}
impl Rules {
    pub fn any(&self) -> bool {
        self.cpu.on || self.gpu.on || self.drive.on
    }
}

/// The limit to use: the person's, else the part's own, else a safe general one.
pub fn limit(rule: Rule, own: Option<f32>, general: f32) -> f32 {
    if rule.limit > 0.0 { rule.limit.clamp(40.0, 115.0) } else { own.unwrap_or(general) }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Part {
    Cpu,
    Gpu,
    Drive,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
pub struct Warning {
    pub part: Part,
    pub name: String,
    /// Milliseconds since 1970.
    pub from: u64,
    pub until: Option<u64>,
    pub peak: f32,
    pub limit: f32,
}

#[derive(Default)]
struct Watch {
    hot_since: Option<u64>,
    active: bool,
    told: Option<u64>,
}

#[derive(Default)]
pub struct Warnings {
    watches: [Watch; 3],
    pub log: Vec<Warning>,
}

/// One part right now.
pub struct Heat<'a> {
    pub part: Part,
    pub name: &'a str,
    pub rule: Rule,
    pub temperature: Option<f32>,
    pub limit: f32,
}

impl Warnings {
    pub fn load(saved: Option<serde_json::Value>) -> Self {
        let mut log: Vec<Warning> = saved.and_then(|v| serde_json::from_value(v).ok()).unwrap_or_default();
        // Whatever was going on when the app closed is over as far as we know.
        for w in &mut log {
            w.until.get_or_insert(w.from);
        }
        Self { log, ..Default::default() }
    }

    pub fn active(&self) -> Vec<Part> {
        [Part::Cpu, Part::Gpu, Part::Drive].into_iter().filter(|p| self.watches[*p as usize].active).collect()
    }

    /// Returns the warning if the person should be told about it now, and
    /// whether the log changed.
    pub fn check(&mut self, now: u64, hold: u64, h: Heat) -> (Option<Warning>, bool) {
        let watch = &mut self.watches[h.part as usize];
        let open = |log: &mut Vec<Warning>| log.iter().rposition(|w| w.part == h.part && w.until.is_none());
        let Some(t) = h.temperature.filter(|_| h.rule.on) else {
            let changed = std::mem::take(&mut watch.active);
            watch.hot_since = None;
            if let Some(i) = open(&mut self.log) {
                self.log[i].until = Some(now);
            }
            return (None, changed);
        };
        if watch.active {
            let i = open(&mut self.log);
            if let Some(i) = i {
                self.log[i].peak = self.log[i].peak.max(t);
            }
            if t > h.limit - COOL_BY {
                return (None, false);
            }
            watch.active = false;
            watch.hot_since = None;
            if let Some(i) = i {
                self.log[i].until = Some(now);
            }
            return (None, true);
        }
        if t < h.limit {
            watch.hot_since = None;
            return (None, false);
        }
        if now.saturating_sub(*watch.hot_since.get_or_insert(now)) < hold * 1000 {
            return (None, false);
        }
        watch.active = true;
        let w = Warning { part: h.part, name: h.name.to_string(), from: now, until: None, peak: t, limit: h.limit };
        self.log.push(w.clone());
        let extra = self.log.len().saturating_sub(KEEP);
        self.log.drain(..extra);
        let tell = watch.told.is_none_or(|t| now.saturating_sub(t) >= TELL_AGAIN);
        if tell {
            watch.told = Some(now);
        }
        (tell.then_some(w), true)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn at(w: &mut Warnings, secs: u64, t: f32) -> (Option<Warning>, bool) {
        w.check(secs * 1000, 10, Heat { part: Part::Gpu, name: "Card", rule: Rule::default(), temperature: Some(t), limit: 88.0 })
    }

    #[test]
    fn waits_before_warning_and_ignores_spikes() {
        let mut w = Warnings::default();
        assert_eq!(at(&mut w, 0, 92.0), (None, false));
        assert_eq!(at(&mut w, 5, 80.0), (None, false)); // only a spike
        assert_eq!(at(&mut w, 6, 91.0), (None, false));
        assert_eq!(at(&mut w, 15, 91.0), (None, false));
        assert_eq!(at(&mut w, 16, 91.0).0.unwrap().peak, 91.0);
        assert_eq!(w.active(), [Part::Gpu]);
    }

    #[test]
    fn stays_quiet_while_hovering_and_records_the_peak() {
        let mut w = Warnings::default();
        at(&mut w, 0, 89.0);
        assert!(at(&mut w, 10, 89.0).0.is_some());
        assert_eq!(at(&mut w, 20, 95.0), (None, false));
        assert_eq!(at(&mut w, 30, 86.0), (None, false)); // not cool enough yet
        assert_eq!(at(&mut w, 40, 82.0), (None, true));
        assert_eq!((w.log[0].peak, w.log[0].until), (95.0, Some(40_000)));
        // Hot again soon after: logged, but no second alert.
        at(&mut w, 50, 90.0);
        assert_eq!(at(&mut w, 60, 90.0), (None, true));
        at(&mut w, 70, 60.0);
        at(&mut w, 700, 90.0);
        assert!(at(&mut w, 710, 90.0).0.is_some(), "after ten minutes it may tell again");
    }

    #[test]
    fn switching_off_or_losing_the_sensor_ends_it() {
        let mut w = Warnings::default();
        at(&mut w, 0, 99.0);
        at(&mut w, 10, 99.0);
        let off = Heat { part: Part::Gpu, name: "Card", rule: Rule { on: false, limit: 0.0 }, temperature: Some(99.0), limit: 88.0 };
        assert_eq!(w.check(11_000, 10, off), (None, true));
        assert!(w.active().is_empty() && w.log[0].until.is_some());
    }

    #[test]
    fn picks_the_right_limit() {
        assert_eq!(limit(Rule::default(), Some(89.0), 90.0), 89.0);
        assert_eq!(limit(Rule::default(), None, 90.0), 90.0);
        assert_eq!(limit(Rule { on: true, limit: 80.0 }, Some(89.0), 90.0), 80.0);
        assert_eq!(limit(Rule { on: true, limit: 3.0 }, None, 90.0), 40.0);
    }

    #[test]
    fn reads_partial_settings() {
        let r: Rules = serde_json::from_str(r#"{"cpu": {"limit": 80}, "seconds": 30}"#).unwrap();
        assert_eq!((r.cpu, r.seconds, r.notify), (Rule { on: true, limit: 80.0 }, 30, true));
    }
}
