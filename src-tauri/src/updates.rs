//! Finds newer versions on GitHub and installs them.
//!
//! The release build on GitHub fills in where to look and the public half of
//! the signing key. A download is only installed if it was signed with the
//! private half, for exactly the version that was announced.

use crate::{system, window};
use serde::Serialize;
use std::{sync::{Arc, Mutex}, time::Duration};
use tauri::{ipc::Channel, AppHandle, Manager, Runtime, State};
use tauri_plugin_updater::{Error, Update, UpdaterExt};

/// Where new versions come from and the key they must be signed with.
#[derive(Clone)]
struct Source {
    address: String,
    key: String,
}

/// None in a copy that wasn't built on GitHub. It says so instead of looking.
fn source() -> Option<Source> {
    let filled = |v: Option<&'static str>| v.map(str::trim).filter(|v| !v.is_empty());
    let repo = filled(option_env!("CC_UPDATE_REPO"))?;
    let key = filled(option_env!("CC_UPDATE_KEY"))?;
    Some(Source { address: format!("https://github.com/{repo}/releases/latest/download/latest.json"), key: key.into() })
}

/// The newer version found last, ready to install.
#[derive(Default)]
pub struct Found(Mutex<Option<Update>>);

#[derive(Serialize)]
pub struct NewVersion {
    version: String,
    notes: String,
}

async fn look<R: Runtime>(app: &AppHandle<R>, from: &Source, before_exit: impl Fn() + Send + Sync + 'static) -> Result<Option<Update>, Error> {
    app.updater_builder()
        .endpoints(vec![from.address.parse()?])?
        .pubkey(&from.key)
        .timeout(Duration::from_secs(20))
        // Open again as if the person had opened it, not as if they had just
        // signed in, which can mean staying hidden in the tray.
        .restart_after_install(false)
        .installer_arg("/R")
        .on_before_exit(before_exit)
        .build()?
        .check()
        .await
}

async fn install(update: Update, progress: impl Fn(f64)) -> Result<(), Error> {
    let mut have = 0;
    let bytes = update
        .download(|chunk, total| {
            have += chunk;
            if let Some(total) = total.filter(|t| *t > 0) {
                progress((have as f64 / total as f64).min(1.0));
            }
        }, || {})
        .await?;
    update.install(bytes)
}

fn say(e: Error) -> String {
    match e {
        Error::Reqwest(_) | Error::Network(_) => "Couldn't reach GitHub. Check your connection and try again.".into(),
        Error::ReleaseNotFound => "GitHub had no version to offer just now. Try again later.".into(),
        Error::Minisign(_) | Error::Base64(_) | Error::SignatureUtf8(_) | Error::SignedVersionMismatch { .. } | Error::MissingSignedVersion =>
            "The update didn't pass its safety check, so nothing was installed.".into(),
        e => format!("The update couldn't be installed: {e}"),
    }
}

/// Whether this copy knows where to look.
#[tauri::command]
pub fn updates_ready() -> bool {
    source().is_some()
}

#[tauri::command]
pub async fn check_update(app: AppHandle, found: State<'_, Found>) -> Result<Option<NewVersion>, String> {
    let Some(from) = source() else { return Ok(None) };
    let leaving = app.clone();
    // Windows ends the app as the installer starts, without the usual goodbye.
    let goodbye = move || {
        leaving.state::<system::Records>().save(&leaving);
        window::remember(&leaving);
        leaving.cleanup_before_exit();
    };
    let update = look(&app, &from, goodbye).await.map_err(say)?;
    let new = update.as_ref().map(|u| NewVersion { version: u.version.clone(), notes: u.body.clone().unwrap_or_default() });
    *found.0.lock().unwrap() = update;
    Ok(new)
}

/// Downloads, checks and starts the installer. On success the app ends here
/// and the installer opens the new version.
#[tauri::command]
pub async fn install_update(found: State<'_, Found>, progress: Channel<f64>) -> Result<(), String> {
    let mut update = found.0.lock().unwrap().clone().ok_or("There's no update to install. Check again first.")?;
    // The check gives up after 20 seconds. A slow download may need longer.
    update.timeout = Some(Duration::from_secs(900));
    let progress = Arc::new(progress);
    install(update, move |p| { let _ = progress.send(p); }).await.map_err(say)
}

#[cfg(test)]
mod tests {
    //! The files in `tests/updates` were signed with a throwaway key made for
    //! these tests. `payload.sig` says "payload.bin is version 9.9.9".
    use super::*;
    use std::{io::{Read, Write}, net::TcpListener};

    const PAYLOAD: &[u8] = include_bytes!("../tests/updates/payload.bin");
    const SIGNATURE: &str = include_str!("../tests/updates/payload.sig");
    const KEY: &str = include_str!("../tests/updates/test.pub");
    const OTHER_KEY: &str = include_str!("../tests/updates/other.pub");

    fn app(version: &str) -> tauri::App<tauri::test::MockRuntime> {
        let mut context = tauri::test::mock_context(tauri::test::noop_assets());
        context.config_mut().version = Some(version.into());
        context.package_info_mut().version = version.parse().unwrap();
        let real: serde_json::Value = serde_json::from_str(include_str!("../tauri.conf.json")).unwrap();
        context.config_mut().plugins.0.insert("updater".into(), real["plugins"]["updater"].clone());
        tauri::test::mock_builder().plugin(tauri_plugin_updater::Builder::new().build()).build(context).unwrap()
    }

    /// A stand-in for GitHub: a version list, and one file to download.
    fn serve(announced: &str, file: Vec<u8>) -> String {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let root = format!("http://{}", listener.local_addr().unwrap());
        let one = serde_json::json!({ "url": format!("{root}/setup.exe"), "signature": SIGNATURE.trim() });
        let list = serde_json::json!({ "version": announced, "notes": "- Something new", "platforms": { "windows-x86_64": one, "linux-x86_64": one } }).to_string();
        std::thread::spawn(move || for stream in listener.incoming() {
            let mut stream = stream.unwrap();
            let mut ask = [0; 4096];
            let n = stream.read(&mut ask).unwrap_or(0);
            let body = if ask[..n].starts_with(b"GET /latest.json") { list.as_bytes() } else { &file };
            let _ = write!(stream, "HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n", body.len());
            let _ = stream.write_all(body);
        });
        format!("{root}/latest.json")
    }

    fn check(announced: &str, file: &[u8], key: &str) -> Result<Option<Update>, Error> {
        let from = Source { address: serve(announced, file.to_vec()), key: key.trim().into() };
        tauri::async_runtime::block_on(look(app("1.0.0").handle(), &from, || {}))
    }
    fn download(announced: &str, file: &[u8], key: &str) -> Result<Vec<u8>, Error> {
        let update = check(announced, file, key).unwrap().expect("a newer version");
        tauri::async_runtime::block_on(update.download(|_, _| {}, || {}))
    }

    #[test]
    fn offers_only_a_newer_version() {
        let new = check("9.9.9", PAYLOAD, KEY).unwrap().unwrap();
        assert_eq!((new.version.as_str(), new.body.as_deref()), ("9.9.9", Some("- Something new")));
        assert!(check("1.0.0", PAYLOAD, KEY).unwrap().is_none());
        assert!(check("0.9.0", PAYLOAD, KEY).unwrap().is_none());
    }

    #[test]
    fn accepts_a_properly_signed_file() {
        assert_eq!(download("9.9.9", PAYLOAD, KEY).unwrap(), PAYLOAD);
    }

    #[test]
    fn refuses_anything_else() {
        let mut changed = PAYLOAD.to_vec();
        changed[0] ^= 1;
        for (what, got) in [
            ("a changed file", download("9.9.9", &changed, KEY)),
            ("someone else's key", download("9.9.9", PAYLOAD, OTHER_KEY)),
            ("an old file under a new number", download("10.0.0", PAYLOAD, KEY)),
        ] {
            let e = got.expect_err(what);
            assert!(say(e).contains("didn't pass its safety check"), "{what}");
        }
    }

    /// Really updates an installed copy, so it only runs when asked to:
    /// `CC_TEST_UPDATE=<address of latest.json> CC_TEST_KEY=<public key>`.
    /// Without a key it only looks.
    #[test]
    #[ignore]
    fn installs_a_real_update() {
        let from = Source { address: std::env::var("CC_TEST_UPDATE").unwrap(), key: std::env::var("CC_TEST_KEY").unwrap_or_default() };
        let app = app(env!("CARGO_PKG_VERSION"));
        let update = tauri::async_runtime::block_on(look(app.handle(), &from, || println!("saying goodbye"))).unwrap().expect("a newer version");
        println!("found {} at {}", update.version, update.download_url);
        if from.key.is_empty() {
            return;
        }
        let result = tauri::async_runtime::block_on(install(update, |p| if p == 1.0 { println!("downloaded") }));
        panic!("the app should have ended here: {result:?}");
    }
}
