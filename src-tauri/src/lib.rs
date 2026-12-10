mod integrations;
mod net;
mod scraping;
mod storage;

use integrations::{discord, updater};
use net::{http, proxy};
use storage::settings::{self, Settings};

use tauri::{Manager, WebviewUrl, WebviewWindowBuilder};

// web security stays on: requests to anime sites go through Rust
// (`http_request`) and videos through the local proxy, so CORS never applies
const BROWSER_ARGS: &str = "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection \
--autoplay-policy=no-user-gesture-required";

/// pages the main window may show: the app itself, never an embedded site
fn is_app_url(url: &tauri::Url) -> bool {
    matches!(url.host_str(), Some("localhost" | "tauri.localhost")) || url.scheme() == "tauri"
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_opener::init())
        .register_uri_scheme_protocol("akstore", settings::serve)
        .invoke_handler(tauri::generate_handler![
            settings::store_set,
            settings::store_delete,
            settings::store_clear,
            scraping::spanish_dub_catalog::spanish_dub_catalog,
            discord::set_presence,
            http::http_request,
            proxy::proxy_base,
            updater::install_update
        ])
        .setup(|app| {
            app.manage(Settings::load(app.handle()));
            app.manage(discord::Discord::start());
            app.manage(http::client());
            app.manage(proxy::start()?);

            WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
                .title("akuse")
                .inner_size(1300.0, 850.0)
                .min_inner_size(1280.0, 720.0)
                .decorations(false)
                .maximized(true)
                .additional_browser_args(&if cfg!(debug_assertions) {
                    // development only: inspect the page from outside
                    format!("{BROWSER_ARGS} --remote-debugging-port=9222")
                } else {
                    BROWSER_ARGS.to_string()
                })
                .on_navigation(|url| is_app_url(url))
                // popups (ads from embedded players): never; the app's own
                // links are opened in the browser by the interface
                .on_new_window(|_url, _features| tauri::webview::NewWindowResponse::Deny)
                .build()?;
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while starting akuse")
        .run(|app, event| {
            if let tauri::RunEvent::Exit = event {
                app.state::<Settings>().flush();
            }
        });
}
