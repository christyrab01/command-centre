//! Processor temperature.
//!
//! Windows doesn't share it: reading an AMD or Intel chip's own sensor takes
//! a driver, and installing one is the person's decision, not ours. So this
//! looks for a sensor app that already has one and reads what it offers:
//!
//! * LibreHardwareMonitor, through its web server on this PC.
//! * Core Temp, through the shared memory it publishes for other programs.
//!
//! Windows' own "thermal zone" is left out on purpose. On most desktops it is
//! a fixed number from the motherboard, and a wrong temperature is worse than
//! none.

use serde_json::Value;

#[derive(Clone, Debug, PartialEq)]
pub struct CpuHeat {
    pub temperature: f32,
    pub power: Option<f32>,
    /// The chip's own limit, when the app knows it.
    pub limit: Option<f32>,
    pub source: &'static str,
}

pub fn read() -> Option<CpuHeat> {
    libre().or_else(core_temp)
}

fn plausible(t: f32) -> bool {
    t > 1.0 && t < 125.0
}

/* ---------- LibreHardwareMonitor ---------- */

const PORT: u16 = 8085;

fn libre() -> Option<CpuHeat> {
    from_libre(&serde_json::from_slice(&get(PORT, "/data.json")?).ok()?)
}

/// Which sensor speaks for the whole chip, best first. AMD's is Tctl/Tdie.
const WHOLE_CHIP: [&str; 6] = ["core (tctl/tdie)", "core (tdie)", "cpu package", "core (tctl)", "ccds max (tdie)", "core max"];

fn from_libre(root: &Value) -> Option<CpuHeat> {
    let (mut temps, mut power): (Vec<(String, f32)>, Option<f32>) = (vec![], None);
    let mut stack = vec![root];
    while let Some(node) = stack.pop() {
        if let Some(children) = node["Children"].as_array() {
            stack.extend(children);
        }
        let id = node["SensorId"].as_str().unwrap_or("");
        if !(id.starts_with("/amdcpu/") || id.starts_with("/intelcpu/")) {
            continue;
        }
        let name = node["Text"].as_str().unwrap_or("").to_lowercase();
        let Some(value) = number(node) else { continue };
        match node["Type"].as_str() {
            Some("Temperature") if plausible(value) && !name.contains("distance") => temps.push((name, value)),
            Some("Power") if name == "package" || name == "cpu package" => power = Some(value),
            _ => {}
        }
    }
    let best = WHOLE_CHIP.iter().find_map(|want| temps.iter().find(|(n, _)| n == want).map(|t| t.1));
    let temperature = best.or_else(|| temps.iter().map(|t| t.1).reduce(f32::max))?;
    Some(CpuHeat { temperature, power, limit: None, source: "LibreHardwareMonitor" })
}

/// Newer versions give a plain number. Older ones only text such as "45,1 °C".
fn number(node: &Value) -> Option<f32> {
    if let Some(v) = node["RawValue"].as_f64() {
        return Some(v as f32);
    }
    let text = node["Value"].as_str()?;
    let digits: String = text.trim().chars().take_while(|c| c.is_ascii_digit() || ".,-".contains(*c)).collect();
    let v: f32 = digits.replace(',', ".").parse().ok()?;
    Some(if text.contains("°F") { (v - 32.0) / 1.8 } else { v })
}

/// Fetches a page from this PC only. A whole web library would be a lot of
/// weight for one local request.
fn get(port: u16, path: &str) -> Option<Vec<u8>> {
    use std::{
        io::{Read, Write},
        net::{Ipv4Addr, SocketAddr, TcpStream},
        time::Duration,
    };
    let address = SocketAddr::from((Ipv4Addr::LOCALHOST, port));
    let mut s = TcpStream::connect_timeout(&address, Duration::from_millis(250)).ok()?;
    s.set_read_timeout(Some(Duration::from_millis(1500))).ok()?;
    s.set_write_timeout(Some(Duration::from_millis(500))).ok()?;
    write!(s, "GET {path} HTTP/1.1\r\nHost: localhost:{port}\r\nAccept: application/json\r\nConnection: close\r\n\r\n").ok()?;
    let mut raw = vec![];
    // Stops a stranger on this port from filling memory.
    let _ = s.take(8 << 20).read_to_end(&mut raw);
    body(&raw)
}

fn body(raw: &[u8]) -> Option<Vec<u8>> {
    let split = raw.windows(4).position(|w| w == b"\r\n\r\n")?;
    let head = String::from_utf8_lossy(&raw[..split]).to_lowercase();
    let rest = &raw[split + 4..];
    if head.split_whitespace().nth(1) != Some("200") {
        return None;
    }
    if !head.contains("transfer-encoding: chunked") {
        return Some(rest.to_vec());
    }
    let (mut out, mut at) = (vec![], 0);
    loop {
        let line = rest.get(at..)?.windows(2).position(|w| w == b"\r\n")?;
        let size = std::str::from_utf8(&rest[at..at + line]).ok()?.split(';').next()?.trim();
        let size = usize::from_str_radix(size, 16).ok()?;
        at += line + 2;
        if size == 0 {
            return Some(out);
        }
        out.extend_from_slice(rest.get(at..at.checked_add(size)?)?);
        at += size + 2;
    }
}

/* ---------- Core Temp ---------- */

/// Where things are in Core Temp's published `CoreTempSharedDataEx`.
mod layout {
    pub const LIMIT: usize = 1024; // unsigned int[128]
    pub const CORES: usize = 1536; // unsigned int
    pub const CHIPS: usize = 1540; // unsigned int
    pub const TEMPS: usize = 1544; // float[256]
    pub const FAHRENHEIT: usize = 2684; // unsigned char
    pub const BELOW_LIMIT: usize = 2685; // unsigned char
    pub const HAS_POWER: usize = 2687; // unsigned char
    pub const POWER: usize = 3204; // float[128]
    pub const SIZE: usize = 3716;
}

#[cfg_attr(not(windows), allow(dead_code))]
fn from_core_temp(d: &[u8]) -> Option<CpuHeat> {
    use layout::*;
    if d.len() < SIZE {
        return None;
    }
    let four = |at: usize| -> [u8; 4] { d[at..at + 4].try_into().unwrap() };
    let limit = u32::from_le_bytes(four(LIMIT)) as f32;
    let cores = (u32::from_le_bytes(four(CORES)) * u32::from_le_bytes(four(CHIPS)).max(1)).min(256) as usize;
    let celsius = |v: f32| if d[FAHRENHEIT] != 0 { (v - 32.0) / 1.8 } else { v };
    let temperature = (0..cores)
        .map(|i| f32::from_le_bytes(four(TEMPS + i * 4)))
        .map(|t| if d[BELOW_LIMIT] != 0 { limit - t } else { celsius(t) })
        .filter(|t| plausible(*t))
        .reduce(f32::max)?;
    let power = (d[HAS_POWER] != 0).then(|| f32::from_le_bytes(four(POWER))).filter(|p| *p > 0.0);
    Some(CpuHeat { temperature, power, limit: (60.0..=115.0).contains(&limit).then_some(limit), source: "Core Temp" })
}

#[cfg(windows)]
fn core_temp() -> Option<CpuHeat> {
    use windows::{
        core::w,
        Win32::{
            Foundation::CloseHandle,
            System::Memory::{MapViewOfFile, OpenFileMappingW, UnmapViewOfFile, FILE_MAP_READ},
        },
    };
    unsafe {
        let map = OpenFileMappingW(FILE_MAP_READ.0, false, w!("CoreTempMappingObjectEx")).ok()?;
        let view = MapViewOfFile(map, FILE_MAP_READ, 0, 0, layout::SIZE);
        let heat = (!view.Value.is_null()).then(|| {
            let copy = std::slice::from_raw_parts(view.Value as *const u8, layout::SIZE).to_vec();
            let _ = UnmapViewOfFile(view);
            copy
        });
        let _ = CloseHandle(map);
        from_core_temp(&heat?)
    }
}

#[cfg(not(windows))]
fn core_temp() -> Option<CpuHeat> {
    None
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn sensor(id: &str, kind: &str, name: &str, raw: Value, text: &str) -> Value {
        json!({"Text": name, "SensorId": id, "Type": kind, "RawValue": raw, "Value": text, "Children": []})
    }
    fn tree(sensors: Vec<Value>) -> Value {
        json!({"Text": "Sensor", "Children": [{"Text": "PC", "Children": [{"Text": "AMD Ryzen", "HardwareId": "/amdcpu/0", "Children": [{"Text": "Temperatures", "Children": sensors}]}]}]})
    }

    #[test]
    fn prefers_the_whole_chip_sensor_on_ryzen() {
        let t = tree(vec![
            sensor("/amdcpu/0/temperature/3", "Temperature", "CCD1 (Tdie)", json!(71.5), "71.5 °C"),
            sensor("/amdcpu/0/temperature/2", "Temperature", "Core (Tctl/Tdie)", json!(64.25), "64.3 °C"),
            sensor("/amdcpu/0/power/0", "Power", "Package", json!(88.0), "88.0 W"),
            sensor("/gpu-nvidia/0/temperature/0", "Temperature", "GPU Core", json!(80.0), "80.0 °C"),
        ]);
        assert_eq!(from_libre(&t), Some(CpuHeat { temperature: 64.25, power: Some(88.0), limit: None, source: "LibreHardwareMonitor" }));
    }

    #[test]
    fn copes_with_older_versions_and_empty_sensors() {
        let t = tree(vec![
            sensor("/amdcpu/0/temperature/0", "Temperature", "Core (Tctl/Tdie)", Value::Null, "45,1 °C"),
            sensor("/amdcpu/0/temperature/1", "Temperature", "CCD1 (Tdie)", json!(0.0), "0.0 °C"),
        ]);
        assert_eq!(from_libre(&t).unwrap().temperature, 45.1);
        // Without its driver the app lists the sensor at zero.
        assert_eq!(from_libre(&tree(vec![sensor("/amdcpu/0/temperature/0", "Temperature", "Core (Tctl/Tdie)", json!(0.0), "0.0 °C")])), None);
    }

    #[test]
    fn reads_plain_and_chunked_pages() {
        assert_eq!(body(b"HTTP/1.1 200 OK\r\nContent-Length: 2\r\n\r\n{}").unwrap(), b"{}");
        assert_eq!(body(b"HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\n3\r\n{\"a\r\n4\r\n\":1}\r\n0\r\n\r\n").unwrap(), b"{\"a\":1}");
        assert_eq!(body(b"HTTP/1.1 401 No\r\n\r\n{}"), None);
        assert_eq!(body(b"HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\nffffffffffffffff\r\n"), None);
    }

    #[test]
    fn asks_a_real_server() {
        use std::io::{Read, Write};
        let server = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let port = server.local_addr().unwrap().port();
        let t = std::thread::spawn(move || {
            let (mut s, _) = server.accept().unwrap();
            let mut ask = vec![];
            loop {
                let mut chunk = [0u8; 512];
                let n = s.read(&mut chunk).unwrap();
                if n == 0 {
                    break;
                }
                ask.extend_from_slice(&chunk[..n]);
                if ask.windows(4).any(|w| w == b"\r\n\r\n") {
                    break;
                }
            }
            let page = tree(vec![sensor("/amdcpu/0/temperature/2", "Temperature", "Core (Tctl/Tdie)", json!(58.0), "")]).to_string();
            write!(s, "HTTP/1.1 200 OK\r\nContent-Length: {}\r\n\r\n{page}", page.len()).unwrap();
            String::from_utf8_lossy(&ask).into_owned()
        });
        let page = get(port, "/data.json").unwrap();
        assert_eq!(from_libre(&serde_json::from_slice(&page).unwrap()).unwrap().temperature, 58.0);
        assert!(t.join().unwrap().starts_with("GET /data.json HTTP/1.1\r\nHost: localhost:"));
    }

    fn core_temp_data(temps: &[f32]) -> Vec<u8> {
        let mut d = vec![0u8; layout::SIZE];
        let mut put = |at: usize, v: [u8; 4]| d[at..at + 4].copy_from_slice(&v);
        put(layout::LIMIT, 95u32.to_le_bytes());
        put(layout::CORES, (temps.len() as u32).to_le_bytes());
        put(layout::CHIPS, 1u32.to_le_bytes());
        for (i, t) in temps.iter().enumerate() {
            put(layout::TEMPS + i * 4, t.to_le_bytes());
        }
        d
    }

    #[test]
    fn reads_core_temp_in_each_of_its_modes() {
        let mut d = core_temp_data(&[51.0, 63.0, 58.0]);
        let r = from_core_temp(&d).unwrap();
        assert_eq!((r.temperature, r.limit), (63.0, Some(95.0)));
        d[layout::BELOW_LIMIT] = 1;
        assert_eq!(from_core_temp(&d).unwrap().temperature, 44.0);
        let mut f = core_temp_data(&[140.0]);
        f[layout::FAHRENHEIT] = 1;
        assert_eq!(from_core_temp(&f).unwrap().temperature, 60.0);
        assert_eq!(from_core_temp(&[0; 10]), None);
    }

    /// Publishes data the way Core Temp does, and reads it back through Windows.
    #[cfg(windows)]
    #[test]
    fn reads_real_shared_memory() {
        use windows::{core::w, Win32::{Foundation::INVALID_HANDLE_VALUE, System::Memory::*}};
        assert_eq!(core_temp(), None);
        let d = core_temp_data(&[61.5, 66.0]);
        unsafe {
            let map = CreateFileMappingW(INVALID_HANDLE_VALUE, None, PAGE_READWRITE, 0, d.len() as u32, w!("CoreTempMappingObjectEx")).unwrap();
            let view = MapViewOfFile(map, FILE_MAP_WRITE, 0, 0, d.len());
            std::ptr::copy_nonoverlapping(d.as_ptr(), view.Value as *mut u8, d.len());
        }
        assert_eq!(core_temp().unwrap().temperature, 66.0);
    }

    /// Core Temp publishes 4-byte aligned fields, so every offset follows
    /// from the ones before it.
    #[test]
    fn core_temp_offsets_add_up() {
        use layout::*;
        assert_eq!(LIMIT, 256 * 4);
        assert_eq!(CORES, LIMIT + 128 * 4);
        assert_eq!(TEMPS, CORES + 8);
        assert_eq!(FAHRENHEIT, TEMPS + 256 * 4 + 4 * 4 + 100);
        assert_eq!(POWER, FAHRENHEIT + 4 + 4 + 128 * 4);
        assert_eq!(SIZE, POWER + 128 * 4);
    }
}
