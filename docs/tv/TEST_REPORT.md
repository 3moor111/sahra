# Sahra TV test report
n> Superseded by [AUDIT_REPORT.md](AUDIT_REPORT.md) (Dec 28, 2026).

Branch `feature/sahra-tv`, commit `86f7fef`, GitHub Actions run [51965202724](https://github.com/3moor111/sahra/actions/runs/51965202724) (Dec 26, 2026).

This report is about the Sahra TV test build (`app.sahra.watchtogether.tv.test`, version 1.4.1-tv-test). Nothing here was released, merged or published. The phone and desktop apps were not changed in what they do; the workflow also builds the phone app's debug and release APKs and checks they keep their ids and have no TV layer inside.

## Where it was tested

| | 1080p emulator | 720p emulator |
|---|---|---|
| System image | Android TV 14 (API 34), x86, "AOSP TV on x86" | same |
| Device profile | `tv_1080p`, 1920x1080, 320 dpi | `tv_720p`, 1280x720, 213 dpi |
| Leanback feature | yes | yes |
| WebView | com.google.android.webview 113.0.5672.136 (the image's own, older than on real TVs) | same |
| App | Sahra TV 1.4.1-tv-test (`app.sahra.watchtogether.tv.test`) | same |
| Where | GitHub Actions `ubuntu-latest` with KVM, `reactivecircus/android-emulator-runner` | same |

Every step was done with remote keys sent through ADB (D-pad, OK, Back, Home, media keys, channel keys) and the on-screen TV keyboard. The test then read where focus was and what was playing through the web view's debugging socket. No element was tapped or clicked directly.

Test content was local: a pretend IPTV provider (Xtream API and an M3U playlist) on the test computer with a sliding-window live HLS channel, an MPEG-TS channel sent at playing speed, an MP4 film, an HLS film with two audio languages and WebVTT subtitles, and a series. Watch together used Sahra's own room server running on the same computer, with a second person played by a small test program (a "guest bot").

## Results

- **1080p:** 20 scenarios: 20 passed, 0 failed, 0 skipped.
- **720p:** 20 scenarios: 20 passed, 0 failed, 0 skipped.

| Scenario | 1080p | 720p | Time (1080p) | Remote keys (1080p) |
|---|---|---|---|---|
| launch | passed | passed | 10.4 s | 0 |
| qr-sign-in | passed | passed | 1.1 s | 1 |
| continue-without-account | passed | passed | 7.1 s | 8 |
| home-navigation | passed | passed | 8.2 s | 17 |
| settings | passed | passed | 8.0 s | 15 |
| iptv-add-xtream | passed | passed | 24.4 s | 34 |
| iptv-browse | passed | passed | 9.4 s | 13 |
| live-tv-hls | passed | passed | 42.1 s | 15 |
| movie-details-and-player | passed | passed | 34.6 s | 34 |
| hls-audio-and-subtitles | passed | passed | 18.9 s | 15 |
| series-episodes | passed | passed | 14.8 s | 13 |
| watch-together | passed | passed | 54.8 s | 59 |
| watch-together-guest | passed | passed | 22.8 s | 13 |
| mpegts-m3u | passed | passed | 55.8 s | 66 |
| music | passed | passed | 24.2 s | 16 |
| youtube | passed | passed | 20.6 s | 18 |
| streaming-platforms | passed | passed | 15.4 s | 8 |
| any-link-and-files | passed | passed | 11.6 s | 17 |
| arabic-rtl | passed | passed | 21.7 s | 30 |
| lifecycle | passed | passed | 14.8 s | 2 |

The full per-scenario reports (with what was seen at each step) and every screenshot are downloads on the run (Artifacts: `tv-test-results-tv1080`, `tv-test-results-tv720`; the app itself is `Sahra-TV-test`), and the screenshots are also printed in each emulator job's log.

### How it got here

The same 20 scenarios ran on both emulators after every change. The first round passed 10 of 19; the rounds before this one ended at 18 or 19 of 20, with failures that came from the tests themselves (an emulator typing quirk, a failed room test leaving the TV in a room for the next tests, key timing on a slow emulator) and from real app bugs, listed below. One round was lost when the 1080p emulator stopped answering partway; the test now reconnects to it and limits each step's time.

## Screenshots (720p emulator, final run)

| | |
|---|---|
| ![Start screen](screenshots/tv720-04-home.jpg) Start screen | ![Focus on a card](screenshots/tv720-05-home-focus.jpg) Gold focus ring on a card |
| ![Adding a playlist](screenshots/tv720-09-playlist-form.jpg) Adding a playlist with the TV keyboard | ![IPTV home](screenshots/tv720-11-iptv-home.jpg) IPTV home |
| ![Live channel](screenshots/tv720-13-live-player-controls.jpg) Live channel, controls up (no seek bar) | ![Film details](screenshots/tv720-16-movie-details.jpg) Film details, focus on Play |
| ![Player menu](screenshots/tv720-18-player-menu.jpg) Player menu | ![Subtitles](screenshots/tv720-20-subtitles-on.jpg) Subtitles on, second audio language |
| ![MPEG-TS channel](screenshots/tv720-24-mpegts-playing.jpg) MPEG-TS live channel from an M3U playlist | ![TV as guest](screenshots/tv720-25b-tv-as-guest.jpg) The TV following a host in Watch together |
| ![Room panel](screenshots/tv720-26-room-panel.jpg) Watch together room panel | ![Music search](screenshots/tv720-28-music-search.jpg) Music search |
| ![Streaming platforms](screenshots/tv720-31-streaming.jpg) Streaming platforms | ![Arabic](screenshots/tv720-35-home-arabic.jpg) Arabic, right to left |

## What each scenario does

| Scenario | What is pressed and checked |
|---|---|
| launch | Sahra TV is listed in the Android TV launcher (LEANBACK_LAUNCHER), opens, lays out on the 1280x720 TV canvas, first focus lands on a button |
| qr-sign-in | The QR sign-in screen opens and holds focus |
| continue-without-account | "Continue without an account" by remote; focus on the start screen's Watch button |
| home-navigation | Every item on the start screen can be reached with the D-pad; right along the cards, up into the header |
| settings | Walks down all of Settings with the D-pad |
| iptv-add-xtream | Adds an Xtream playlist: each box opened with OK, the TV keyboard shows, text typed, Back leaves the box, Add pressed |
| iptv-browse | Every item on the IPTV home can be reached |
| live-tv-hls | Opens a live HLS channel: plays, marked live, no seek bar, Left does not skip; Up shows the controls with focus on them; Back hides the controls, the next Back leaves; focus returns to the same channel card |
| movie-details-and-player | Film details (focus on Play), plays; OK pauses and plays; Left/Right seek 10 s while the controls are hidden; media keys (play/pause, fast forward, rewind); the player menu opens and Back closes it with focus back on its button; the seek bar; Back order; focus back on the poster |
| hls-audio-and-subtitles | HLS film with two audio languages and subtitles: switches audio and turns subtitles on through the player menu |
| series-episodes | Series details, an episode plays |
| watch-together | Watch together on, a room is made; a second person (the test program) joins and gets what the TV plays, pause is shared, a chat message shows in the room panel, the panel opens and closes by remote |
| watch-together-guest | Someone else hosts; the TV joins by typing the room code with the remote, opens what the host plays and follows play, pause at 0:20 and play from 0:30 |
| mpegts-m3u | Adds an M3U playlist, picks it in the playlist picker (Android's own list), plays its MPEG-TS live channel |
| music | Music screen, covers shown, search by remote, a song plays |
| youtube | Every item on the YouTube screen can be reached |
| streaming-platforms | The platforms list; a platform's page opens inside Sahra TV; Back comes back to the list |
| any-link-and-files | "Any link" and "Video file" screens open with focus |
| arabic-rtl | Arabic chosen in Settings with Android's list picker; the whole app switches to right to left and the D-pad follows it |
| lifecycle | Back on the start screen leaves to the TV home; Sahra TV comes back where it was |

## Bugs the TV tests found, now fixed

- Posters, covers and episode pictures collapsed to a thin line on the TV's web view (an older Chrome 113); they now keep their shape.
- Music search suggestions took focus away from the search box and the results; they now only take focus when you move into them.
- Back on a website that redirects (the Netflix sign-in page) could loop forever; Back now leaves the site after one bounce.
- Focus did not come back to the poster or channel you came from after the player closed; it now does.
- OK on the player's Watch party button paused the video instead of pressing the button; fixed.
- The live channel's controls hid themselves while you were choosing in them; they now stay up while you press keys.
- Up on the player now puts focus on the controls straight away, and Back hides showing controls even before they take focus.
- The phone app's updater could pick the TV APK (and the other way round); each now only takes its own file (`-tv.apk` for TV).
- A "This video format could not be played" note showed for a moment as films started, while they played fine. The note now only shows when the video really fails. This one line is in the shared player, so the phone and desktop apps get it too.

## Known limitations

- **Streaming platforms with DRM** (Netflix, Shahid, OSN+, Disney+, Prime Video, WATCH IT, Yango Play, Apple TV): the TV opens each platform's own page inside Sahra TV and Back works, but playing their shows was not tried. No real accounts were used, and DRM (Widevine) on a TV web view may not allow their videos. This is unverified, not known to work.
- **Music and YouTube** use the real internet services from the emulator, so their content changes from run to run. Playing YouTube videos was not checked beyond opening the screen and moving through it.
- **The emulator's own limits:** its software video decoder sometimes reports an audio decode error (`PIPELINE_ERROR_DECODE`) in the MP4 test film; playback goes on. Its WebView is Chrome 113, older than on real TVs.
- **Typing in tests:** on this emulator image, `adb shell input text` drops the letters u, y and z. Text with those letters was put into the focused box as keyboard text through the web view's debugging socket (what an on-screen keyboard does). Navigation and OK/Back were always real remote keys.
- **Appium/UiAutomator2 were not used.** The same thing was done with ADB key events plus the web view's debugging socket, which also lets the tests see where focus is inside the page.
- **Two emulators:** the second person in Watch together was a small test program speaking Sahra's room protocol, not a second emulator.
- **Voice:** no microphone on the emulator; voice chat in rooms was not tried.
- **Sign-in:** the QR screen was checked, but signing in with a real account (QR or username) was not, to avoid using real accounts and Supabase.

## Not tested

- A real Android TV box or a TV with Android TV / Google TV built in.
- 4K (2160p) screens; only 1080p and 720p emulators. The app lays out on the same 1280x720 canvas at every size, so 4K should scale the same way, but it was not seen.
- Real IPTV providers, real Xtream accounts, real platform accounts.
- Updating Sahra TV through its in-app updater (it needs a released `-tv.apk`, and nothing was released).
- Prayer times, Stardima, cartoon songs, playlist import and the yearly recap on the TV: they are reachable from the menus, but not walked through by the tests.

## Blockers

None for the test build. Merging into main and any release wait for Omar's yes.

## Dec 27 update: speed, screens, sync

Run 52159331251 on d9087f2: **23 of 23 scenarios passed on both the 1080p and 720p Android TV emulators.**

- Lighter TV look (tv-lite.css, TV app only): no glass blur, no screen and card animations, the logo intro is one short fade.
- Long IPTV lists draw 36 films first and more as focus nears the end, posters load only near the screen. A test playlist of 12,000 films, 3,000 channels and 2,000 series: first cards 2.4 to 2.6 s after opening IPTV, key to focus 9 to 29 ms on average (slowest 72 ms), 108 films drawn after 10 Down presses.
- App memory over the run: 88 to 185 MB (PSS).
- Layout sweep of every screen in English and Arabic: no text outside the screen. The only items flagged are category chips in strips that scroll sideways on purpose.
- IPTV header: the account button no longer covers the playlist picker. Start screen: Continue watching sits above the cards.
- Player (shared with phone and desktop): reopening a video after an error keeps the second the viewer or the room moved to, and a paused video stays paused.
- Playlist sync (shared): IPTV playlists, with their logins, sync to the signed-in account (user_docs kind "playlists"). Unit-tested only, not yet tried between two real devices.
- Not reproduced: the overflowing sign-in text Omar saw on his TV (the emulators use 1080p and 720p at normal font size). The MPEG-TS channel test runs last because leaving it sometimes brings the emulator itself down, on Dec 26 code too.
