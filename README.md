<p align="center">
  <img src="build/icon-256.png" width="120" alt="Sahra logo" />
</p>

<h1 align="center">Sahra · سهرة</h1>

<p align="center">
  <b>Watch together with family and friends, wherever they are.</b><br/>
  IPTV, YouTube, music, video files, screen share and any website, in sync for everyone in the room.
</p>

<p align="center">
  <a href="https://github.com/3moor111/sahra/releases/latest"><img alt="Download for Windows" src="https://img.shields.io/github/v/release/3moor111/sahra?label=Download%20for%20Windows&style=for-the-badge&color=d42d25"></a>
  <img alt="Platforms" src="https://img.shields.io/badge/Windows%20%7C%20macOS-1d1d23?style=for-the-badge">
  <img alt="Languages" src="https://img.shields.io/badge/English%20%7C%20العربية-1d1d23?style=for-the-badge">
</p>

<p align="center">
  <img src="docs/screenshots/01-start.png" alt="Sahra start screen" width="900" />
</p>

---

## Download

Go to **[Releases → Latest](https://github.com/3moor111/sahra/releases/latest)**.

**Windows:** download `Sahra-Setup-x.y.z.exe` and run it. Windows may show *“Windows protected your PC”* because the app isn't code-signed yet: click **More info → Run anyway**. That's the last installer you need: **Sahra updates itself** (see below).

**Mac:** download `Sahra-x.y.z-arm64.dmg` for Apple silicon (M1 and later) or `Sahra-x.y.z-x64.dmg` for Intel Macs, open it and drag Sahra to Applications. The Mac app isn't signed by Apple yet, so the first time macOS may say it *“is damaged”* or *“can't be opened”*. Open **Terminal** and run this once, then open Sahra normally:

```sh
xattr -cr /Applications/Sahra.app
```

On a Mac, new versions are downloaded from the Releases page (updating itself needs an Apple signature).

**Android (phones, tablets and Android TV):** download `Sahra-x.y.z-android.apk` on the device (or copy it over) and open it. Android asks once to allow installing apps from that source. One app adapts to each device: touch controls and landscape video on phones, the desktop layout on tablets, and remote control (D-pad) navigation with a large layout on TV. Sahra checks GitHub for new versions and installs them after you approve.

## Features

### 🎬 One app for every way you watch
| | |
|---|---|
| **IPTV** | Xtream Codes (server + username + password) or an M3U link. Live TV, Movies and Series with categories, search, posters, ratings, cast and seasons. Logins are stored **encrypted on your computer** and never sent to a room. |
| **Platforms** | Netflix, Shahid, OSN+, Disney+, Prime Video, WATCH IT, Yango Play and Apple TV in one tab, each opened inside the app with your own account. Sign-ins are kept, and the email you sign in with is remembered (encrypted on your computer) and filled in for you. |
| **Streaming** | Sahra's own library of films and series, from Stremio-style addons: Home, Discover, search, title pages with seasons and episodes, My library, Continue watching, an episode calendar and an addons screen. Addons follow your account, so they are the same on every device. |
| **YouTube** | The real YouTube site inside the app, with your own account. |
| **Music** | Search songs and artists, quick picks and mixes, a full *Now playing* screen with **synced lyrics** (Arabic too) and *Up next*. |
| **Video file** | Any file from your computer. |
| **Share screen** | Any window or the whole screen, with sound on Windows. |
| **Any link** | Shahid, Prime Video or any site, or a direct `.mp4` / `.m3u8` / `.ts` link. |

<p align="center">
  <img src="docs/screenshots/04-movies.png" alt="Movies" width="49%" />
  <img src="docs/screenshots/05-details.png" alt="Film details" width="49%" />
</p>
<p align="center">
  <img src="docs/screenshots/06-live-tv.png" alt="Live TV" width="49%" />
  <img src="docs/screenshots/09-websites.png" alt="Websites inside Sahra" width="49%" />
</p>

### 📚 Streaming (Stremio addons)

Two tiles, two different things. **Platforms** opens the sites above in their own tab with your account. **Streaming** is Sahra's own library, built from [Stremio](https://www.stremio.com/)-style addons.

- **Home** with Continue watching, a Top 10 of films, popular series, the best rated, and up to ten rows from the lists of the addons you added.
- **Discover** by type, list and genre; search across your addons; a title's page with its seasons and episodes, each with its own name, date and text.
- **Calendar** of new episodes of the series in My library, and **My library** and **Continue watching** of the section itself.
- **Addons**: paste an address (`https://…/manifest.json`, or a `stremio://` link), or install from Stremio's own directory, which lists every addon in it and says which ones give streams. Sahra ships no addon that gives streams: add only sources you have the right to watch from.
- A direct video link (`.mp4`, `.m3u8`, `.ts`) or a YouTube video plays. A link that asks for its own request headers plays too: Sahra asks for it through a small server on this computer (`127.0.0.1`), which sends those headers and hands the file back, byte ranges and all, so seeking works. Torrents and links that lead to another site are counted and left out.
- The addons, My library and Continue watching follow your Sahra account (they are kept in `user_docs`, one row per list), so they are the same on every device, and they work signed out and offline on the device they were added on.

### 👨‍👩‍👧 Watch together
Tick **Watch together** on the start screen and whatever you open plays for everyone in your room.

- A 6-letter room code to share, or invite friends who are online with one click.
- Play, pause and seek stay **in sync** for everyone, with automatic drift correction.
- Friends without your IPTV subscription still watch: your picture is **streamed to them** (WebRTC).
- Room chat and reactions; the host can hand over control.

<p align="center">
  <img src="docs/screenshots/02-watch-together.png" alt="Watch together" width="900" />
</p>

### ▶️ A player made for evenings in
Seek bar with time preview and buffered range, ±10 seconds, volume, speed, **subtitles**, **audio language**, **quality**, picture-in-picture, and a fullscreen button that switches the picture between framed and edge to edge (the app itself always stays fullscreen).
Keyboard: <kbd>Space</kbd> play/pause · <kbd>←</kbd> <kbd>→</kbd> 10 s · <kbd>↑</kbd> <kbd>↓</kbd> volume · <kbd>M</kbd> mute · <kbd>F</kbd> full-size picture · <kbd>C</kbd> subtitles.

<p align="center">
  <img src="docs/screenshots/08-player.png" alt="Video player with the quality menu" width="900" />
  <br/><sub>Sample: <i>Big Buck Bunny</i> © Blender Foundation (CC BY 3.0)</sub>
</p>

### 👤 Accounts and friends
Sign in with **Google** or a username. See which friends are online and what they're watching, accept requests, join their room, and pick up where you stopped with **Continue watching**.

<p align="center">
  <img src="docs/screenshots/07-profile-friends.png" alt="Profile and friends" width="900" />
</p>

### 🌙 Made for Arabic and English
Full Arabic interface with right-to-left layout, the Readex Pro typeface, a Sadu-woven crescent logo and an opening animation. The app always runs fullscreen.

<p align="center">
  <img src="docs/screenshots/00-opening.jpg" alt="Opening animation" width="900" />
</p>

### 🔄 Updates inside the app
Sahra checks for a new version when it starts and every few hours, downloads it in the background and shows **“A new version of Sahra is ready · Restart now”**. You can also check any time in **Settings → Updates**. No new installer needed.

---

## Privacy
- IPTV addresses, usernames and passwords stay on your computer, encrypted by Windows (DPAPI) or macOS (Keychain). Rooms never receive them.
- Accounts, friends and watch history are stored in Supabase, protected by row-level security.
- Full policy: <https://sahra-rooms.onrender.com/privacy>

## For developers

```powershell
npm install
```
```powershell
npm start
```

| Command | What it does |
|---|---|
| `npm run server` | Room server on `ws://localhost:8787` (set it in **Settings → Advanced**). The app uses `wss://sahra-rooms.onrender.com` by default. |
| `npm run dist:win` | Build the Windows installer into `dist/`. |
| `npm run release:win` | Build and publish a GitHub release (needs `GH_TOKEN`). Installed apps pick it up automatically. |
| `npm run dist:mac` | Build the macOS app (on a Mac). |
| Push a tag `vX.Y.Z` | GitHub builds Windows **and** Mac and publishes both to the release (`.github/workflows/release.yml`). |
| `node mobile/build-web.js` then `npx cap sync android` | Prepare the Android app from `renderer/` (Capacitor). Build in `android/` with `gradlew assembleRelease`; the signing key is read from `~/.sahra/keystore.properties` (never committed). Releases build it on GitHub instead (`.github/workflows/android-release.yml`), from the `SAHRA_KEYSTORE_PROPERTIES` and `SAHRA_KEYSTORE_BASE64` repository secrets. |

**Protected video (Widevine):** Sahra runs on [castlabs' Electron](https://github.com/castlabs/electron-releases), which brings Widevine so Netflix, Shahid, OSN+, Disney+ and the other streaming platforms can play their shows. Release builds must also be VMP-signed by castlabs; `build/vmp-sign.js` does this automatically while packaging once the build machine has a free castlabs EVS account (set `SAHRA_REQUIRE_VMP=1` to make a build fail if signing is missing):

```powershell
python -m pip install --upgrade castlabs-evs
```
```powershell
python -m castlabs_evs.account signup
```

**Publishing an update:** raise `version` in `package.json`, then run `npm run release:win`. The release must include `latest.yml`, the installer and its `.blockmap`; electron-builder uploads all three.

```
main.js              Window, IPTV API, encrypted logins, ad blocking, updates, Google sign-in
preload.js           Safe bridge to the interface
webview-preload.js   Syncs the video on websites (YouTube, Shahid…)
renderer/            Interface: app.js, player.js, vplayer.js, music.js, room.js, account.js, iptv.js
mobile/              Android: android.js (bridge instead of preload.js, TV remote, touch), android.css, webview-inject.js
android/             Android project: media proxy for IPTV, native website views, screen capture, updates
server/server.js     Room server (rooms, sync, chat, WebRTC signaling) + public pages
supabase/schema.sql  Accounts, friends and history tables with row-level security
```

Built with Electron, Capacitor (Android), hls.js, mpegts.js and Supabase.
