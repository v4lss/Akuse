//! Downloads the installer of a newer release, runs it and closes the app.
use serde::Serialize;
use std::io::{Read, Write};
use tauri::{AppHandle, Emitter};

const RELEASES: &str = "https://github.com/v4lss/Akuse/releases/download/";

#[derive(Clone, Serialize)]
struct Progress {
    percent: f64,
    total: u64,
    transferred: u64,
}

#[tauri::command]
pub async fn install_update(app: AppHandle, url: String) -> Result<(), String> {
    // only installers from this app's own releases
    if !url.starts_with(RELEASES) || !url.ends_with(".exe") {
        return Err("not an akuse release".into());
    }
    let path = tauri::async_runtime::spawn_blocking(move || download(&app, &url))
        .await
        .map_err(|e| e.to_string())??;
    // /UPDATE replaces the files without uninstalling, /P shows only a
    // progress bar, /R opens Akuse again when it ends
    std::process::Command::new(path)
        .args(["/UPDATE", "/P", "/R"])
        .spawn()
        .map_err(|e| e.to_string())?;
    std::process::exit(0);
}

fn download(app: &AppHandle, url: &str) -> Result<std::path::PathBuf, String> {
    let mut response = reqwest::blocking::get(url)
        .and_then(|r| r.error_for_status())
        .map_err(|e| e.to_string())?;
    let total = response.content_length().unwrap_or(0);
    let path = std::env::temp_dir().join("akuse-setup.exe");
    let mut file = std::fs::File::create(&path).map_err(|e| e.to_string())?;

    let (mut transferred, mut last_percent) = (0u64, -1.0);
    let mut buffer = [0u8; 64 * 1024];
    loop {
        let read = response.read(&mut buffer).map_err(|e| e.to_string())?;
        if read == 0 {
            break;
        }
        file.write_all(&buffer[..read]).map_err(|e| e.to_string())?;
        transferred += read as u64;
        let percent = if total > 0 { (transferred * 100 / total) as f64 } else { 0.0 };
        if percent != last_percent {
            last_percent = percent;
            let _ = app.emit("downloading", Progress { percent, total, transferred });
        }
    }
    Ok(path)
}
