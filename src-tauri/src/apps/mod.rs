//! The person's programs: finding them, drawing their real icons, opening them.

#[cfg(windows)]
mod windows_shell;

use base64::{engine::general_purpose::STANDARD, Engine};
use serde::{Deserialize, Serialize};
use std::{
    fs,
    hash::{DefaultHasher, Hash, Hasher},
    path::Path,
    sync::Mutex,
};
use tauri::{AppHandle, Manager, State};

#[derive(Serialize, Clone, Debug)]
pub struct InstalledApp {
    /// Windows' own id for the app. Works for desktop and Store apps alike.
    pub id: String,
    pub name: String,
}

#[derive(Deserialize, Clone, Copy, Debug, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    App,
    File,
    Link,
}

#[derive(Default)]
pub struct Catalogue(Mutex<Option<Vec<InstalledApp>>>);

/// Only these may be opened as links. Anything else could run a command.
const SCHEMES: [&str; 6] = ["http://", "https://", "steam://", "com.epicgames.launcher://", "ms-settings:", "mailto:"];

#[tauri::command]
pub async fn list_apps(catalogue: State<'_, Catalogue>, refresh: bool) -> Result<Vec<InstalledApp>, String> {
    if !refresh {
        if let Some(apps) = catalogue.0.lock().unwrap().clone() {
            return Ok(apps);
        }
    }
    let apps = tauri::async_runtime::spawn_blocking(find_apps).await.map_err(|e| e.to_string())??;
    *catalogue.0.lock().unwrap() = Some(apps.clone());
    Ok(apps)
}

fn find_apps() -> Result<Vec<InstalledApp>, String> {
    #[cfg(windows)]
    let mut apps = windows_shell::installed().map_err(|e| format!("Couldn't read your apps: {}", e.message()))?;
    #[cfg(not(windows))]
    let mut apps: Vec<InstalledApp> = vec![];
    apps.retain(|a| worth_listing(a));
    apps.sort_by_key(|a| a.name.to_lowercase());
    apps.dedup_by(|a, b| a.id == b.id);
    Ok(apps)
}

/// The Start menu also holds uninstallers, manuals and web links.
fn worth_listing(app: &InstalledApp) -> bool {
    let (id, name) = (app.id.to_lowercase(), app.name.to_lowercase());
    !app.name.trim().is_empty()
        && !id.starts_with("http")
        && !name.contains("uninstall")
        && ![".chm", ".html", ".htm", ".txt", ".pdf", ".url"].iter().any(|x| id.ends_with(x))
}

/// The shell path for something we can show an icon for.
fn shell_path(kind: Kind, target: &str) -> Option<String> {
    match kind {
        Kind::App => Some(format!("shell:AppsFolder\\{target}")),
        Kind::File => Some(target.replace('/', "\\")),
        Kind::Link => None,
    }
}

/// A PNG as a data URL, or nothing if there is no icon. Icons are kept on
/// disk so each one is only drawn once.
#[tauri::command]
pub async fn icon(app: AppHandle, kind: Kind, target: String) -> Option<String> {
    let path = shell_path(kind, &target)?;
    let cache = app.path().app_cache_dir().ok()?.join("icons");
    tauri::async_runtime::spawn_blocking(move || icon_png(&cache, &path)).await.ok()?.map(|png| {
        format!("data:image/png;base64,{}", STANDARD.encode(png))
    })
}

fn icon_png(cache: &Path, path: &str) -> Option<Vec<u8>> {
    let mut h = DefaultHasher::new();
    path.to_lowercase().hash(&mut h);
    let file = cache.join(format!("{:016x}.png", h.finish()));
    if let Ok(png) = fs::read(&file) {
        return Some(png);
    }
    let png = draw_icon(path)?;
    let _ = fs::create_dir_all(cache).and_then(|_| fs::write(file, &png));
    Some(png)
}

#[cfg(windows)]
fn draw_icon(path: &str) -> Option<Vec<u8>> {
    let (w, h, rgba) = windows_shell::icon(path, 96).ok()?;
    encode_png(w, h, &rgba)
}

#[cfg(not(windows))]
fn draw_icon(_: &str) -> Option<Vec<u8>> {
    None
}

#[cfg_attr(not(windows), allow(dead_code))]
fn encode_png(w: u32, h: u32, rgba: &[u8]) -> Option<Vec<u8>> {
    let mut out = vec![];
    let mut e = png::Encoder::new(&mut out, w, h);
    e.set_color(png::ColorType::Rgba);
    e.set_depth(png::BitDepth::Eight);
    e.write_header().ok()?.write_image_data(rgba).ok()?;
    Some(out)
}

#[tauri::command]
pub async fn launch(kind: Kind, target: String) -> Result<(), String> {
    check(kind, &target)?;
    let path = match kind {
        Kind::Link => target,
        _ => shell_path(kind, &target).unwrap_or(target),
    };
    tauri::async_runtime::spawn_blocking(move || crate::shell::open(&path, None)).await.map_err(|e| e.to_string())?
}

fn check(kind: Kind, target: &str) -> Result<(), String> {
    match kind {
        Kind::Link if !SCHEMES.iter().any(|s| target.to_lowercase().starts_with(s)) => {
            Err("Only web addresses and game launcher links can be opened.".into())
        }
        Kind::File if !Path::new(target).exists() => {
            Err("That file or folder isn't there any more. Edit the shortcut to point to its new place.".into())
        }
        Kind::App if target.is_empty() || target.contains(['"', '\n', '\r']) => Err("That app can't be opened.".into()),
        _ => Ok(()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_opens_safe_links() {
        assert!(check(Kind::Link, "https://example.com").is_ok());
        assert!(check(Kind::Link, "steam://rungameid/108600").is_ok());
        assert!(check(Kind::Link, "file:///C:/Windows/System32/cmd.exe").is_err());
        assert!(check(Kind::Link, "javascript:alert(1)").is_err());
        assert!(check(Kind::File, "/no/such/place").is_err());
    }

    #[test]
    fn hides_uninstallers_and_manuals() {
        let app = |id: &str, name: &str| InstalledApp { id: id.into(), name: name.into() };
        assert!(worth_listing(&app("Valve.Steam", "Steam")));
        assert!(!worth_listing(&app("x.exe", "Uninstall Steam")));
        assert!(!worth_listing(&app("https://help", "Help")));
        assert!(!worth_listing(&app("C:\\a\\manual.pdf", "Manual")));
    }

    #[cfg(windows)]
    #[test]
    fn draws_a_real_icon() {
        let (w, h, rgba) = windows_shell::icon("C:\\windows\\system32\\notepad.exe", 48).expect("icon");
        println!("icon {w}x{h}");
        assert_eq!(rgba.len() as u32, w * h * 4);
        assert!(rgba.chunks(4).any(|p| p[3] > 0), "something is drawn");
        assert!(encode_png(w, h, &rgba).unwrap().starts_with(b"\x89PNG"));
    }

    #[cfg(windows)]
    #[test]
    fn listing_apps_does_not_crash() {
        println!("{:?}", find_apps().map(|a| a.len()));
    }
}
