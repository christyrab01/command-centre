//! What is inside this PC, found without asking the person anything and
//! without administrator rights.

use serde::Serialize;

#[derive(Serialize, Clone, Debug, Default, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Chip {
    /// "AMD", "Intel" or empty.
    pub maker: &'static str,
    /// AMD's design generation, such as "Zen 4".
    pub generation: Option<&'static str>,
    /// The highest temperature its maker rates it for.
    pub limit: Option<f32>,
}

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct MemoryStick {
    pub size: u64,
    pub kind: Option<&'static str>,
    /// Megatransfers a second, as it runs now.
    pub speed: Option<u32>,
    pub maker: String,
    pub part: String,
}

#[derive(Serialize, Clone, Debug, Default, PartialEq)]
pub struct Board {
    pub name: Option<String>,
    pub bios: Option<String>,
    pub memory: Vec<MemoryStick>,
}

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Disk {
    pub name: String,
    pub size: u64,
    pub temperature: Option<f32>,
    /// Where the drive itself says it is too hot.
    pub limit: Option<f32>,
}

pub fn chip(name: &str) -> Chip {
    #[cfg(target_arch = "x86_64")]
    {
        use std::arch::x86_64::__cpuid;
        let (a, b) = (__cpuid(0), __cpuid(1));
        let vendor: Vec<u8> = [a.ebx, a.edx, a.ecx].iter().flat_map(|r| r.to_le_bytes()).collect();
        let base = (b.eax >> 8) & 0xf;
        let family = if base == 0xf { base + ((b.eax >> 20) & 0xff) } else { base };
        let model = ((b.eax >> 4) & 0xf) | if base >= 6 { (b.eax >> 12) & 0xf0 } else { 0 };
        match vendor.as_slice() {
            b"AuthenticAMD" => Chip { maker: "AMD", generation: zen(family, model), limit: ryzen_limit(name) },
            b"GenuineIntel" => Chip { maker: "Intel", ..Default::default() },
            _ => Chip::default(),
        }
    }
    #[cfg(not(target_arch = "x86_64"))]
    {
        let _ = name;
        Chip::default()
    }
}

/// Follows the ranges the Linux kernel uses to tell AMD generations apart.
fn zen(family: u32, model: u32) -> Option<&'static str> {
    Some(match (family, model) {
        (0x17, 0x00..=0x2f | 0x50..=0x5f) => "Zen",
        (0x17, 0x30..=0x4f | 0x60..=0x7f | 0x90..=0x91 | 0xa0..=0xaf) => "Zen 2",
        (0x19, 0x00..=0x0f | 0x20..=0x5f) => "Zen 3",
        (0x19, 0x10..=0x1f | 0x60..=0xaf) => "Zen 4",
        (0x1a, 0x00..=0x2f | 0x40..=0x4f | 0x60..=0x7f) => "Zen 5",
        (0x1a, 0x50..=0x5f | 0x80..=0xaf | 0xc0..=0xcf) => "Zen 6",
        _ => return None,
    })
}

/// AMD's published maximum for desktop chips we are sure of. Others get none,
/// and the warning then uses a general value.
fn ryzen_limit(name: &str) -> Option<f32> {
    let model = name.split_whitespace().find(|w| w.len() >= 4 && w[..4.min(w.len())].bytes().all(|b| b.is_ascii_digit()))?;
    let (number, suffix) = (model[..4].parse::<u32>().ok()?, &model[4..]);
    // Laptop chips (HX, HS, U) have limits of their own.
    if !matches!(suffix, "" | "X" | "XT" | "X3D" | "G") || name.contains(" AI ") {
        return None;
    }
    match (number, suffix) {
        (5800 | 5900 | 5950, "X" | "X3D") => Some(90.0),
        (7600..=7950, "X3D") => Some(89.0),
        (7600..=7950 | 9600..=9950, _) => Some(95.0),
        _ => None,
    }
}

/* ---------- motherboard and memory ---------- */

pub fn board() -> Board {
    firmware_table().map(|t| parse_smbios(&t)).unwrap_or_default()
}

#[cfg(windows)]
fn firmware_table() -> Option<Vec<u8>> {
    use windows::Win32::System::SystemInformation::{GetSystemFirmwareTable, FIRMWARE_TABLE_PROVIDER};
    const RSMB: FIRMWARE_TABLE_PROVIDER = FIRMWARE_TABLE_PROVIDER(u32::from_be_bytes(*b"RSMB"));
    unsafe {
        let size = GetSystemFirmwareTable(RSMB, 0, None) as usize;
        let mut raw = vec![0u8; size];
        let got = GetSystemFirmwareTable(RSMB, 0, Some(&mut raw)) as usize;
        // Eight bytes of heading come before the table itself.
        (got == size && size > 8).then(|| raw.split_off(8))
    }
}

#[cfg(not(windows))]
fn firmware_table() -> Option<Vec<u8>> {
    std::fs::read("/sys/firmware/dmi/tables/DMI").ok()
}

/// The table every motherboard gives the system: a run of entries, each a
/// fixed part followed by its text.
fn parse_smbios(table: &[u8]) -> Board {
    let mut out = Board::default();
    let mut at = 0;
    while at + 4 <= table.len() {
        let (kind, len) = (table[at], table[at + 1] as usize);
        if len < 4 || at + len > table.len() || kind == 127 {
            break;
        }
        let entry = &table[at..at + len];
        let mut end = at + len;
        while end + 1 < table.len() && (table[end] != 0 || table[end + 1] != 0) {
            end += 1;
        }
        let strings: Vec<&[u8]> = table[at + len..end.min(table.len())].split(|b| *b == 0).collect();
        let text = |field: usize| -> Option<String> {
            let i = *entry.get(field)? as usize;
            let s = String::from_utf8_lossy(strings.get(i.checked_sub(1)?)?).trim().to_string();
            (!s.is_empty() && !["To Be Filled By O.E.M.", "Default string", "Unknown", "Not Specified"].contains(&s.as_str())).then_some(s)
        };
        match kind {
            0 => out.bios = text(0x05),
            2 if out.name.is_none() => {
                out.name = text(0x05).map(|p| match text(0x04) {
                    Some(m) if !p.starts_with(&m) => format!("{} {p}", short_maker(&m)),
                    _ => p,
                })
            }
            17 => out.memory.extend(memory_stick(entry, &text)),
            _ => {}
        }
        at = end + 2;
    }
    out
}

fn short_maker(m: &str) -> &str {
    let l = m.to_lowercase();
    if l.starts_with("asus") { "ASUS" }
    else if l.starts_with("micro-star") { "MSI" }
    else if l.starts_with("gigabyte") { "Gigabyte" }
    else { m }
}

fn memory_stick(e: &[u8], text: &dyn Fn(usize) -> Option<String>) -> Option<MemoryStick> {
    let u16_at = |i: usize| Some(u16::from_le_bytes(e.get(i..i + 2)?.try_into().ok()?));
    let u32_at = |i: usize| Some(u32::from_le_bytes(e.get(i..i + 4)?.try_into().ok()?));
    let size = match u16_at(0x0c)? {
        0 | 0xffff => return None, // empty slot
        0x7fff => u32_at(0x1c)? as u64 * (1 << 20),
        kb if kb & 0x8000 != 0 => (kb & 0x7fff) as u64 * 1024,
        mb => mb as u64 * (1 << 20),
    };
    let known = |s: Option<u16>| s.filter(|s| *s > 0 && *s != 0xffff).map(u32::from);
    Some(MemoryStick {
        size,
        kind: match e.get(0x12)? {
            0x18 => Some("DDR3"),
            0x1a => Some("DDR4"),
            0x22 => Some("DDR5"),
            0x1e => Some("LPDDR4"),
            0x23 => Some("LPDDR5"),
            _ => None,
        },
        speed: known(u16_at(0x20)).or_else(|| known(u16_at(0x15))),
        maker: text(0x17).unwrap_or_default(),
        part: text(0x1a).unwrap_or_default(),
    })
}

/* ---------- drives ---------- */

#[cfg(not(windows))]
pub fn disks() -> Vec<Disk> {
    vec![]
}

/// Asks each drive about itself. Opening it without read or write access is
/// enough for that, and needs no administrator rights.
#[cfg(windows)]
pub fn disks() -> Vec<Disk> {
    use std::{ffi::c_void, mem::size_of};
    use windows::{
        core::HSTRING,
        Win32::{
            Foundation::{CloseHandle, HANDLE},
            Storage::FileSystem::{CreateFileW, BusTypeUsb, FILE_FLAGS_AND_ATTRIBUTES, FILE_SHARE_READ, FILE_SHARE_WRITE, OPEN_EXISTING},
            System::{Ioctl::*, IO::DeviceIoControl},
        },
    };

    /// 8-byte storage so any answer is aligned.
    fn ask(h: HANDLE, code: u32, input: Option<&STORAGE_PROPERTY_QUERY>) -> Option<Vec<u64>> {
        let mut out = vec![0u64; 256];
        let mut got = 0u32;
        let (p, n) = input.map_or((None, 0), |q| (Some(q as *const _ as *const c_void), size_of::<STORAGE_PROPERTY_QUERY>() as u32));
        unsafe { DeviceIoControl(h, code, p, n, Some(out.as_mut_ptr() as _), (out.len() * 8) as u32, Some(&mut got), None) }.ok()?;
        (got > 0).then_some(out)
    }
    let property = |id| STORAGE_PROPERTY_QUERY { PropertyId: id, QueryType: PropertyStandardQuery, AdditionalParameters: [0] };

    let mut found = vec![];
    for i in 0..16 {
        let path = HSTRING::from(format!(r"\\.\PhysicalDrive{i}"));
        let Ok(h) = (unsafe { CreateFileW(&path, 0, FILE_SHARE_READ | FILE_SHARE_WRITE, None, OPEN_EXISTING, FILE_FLAGS_AND_ATTRIBUTES(0), None) }) else { continue };
        let about = ask(h, IOCTL_STORAGE_QUERY_PROPERTY, Some(&property(StorageDeviceProperty)));
        let shape = ask(h, IOCTL_DISK_GET_DRIVE_GEOMETRY_EX, None);
        let heat = ask(h, IOCTL_STORAGE_QUERY_PROPERTY, Some(&property(StorageDeviceTemperatureProperty)));
        let _ = unsafe { CloseHandle(h) };

        let Some(about) = about else { continue };
        let d = unsafe { &*(about.as_ptr() as *const STORAGE_DEVICE_DESCRIPTOR) };
        if d.BusType == BusTypeUsb {
            continue;
        }
        let bytes = unsafe { std::slice::from_raw_parts(about.as_ptr() as *const u8, about.len() * 8) };
        let start = d.ProductIdOffset as usize;
        let name = match (start > 0).then(|| bytes.get(start..)).flatten() {
            Some(b) => String::from_utf8_lossy(&b[..b.iter().position(|c| *c == 0).unwrap_or(0)]).trim().to_string(),
            None => String::new(),
        };
        let size = shape.map_or(0, |s| unsafe { &*(s.as_ptr() as *const DISK_GEOMETRY_EX) }.DiskSize as u64);
        let (mut temperature, mut limit) = (None, None);
        if let Some(t) = &heat {
            let t = unsafe { &*(t.as_ptr() as *const STORAGE_TEMPERATURE_DATA_DESCRIPTOR) };
            let real = |v: i16| (1..125).contains(&v).then_some(v as f32);
            if t.InfoCount > 0 {
                temperature = real(t.TemperatureInfo[0].Temperature);
            }
            limit = real(t.WarningTemperature);
        }
        found.push(Disk { name: if name.is_empty() { format!("Drive {i}") } else { name }, size, temperature, limit });
    }
    found
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn knows_amd_generations() {
        assert_eq!(zen(0x17, 0x71), Some("Zen 2")); // Ryzen 3000
        assert_eq!(zen(0x19, 0x21), Some("Zen 3")); // Ryzen 5000
        assert_eq!(zen(0x19, 0x61), Some("Zen 4")); // Ryzen 7000
        assert_eq!(zen(0x1a, 0x44), Some("Zen 5")); // Ryzen 9000
        assert_eq!(zen(0x06, 0x9e), None);
    }

    #[test]
    fn uses_amds_own_limits_and_never_guesses() {
        assert_eq!(ryzen_limit("AMD Ryzen 7 7800X3D 8-Core Processor"), Some(89.0));
        assert_eq!(ryzen_limit("AMD Ryzen 9 7950X 16-Core Processor"), Some(95.0));
        assert_eq!(ryzen_limit("AMD Ryzen 7 5800X 8-Core Processor"), Some(90.0));
        assert_eq!(ryzen_limit("AMD Ryzen 7 9800X3D 8-Core Processor"), Some(95.0));
        assert_eq!(ryzen_limit("AMD Ryzen 9 7945HX with Radeon Graphics"), None);
        assert_eq!(ryzen_limit("AMD Ryzen 5 3600 6-Core Processor"), None);
        assert_eq!(ryzen_limit(""), None);
    }

    fn entry(kind: u8, body: &[(usize, &[u8])], len: usize, strings: &[&str]) -> Vec<u8> {
        let mut e = vec![0u8; len];
        e[0] = kind;
        e[1] = len as u8;
        for (at, v) in body {
            e[*at..*at + v.len()].copy_from_slice(v);
        }
        for s in strings {
            e.extend_from_slice(s.as_bytes());
            e.push(0);
        }
        if strings.is_empty() {
            e.push(0);
        }
        e.push(0);
        e
    }

    #[test]
    fn reads_board_and_memory() {
        let stick = |mb: u16| entry(17, &[(0x0c, &mb.to_le_bytes()), (0x12, &[0x22]), (0x15, &5600u16.to_le_bytes()), (0x17, &[1]), (0x1a, &[2]), (0x20, &6000u16.to_le_bytes())], 0x28, &["Corsair", "CMK32GX5M2 "]);
        let mut t = entry(0, &[(5, &[1])], 24, &["1.80"]);
        t.extend(entry(2, &[(4, &[1]), (5, &[2])], 15, &["Micro-Star International Co., Ltd.", "MAG B650 TOMAHAWK WIFI"]));
        t.extend(stick(16384));
        t.extend(stick(0)); // an empty slot
        t.extend(stick(16384));
        t.extend(entry(17, &[(0x0c, &0x7fffu16.to_le_bytes()), (0x1c, &65536u32.to_le_bytes()), (0x12, &[0x1a])], 0x28, &[]));
        t.extend(entry(127, &[], 4, &[]));
        let b = parse_smbios(&t);
        assert_eq!(b.name.as_deref(), Some("MSI MAG B650 TOMAHAWK WIFI"));
        assert_eq!(b.bios.as_deref(), Some("1.80"));
        assert_eq!(b.memory.len(), 3);
        assert_eq!(b.memory[0], MemoryStick { size: 16 << 30, kind: Some("DDR5"), speed: Some(6000), maker: "Corsair".into(), part: "CMK32GX5M2".into() });
        assert_eq!((b.memory[2].size, b.memory[2].speed), (64 << 30, None));
    }

    #[test]
    fn survives_a_broken_table() {
        parse_smbios(&[17, 255, 0]);
        parse_smbios(&[17, 4, 0, 0, 0xff]);
        parse_smbios(&[2, 6, 0, 0, 9, 9, 0, 0]);
        for n in 0..64 {
            parse_smbios(&vec![n as u8; n]);
        }
    }

    #[test]
    fn describes_the_machine_running_the_tests() {
        println!("{:?}\n{:?}\n{:?}", chip("test"), board(), disks());
    }
}
