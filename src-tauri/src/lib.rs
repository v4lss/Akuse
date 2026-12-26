#[cfg(desktop)]
mod integrations;
mod net;
mod scraping;
mod storage;

#[cfg(desktop)]
use integrations::{discord, updater};
use net::{http, mega, proxy};
use storage::settings::{self, Settings};

use tauri::{window::Color, Manager, WebviewUrl, WebviewWindowBuilder};
use tauri_plugin_opener::OpenerExt;

// web security stays on: requests to anime sites go through Rust
// (`http_request`) and videos through the local proxy, so CORS never applies
#[cfg(desktop)]
const BROWSER_ARGS: &str = "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection \
--autoplay-policy=no-user-gesture-required";

/// pages the main window may show: the app itself, never an embedded site
fn is_app_url(url: &tauri::Url) -> bool {
    // Linux also asks for the frames: YouTube's player, for the songs
    const ALLOWED: [&str; 3] = ["localhost", "tauri.localhost", "www.youtube-nocookie.com"];
    url.scheme() == "tauri" || url.host_str().is_some_and(|host| ALLOWED.contains(&host))
}

/// the links inside YouTube's player open in the browser
fn open_youtube(app: &tauri::AppHandle, url: &tauri::Url) {
    if url.scheme() == "https" && url.host_str() == Some("www.youtube.com") {
        let _ = app.opener().open_url(url.as_str(), None::<&str>);
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default();
    #[cfg(desktop)]
    let app = app.plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
        if let Some(window) = app.get_webview_window("main") {
            let _ = window.unminimize();
            let _ = window.set_focus();
        }
    }));

    app.plugin(tauri_plugin_opener::init())
        .register_uri_scheme_protocol("akstore", settings::serve)
        .invoke_handler(tauri::generate_handler![
            settings::store_set,
            settings::store_delete,
            settings::store_clear,
            scraping::spanish_dub_catalog::spanish_dub_catalog,
            http::http_request,
            mega::mega_file,
            proxy::proxy_base,
            #[cfg(desktop)]
            discord::set_presence,
            #[cfg(desktop)]
            updater::install_update
        ])
        .setup(|app| {
            app.manage(Settings::load(app.handle()));
            app.manage(http::client());
            app.manage(proxy::start()?);
            #[cfg(desktop)]
            app.manage(discord::Discord::start());

            let (links, popups) = (app.handle().clone(), app.handle().clone());
            let window = WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
                // --color-1 of the styles
                .background_color(Color(11, 11, 13, 255))
                .on_navigation(move |url| {
                    // Android opens the links to a new window in the same one
                    open_youtube(&links, url);
                    is_app_url(url)
                })
                // never inside the app: its own links are opened in the
                // browser by the interface
                .on_new_window(move |url, _features| {
                    open_youtube(&popups, &url);
                    tauri::webview::NewWindowResponse::Deny
                });

            #[cfg(desktop)]
            let window = window
                .title("akuse")
                .inner_size(1300.0, 850.0)
                .min_inner_size(960.0, 600.0)
                .decorations(false)
                .maximized(true)
                // shown once the page is ready: until then it would be a
                // small white window
                .visible(false)
                .on_page_load(|window, page| {
                    if page.event() == tauri::webview::PageLoadEvent::Finished {
                        let _ = window.show();
                    }
                })
                .additional_browser_args(&if cfg!(debug_assertions) {
                    // development only: inspect the page from outside
                    format!("{BROWSER_ARGS} --remote-debugging-port=9222")
                } else {
                    BROWSER_ARGS.to_string()
                });

            // over the artwork, instead of a column of its own
            #[cfg(windows)]
            let window = window.scroll_bar_style(tauri::webview::ScrollBarStyle::FluentOverlay);

            window.build()?;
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
