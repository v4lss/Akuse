//! Local video proxy: the player loads videos, HLS playlists/segments and
//! subtitles through http://127.0.0.1:<port>/<token>?url=..&referer=..
//! It adds the Referer the host expects, keeps Range (seeking) and answers
//! with CORS headers, streaming the bytes without holding them in memory.
use crate::net::mega;
use crate::net::rules::{self, Rule};
use std::hash::{BuildHasher, Hasher};
use tiny_http::{Header, Method, Request, Response, Server, StatusCode};

pub struct Proxy {
    base: String,
}

#[tauri::command]
pub fn proxy_base(proxy: tauri::State<'_, Proxy>) -> String {
    proxy.base.clone()
}

pub fn start() -> Result<Proxy, String> {
    let server = Server::http("127.0.0.1:0").map_err(|e| e.to_string())?;
    let port = server.server_addr().to_ip().ok_or("no proxy port")?.port();
    // random path, so other programs on this PC can't use it as a proxy
    let token = format!("{:016x}", std::collections::hash_map::RandomState::new().build_hasher().finish());
    let client = reqwest::blocking::Client::builder()
        .user_agent(crate::net::http::USER_AGENT)
        .timeout(None)
        .build()
        .map_err(|e| e.to_string())?;

    let path = format!("/{token}");
    std::thread::spawn(move || {
        for request in server.incoming_requests() {
            let (client, path) = (client.clone(), path.clone());
            std::thread::spawn(move || handle(&client, &path, request));
        }
    });
    Ok(Proxy { base: format!("http://127.0.0.1:{port}/{token}") })
}

fn header(name: &str, value: &str) -> Header {
    Header::from_bytes(name.as_bytes(), value.as_bytes()).expect("valid header")
}

fn cors() -> Vec<Header> {
    vec![
        header("Access-Control-Allow-Origin", "*"),
        header("Access-Control-Allow-Headers", "*"),
        header("Access-Control-Expose-Headers", "*"),
    ]
}

fn reply(request: Request, status: u16, text: &str) {
    let mut response = Response::from_string(text).with_status_code(StatusCode(status));
    for h in cors() {
        response.add_header(h);
    }
    let _ = request.respond(response);
}

fn handle(client: &reqwest::blocking::Client, path: &str, request: Request) {
    let Ok(local) = reqwest::Url::parse(&format!("http://proxy{}", request.url())) else {
        return reply(request, 400, "bad url");
    };
    if local.path() != path {
        return reply(request, 403, "forbidden");
    }
    if *request.method() == Method::Options {
        return reply(request, 204, "");
    }
    let param = |key: &str| local.query_pairs().find(|(k, _)| k == key).map(|(_, v)| v.into_owned());
    let Some(target) = param("url").filter(|u| u.starts_with("http://") || u.starts_with("https://")) else {
        return reply(request, 400, "missing url");
    };

    let mut upstream = client.get(&target);
    if let Some(range) = request.headers().iter().find(|h| h.field.equiv("Range")) {
        upstream = upstream.header("Range", range.value.as_str());
    }
    match rules::rule(&target) {
        Rule::RemoveReferer => {}
        Rule::SameOrigin(origin) => upstream = upstream.header("Referer", format!("{origin}/")),
        Rule::None => {
            if let Some(referer) = param("referer").filter(|r| !r.is_empty()) {
                let origin = reqwest::Url::parse(&referer).ok().map(|u| u.origin().ascii_serialization());
                upstream = upstream.header("Referer", referer);
                if let Some(origin) = origin {
                    upstream = upstream.header("Origin", origin);
                }
            }
        }
    }

    let response = match upstream.send() {
        Ok(response) => response,
        Err(error) => return reply(request, 502, &error.to_string()),
    };
    let status = response.status().as_u16();
    let length = response.content_length().map(|l| l as usize);
    let mut out_headers = cors();
    for name in ["Content-Type", "Content-Range", "Accept-Ranges", "Cache-Control"] {
        if let Some(value) = response.headers().get(name).and_then(|v| v.to_str().ok()) {
            out_headers.push(header(name, value));
        }
    }
    // "bytes 100-199/5000": where this part of the file starts
    let start = response
        .headers()
        .get("Content-Range")
        .and_then(|v| v.to_str().ok()?.strip_prefix("bytes ")?.split('-').next()?.parse().ok())
        .unwrap_or(0);
    let body = mega::decrypt(&target, start, response);
    let response = Response::new(StatusCode(status), out_headers, body, length, None);
    // without its size, the engine of Linux takes a video for a live one: it
    // has no duration and nobody can jump in it
    #[cfg(target_os = "linux")]
    let response = response.with_chunked_threshold(usize::MAX);
    let _ = request.respond(response);
}
