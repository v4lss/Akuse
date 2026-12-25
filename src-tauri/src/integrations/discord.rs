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
#[serde(rename_all = "camelCase")]
pub struct Presence {
    details: String,
    state: String,
    // JS numbers (the player computes them from currentTime: decimals)
    start_timestamp: Option<f64>,
    end_timestamp: Option<f64>,
    large_image_key: String,
    large_image_text: String,
    small_image_key: Option<String>,
    buttons: Vec<Button>,
    // "Watching": Discord then draws the episode's progress bar
    #[serde(default)]
    watching: bool,
}

pub struct Discord(Mutex<mpsc::Sender<Presence>>);

impl Discord {
    pub fn start() -> Self {
        let (sender, receiver) = mpsc::channel::<Presence>();
        std::thread::spawn(move || run(&receiver));
        Self(Mutex::new(sender))
    }
}

fn run(receiver: &Receiver<Presence>) {
    let mut client: Option<DiscordIpcClient> = None;
    let mut current: Option<Presence> = None;
    loop {
        match receiver.recv_timeout(CHECK) {
            Ok(presence) => current = Some(settle(receiver, presence)),
            Err(RecvTimeoutError::Timeout) => {
                // Discord answers every message: no answer means it was closed
                if client.as_mut().is_some_and(ping) {
                    continue;
                }
                client = None;
            }
            Err(RecvTimeoutError::Disconnected) => return,
        }
        let Some(presence) = &current else { continue };
        // one retry with a fresh connection (Discord restarted)
        for _ in 0..2 {
            if client.is_none() {
                client = connect();
            }
            let Some(connected) = client.as_mut() else { break };
            if connected.set_activity(build(presence)).and_then(|()| connected.recv()).is_ok() {
                break;
            }
            client = None;
        }
    }
}

/// the last of the changes that arrive together
fn settle(receiver: &Receiver<Presence>, mut presence: Presence) -> Presence {
    std::thread::sleep(SETTLE);
    while let Ok(newer) = receiver.try_recv() {
        presence = newer;
    }
    presence
}

fn connect() -> Option<DiscordIpcClient> {
    let mut client = DiscordIpcClient::new(CLIENT_ID);
    client.connect().is_ok().then_some(client)
}

fn ping(client: &mut DiscordIpcClient) -> bool {
    client.send(serde_json::json!({}), PING).and_then(|()| client.recv()).is_ok()
}

fn build(p: &Presence) -> activity::Activity<'_> {
    let mut assets = activity::Assets::new()
        .large_image(&p.large_image_key)
        .large_text(&p.large_image_text);
    if let Some(small) = &p.small_image_key {
        assets = assets.small_image(small);
    }
    let kind = if p.watching {
        activity::ActivityType::Watching
    } else {
        activity::ActivityType::Playing
    };
    let mut activity = activity::Activity::new()
        .activity_type(kind)
        .details(&p.details)
        .state(&p.state)
        .assets(assets)
        .buttons(p.buttons.iter().map(|b| activity::Button::new(&b.label, &b.url)).collect());
    // paused: leave the times out. Sent empty, Discord kept a clock running
    if let Some(start) = p.start_timestamp {
        let mut timestamps = activity::Timestamps::new().start(start as i64);
        if let Some(end) = p.end_timestamp {
            timestamps = timestamps.end(end as i64);
        }
        activity = activity.timestamps(timestamps);
    }
    activity
}

#[cfg(test)]
mod tests {
    use super::*;

    fn presence(start: Option<f64>, end: Option<f64>) -> Presence {
        Presence {
            details: "Watching".into(),
            state: "Ep. 1".into(),
            start_timestamp: start,
            end_timestamp: end,
            large_image_key: "icon".into(),
            large_image_text: "Akuse".into(),
            small_image_key: None,
            buttons: vec![],
            watching: true,
        }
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
        sender.send(presence(Some(2.0), None)).unwrap();
        sender.send(presence(None, None)).unwrap();
        let last = settle(&receiver, presence(Some(1.0), None));
        assert!(last.start_timestamp.is_none());
        assert!(receiver.try_recv().is_err());
    }
}

#[tauri::command]
pub fn set_presence(discord: State<'_, Discord>, activity: Presence) {
    let _ = discord.0.lock().unwrap().send(activity);
}
