//! Installed games from Steam and Epic, read from the launchers' own files.
//! Nothing is sent anywhere and no sign-in is needed.
//!
//! To support another launcher, add a file with a `find()` that returns
//! `Vec<Game>` and list it in `find_all`.

mod epic;
mod steam;
mod vdf;

use serde::Serialize;

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Game {
    /// `launcher:number`, unique across launchers.
    pub id: String,
    pub name: String,
    pub launcher: &'static str,
    /// The link that starts it through its launcher.
    pub link: String,
    pub size: u64,
    /// Milliseconds since 1970, when the launcher records it.
    pub last_played: Option<u64>,
}

fn find_all() -> Vec<Game> {
    let mut games = steam::find();
    games.extend(epic::find());
    games.sort_by(|a, b| b.last_played.cmp(&a.last_played).then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase())));
    games
}

#[tauri::command]
pub async fn list_games() -> Result<Vec<Game>, String> {
    tauri::async_runtime::spawn_blocking(find_all).await.map_err(|e| e.to_string())
}

/// Cover art the launcher has already saved on this PC, as a data URL.
#[tauri::command]
pub async fn game_cover(id: String) -> Option<String> {
    let app = id.strip_prefix("steam:")?.to_string();
    tauri::async_runtime::spawn_blocking(move || steam::cover(&app)).await.ok()?
}
