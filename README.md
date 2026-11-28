# Sahra — watch together (Windows & macOS)

An IPTV-Smarters-style player with a built-in **watch party**:

| Source | How the room watches it |
|---|---|
| **IPTV — Xtream Codes** (server URL + username + password) | Live TV / Movies / Series browser like Smarters. Friends with their own login on the same server play it directly; everyone else gets the host's player streamed to them over WebRTC. **Your IPTV password is never sent to the room.** |
| **IPTV — M3U URL** | Same browser, grouped by `group-title`; streamed to guests. |
| **YouTube, Netflix, Shahid, any website** | Everyone opens the page in the app (each person uses their own account). Play / pause / seek are synced, and when the person who opened it moves to another video, everyone follows. |
| **Direct link** (.mp4 / .m3u8 / .ts) | Everyone plays the link; synced. |
| **Screen / window share** | Streamed to the room (with system audio on Windows). |
| **Local video file** | Streamed to the room. |

Rooms include chat, a 6-letter join code, a host who can turn off guest control, automatic host hand-off and drift correction (the host's position is broadcast every 2 seconds).

## Run it

```powershell
npm install
```
```powershell
npm run server
```
```powershell
npm start
```

If Electron fails to start after `npm install`, run `node node_modules/electron/install.js` once (newer npm versions can block Electron's download script).

The app connects to the hosted room server `wss://sahra-rooms.onrender.com` by default (Render free plan, Frankfurt; it sleeps when idle, so the first person to open a room may wait up to ~50 s). `npm run server` is only needed for local testing (then set Settings → Room server to `ws://localhost:8787`).

To host your own, deploy `server/server.js` somewhere public (Render, Railway, Fly.io or any VPS — it is a plain Node WebSocket server reading `PORT`) and set **Settings → Room server** to `wss://your-host`. If screen/IPTV relay doesn't connect between some networks, add a TURN server in Settings (format `turn:user:pass@host:3478`).

## Build installers

```powershell
npm run dist:win
```
The macOS `.dmg` has to be built on a Mac (`npm run dist:mac`). To distribute it outside your own machine it also needs an Apple Developer ID for signing and notarization.

## Netflix and other DRM services

Regular Electron doesn't include Widevine, so Netflix, Prime Video and Shahid won't play their videos yet (YouTube works). To enable them:

1. In `package.json`, replace `electron` with castLabs' Widevine build: `"electron": "github:castlabs/electron-releases#v45.0.0+wvcus"` (choose the tag that matches).
2. Get the app VMP-signed through castLabs' free EVS service for production builds.

The Netflix seek code is already in `renderer/player.js`. DRM video also appears **black when screen-shared**; this is the operating system's protection, so use the Link mode for those services.

## Project layout

```
main.js              Electron main: window, Xtream API calls, encrypted account storage, screen capture
preload.js           Safe bridge to the renderer
webview-preload.js   Injected into websites: finds the <video>, reports and applies play/pause/seek
renderer/            UI (index.html, styles.css), iptv.js, player.js, room.js, app.js
server/server.js     Room server: rooms, sync, chat, WebRTC signaling
```

## Ideas for next steps
EPG (TV guide) for live channels · favorites and continue-watching · voice chat · reactions · auto-update.
