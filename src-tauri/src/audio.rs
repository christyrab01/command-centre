use serde::Serialize;
use std::{
    fs::{self, File, OpenOptions},
    io,
    path::{Path, PathBuf},
    sync::atomic::{AtomicU64, Ordering},
    time::{SystemTime, UNIX_EPOCH},
};
use tauri::{AppHandle, Manager};

static NEXT_ID: AtomicU64 = AtomicU64::new(0);

#[derive(Serialize)]
pub struct Track {
    id: String,
    name: String,
    extension: String,
}

fn folder(app: &AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_data_dir()
        .map(|path| path.join("audio"))
        .map_err(|error| format!("Couldn't locate the audio library: {error}"))
}

fn valid_id(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 80
        && id
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || byte == b'-')
}

fn valid_extension(extension: &str) -> bool {
    matches!(extension, "mp3" | "wav" | "ogg")
}

fn track_path(folder: &Path, id: &str, extension: &str) -> Result<PathBuf, String> {
    if !valid_id(id) || !valid_extension(extension) {
        return Err("That audio track reference is not valid.".into());
    }
    Ok(folder.join(format!("{id}.{extension}")))
}

#[tauri::command]
pub async fn import_audio(app: AppHandle, source: PathBuf) -> Result<Track, String> {
    tauri::async_runtime::spawn_blocking(move || import_audio_file(app, source))
        .await
        .map_err(|error| format!("Audio import worker failed: {error}"))?
}

fn import_audio_file(app: AppHandle, source: PathBuf) -> Result<Track, String> {
    let extension = source
        .extension()
        .and_then(|value| value.to_str())
        .map(str::to_ascii_lowercase)
        .filter(|value| valid_extension(value))
        .ok_or("Choose an MP3, WAV or OGG audio file.")?;
    let name = source
        .file_name()
        .map(|value| value.to_string_lossy().into_owned())
        .filter(|value| !value.is_empty())
        .ok_or("That audio file has no usable file name.")?;
    let metadata =
        fs::metadata(&source).map_err(|error| format!("Couldn't read {name}: {error}"))?;
    if !metadata.is_file() {
        return Err("Choose an audio file, not a folder.".into());
    }
    let directory = folder(&app)?;
    fs::create_dir_all(&directory)
        .map_err(|error| format!("Couldn't create the audio library: {error}"))?;
    let mut input =
        File::open(&source).map_err(|error| format!("Couldn't open {name}: {error}"))?;

    for _ in 0..8 {
        let timestamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map_err(|error| format!("Couldn't identify the imported audio: {error}"))?
            .as_nanos();
        let id = format!(
            "{timestamp:x}-{:x}-{:x}",
            std::process::id(),
            NEXT_ID.fetch_add(1, Ordering::Relaxed)
        );
        let path = track_path(&directory, &id, &extension)?;
        let mut output = match OpenOptions::new().write(true).create_new(true).open(&path) {
            Ok(file) => file,
            Err(error) if error.kind() == io::ErrorKind::AlreadyExists => continue,
            Err(error) => return Err(format!("Couldn't add {name} to the audio library: {error}")),
        };
        if let Err(error) = io::copy(&mut input, &mut output) {
            drop(output);
            return match fs::remove_file(&path) {
                Ok(()) => Err(format!("Couldn't copy {name} into the audio library: {error}")),
                Err(cleanup) => Err(format!("Couldn't copy {name} into the audio library: {error}; the partial file also couldn't be removed: {cleanup}")),
            };
        }
        return Ok(Track {
            id,
            name,
            extension,
        });
    }
    Err("Couldn't create a unique audio track name. Try importing the file again.".into())
}

#[tauri::command]
pub async fn audio_path(app: AppHandle, id: String, extension: String) -> Result<String, String> {
    let path = track_path(&folder(&app)?, &id, &extension)?;
    if !path.is_file() {
        return Err("That audio file is no longer in the local library.".into());
    }
    Ok(path.to_string_lossy().into_owned())
}

#[tauri::command]
pub async fn remove_audio(app: AppHandle, id: String, extension: String) -> Result<(), String> {
    let path = track_path(&folder(&app)?, &id, &extension)?;
    fs::remove_file(path).map_err(|error| format!("Couldn't remove that audio file: {error}"))
}

#[cfg(test)]
mod tests {
    use super::{track_path, valid_extension, valid_id};
    use std::path::Path;

    #[test]
    fn only_supported_extensions_and_safe_ids_are_accepted() {
        assert!(valid_extension("mp3"));
        assert!(valid_extension("wav"));
        assert!(valid_extension("ogg"));
        assert!(!valid_extension("flac"));
        assert!(valid_id("track-19"));
        assert!(!valid_id("../track"));
        assert!(!valid_id(""));
    }

    #[test]
    fn track_path_cannot_escape_the_library() {
        assert_eq!(
            track_path(Path::new("audio"), "track-19", "ogg").unwrap(),
            Path::new("audio/track-19.ogg")
        );
        assert!(track_path(Path::new("audio"), "../track", "ogg").is_err());
        assert!(track_path(Path::new("audio"), "track-19", "exe").is_err());
    }
}
