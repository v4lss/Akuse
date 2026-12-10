//! HTTP for the interface: every request to anime sites, AniList, etc.
//! goes through here (axios adapter in src/tauri/http.ts). Rust is not
//! bound by CORS and may send any header (Referer, Origin, cookies).
use crate::net::rules::{self, Rule};
use serde::Deserialize;
use std::time::Duration;
use tauri::{ipc::Response, State};

pub const USER_AGENT: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 \
(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

pub fn client() -> reqwest::Client {
    reqwest::Client::builder()
        .user_agent(USER_AGENT)
        .cookie_store(true)
        .connect_timeout(Duration::from_secs(15))
        .build()
        .expect("http client")
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HttpRequest {
    url: String,
    method: String,
    headers: Vec<(String, String)>,
    body: Option<Vec<u8>>,
    timeout_ms: Option<u64>,
}

/// Response: one JSON line (status, final url, headers), then the raw body
#[tauri::command]
pub async fn http_request(client: State<'_, reqwest::Client>, request: HttpRequest) -> Result<Response, String> {
    let url = reqwest::Url::parse(&request.url).map_err(|e| e.to_string())?;
    if !matches!(url.scheme(), "http" | "https") {
        return Err(format!("unsupported url: {}", request.url));
    }
    let method = reqwest::Method::from_bytes(request.method.to_uppercase().as_bytes()).map_err(|e| e.to_string())?;

    let mut builder = client.request(method, url.clone());
    for (name, value) in &request.headers {
        builder = builder.header(name, value);
    }
    match rules::rule(url.as_str()) {
        Rule::None => {}
        Rule::RemoveReferer => {} // Rust sends no Referer unless asked
        Rule::SameOrigin(origin) => {
            builder = builder
                .header("Referer", format!("{origin}/"))
                .header("Origin", origin)
                .header("X-Requested-With", "XMLHttpRequest");
        }
    }
    if let Some(body) = request.body {
        builder = builder.body(body);
    }
    if let Some(ms) = request.timeout_ms.filter(|ms| *ms > 0) {
        builder = builder.timeout(Duration::from_millis(ms));
    }

    let response = builder.send().await.map_err(|e| e.to_string())?;
    let status = response.status();
    let meta = serde_json::json!({
        "status": status.as_u16(),
        "statusText": status.canonical_reason().unwrap_or(""),
        "url": response.url().as_str(),
        "headers": response
            .headers()
            .iter()
            .map(|(name, value)| (name.as_str().to_string(), String::from_utf8_lossy(value.as_bytes()).into_owned()))
            .collect::<Vec<_>>(),
    });
    let body = response.bytes().await.map_err(|e| e.to_string())?;

    let mut out = serde_json::to_vec(&meta).map_err(|e| e.to_string())?;
    out.push(b'\n');
    out.extend_from_slice(&body);
    Ok(Response::new(out))
}
