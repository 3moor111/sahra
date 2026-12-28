# Testing Sahra TV

Sahra TV is tested on a real Android TV system image (not a phone emulator) by pressing remote keys, the way a person on a sofa would. The tests never tap or click elements directly. They send Android key events through ADB (`KEYCODE_DPAD_*`, `KEYCODE_DPAD_CENTER`, `KEYCODE_BACK`, `KEYCODE_HOME`, `KEYCODE_MEDIA_*`) and then *look* at the app through the web view's debugging socket to check where focus went and what plays.

## What runs where

| Where | What | Command |
|---|---|---|
| Any computer with Node | The app's Node tests (352) | `node --test test/*.test.js` |
| GitHub Actions, `build` job | Node tests, the phone app's own builds (`assembleDebug`, `assembleRelease`), Sahra TV (`assembleTvDebug`, `assembleTvRelease`), checks that the two apps have separate ids and that the phone APK has no TV layer | `.github/workflows/sahra-tv.yml` |
| GitHub Actions, `tv-emulator` job | The remote tests on six Android TV emulators: Android 14 at 1080p, 720p and 4K, and Android 12, 11 and 9, KVM | same workflow |
| Any computer with Chrome or Edge | The TV screens in a browser on the TV's canvas: slow and silent providers, one press one action, layout, speed | `npm run test:tv-pages` (`--jobs 3`, or names of checks) |
| A computer with an Android TV emulator | The remote tests | `npm run test:tv` |

The workflow runs on every push to `feature/sahra-tv` and `feature/sahra-tv-audit` (the second gives no APK to download) and by hand (Actions > Sahra TV > Run workflow, with an optional list of scenarios). It never publishes anything. The Sahra TV test APK, the reports and the screenshots are downloads on the run (Artifacts). The screenshots are also printed into the job log between `=== SHOT name ===` and `=== END SHOT ===` lines, as small base64 JPEGs.

If no Android TV emulator can start (no KVM), the emulator job fails. It never falls back to a phone emulator. `tests/tv/run.js` refuses to run on a device without the `android.software.leanback` feature.

## Running the remote tests on your computer

1. Install Android Studio. In Device Manager, create an Android TV device: **Television > Android TV (1080p)**, system image **Android TV, API 34, x86**. Start it. (Also try **Android TV (720p)**.)
2. Build Sahra TV:
   ```
   npm ci
   node mobile/build-web.js && npx cap sync android && node mobile/tv/build-tv.js
   cd android && ./gradlew assembleTvDebug && cd ..
   ```
3. Run everything (installs the app, starts the pretend IPTV provider and the room server, runs the tests):
   ```
   bash tests/tv/ci.sh android/app/build/outputs/apk/tvDebug/app-tvDebug.apk
   ```
   Or, with the app installed and the two servers already running (`node tests/tv/fixtures/server.js 8099 <media folder>` and `PORT=8787 node server/server.js`), just `npm run test:tv`.
   Set `TV_ONLY=launch,home-navigation` to run some scenarios, `SAHRA_TV_PKG` for another package.
4. Results: `tests/tv/out/report-<label>.md` and `.json`, screenshots in `tests/tv/out/shots/`.

Test videos are made locally by `tests/tv/fixtures/make-media.sh` (needs ffmpeg). Nothing is downloaded and no real account is used.

## Test fixtures

`tests/tv/fixtures/server.js` is a pretend IPTV provider on port 8099. The emulator reaches it as `10.0.2.2`.

- Xtream Codes API (`player_api.php`, user `tvtest`/`tvtest`): live, film and series categories, 12 channels, 16 films, 6 series with two seasons, film details, posters drawn as SVG.
- M3U playlist (`/playlist.m3u`) with the same channels and films.
- **Live HLS** channel: a real sliding window of 2-second segments that moves with the clock, like a live stream.
- **MPEG-TS** channel: a continuous `.ts` stream, played by mpegts.js.
- **MP4** film (60 s, H.264 + AAC) for films and episodes, with range requests (seeking).
- **HLS film with two audio languages (English, Arabic) and English WebVTT subtitles.**

`tests/tv/lib/guest.js` is a second person in a Watch together room. It joins the TV's room on a local copy of the room server (`server/server.js`, port 8787) with the same messages the app sends, so host-to-guest sync and chat can be checked without a second emulator.

## Scenarios (`tests/tv/run.js`)

| Scenario | What a person does with the remote | Checks |
|---|---|---|
| launch | Opens Sahra TV from the TV launcher | Listed in the Android TV launcher, opens without a crash, 1280x720 canvas, TV layout |
| qr-sign-in | First screen | The sign-in QR code shows, something has focus |
| continue-without-account | Down to "Sign in with a username instead", then "Continue without an account" | Start screen with focus on a card |
| home-navigation | Right along the cards, Up, Down, then every item with an id | No Share screen card, Right at the end stays, everything reachable |
| settings | Profile button, then down the whole Settings page | Focus moves through every control, Back returns |
| iptv-add-xtream | IPTV, the empty page's button, fills the playlist form (OK opens the keyboard, typing, Back closes it), Add | The playlist is saved |
| iptv-browse | IPTV home | Channels and films from the playlist, everything reachable |
| live-tv-hls | Live TV tab, the HLS channel, OK | Plays, marked live, no seek bar, Left does not skip, Up shows controls with focus, Back hides them, Back leaves and focus returns to the channel |
| movie-details-and-player | Movies tab, the MP4 film, details, Play | OK pause/play, Left/Right ±10 s, Play, Pause, Play/Pause, FF, RW keys, settings menu opens with focus inside, Back closes it and focus returns to the gear, seek bar moves with Right, Back hides controls, Back returns to details, Back returns to the poster with focus |
| hls-audio-and-subtitles | The two-language film | Two audio languages and subtitles offered, subtitles turned on with the remote |
| series-episodes | Series tab, a series, an episode | Episode list reachable, episode plays |
| mpegts-m3u | Adds the M3U playlist, picks it in Android's list picker, the MPEG-TS channel | Plays |
| watch-together | Turns on Watch together on the start screen, plays the film | A room is made, the guest joins, the guest is told what plays, pausing with the remote reaches the guest, the guest's chat shows in the room panel, the room panel opens with focus inside and Back closes it |
| music | Music, search by remote, first song | Search and Now playing (needs internet: YouTube Music) |
| youtube | YouTube | Something focused, everything with an id reachable (needs internet) |
| streaming-platforms | Streaming, the first platform | Tiles listed, the platform's page opens, Back returns |
| any-link-and-files | Any link, Video file | Focus on both screens |
| arabic-rtl | Arabic in settings, the start screen | Page is right-to-left, Left moves to the card on the left |
| start-times | Opens the app three times cold, once warm | Times noted |
| page-process-killed | The page's process is ended, as Android does when memory is short | The app stays open and answers the remote |
| sleep-and-wake | Three times | Focus kept, first press works |
| no-network | IPTV without a network, then Try again | A message, then the list (skipped where the emulator's network cannot be cut) |
| long-walk | 150 s of quick presses all over the app | No crash, no ANR, focus never lost, memory noted |
| old-web-view | Android 9 with web view 66 | The app says what to update |
| lifecycle | Home, back to the app, Back on the start screen | No crash, focus kept, Back leaves the app |

## What the tests cannot prove

- **Streaming platforms with DRM** (Netflix, Shahid, OSN+, Disney+, Prime Video, WATCH IT, Yango Play, Apple TV) need real accounts and Widevine, which the emulator image does not offer at the level these services ask for. The tests only check that the platform's page opens and that Back returns. Playback is not verified.
- **Music and YouTube** need the internet from the emulator. Results depend on the network of the CI runner.
- **Voice calls** need a microphone. The emulator has none.
- **Real TV remotes** can send keys the emulator does not (voice key, Info, numbers). These are not tested.
