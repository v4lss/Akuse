//! Settings and history (the data electron-store kept in config.json).
//! The interface reads everything once at load (akstore scheme) and then
//! sends single changes (`store_set`); the file is written by a background
//! thread at most every half second, never on the interface's thread.
use serde_json::{Map, Value};
use std::{
    fs,
    path::PathBuf,
    sync::{mpsc, Arc, Mutex},
    time::Duration,
};
use tauri::{http, AppHandle, Manager, Runtime, State, UriSchemeContext};

type Data = Arc<Mutex<Map<String, Value>>>;

pub struct Settings {
    path: PathBuf,
    data: Data,
    changed: Mutex<mpsc::Sender<()>>,
}

fn read_object(file: &PathBuf) -> Option<Map<String, Value>> {
    match serde_json::from_str(&fs::read_to_string(file).ok()?).ok()? {
        Value::Object(map) => Some(map),
        _ => None,
    }
}

fn write(path: &PathBuf, data: &Data) {
    let json = match serde_json::to_vec(&*data.lock().unwrap()) {
        Ok(json) => json,
        Err(error) => return eprintln!("settings not saved: {error}"),
    };
    if let Some(dir) = path.parent() {
        let _ = fs::create_dir_all(dir);
    }
    // write then rename: a crash mid-write never leaves a broken file
    let temp = path.with_extension("json.tmp");
    if let Err(error) = fs::write(&temp, json).and_then(|_| fs::rename(&temp, path)) {
        eprintln!("settings not saved: {error}");
    }
}

impl Settings {
    pub fn load(app: &AppHandle) -> Self {
        let dir = app.path().app_config_dir().unwrap_or_else(|_| PathBuf::from("."));
        let path = dir.join("config.json");
        // first run: keep the settings and login of the Electron version
        let electron = std::env::var_os("APPDATA")
            .map(|appdata| PathBuf::from(appdata).join("akuse-beta").join("config.json"));
        let map = [Some(path.clone()), electron]
            .into_iter()
            .flatten()
            .find_map(|file| read_object(&file))
            .unwrap_or_default();

        let data: Data = Arc::new(Mutex::new(map));
        let (changed, receiver) = mpsc::channel::<()>();
        let (writer_path, writer_data) = (path.clone(), data.clone());
        std::thread::spawn(move || {
            while receiver.recv().is_ok() {
                // group the changes of the next half second in one write
                std::thread::sleep(Duration::from_millis(500));
                while receiver.try_recv().is_ok() {}
                write(&writer_path, &writer_data);
            }
        });
        Self { path, data, changed: Mutex::new(changed) }
    }

    fn changed(&self) {
        let _ = self.changed.lock().unwrap().send(());
    }

    /// on exit: write now, a pending change must not be lost
    pub fn flush(&self) {
        write(&self.path, &self.data);
    }
}

/// a page shown inside the app (YouTube's player, for the songs, and what it
/// shows in turn): what the viewer has watched is not for it
fn is_embedded(headers: &http::HeaderMap) -> bool {
    let origin = headers.get("Origin").and_then(|origin| origin.to_str().ok());
    origin.is_some_and(|origin| origin.starts_with("https:") || origin == "null")
}

pub fn serve<R: Runtime>(ctx: UriSchemeContext<'_, R>, request: http::Request<Vec<u8>>) -> http::Response<Vec<u8>> {
    if is_embedded(request.headers()) {
        return http::Response::builder().status(403).body(vec![]).unwrap();
    }
    let settings = ctx.app_handle().state::<Settings>();
    let json = serde_json::to_vec(&*settings.data.lock().unwrap()).unwrap_or_else(|_| b"{}".to_vec());
    http::Response::builder()
        .header("Content-Type", "application/json")
        .header("Access-Control-Allow-Origin", "*")
        .body(json)
        .unwrap()
}

#[tauri::command]
pub fn store_set(settings: State<'_, Settings>, key: String, value: Value) {
    settings.data.lock().unwrap().insert(key, value);
    settings.changed();
}

#[tauri::command]
pub fn store_delete(settings: State<'_, Settings>, key: String) {
    settings.data.lock().unwrap().remove(&key);
    settings.changed();
}

#[tauri::command]
pub fn store_clear(settings: State<'_, Settings>) {
    settings.data.lock().unwrap().clear();
    settings.changed();
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_app_reads_them() {
        let embedded = |origin: Option<&str>| {
            let mut headers = http::HeaderMap::new();
            if let Some(origin) = origin {
                headers.insert("Origin", origin.parse().unwrap());
            }
            is_embedded(&headers)
        };
        for app in [None, Some("http://tauri.localhost"), Some("tauri://localhost"), Some("http://localhost:1212")] {
            assert!(!embedded(app), "{app:?}");
        }
        for page in ["https://www.youtube-nocookie.com", "null"] {
            assert!(embedded(Some(page)), "{page}");
        }
    }
}
