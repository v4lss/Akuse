<p align="center">
    <img width="120px" src="./assets/icon.png"/>
    <h1 align="center">Akuse</h1>
</p>

<p align="center">
  <strong>Ad-free anime streaming app for Windows, Linux and Android, with Latin American Spanish dub and Spanish subtitles.</strong>
</p>

<p align="center">
    <img alt="license" src="https://img.shields.io/github/license/v4lss/Akuse?style=for-the-badge&labelColor=0b0b0d&color=ff5560">
    <img alt="release" src="https://img.shields.io/github/v/release/v4lss/Akuse?style=for-the-badge&labelColor=0b0b0d&color=ff5560">
</p>

<img alt="The start page: the art of the chosen anime fills the window, with what you are watching under it" src="./assets/screenshot.jpg">

A version of [akuse](https://github.com/akuse-app/akuse) with Spanish support.

## Download

Windows: download `akuse_<version>_x64-setup.exe` from [Releases](https://github.com/v4lss/Akuse/releases/latest) and install it. The app tells you when a new version is out and updates itself from this repository.

The installer is not signed yet, so Windows may show "Windows protected your PC". Click **More info**, then **Run anyway**.

Linux: from the same page, download the `.AppImage` (any distribution, make it executable and open it), the `.deb` (Ubuntu, Debian, Mint) or the `.rpm` (Fedora, openSUSE). When a new version is out, the app opens this page to download it.

Android 9 or newer: from the same page, download `akuse_<version>_android.apk` on your phone and open it. The first time, Android asks you to allow installs from your browser. When a new version is out, the app downloads it and Android asks you to confirm; the first time, it also asks you to allow installs from akuse. akuse shows its pages with Chrome or Android System WebView: when that one is too old, the app asks you to update it.

Coming from the old Electron version? Install the new one over it: the installer removes the old app and keeps your settings.

## What's new compared to akuse

- **Latin American Spanish** when there is a dub, and Spanish subtitles when there isn't. You can choose the audio of each anime on its page.
- **Latino** tag on anime available in Latino.
- **Several sites for each audio:** when one fails, another one goes on with the episode. Settings checks which of them answer and turns off any of them.
- **Its own design:** each page is built around the art of its anime, and the start page goes on with what you were watching.
- App in **Spanish or English** (Settings), with Spanish synopses and episode descriptions.
- **Catalog** with genres and filters, weekly **schedule** of new episodes and a search bar on every page.
- **My list:** what you are watching, planning to watch and have completed, with the episode you are on.
- **Only anime from Japan:** Chinese animation is left out when you browse or search.
- **Songs** play their official video from YouTube.
- **Discord** status shows the anime and episode you are watching, or the song you are playing, with its progress (Windows and Linux). Adult anime appear only as "An anime".
- Built with **Tauri and Rust** instead of Electron: the installer is about 3 MB.
- **Akuse accounts:** sign up with your email, and your list, progress and scores are saved to your account. No AniList account needed.
- **Profile:** your favourites, the hours you have watched, your genres and your best scores.
- **Backup** of your history and settings in a file.

## Accounts

1. In **Profile**, click **Log-In**, then **I don't have an account**, and fill in a name, email and password.
2. Open the email from Akuse and press **Confirm account**.
3. Log in. Your list is saved to your account and follows you to any device.

Forgot your password? Click **I forgot my password** and Akuse emails you a code.

## Development

Needs [Node.js](https://nodejs.org) and [Rust](https://rustup.rs) (with the Tauri [prerequisites](https://tauri.app/start/prerequisites/)).

Install and run:

```
npm install
npm run tauri:dev
```

Accounts use [Supabase](https://supabase.com). To use your own project, run `supabase/schema.sql` in its SQL Editor and put its URL and publishable key in `src/modules/akuseAccount.ts`. The publishable key is meant to be public; the database rules in `schema.sql` are what keep each user's data private.

Animes that AniList does not have come from the `anime` table of the same project. `npm run catalog` compares AnimeAV1 with AniList and writes `supabase/anime.sql`; run that file in the SQL Editor too, and again whenever you want new ones.

The language filter of the catalog uses `src/constants/dubbed.json`, the AniList ids of the anime dubbed in Latin Spanish. `npm run dubbed` makes it again (about 20 minutes, less after the first time); run it before a release to include the new dubs.

To build the Windows installer: `npm run tauri:build` (output in `src-tauri/target/release/bundle/nsis`).

### Publishing a release

1. Raise the version in `package.json`, `src-tauri/tauri.conf.json` and `src-tauri/Cargo.toml`.
2. `npm run tauri:build`, then `npm run release:yml`.
3. Create the release `vX.Y.Z` and upload `akuse_X.Y.Z_x64-setup.exe` and `latest.yml` from `src-tauri/target/release/bundle/nsis`. The installer is what the app downloads; `latest.yml` lets old Electron installs update too.
4. Publishing the release starts the "Linux packages" workflow, which builds the AppImage, `.deb` and `.rpm` and attaches them to it. It can also be run by hand from the Actions tab with a release tag.
5. It also starts the "Android app" workflow, which builds the APK and attaches it. Run by hand without a tag, it only leaves an APK to try in the page of that run.

The APK has to be signed, always with the same key: Android does not install an update signed with another one. Make the key once (in Git Bash) and give it to the workflow:

```
openssl req -x509 -newkey rsa:4096 -days 10000 -nodes -subj "//CN=akuse" -keyout key.pem -out cert.pem
openssl pkcs12 -export -inkey key.pem -in cert.pem -name akuse -out akuse.p12
base64 -w0 akuse.p12 | gh secret set -R v4lss/Akuse ANDROID_KEY
gh secret set -R v4lss/Akuse ANDROID_KEY_PASSWORD
```

The second command asks for a new password, and the last one for that same password. Keep `akuse.p12` and the password somewhere safe, never in the repository.

## Shortcuts

- **Player:** Space or K (pause), ← / → (5 s, or what you choose in Settings), ↑ / ↓ (volume), F or F11 (fullscreen), M (mute), P / N (previous / next episode), Esc (back).

## Disclaimer

Akuse does not host any content: video links come from third-party websites and anime information from the public AniList API. The developers are not responsible for how the content is used.

## Credits and license

Based on [akuse](https://github.com/akuse-app/akuse) by [aleganza](https://github.com/aleganza) and its contributors. Uses [ani.zip](https://api.ani.zip/mappings?anilist_id=21) (episode info) and [AniSkip](https://api.aniskip.com/api-docs) (intro skipping).

Licensed under [GPL-3.0](LICENSE).
