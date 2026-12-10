//! Request headers some sites need, applied by the Rust HTTP client and
//! the video proxy (Electron did this with `onBeforeSendHeaders`). Hosts are matched in code, as these sites
//! change domains often (uqload.is -> .vc, vwv. -> ww1.):
//!  - MP4Upload and Uqload reject the app's Referer: send none
//!  - HenaoJara only answers its server list to its own pages
#[derive(Debug, PartialEq)]
pub enum Rule {
    None,
    RemoveReferer,
    SameOrigin(String),
}

pub fn rule(url: &str) -> Rule {
    let Some((scheme, rest)) = url.split_once("://") else { return Rule::None };
    let (authority, path) = rest.split_at(rest.find(['/', '?', '#']).unwrap_or(rest.len()));
    let host = authority.rsplit('@').next().unwrap_or("").split(':').next().unwrap_or("");
    let path = path.split(['?', '#']).next().unwrap_or("");

    let ends_with_site = |site: &str| host == site || host.ends_with(&format!(".{site}"));
    // `name.<any tld>`, also as a subdomain (www.uqload.vc)
    let is_site = |name: &str| {
        host.rsplit_once('.').is_some_and(|(rest, tld)| {
            !tld.is_empty() && (rest == name || rest.ends_with(&format!(".{name}")))
        })
    };

    if ends_with_site("mp4upload.com") || is_site("uqload") {
        Rule::RemoveReferer
    } else if is_site("henaojara") && path == "/hj" {
        Rule::SameOrigin(format!("{scheme}://{authority}"))
    } else {
        Rule::None
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rules() {
        assert_eq!(rule("https://www14.mp4upload.com:183/d/x/video.mp4"), Rule::RemoveReferer);
        assert_eq!(rule("https://uqload.vc/embed-1.html"), Rule::RemoveReferer);
        assert_eq!(rule("https://m180.uqload.is/x.mp4"), Rule::RemoveReferer);
        assert_eq!(
            rule("https://ww1.henaojara.net/hj?id=3"),
            Rule::SameOrigin("https://ww1.henaojara.net".into())
        );
        assert_eq!(rule("https://ww1.henaojara.net/anime/x"), Rule::None);
        assert_eq!(rule("https://notmp4upload.com/x"), Rule::None);
        assert_eq!(rule("https://graphql.anilist.co/"), Rule::None);
        assert_eq!(rule("ipc://localhost/store_save"), Rule::None);
    }
}
