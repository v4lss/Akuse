//! Discord status. The interface sends the full activity (texts are in
//! the app language); a worker thread keeps the connection to Discord,
//! reconnecting when Discord is opened later or restarted.
use discord_rich_presence::{activity, DiscordIpc, DiscordIpcClient};
use serde::Deserialize;
use std::sync::{mpsc, Mutex};
use tauri::State;

const CLIENT_ID: &str = "1256111110151475241";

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
        std::thread::spawn(move || {
            let mut client: Option<DiscordIpcClient> = None;
            for presence in receiver {
                // one retry with a fresh connection (Discord restarted)
                for _ in 0..2 {
                    if client.is_none() {
                        let mut new_client = DiscordIpcClient::new(CLIENT_ID);
                        if new_client.connect().is_ok() {
                            client = Some(new_client);
                        }
                    }
                    let Some(connected) = client.as_mut() else { break };
                    if connected.set_activity(build(&presence)).is_ok() {
                        break;
                    }
                    client = None;
                }
            }
        });
        Self(Mutex::new(sender))
    }
}

fn build(p: &Presence) -> activity::Activity<'_> {
    let mut timestamps = activity::Timestamps::new();
    if let Some(start) = p.start_timestamp {
        timestamps = timestamps.start(start as i64);
    }
    if let Some(end) = p.end_timestamp {
        timestamps = timestamps.end(end as i64);
    }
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
    activity::Activity::new()
        .activity_type(kind)
        .details(&p.details)
        .state(&p.state)
        .timestamps(timestamps)
        .assets(assets)
        .buttons(p.buttons.iter().map(|b| activity::Button::new(&b.label, &b.url)).collect())
}

#[tauri::command]
pub fn set_presence(discord: State<'_, Discord>, activity: Presence) {
    let _ = discord.0.lock().unwrap().send(activity);
}
