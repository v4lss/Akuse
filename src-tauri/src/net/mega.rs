//! Mega: public files, encrypted with a key that travels in their link.
//!  - `mega_file` asks Mega's API for the name and the address of the file,
//!    and keeps the key after the "#" of the address
//!  - the video proxy decrypts the bytes of those addresses as they pass
use aes::cipher::{BlockDecrypt, KeyInit, KeyIvInit, StreamCipher, StreamCipherSeek};
use aes::Aes128;
use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
use regex::Regex;
use serde::Serialize;
use std::io::Read;
use std::sync::LazyLock;
use std::time::Duration;
use tauri::State;

const API: &str = "https://g.api.mega.co.nz/cs";
const FILES: &str = ".userstorage.mega.co.nz";

type Cipher = ctr::Ctr128BE<Aes128>;

#[derive(Serialize)]
pub struct MegaFile {
    url: String,
    title: String,
}

/// id and key of mega.nz/embed/<id>#<key>, mega.nz/file/<id>#<key> or the
/// older mega.nz/embed#!<id>!<key>, which some sites write without the "#"
fn parse(link: &str) -> Option<(&str, &str)> {
    static LINK: LazyLock<Regex> =
        LazyLock::new(|| Regex::new(r"mega\.nz/(?:embed/?|file/)?#?!?([\w-]{8})[#!]([\w-]{43})").unwrap());
    let (_, [id, key]) = LINK.captures(link)?.extract();
    Some((id, key))
}

/// AES key and first counter of the 32 bytes of a link
fn secret(key: &str) -> Option<([u8; 16], [u8; 16])> {
    let raw: [u8; 32] = URL_SAFE_NO_PAD.decode(key).ok()?.try_into().ok()?;
    let mut counter = [0; 16];
    counter[..8].copy_from_slice(&raw[16..24]);
    Some((std::array::from_fn(|i| raw[i] ^ raw[i + 16]), counter))
}

/// name of the file, in its encrypted attributes: MEGA{"n":"<name>"}
fn name(attributes: &str, key: &str) -> Option<String> {
    let mut data = URL_SAFE_NO_PAD.decode(attributes).ok()?;
    let cipher = Aes128::new(&secret(key)?.0.into());
    let mut previous = [0; 16];
    for block in data.chunks_exact_mut(16) {
        let encrypted: [u8; 16] = (&*block).try_into().ok()?;
        cipher.decrypt_block(block.into());
        block.iter_mut().zip(previous).for_each(|(byte, before)| *byte ^= before);
        previous = encrypted;
    }
    let text = String::from_utf8(data).ok()?;
    let json = text.strip_prefix("MEGA")?.trim_end_matches('\0');
    Some(serde_json::from_str::<serde_json::Value>(json).ok()?["n"].as_str()?.to_string())
}

#[tauri::command]
pub async fn mega_file(client: State<'_, reqwest::Client>, link: String) -> Result<MegaFile, String> {
    let (id, key) = parse(&link).ok_or("not a Mega file")?;
    let request = serde_json::json!([{ "a": "g", "g": 1, "ssl": 2, "p": id }]);
    let response = client
        .post(API)
        .body(request.to_string())
        .timeout(Duration::from_secs(15))
        .send()
        .await
        .map_err(|e| e.to_string())?;
    let body = response.bytes().await.map_err(|e| e.to_string())?;
    // a deleted file is answered with an error number
    let answer: serde_json::Value = serde_json::from_slice(&body).map_err(|e| e.to_string())?;
    let field = |field: &str| answer[0][field].as_str().ok_or(format!("Mega: {answer}"));
    Ok(MegaFile {
        url: format!("{}#{key}", field("g")?),
        title: name(field("at")?, key).unwrap_or_default(),
    })
}

/// decrypts what is read from `inner`
struct Decrypted<R> {
    inner: R,
    cipher: Cipher,
}

impl<R: Read> Read for Decrypted<R> {
    fn read(&mut self, buffer: &mut [u8]) -> std::io::Result<usize> {
        let length = self.inner.read(buffer)?;
        self.cipher.apply_keystream(&mut buffer[..length]);
        Ok(length)
    }
}

/// body of the download of `url`, which starts at the byte `start` of the
/// file: decrypted when it is one of Mega, as it is for any other site
pub fn decrypt(url: &str, start: u64, body: impl Read + 'static) -> Box<dyn Read> {
    let key = reqwest::Url::parse(url)
        .ok()
        .filter(|url| url.host_str().is_some_and(|host| host.ends_with(FILES)))
        .and_then(|url| secret(url.fragment()?));
    let Some((key, counter)) = key else { return Box::new(body) };
    let mut cipher = Cipher::new(&key.into(), &counter.into());
    cipher.seek(start);
    Box::new(Decrypted { inner: body, cipher })
}

#[cfg(test)]
mod tests {
    use super::*;

    const KEY: &str = "AAcOFRwjKjE4P0ZNVFtiaXB3foWMk5qhqK-2vcTL0tk";

    #[test]
    fn parses_links() {
        for link in ["embed/oRdnWD4b#", "file/oRdnWD4b#", "embed#!oRdnWD4b!", "embed/#!oRdnWD4b!", "embed/!oRdnWD4b!", "#!oRdnWD4b!"] {
            assert_eq!(parse(&format!("https://mega.nz/{link}{KEY}")), Some(("oRdnWD4b", KEY)), "{link}");
        }
        assert_eq!(parse("https://mega.nz/folder/oRdnWD4b#abc"), None);
    }

    #[test]
    fn reads_the_name() {
        let attributes = "2bNpEoxCg8CD3zQnk4WjYTi4p01o4eMPyzzRaVdZtzSRWu29jEn5T2eRJWz6hxQE";
        assert_eq!(name(attributes, KEY).as_deref(), Some("Serie - 01 [Audio Latino].mp4"));
        assert_eq!(name("not encrypted", KEY), None);
    }

    #[test]
    fn decrypts_from_any_position() {
        let hex = "5bb95fbb687b1b9310376124b8fbc978b3462cd7a209bc8cde7d937d6d0dda39bef06258";
        let bytes: Vec<u8> = (0..hex.len()).step_by(2).map(|i| u8::from_str_radix(&hex[i..i + 2], 16).unwrap()).collect();
        let read = |url: &str, start: usize| {
            let mut text = Vec::new();
            decrypt(url, start as u64, std::io::Cursor::new(bytes[start..].to_vec())).read_to_end(&mut text).unwrap();
            text
        };
        let url = format!("https://gfs1{FILES}/dl/x#{KEY}");
        assert_eq!(read(&url, 0), b"0123456789abcdefghijklmnopqrstuvwxyz");
        assert_eq!(read(&url, 21), b"lmnopqrstuvwxyz");
        assert_eq!(read(&format!("https://other.com/x#{KEY}"), 3), bytes[3..]);
    }
}
