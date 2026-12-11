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

Coming from the old Electron version? Install the new one over it: the installer removes the old app and keeps your login, list and settings.

## What's new compared to akuse

- **Latin American Spanish:** "Latino" source. If an anime isn't available in Latino, you can pick another language (for example, Spanish subtitles).
- **Spanish subtitles** source.
- **Latino** tag on anime available in Latino.
- App in **Spanish or English** (Settings), with Spanish synopses and episode descriptions.
- **Categories** page, weekly release **calendar** and a search bar in the top bar.
- **Discord** status shows the anime and episode you are watching, with its progress.
- Built with **Tauri and Rust** instead of Electron: the installer is about 3 MB.
- AniList login without a client secret in the app.

## Log in with AniList

1. Click **Log-In**: AniList opens in your browser.
2. Accept, copy the token it shows and paste it into Akuse.

The token lasts one year; after that, repeat the steps.

## Development

Needs [Node.js](https://nodejs.org) and [Rust](https://rustup.rs) (with the Tauri [prerequisites](https://tauri.app/start/prerequisites/)).

1. Create a client in [AniList Developer](https://anilist.co/settings/developer) with the Redirect URL `https://anilist.co/api/v2/oauth/pin`.
2. Create `src/modules/clientData.ts` (it is not committed):

   ```ts
   import { ClientData } from '../types/types';

   export const clientData: ClientData = {
     clientId: 12345, // your AniList client's Client ID
     redirectUri: 'https://anilist.co/api/v2/oauth/pin',
   };
   ```

3. Install and run:

   ```
   npm install
   npm run tauri:dev
   ```

To build the Windows installer: `npm run tauri:build` (output in `src-tauri/target/release/bundle/nsis`).

### Publishing a release

1. Raise the version in `package.json`, `src-tauri/tauri.conf.json` and `src-tauri/Cargo.toml`.
2. `npm run tauri:build`, then `npm run release:yml`.
3. Create the release `vX.Y.Z` and upload `akuse_X.Y.Z_x64-setup.exe` and `latest.yml` from `src-tauri/target/release/bundle/nsis`. The installer is what the app downloads; `latest.yml` lets old Electron installs update too.

## Shortcuts

- **Player:** Space (pause), ← / → (5 s), ↑ / ↓ (volume), F or F11 (fullscreen), M (mute), P / N (previous / next episode).

## Disclaimer

Akuse does not host any content: video links come from third-party websites and anime information from the public AniList API. The developers are not responsible for how the content is used.

## Credits and license

Based on [akuse](https://github.com/akuse-app/akuse) by [aleganza](https://github.com/aleganza) and its contributors. Uses [ani.zip](https://api.ani.zip/mappings?anilist_id=21) (episode info) and [AniSkip](https://api.aniskip.com/api-docs) (intro skipping).

Licensed under [GPL-3.0](LICENSE).
