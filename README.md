# SIDE A — Listen Closer

A responsive, installable music-player prototype with a deliberately editorial visual identity. The project includes a working local demo catalogue, original instrumental demo audio, local playlists and likes, a queue, lyrics for the tracks with demo lyrics, and a server-side Tuned Global integration bridge.

> **Important:** SIDE A does not include Spotify's catalogue or any unauthorised commercial music. The six bundled demos are original, procedurally composed instrumentals created for this project. Commercial catalogue playback only becomes available when you have a Tuned Global sandbox/production environment, suitable music rights, valid credentials, and user/device entitlements.

## Features that work now

- Responsive Home, Discover/Search, Library, Playlist, Album, Artist and Settings views.
- Six original demo tracks with bundled audio files. The audio plays in the in-app player.
- Play/pause, next/previous, seek, volume/mute, shuffle, repeat-all, repeat-one and queue management.
- Liked tracks, recently played, custom playlists, rename playlist, remove tracks and add tracks to multiple playlists.
- Local demo lyrics with a currently highlighted line; remote catalogue lyrics are not assumed to be available.
- Local profile name, motion preference and library data saved in browser storage.
- Keyboard shortcuts: `Space` play/pause, `←` / `→` seek 10 seconds.
- PWA manifest and service worker for Android/desktop installation and offline access to the demo app after its first successful load.
- Tuned Global server bridge for catalogue search, short-lived stream-token exchange, HLS playback through hls.js, and play-event reporting.

## Run locally

Requirements: Node.js 20 or newer and npm.

```bash
npm install
cp .env.example .env
npm run dev
```

Open <http://localhost:5173>.

The Vite development server proxies `/api/*` to the Express server on port `8787`. With no provider credentials configured, the six demo tracks remain playable and the Settings page clearly shows that the licensed catalogue is not connected.

## Connect Tuned Global

Tuned Global must provision a sandbox or production environment and confirm the applicable rights, territory, subscription package and commercial use for your product. The app cannot unlock the catalogue by itself.

1. Contact Tuned Global and request onboarding for a standalone music streaming service / DSP-style application.
2. Obtain the credentials and registered device ID for your environment. The exact values and available APIs can differ between sandbox and production.
3. Put the credentials in the root `.env` file. Do not add them to frontend code or any `VITE_` variable.

```dotenv
TUNED_STORE_ID=your_store_id
TUNED_USERNAME=your_test_user
TUNED_PASSWORD=your_test_password
TUNED_DEVICE_ID=your_registered_device_id
TUNED_COUNTRY=NL
PORT=8787
```

4. Restart the server and open Settings → Licensed music provider → Refresh connection.
5. Search for a track on Discover. If the provider returns a result with an entitled track ID, SIDE A requests a stream token (where required), requests the signed stream URL, plays it in the player and sends play logs.

The bridge follows Tuned Global's published quickstart/API documentation for the documented flows:

- OAuth password-grant token request at `api-authentication-connect.tunedglobal.com/oauth2/token`.
- Catalogue song search at `/api/v2.4/search/songs`.
- Device/track stream-token request at `/api/v3/plays/{deviceId}/{trackId}/token` when required.
- Signed stream-location request at `/api/v3/plays/{deviceId}/{trackId}/stream`. HLS playback in modern browsers is handled by [hls.js](https://github.com/video-dev/hls.js).
- Play event logging at `/api/v3/plays/{deviceId}` with `Start`, `Progress`, `Skip` and `End` events. Tuned Global requires its stream URLs and HLS segments to be reachable by the browser with suitable CORS headers.

**Provider integration note:** Tuned Global's docs state that authentication and required headers can vary by endpoint and environment. This project implements the documented common path and a response normalizer, but your Tuned Global onboarding contact may require tenant-specific values or adjustments. Verify the current Swagger for your provisioned environment before production use. The current `.env` approach uses one configured provider test user/device and is a single-tenant integration starter, not a finished multi-user account/device registration system.

Official documentation:

- [Tuned Global — Get started](https://docs.tunedglobal.com/getting-started-with-tuned-global)
- [Tuned Global — Music streaming quickstart](https://docs.tunedglobal.com/api-quick-start-guide)
- [Tuned Global — Streaming service use case](https://docs.tunedglobal.com/use-cases/build-a-streaming-service)
- [Tuned Global — API authentication and Swagger guidance](https://docs.tunedglobal.com/api-docs/swagger)

## Build and run the production server

```bash
npm run build
npm start
```

The Express server serves the built `dist/` frontend and the `/api/*` provider bridge from the same origin. Deploy to a Node.js host that can run the Express server and keep environment variables private. A static-only host such as GitHub Pages cannot run this backend bridge by itself.

## Install on Android

For an installed PWA, deploy the app over HTTPS, open the site in Chrome on Android, then use the browser's **Install app** / **Add to Home screen** action. The service worker caches the demo tracks and artwork for offline demo playback after the first successful online load. A deployed app still needs its backend server for Tuned Global catalogue search and licensed playback.

## Data and privacy

- The demo profile, liked track IDs, recent history, playlists, volume and visual preference are stored in the browser's `localStorage` on that device.
- There is no cross-device account sync in this starter.
- Provider credentials stay in the Node server environment; they are not sent to the browser.
- Do not commit `.env` or paste provider secrets into public repositories.

## Project layout

```text
side-a/
├── public/
│   ├── audio/          # Original SIDE A demo tracks
│   ├── covers/         # Original SVG artwork
│   ├── icons/          # PWA icons
│   ├── manifest.webmanifest
│   └── sw.js
├── server/index.js     # Server-side Tuned Global bridge
├── scripts/            # Optional original demo-audio generator
├── src/
│   ├── data/catalog.ts # Demo catalogue and provider response mapping
│   ├── lib/provider.ts # Browser-side API adapter
│   ├── App.tsx         # App views, state and interactions
│   └── styles.css      # Visual system and responsive layout
├── .env.example
└── package.json
```

## Before a public launch

This is a functional front-end and integration starter, not a fully provisioned commercial streaming business. Before opening it to other listeners, implement per-user account creation and device registration using the user-management flows provisioned for your Tuned Global tenant, persist user data server-side, add subscription/billing and account lifecycle handling, review the music/lyrics/artwork rights in each territory, and test required playback logs with the provider. The current local profile is intentionally labelled as a device-local demo profile.

## Regenerate the demo audio (optional)

The bundled audio already works. To regenerate it, install Python packages `numpy` and `scipy` and make sure `ffmpeg` is on your PATH, then run:

```bash
python scripts/generate_demo_audio.py
```
