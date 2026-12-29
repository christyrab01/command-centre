//! Windows' performance counters: the same source Task Manager uses.
#![cfg(windows)]

use windows::{
    core::{HSTRING, PCWSTR},
    Win32::System::Performance::*,
};

/// Without this Windows cuts every percentage off at 100, and a processor
/// running above its base speed reads well over that.
const DOUBLE: PDH_FMT = PDH_FMT(PDH_FMT_DOUBLE.0 | 0x8000);

pub struct Counters {
    query: PDH_HQUERY,
    buffer: Vec<u64>,
}

impl Counters {
    pub fn new() -> Option<Self> {
        let mut query = PDH_HQUERY::default();
        (unsafe { PdhOpenQueryW(PCWSTR::null(), 0, &mut query) } == 0).then(|| Self { query, buffer: vec![] })
    }

    /// Takes the English name on any language of Windows.
    pub fn add(&self, path: &str) -> Option<PDH_HCOUNTER> {
        let mut counter = PDH_HCOUNTER::default();
        (unsafe { PdhAddEnglishCounterW(self.query, &HSTRING::from(path), 0, &mut counter) } == 0).then_some(counter)
    }

    pub fn collect(&self) {
        unsafe { PdhCollectQueryData(self.query) };
    }

    /// Every instance of a counter, by name.
    pub fn values(&mut self, counter: Option<PDH_HCOUNTER>) -> Vec<(String, f64)> {
        let Some(counter) = counter else { return vec![] };
        unsafe {
            let (mut size, mut count) = (0u32, 0u32);
            PdhGetFormattedCounterArrayW(counter, DOUBLE, &mut size, &mut count, None);
            if size == 0 {
                return vec![];
            }
            // u64 storage keeps the items aligned.
            self.buffer.resize(size as usize / 8 + 1, 0);
            let items = self.buffer.as_mut_ptr() as *mut PDH_FMT_COUNTERVALUE_ITEM_W;
            if PdhGetFormattedCounterArrayW(counter, DOUBLE, &mut size, &mut count, Some(items)) != 0 {
                return vec![];
            }
            std::slice::from_raw_parts(items, count as usize)
                .iter()
                .filter(|i| i.FmtValue.CStatus == 0 || i.FmtValue.CStatus == 1)
                .map(|i| (i.szName.to_string().unwrap_or_default(), i.FmtValue.Anonymous.doubleValue))
                .collect()
        }
    }
}

impl Drop for Counters {
    fn drop(&mut self) {
        unsafe { PdhCloseQuery(self.query) };
    }
}
