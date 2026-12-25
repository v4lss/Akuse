<p align="center">
    <img width="120px" src="./assets/icon.png"/>
    <h1 align="center">Akuse</h1>
</p>

<p align="center">
  <strong>Ad-free anime streaming desktop app, with Latin American Spanish dub, Spanish subtitles and more.</strong>
</p>

<p align="center">
    <img alt="license" src="https://img.shields.io/github/license/v4lss/Akuse?style=for-the-badge&labelColor=1a1d24">
    <img alt="release" src="https://img.shields.io/github/v/release/v4lss/Akuse?style=for-the-badge&labelColor=1a1d24">
</p>

<img title="img" alt="img" src="./assets/screenshot.jpg">

A version of [akuse](https://github.com/akuse-app/akuse) with Spanish support.

## Download

Windows: download `akuse_<version>_x64-setup.exe` from [Releases](https://github.com/v4lss/Akuse/releases/latest) and install it. The app tells you when a new version is out and updates itself from this repository.

The installer is not signed yet, so Windows may show "Windows protected your PC". Click **More info**, then **Run anyway**.

Linux: from the same page, download the `.AppImage` (any distribution, make it executable and open it), the `.deb` (Ubuntu, Debian, Mint) or the `.rpm` (Fedora, openSUSE). When a new version is out, the app opens this page to download it.

Coming from the old Electron version? Install the new one over it: the installer removes the old app and keeps your settings.

## What's new compared to akuse

- **Latin American Spanish:** "Latino" source. If an anime isn't available in Latino, you can pick another language (for example, Spanish subtitles).
- **Spanish subtitles** source.
- **Latino** tag on anime available in Latino.
- App in **Spanish or English** (Settings), with Spanish synopses and episode descriptions.
- **Categories** page, weekly release **calendar** and a search bar in the top bar.
- **Discord** status shows the anime and episode you are watching, with its progress.
- Built with **Tauri and Rust** instead of Electron: the installer is about 3 MB.
- **Akuse accounts:** sign up with your email, and your list, progress and scores are saved to your account. No AniList account needed.
- **Profile:** change your name, photo and password.

## Accounts

1. Click **Log-In**, then **I don't have an account**, and fill in a name, email and password.
2. Open the email from Akuse and press **Confirm account**.
3. Log in. Your list is saved to your account and follows you to any PC.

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

To build the Windows installer: `npm run tauri:build` (output in `src-tauri/target/release/bundle/nsis`).

### Publishing a release

1. Raise the version in `package.json`, `src-tauri/tauri.conf.json` and `src-tauri/Cargo.toml`.
2. `npm run tauri:build`, then `npm run release:yml`.
3. Create the release `vX.Y.Z` and upload `akuse_X.Y.Z_x64-setup.exe` and `latest.yml` from `src-tauri/target/release/bundle/nsis`. The installer is what the app downloads; `latest.yml` lets old Electron installs update too.
4. Publishing the release starts the "Linux packages" workflow, which builds the AppImage, `.deb` and `.rpm` and attaches them to it. It can also be run by hand from the Actions tab with a release tag.

## Shortcuts

- **Player:** Space (pause), ← / → (5 s), ↑ / ↓ (volume), F or F11 (fullscreen), M (mute), P / N (previous / next episode).

## Disclaimer

Akuse does not host any content: video links come from third-party websites and anime information from the public AniList API. The developers are not responsible for how the content is used.

## Credits and license

Based on [akuse](https://github.com/akuse-app/akuse) by [aleganza](https://github.com/aleganza) and its contributors. Uses [ani.zip](https://api.ani.zip/mappings?anilist_id=21) (episode info) and [AniSkip](https://api.aniskip.com/api-docs) (intro skipping).

Licensed under [GPL-3.0](LICENSE).
