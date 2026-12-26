//! Titles of the anime dubbed in Latin American Spanish (the "Latino" tag on
//! anime cards): every page of LatAnime's "latino" category, HenaoJara's
//! "latino" search and Anime-JL's "Latino" genre, 6 pages at a time, until a
//! page comes back empty.
//! Returns the raw titles; the interface normalizes them as it does with
//! AniList titles, so both sides always compare the same way.
use regex::Regex;
use scraper::{Html, Selector};
use serde::Serialize;
use std::sync::LazyLock;
use std::time::Duration;
use tauri::State;

const MAX_PAGES: u32 = 60;
const PARALLEL: u32 = 6;
const HENAOJARA_ENTRY: &str = "https://henaojara.net/";
const HENAOJARA_FALLBACK: &str = "https://ww1.henaojara.net";

#[derive(Serialize)]
pub struct Catalog {
    latanime: Vec<String>,
    henaojara: Vec<String>,
    animejl: Vec<String>,
}

/// LatAnime listing: links to /anime/..., title in their h3 or h2
pub fn parse_latanime(html: &str) -> Vec<String> {
    static LINK: LazyLock<Selector> = LazyLock::new(|| Selector::parse(r#"a[href*="/anime/"]"#).unwrap());
    static HEADING: LazyLock<Selector> = LazyLock::new(|| Selector::parse("h3, h2").unwrap());
    Html::parse_document(html)
        .select(&LINK)
        .filter_map(|link| link.select(&HEADING).next())
        .map(|heading| heading.text().collect::<String>().trim().to_string())
        .filter(|title| !title.is_empty())
        .collect()
}

/// HenaoJara listing: title="Ver Anime <title> Online Gratis", latino only
pub fn parse_henaojara(html: &str) -> Vec<String> {
    static TITLE: LazyLock<Regex> = LazyLock::new(|| Regex::new(r#"title="Ver Anime (.*?) Online Gratis""#).unwrap());
    let mut titles: Vec<String> = TITLE
        .captures_iter(html)
        .map(|c| c[1].to_string())
        .filter(|title| title.to_lowercase().contains("latino"))
        .collect();
    titles.dedup();
    titles
}

/// Anime-JL listing: title in the h3 of each card
pub fn parse_animejl(html: &str) -> Vec<String> {
    static TITLE: LazyLock<Selector> = LazyLock::new(|| Selector::parse("article.Anime h3").unwrap());
    Html::parse_document(html).select(&TITLE).map(|title| title.text().collect::<String>()).collect()
}

async fn page(client: reqwest::Client, url: String, parse: fn(&str) -> Vec<String>) -> Option<Vec<String>> {
    let html = client.get(url).timeout(Duration::from_secs(20)).send().await.ok()?.error_for_status().ok()?.text().await.ok()?;
    Some(parse(&html))
}

/// reads pages in batches until one comes back empty (a failed page is skipped)
async fn crawl(client: &reqwest::Client, url: impl Fn(u32) -> String, parse: fn(&str) -> Vec<String>) -> Vec<String> {
    let mut found = Vec::new();
    for first in (1..=MAX_PAGES).step_by(PARALLEL as usize) {
        let batch: Vec<_> = (first..first + PARALLEL)
            .map(|n| tauri::async_runtime::spawn(page(client.clone(), url(n), parse)))
            .collect();
        let mut ended = false;
        for task in batch {
            if let Ok(Some(titles)) = task.await {
                ended |= titles.is_empty();
                found.extend(titles);
            }
        }
        if ended {
            break;
        }
    }
    found
}

/// the site moves between domains: follow its redirect once
async fn henaojara_base(client: &reqwest::Client) -> String {
    match client.get(HENAOJARA_ENTRY).timeout(Duration::from_secs(15)).send().await {
        Ok(response) => response.url().origin().ascii_serialization(),
        Err(_) => HENAOJARA_FALLBACK.to_string(),
    }
}

#[tauri::command]
pub async fn spanish_dub_catalog(client: State<'_, reqwest::Client>) -> Result<Catalog, String> {
    let client = client.inner().clone();
    // all the sites at the same time
    let henaojara = tauri::async_runtime::spawn({
        let client = client.clone();
        async move {
            let base = henaojara_base(&client).await;
            crawl(&client, move |n| format!("{base}/animes?buscar=latino&pag={n}"), parse_henaojara).await
        }
    });
    let animejl = tauri::async_runtime::spawn({
        let client = client.clone();
        async move {
            // without the order, the genre is ignored from page 2 on
            let url = |n| format!("https://www.anime-jl.net/animes?genre%5B%5D=46&order=updated&page={n}");
            let mut titles = crawl(&client, url, parse_animejl).await;
            // it also has the dubs of Spain
            titles.retain(|title| title.to_lowercase().contains("latino"));
            titles
        }
    });
    let latanime = crawl(
        &client,
        |n| format!("https://latanime.org/animes?fecha=false&genero=false&letra=false&categoria=latino&p={n}"),
        parse_latanime,
    )
    .await;
    Ok(Catalog {
        latanime,
        henaojara: henaojara.await.unwrap_or_default(),
        animejl: animejl.await.unwrap_or_default(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_listings() {
        let latanime = r#"<div><a href="https://latanime.org/anime/one-piece-latino"><img src="x.jpg"><h3> One Piece Latino </h3></a>
            <a href="/anime/x"><span>no title</span></a><a href="/genero/accion"><h3>Acción</h3></a></div>"#;
        assert_eq!(parse_latanime(latanime), vec!["One Piece Latino"]);

        let henaojara = r#"<a title="Ver Anime Naruto Latino Online Gratis"></a><a title="Ver Anime Naruto Latino Online Gratis"></a>
            <a title="Ver Anime Naruto Sub Online Gratis"></a>"#;
        assert_eq!(parse_henaojara(henaojara), vec!["Naruto Latino"]);

        let animejl = r#"<article class='Anime alt B'><a href='/anime/1/x'><h3 class='Title'>You&#039;re Next Latino</h3></a>
            <div class='Title'><strong>You&#039;re Next Latino</strong></div></article><h3>Recientes</h3>"#;
        assert_eq!(parse_animejl(animejl), vec!["You're Next Latino"]);
    }
}
