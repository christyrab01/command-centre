use super::Game;
use serde_json::Value;
use std::{fs, path::{Path, PathBuf}};

fn folder() -> PathBuf {
    let data = std::env::var_os("ProgramData").unwrap_or_else(|| "C:\\ProgramData".into());
    Path::new(&data).join("Epic/EpicGamesLauncher/Data/Manifests")
}

pub fn find() -> Vec<Game> {
    let Ok(files) = fs::read_dir(folder()) else { return vec![] };
    files
        .flatten()
        .map(|f| f.path())
        .filter(|p| p.extension().is_some_and(|e| e == "item"))
        .filter_map(|p| game(&serde_json::from_slice(&fs::read(p).ok()?).ok()?))
        .collect()
}

fn game(v: &Value) -> Option<Game> {
    let text = |k: &str| v.get(k).and_then(Value::as_str).filter(|s| !s.is_empty());
    let is_game = v
        .get("AppCategories")
        .and_then(Value::as_array)
        .is_some_and(|c| c.iter().any(|x| x.as_str() == Some("games")) && !c.iter().any(|x| x.as_str() == Some("addons")));
    if !is_game || v.get("bIsIncompleteInstall").and_then(Value::as_bool) == Some(true) {
        return None;
    }
    let app = text("AppName")?;
    let safe = |s: &str| s.bytes().all(|b| b.is_ascii_alphanumeric() || b"-_.".contains(&b));
    if !safe(app) {
        return None;
    }
    // The full form also works for games the short form can't start.
    let target = match (text("CatalogNamespace"), text("CatalogItemId")) {
        (Some(ns), Some(item)) if safe(ns) && safe(item) => format!("{ns}%3A{item}%3A{app}"),
        _ => app.to_string(),
    };
    Some(Game {
        id: format!("epic:{app}"),
        name: text("DisplayName")?.to_string(),
        launcher: "Epic",
        link: format!("com.epicgames.launcher://apps/{target}?action=launch&silent=true"),
        size: v.get("InstallSize").and_then(Value::as_u64).unwrap_or(0),
        last_played: None,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn reads_games_and_skips_the_rest() {
        let g = game(&json!({"AppName": "Ginger", "DisplayName": "A Game", "CatalogNamespace": "ns1", "CatalogItemId": "it2", "InstallSize": 42, "AppCategories": ["public", "games", "applications"]})).unwrap();
        assert_eq!(g.link, "com.epicgames.launcher://apps/ns1%3Ait2%3AGinger?action=launch&silent=true");
        assert_eq!(g.size, 42);
        assert!(game(&json!({"AppName": "UE", "DisplayName": "Engine", "AppCategories": ["engines"]})).is_none());
        assert!(game(&json!({"AppName": "x\" & calc", "DisplayName": "Bad", "AppCategories": ["games"]})).is_none());
    }
}
