use super::{vdf, Game};
use base64::{engine::general_purpose::STANDARD, Engine};
use std::{collections::HashSet, fs, path::{Path, PathBuf}};

/// Tools Steam installs beside games.
const TOOLS: [&str; 4] = ["228980", "250820", "1070560", "1391110"];

#[cfg(windows)]
fn root() -> Option<PathBuf> {
    use winreg::{enums::*, RegKey};
    let read = |hive, key: &str, value: &str| -> Option<String> { RegKey::predef(hive).open_subkey(key).ok()?.get_value(value).ok() };
    read(HKEY_CURRENT_USER, "Software\\Valve\\Steam", "SteamPath")
        .or_else(|| read(HKEY_LOCAL_MACHINE, "SOFTWARE\\WOW6432Node\\Valve\\Steam", "InstallPath"))
        .map(PathBuf::from)
        .filter(|p| p.is_dir())
}

#[cfg(not(windows))]
fn root() -> Option<PathBuf> {
    let p = PathBuf::from(std::env::var_os("HOME")?).join(".steam/steam");
    p.is_dir().then_some(p)
}

pub fn find() -> Vec<Game> {
    root().map_or_else(Vec::new, |r| find_in(&r))
}

fn find_in(root: &Path) -> Vec<Game> {
    let mut libraries = vec![root.to_path_buf()];
    if let Ok(text) = fs::read_to_string(root.join("steamapps/libraryfolders.vdf")) {
        if let Some(list) = vdf::parse(&text).get("libraryfolders") {
            libraries.extend(list.groups().filter_map(|g| g.text("path")).map(PathBuf::from));
        }
    }
    let mut seen = HashSet::new();
    libraries
        .iter()
        .filter_map(|l| fs::read_dir(l.join("steamapps")).ok())
        .flatten()
        .flatten()
        .filter(|f| {
            let n = f.file_name();
            let n = n.to_string_lossy();
            n.starts_with("appmanifest_") && n.ends_with(".acf")
        })
        .filter_map(|f| game(&fs::read_to_string(f.path()).ok()?))
        .filter(|g| seen.insert(g.id.clone()))
        .collect()
}

fn game(manifest: &str) -> Option<Game> {
    let v = vdf::parse(manifest);
    let s = v.get("AppState")?;
    let id = s.text("appid").filter(|i| i.bytes().all(|b| b.is_ascii_digit()))?;
    let name = s.text("name")?.trim();
    // Bit 4 means fully installed.
    let installed = s.text("StateFlags").and_then(|f| f.parse::<u32>().ok()).is_none_or(|f| f & 4 != 0);
    if !installed || name.is_empty() || TOOLS.contains(&id) || name.starts_with("Proton ") || name.starts_with("Steam Linux Runtime") {
        return None;
    }
    Some(Game {
        id: format!("steam:{id}"),
        name: name.to_string(),
        launcher: "Steam",
        link: format!("steam://rungameid/{id}"),
        size: s.text("SizeOnDisk").and_then(|x| x.parse().ok()).unwrap_or(0),
        last_played: s.text("LastPlayed").and_then(|x| x.parse::<u64>().ok()).filter(|t| *t > 0).map(|t| t * 1000),
    })
}

pub fn cover(id: &str) -> Option<String> {
    if id.is_empty() || !id.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    let file = cover_file(&root()?.join("appcache/librarycache"), id)?;
    Some(format!("data:image/jpeg;base64,{}", STANDARD.encode(fs::read(file).ok()?)))
}

/// Steam has kept covers in three places over the years.
fn cover_file(cache: &Path, id: &str) -> Option<PathBuf> {
    let old = cache.join(format!("{id}_library_600x900.jpg"));
    if old.is_file() {
        return Some(old);
    }
    let is_cover = |p: &Path| {
        p.file_name().is_some_and(|n| {
            let n = n.to_string_lossy();
            n.ends_with(".jpg") && (n.starts_with("library_600x900") || n.starts_with("library_capsule"))
        })
    };
    let mut folders = vec![cache.join(id)];
    folders.extend(fs::read_dir(cache.join(id)).ok()?.flatten().map(|e| e.path()).filter(|p| p.is_dir()));
    folders.iter().filter_map(|f| fs::read_dir(f).ok()).flatten().flatten().map(|e| e.path()).find(|p| is_cover(p))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finds_games_across_libraries() {
        let dir = std::env::temp_dir().join(format!("cc-steam-{}", std::process::id()));
        let (a, b) = (dir.join("main"), dir.join("second"));
        for d in [&a, &b] {
            fs::create_dir_all(d.join("steamapps")).unwrap();
        }
        let path = b.to_string_lossy().replace('\\', "\\\\");
        fs::write(a.join("steamapps/libraryfolders.vdf"), format!("\"libraryfolders\" {{ \"1\" {{ \"path\" \"{path}\" }} }}")).unwrap();
        let acf = |id: &str, name: &str, flags: u8, played: u64| format!("\"AppState\" {{ \"appid\" \"{id}\" \"name\" \"{name}\" \"StateFlags\" \"{flags}\" \"SizeOnDisk\" \"5000\" \"LastPlayed\" \"{played}\" }}");
        fs::write(a.join("steamapps/appmanifest_10.acf"), acf("10", "First", 4, 1_700_000_000)).unwrap();
        fs::write(a.join("steamapps/appmanifest_228980.acf"), acf("228980", "Steamworks Common Redistributables", 4, 0)).unwrap();
        fs::write(b.join("steamapps/appmanifest_20.acf"), acf("20", "Second", 4, 0)).unwrap();
        fs::write(b.join("steamapps/appmanifest_30.acf"), acf("30", "Half downloaded", 2, 0)).unwrap();
        let mut found = find_in(&a);
        found.sort_by(|x, y| x.id.cmp(&y.id));
        assert_eq!(found.iter().map(|g| g.name.as_str()).collect::<Vec<_>>(), ["First", "Second"]);
        assert_eq!(found[0].last_played, Some(1_700_000_000_000));
        assert_eq!(found[1].last_played, None);
        assert_eq!(found[1].link, "steam://rungameid/20");

        let cache = dir.join("cache");
        fs::create_dir_all(cache.join("10/abc123")).unwrap();
        fs::write(cache.join("10/abc123/library_600x900.jpg"), b"x").unwrap();
        assert!(cover_file(&cache, "10").is_some());
        assert!(cover_file(&cache, "20").is_none());
        fs::remove_dir_all(dir).unwrap();
    }
}
