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

Windows: download `win-akuse-<version>.exe` from [Releases](https://github.com/v4lss/Akuse/releases/latest) and install it. The app updates itself from this repository.

## What's new compared to akuse

- **Latin American Spanish:** "Latino" source. If an anime isn't available in Latino, you can pick another language (for example, Spanish subtitles).
- **Spanish subtitles** source.
- **Latino** tag on anime available in Latino.
- App in **Spanish or English** (Settings), with Spanish synopses.
- Weekly release calendar and live search.
- AniList login without a client secret in the app.

## Log in with AniList

1. Click **Log-In**: AniList opens in your browser.
2. Accept, copy the token it shows and paste it into Akuse.

The token lasts one year; after that, repeat the steps.

## Development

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
   npm start
   ```

To build the Windows installer: `npm run package:win` (output in `release/build`).

## Shortcuts

- **F1 / F2 / F3:** Discover, Library, Search.
- **Player:** Space (pause), ← / → (5 s), ↑ / ↓ (volume), F or F11 (fullscreen), M (mute), P / N (previous / next episode).

## Disclaimer

Akuse does not host any content: video links come from third-party websites and anime information from the public AniList API. The developers are not responsible for how the content is used.

## Credits and license

Based on [akuse](https://github.com/akuse-app/akuse) by [aleganza](https://github.com/aleganza) and its contributors. Uses [ani.zip](https://api.ani.zip/mappings?anilist_id=21) (episode info) and [AniSkip](https://api.aniskip.com/api-docs) (intro skipping).

Licensed under [GPL-3.0](LICENSE).
