//! Discord status. The interface sends the full activity (texts are in
//! the app language); a worker thread keeps the connection to Discord,
//! reconnecting when Discord is opened later or restarted.
use discord_rich_presence::{activity, DiscordIpc, DiscordIpcClient};
use serde::Deserialize;
use std::sync::mpsc::{self, Receiver, RecvTimeoutError};
use std::sync::Mutex;
use std::time::Duration;
use tauri::State;

const CLIENT_ID: &str = "1256111110151475241";
// the player sends several changes in a row (seek, load, play): only the last
// one goes to Discord, which ignores updates when it gets too many
const SETTLE: Duration = Duration::from_millis(700);
// how often it checks that Discord is still there
const CHECK: Duration = Duration::from_secs(15);
const PING: u8 = 3;

#[derive(Deserialize)]
pub struct Button {
    label: String,
    url: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "lowercase")]
enum Kind {
    Idle,
    Watching,
    Listening,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Presence {
    kind: Kind,
    details: String,
    state: String,
    // JS numbers (the player computes them from currentTime: decimals)
    start_timestamp: Option<f64>,
    end_timestamp: Option<f64>,
    large_image_key: String,
    small_image_key: Option<String>,
    // page of the anime, on AniList
    url: Option<String>,
    buttons: Vec<Button>,
}

/// None: the viewer turned it off
type Status = Option<Presence>;

pub struct Discord(Mutex<mpsc::Sender<Status>>);

impl Discord {
    pub fn start() -> Self {
        let (sender, receiver) = mpsc::channel::<Status>();
        std::thread::spawn(move || run(&receiver));
        Self(Mutex::new(sender))
    }
}

fn run(receiver: &Receiver<Status>) {
    let mut client: Option<DiscordIpcClient> = None;
    let mut current: Status = None;
    loop {
        match receiver.recv_timeout(CHECK) {
            Ok(status) => current = settle(receiver, status),
            Err(RecvTimeoutError::Timeout) => {
                // Discord answers every message: no answer means it was closed
                if client.as_mut().is_some_and(ping) {
                    continue;
                }
                client = None;
            }
            Err(RecvTimeoutError::Disconnected) => return,
        }
        let Some(presence) = &current else {
            // Discord removes the status when the connection closes
            if let Some(mut open) = client.take() {
                let _ = open.close();
            }
            continue;
        };
        // one retry with a fresh connection (Discord restarted)
        for _ in 0..2 {
            if client.is_none() {
                client = connect();
            }
            let Some(connected) = client.as_mut() else { break };
            match connected.set_activity(build(presence)).and_then(|()| connected.recv()) {
                Ok((_, answer)) => {
                    if answer["evt"] == "ERROR" {
                        eprintln!("status not shown on Discord: {}", answer["data"]["message"]);
                    }
                    break;
                }
                Err(_) => client = None,
            }
        }
    }
}

/// the last of the changes that arrive together
fn settle(receiver: &Receiver<Status>, mut status: Status) -> Status {
    std::thread::sleep(SETTLE);
    while let Ok(newer) = receiver.try_recv() {
        status = newer;
    }
    status
}

fn connect() -> Option<DiscordIpcClient> {
    let mut client = DiscordIpcClient::new(CLIENT_ID);
    client.connect().is_ok().then_some(client)
}

fn ping(client: &mut DiscordIpcClient) -> bool {
    client.send(serde_json::json!({}), PING).and_then(|()| client.recv()).is_ok()
}

fn build(p: &Presence) -> activity::Activity<'_> {
    // in the list of friends: "Watching akuse", then "Watching {title}"
    let (kind, shown) = match p.kind {
        Kind::Idle => (activity::ActivityType::Watching, activity::StatusDisplayType::Name),
        Kind::Watching => (activity::ActivityType::Watching, activity::StatusDisplayType::Details),
        Kind::Listening => (activity::ActivityType::Listening, activity::StatusDisplayType::Details),
    };
    let mut assets = activity::Assets::new().large_image(&p.large_image_key);
    if let Some(small) = &p.small_image_key {
        assets = assets.small_image(small);
    }
    let mut activity = activity::Activity::new()
        .activity_type(kind)
        .status_display_type(shown)
        .details(&p.details)
        .state(&p.state)
        .buttons(p.buttons.iter().map(|b| activity::Button::new(&b.label, &b.url)).collect());
    // it opens from the title and from the cover
    if let Some(url) = &p.url {
        activity = activity.details_url(url);
        assets = assets.large_url(url);
    }
    // paused: leave the times out. Sent empty, Discord kept a clock running
    if let Some(start) = p.start_timestamp {
        let mut timestamps = activity::Timestamps::new().start(start as i64);
        if let Some(end) = p.end_timestamp {
            timestamps = timestamps.end(end as i64);
        }
        activity = activity.timestamps(timestamps);
    }
    activity.assets(assets)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn presence(start: Option<f64>, end: Option<f64>) -> Presence {
        Presence {
            kind: Kind::Watching,
            details: "An anime".into(),
            state: "Episode 1".into(),
            start_timestamp: start,
            end_timestamp: end,
            large_image_key: "icon".into(),
            small_image_key: None,
            url: None,
            buttons: vec![],
        }
    }

    /// what the interface sends, and what Discord gets
    #[test]
    fn the_title_is_shown_and_opens_its_page() {
        let sent = |kind: &str, url: Option<&str>| {
            let presence: Presence = serde_json::from_value(serde_json::json!({
                "kind": kind,
                "details": "An anime",
                "state": "Episode 1",
                "largeImageKey": "https://example.com/cover.jpg",
                "url": url,
                "buttons": [],
            }))
            .unwrap();
            serde_json::to_value(build(&presence)).unwrap()
        };
        let page = "https://anilist.co/anime/1";
        let watching = sent("watching", Some(page));
        assert_eq!((&watching["type"], &watching["status_display_type"]), (&3.into(), &2.into()));
        assert_eq!((&watching["details_url"], &watching["assets"]["large_url"]), (&page.into(), &page.into()));
        let song = sent("listening", None);
        assert_eq!((&song["type"], &song["status_display_type"]), (&2.into(), &2.into()));
        assert!(song.get("details_url").is_none());
        let idle = sent("idle", None);
        assert_eq!((&idle["type"], &idle["status_display_type"]), (&3.into(), &0.into()));
    }

    #[test]
    fn no_times_while_paused() {
        let playing = serde_json::to_value(build(&presence(Some(1000.7), Some(2000.0)))).unwrap();
        assert_eq!(playing["timestamps"], serde_json::json!({ "start": 1000, "end": 2000 }));
        let paused = serde_json::to_value(build(&presence(None, None))).unwrap();
        assert!(paused.get("timestamps").is_none());
    }

    #[test]
    fn only_the_last_change_is_sent() {
        let (sender, receiver) = mpsc::channel();
        sender.send(Some(presence(Some(2.0), None))).unwrap();
        sender.send(Some(presence(None, None))).unwrap();
        let last = settle(&receiver, Some(presence(Some(1.0), None)));
        assert!(last.unwrap().start_timestamp.is_none());
        assert!(receiver.try_recv().is_err());
        // turned off right after a change
        sender.send(None).unwrap();
        assert!(settle(&receiver, Some(presence(None, None))).is_none());
    }
}

#[tauri::command]
pub fn set_presence(discord: State<'_, Discord>, activity: Option<Presence>) {
    let _ = discord.0.lock().unwrap().send(activity);
}
