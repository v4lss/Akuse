//! Downloads the installer of a newer release, runs it and closes the app. On
//! Android it only downloads: the page opens the APK (`install` in MainActivity.kt).
use serde::Serialize;
use std::io::{Read, Write};
use tauri::{AppHandle, Emitter, Manager};

const RELEASES: &str = "https://github.com/v4lss/Akuse/releases/download/";
const INSTALLER: &str = if cfg!(mobile) { ".apk" } else { ".exe" };

#[derive(Clone, Serialize)]
struct Progress {
    percent: f64,
    total: u64,
    transferred: u64,
}

#[tauri::command]
pub async fn install_update(app: AppHandle, url: String) -> Result<(), String> {
    let url = release_url(&url).ok_or("not an akuse release")?;
    let path = tauri::async_runtime::spawn_blocking(move || download(&app, &url))
        .await
        .map_err(|e| e.to_string())??;
    if cfg!(mobile) {
        return Ok(());
    }
    // /UPDATE replaces the files without uninstalling, /P shows only a
    // progress bar, /R opens Akuse again when it ends
    std::process::Command::new(path)
        .args(["/UPDATE", "/P", "/R"])
        .spawn()
        .map_err(|e| e.to_string())?;
    std::process::exit(0);
}

/// only installers from this app's own releases; parsing first resolves any
/// `..`, which could otherwise lead to another repository
fn release_url(url: &str) -> Option<String> {
    let url = reqwest::Url::parse(url).ok()?;
    (url.as_str().starts_with(RELEASES) && url.path().ends_with(INSTALLER)).then(|| url.into())
}

fn download(app: &AppHandle, url: &str) -> Result<std::path::PathBuf, String> {
    let mut response = reqwest::blocking::get(url)
        .and_then(|r| r.error_for_status())
        .map_err(|e| e.to_string())?;
    let total = response.content_length().unwrap_or(0);
    let path = if cfg!(mobile) {
        // MainActivity.kt opens it by this name
        app.path().app_cache_dir().map_err(|e| e.to_string())?.join("update.apk")
    } else {
        std::env::temp_dir().join("akuse-setup.exe")
    };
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

#[cfg(test)]
mod tests {
    use super::release_url;

    #[test]
    fn only_own_releases() {
        assert!(release_url(&format!("{}v1.10.4/akuse_1.10.4_x64-setup.exe", super::RELEASES)).is_some());
        assert!(release_url(&format!("{}../../../../evil/repo/releases/download/v1/x.exe", super::RELEASES)).is_none());
        assert!(release_url(&format!("{}%2e%2e/%2e%2e/%2e%2e/%2e%2e/evil/x.exe", super::RELEASES)).is_none());
        assert!(release_url("https://example.com/x.exe").is_none());
    }
}
