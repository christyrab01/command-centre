//! Saves the person's settings and content as plain JSON in the app's own
//! folder. Writes go to a temporary file first and then replace the old one,
//! so a power cut can never leave a half-written file behind.

use serde_json::{json, Value};
use std::{fs, io::Write, path::{Path, PathBuf}};
use tauri::{AppHandle, Manager};

const DOCUMENTS: [&str; 2] = ["config", "library"];

fn folder(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_config_dir().map_err(|e| e.to_string())?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}

fn known(name: &str) -> Result<(), String> {
    DOCUMENTS.contains(&name).then_some(()).ok_or_else(|| format!("Unknown document {name}"))
}

fn parse(path: &Path) -> Option<Value> {
    serde_json::from_slice(&fs::read(path).ok()?).ok()
}

/// Reads a document. If the file is damaged, falls back to the previous save
/// and keeps the damaged copy beside it instead of throwing it away.
pub fn read(dir: &Path, name: &str) -> Option<Value> {
    let main = dir.join(format!("{name}.json"));
    if let Some(value) = parse(&main) {
        return Some(value);
    }
    if main.exists() {
        let _ = fs::rename(&main, dir.join(format!("{name}.damaged.json")));
    }
    parse(&dir.join(format!("{name}.previous.json")))
}

pub fn write(dir: &Path, name: &str, value: &Value) -> std::io::Result<()> {
    let main = dir.join(format!("{name}.json"));
    let temp = dir.join(format!("{name}.saving"));
    let mut file = fs::File::create(&temp)?;
    file.write_all(&serde_json::to_vec_pretty(value)?)?;
    file.sync_all()?;
    drop(file);
    if main.exists() {
        let _ = fs::copy(&main, dir.join(format!("{name}.previous.json")));
    }
    fs::rename(temp, main)
}

/// Used at start-up, before the interface exists.
pub fn peek(app: &AppHandle, name: &str) -> Option<Value> {
    read(&folder(app).ok()?, name)
}

/// Saves something of the app's own that the interface doesn't edit.
pub fn keep(app: &AppHandle, name: &str, value: &impl serde::Serialize) {
    if let (Ok(dir), Ok(value)) = (folder(app), serde_json::to_value(value)) {
        let _ = write(&dir, name, &value);
    }
}

#[tauri::command]
pub async fn load_document(app: AppHandle, name: String) -> Result<Option<Value>, String> {
    known(&name)?;
    Ok(read(&folder(&app)?, &name))
}

#[tauri::command]
pub async fn save_document(app: AppHandle, name: String, value: Value) -> Result<(), String> {
    known(&name)?;
    write(&folder(&app)?, &name, &value).map_err(|e| format!("Couldn't save {name}: {e}"))
}

#[tauri::command]
pub async fn export_backup(app: AppHandle, path: PathBuf) -> Result<(), String> {
    let dir = folder(&app)?;
    let backup = json!({
        "app": "command-centre",
        "config": read(&dir, "config"),
        "library": read(&dir, "library"),
    });
    fs::write(&path, serde_json::to_vec_pretty(&backup).map_err(|e| e.to_string())?)
        .map_err(|e| format!("Couldn't write the backup: {e}"))
}

#[tauri::command]
pub async fn import_backup(path: PathBuf) -> Result<Value, String> {
    let value = parse(&path).ok_or("That file isn't a readable backup.")?;
    if value.get("app").and_then(Value::as_str) != Some("command-centre") {
        return Err("That file isn't a Command Centre backup.".into());
    }
    Ok(value)
}

#[tauri::command]
pub async fn open_data_folder(app: AppHandle) -> Result<(), String> {
    crate::shell::open(&folder(&app)?.to_string_lossy(), None)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keeps_the_previous_save_when_the_file_is_damaged() {
        let dir = std::env::temp_dir().join(format!("cc-store-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        write(&dir, "config", &json!({"n": 1})).unwrap();
        write(&dir, "config", &json!({"n": 2})).unwrap();
        assert_eq!(read(&dir, "config").unwrap()["n"], 2);
        fs::write(dir.join("config.json"), b"{ \"n\": ").unwrap();
        assert_eq!(read(&dir, "config").unwrap()["n"], 1);
        assert!(dir.join("config.damaged.json").exists());
        fs::remove_dir_all(dir).unwrap();
    }
}
