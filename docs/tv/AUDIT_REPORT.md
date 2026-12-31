# Sahra TV audit report

Branch `feature/sahra-tv-audit`, started from `feature/sahra-tv` at `3636bea`. Nothing was merged, released or published. No real TV was used: everything below was checked on Android TV emulators and in a browser standing in for the TV's web view.

## Why the real TV differed from the passing tests

1. **The tests only ran on Android 14.** On Android 12 and older the app closed at launch: `SahraWeb` called `InputStream.readAllBytes()`, which Android has only since 13. Many TVs and boxes run 9, 11 or 12.
2. **A TV's web view is often old.** Android 11 and 12 TV images start with Chrome 90 and 91. Rules the web view does not know are thrown away without a message, which is what put text over text.
3. **The test provider answered at once.** With a slow or silent provider, focus sat on nothing or on Back, and presses were lost or landed on content that appeared a moment later.
4. **The tests looked at the dark theme and at screens at rest.** They did not end the page's process, cut the network, put the TV to sleep or press keys quickly.

## Important for the phone app

`main`, the released phone app, contains the same two `readAllBytes()` calls. It very likely closes at launch on Android 12 and older too. That was read in the code, not tried on a phone. `main` was not touched; the fix is in `SahraWeb.java` on this branch.

It also has fault 21 (films and saved songs after a jump), seen on web views 91 and 113. Newer ones were not tried.

## Defects

Severity: P0 closes or cannot be used, P1 a main function fails, P2 visible fault, P3 minor.

| # | Sev. | Fault | Cause | Fix | Checked by |
|---|---|---|---|---|---|
| 1 | P0 | Closes at launch on Android 9, 11, 12 | `readAllBytes()` (Android 13+) | `readText()` in `SahraWeb.java` | Emulators, Android 9, 11, 12 |
| 2 | P0 | Closes when Android ends the page's process to free memory | Nothing answered `onRenderProcessGone` | `MainActivity` makes the screen again (at most 3 times in 2 minutes); website views report it and are made again | `page-process-killed`, `website-view-lost` |
| 3 | P0 | Empty screen on a TV whose web view was never updated | The page needs Chrome 88 | A native message with an update button | `old-web-view` (Android 9) |
| 4 | P1 | OK does nothing after a website closes | Android does not move the focus when the focused view goes | Focus goes back to the page before the view is hidden, and is checked at each key | Code and emulator runs of `streaming-platforms`; not on a TV |
| 5 | P1 | Presses lost or needing repeats while a screen loads or is drawn again | Focus was repaired by a timer three times a second | Focus is put back at once when the page changes; the same item is found again by what it is | `iptv-slow-second-ok`, `list-drawn-again` |
| 6 | P1 | One OK acted twice, or pressed what had just appeared | The key and the click both ran; the focus landed under a second press | One handler, one click; an impatient second OK is ignored on content that has just taken focus | `one-press-one-action`, `detail-and-back` |
| 7 | P1 | First press lost while the player's controls are hidden | The controls were brought back before the key was sorted | Sorted first | `player-buttons`, `live-tv-hls` |
| 8 | P1 | A playlist that does not answer left an empty screen until Sahra was reopened | Errors were swallowed, and the empty answer was remembered | A message with Try again; failed lists are asked again | `iptv-no-answer-then-retry`, `no-network` |
| 9 | P1 | A late answer drew over a newer screen | No check that the screen was still wanted | Each drawing has a number; old ones stop | `iptv-late-answers` |
| 10 | P1 | Channel up and down did nothing | They called a function that does not exist | Next or previous channel of the same category | `player-buttons` |
| 11 | P1 | Letterboxd and other outside links did nothing | A TV has no browser to open them | The link shows as a QR code | `link-dialog` |
| 12 | P2 | Loading circle stayed over a playing film, and turned unseen for the whole film | `waiting` can come after `playing`; the animation never stopped | Removed once the picture moves; taken out when hidden (TV) | `live-tv-hls`, `movie-details-and-player` look at it for 3 s |
| 13 | P2 | Artists of one album written over the next | The text was not cut on the TV's web view | Cards clip their text | Emulator pictures |
| 14 | P2 | QR sign-in card overflowed; streaming tiles had no background; some icons black on black | `:has()`, `color-mix()` and shared icon colours on old web views | Rules that old web views know | Emulator pictures, Android 11 and 12 |
| 15 | P2 | Yearly recap: its last buttons could not be reached | Focus moved off them while they faded in | The recap keeps its own focus | `yearly-recap` |
| 16 | P2 | Headers, tabs, margins and cards out of line; two focus rings at once | Per-screen rules that disagreed | One header line, one margin, one ring | `screens-*` (4 sizes and languages) |
| 17 | P2 | Picture-in-picture and full screen buttons that cannot work on a TV | Phone controls shown | Hidden on TV | `player-buttons` |
| 18 | P3 | English words in the Arabic screens | Written in the code | Translated | `screens-ar-*` |
| 19 | P2 | The room pill lay over the player's own room button | Two room buttons in one corner | The corner is empty in the player, except in a call | `watch-together`, emulator pictures |
| 20 | P1 | A film stopped for good at a spot that cannot be decoded | It was opened again at the same second each time until the tries ran out | The second time it goes on just after the spot (phone and desktop too) | `film-bad-spot` |
| 21 | P1 | A film stood still, or its sound broke, after a jump forward or back | For a jump the server already sends the film from the right byte; Android's web view skips that many bytes again in what the app hands it. Saved offline songs had the same | `RangeBody.java` answers that first skip without moving | `movie-details-and-player` jumps to four places; before and after on two emulators |
| 22 | P3 | "From your computer" and "Drop a video here" on a TV | The desktop words were remembered before Android's arrived | Both places are set | `tv-words` |
| 23 | P3 | A playlist with only small categories looked empty | Categories under 8 items were skipped | Its fullest one is shown | Code only |

The page checks were also run on the original app: 10 of the 12 behaviour checks failed there, which shows they catch these faults.

## Results

Final run: GitHub Actions [52361479908](https://github.com/3moor111/sahra/actions/runs/52361479908), commit `c7dfb8a`. The test APK is from this run.

| Where | Before | After |
|---|---|---|
| Android 14, 1080p | passed (older, smaller set) | 27 of 28 passed, 1 skipped |
| Android 14, 720p | passed (older, smaller set) | 27 of 28 passed, 1 skipped |
| Android 14, 4K (shown at 1080p, as Android TV does) | passed (older, smaller set) | 27 of 28 passed, 1 skipped |
| Android 12, 1080p, web view 91 | closed at launch | 28 of 28 passed |
| Android 11, 1080p, web view 90 | closed at launch | 28 of 28 passed |
| Android 9, 720p, web view 66 | closed at launch | its one check passed: says what to update |
| Node tests | 356 of 356 | 358 of 358 |
| Page checks | 10 of 12 failed when tried on the original app | 24 of 24 passed |

The skipped scenario is `no-network`: the Android 14 emulator's network could not be cut. It passed on Android 11 and 12.

Earlier rounds were not all clean. Their failures led to faults 12, 20 and 21, or came from the tests: a late key on a stalled emulator, a lost test connection, and a pretend live channel that numbered its breaks from 1970 (60 million), which made the video library stand still.

| Measured | 1080p | 720p | 4K | Android 12 | Android 11 |
|---|---|---|---|---|---|
| Cold start, first picture | 0.6 s | 0.7 s | 1.5 s | 0.7 s | 1.1 s |
| Cold start until the remote works, with the opening | 3.2 to 3.9 s | 2.9 to 3.8 s | 6.2 to 7.2 s | 2.1 to 2.6 s | 3.4 to 3.5 s |
| Warm start | 0.23 s | 0.08 s | 0.64 s | 0.32 s | 0.23 s |
| Film moving again after a jump | 0.6 to 0.9 s | 0.6 to 0.8 s | 1.0 to 1.4 s | 0.6 to 1.1 s | 0.4 to 0.5 s |
| Key to focus in 12,000 films, average / slowest | 3 / 4 ms | 4 / 5 ms | 12 / 29 ms | 4 / 4 ms | 5 / 6 ms |
| Presses in the long walk (150 s) | 574 | 588 | 476 | 532 | 476 |
| App memory before, then after the last round | 105, 116 MB | 98, 118 MB | 105, 127 MB | 108, 121 MB | 100, 111 MB |
| Crashes, "not answering" reports | 0, 0 | 0, 0 | 0, 0 | 0, 0 | 0, 0 |

Before the fix for fault 21, films had to be opened again up to eight times in a run, and most jumps ended in a standstill. Now it is none.

Android counted 55 to 99% of the frames in the long walk as late. The emulators draw with the processor, so this says nothing certain about a TV, and smoothness has to be judged on one.

Speed against the original app, on one computer slowed 6 times, in turns: key to picture 48, 48, 88 ms before and 40, 40, 72 ms after; long stalls 4, 3, 11 before and 0, 0, 4 after. A modest gain.

Phone app: its test and release builds succeed, keep their ids, and carry no TV files. The phone test app and Sahra TV were installed side by side on each emulator. The phone app was not opened there, and the desktop app was not opened; the Node tests cover their shared code.

## Features

| Feature | Status |
|---|---|
| Start screen, settings, IPTV lists, films, series, live TV, subtitles and audio choice, M3U, Arabic, sleep and wake | Verified functional (emulator) |
| Watch together as host and as guest, chat | Verified functional (local room server) |
| Yearly recap, links as QR codes, channel keys | Verified functional (browser checks) |
| Music, YouTube | Partly: search, lists and opening. Long playback not checked |
| QR sign-in | Partly: the code shows. Approving needs an account |
| Streaming platforms | Partly: pages open, Back returns. Blocked by accounts and DRM |
| Video file | Partly: the screen opens; choosing a file not checked |
| Prayer times, Stardima, cartoon songs, playlist import | Partly: Stardima and the prayer settings open and lie right. Playing, importing and the prayer pause not tested |
| Voice calls | Not tested |

## Pictures

In [screenshots/audit](screenshots/audit).

## Files changed

| File | Why |
|---|---|
| `android/.../SahraWeb.java`, `MediaProxy.java` | Java calls older Android lacks; lost website views; focus back to the page |
| `android/.../MainActivity.java`, `strings.xml` | TV only: page made again after its process ends, old web view message, focus kept |
| `RangeBody.java` (new), `OfflineStore.java` | Jumps in films and saved songs |
| `mobile/android.js` | Lost website views, outside links as a QR code, a TV's words |
| `mobile/tv/tv.js`, `tv.css`, `tv-lite.css` | Remote and focus, layout, old web views, no unseen animation |
| `renderer/app.js`, `util.js`, `styles.css` | Try again, late answers, small playlists, translations |
| `renderer/vplayer.js`, `player.js` | Loading circle; bad spots in films |
| `tests/tv/*`, `test/tv-layer.test.js`, `.github/workflows/sahra-tv.yml` | Page checks, stability scenarios, six emulators |

`renderer/*`, `mobile/android.js`, `SahraWeb.java`, `MediaProxy.java`, `RangeBody.java` and `OfflineStore.java` are shared with the phone app, `renderer/*` with the desktop app too.

## With 1.6.0 (Dec 28, 2026)

The branch was brought onto Sahra 1.6.0, whose Music and YouTube are new. Tried with the remote and fixed: words over words under the headers, a video's three dots that opened nothing, see-through menus, the song screen's last buttons under the edge, the remote lost inside a YouTube video, Back that landed on the profile button, and Down that stopped on a row's arrows. New scenarios `music-pages` and `youtube-pages`.

Then found and fixed: OK did nothing in a YouTube video's full screen and other websites got no keys there at all, Back from full screen landed on the wrong button, see-through windows, and phone news on a TV's first start.

Run [52414722020](https://github.com/3moor111/sahra/actions/runs/52414722020), commit `516e86c`: Android 14 at three sizes 30 of 31 each (1 skipped: its network cannot be cut), Android 12 and 11 31 of 31, Android 9 its one check; 27 of 27 page checks; 449 of 449 Node tests; no crash.

YouTube asks the test computers to sign in, so its own video never played there: full screen was tried with a moving picture put in its place. Left and right (10 seconds) in full screen were not measured. The signed app was only seen to open and stay open on Android 12 and 14, since the trial's first Back left it; its screens are the tested ones, byte for byte.

Published on Dec 29, 2026: [tv-v1.6.0](https://github.com/3moor111/sahra/releases/tag/tv-v1.6.0).

Sahra TV is published in releases of its own (tag `tv-v<version>`, `.github/workflows/sahra-tv-release.yml`), never as the latest release: phone apps up to 1.6.0 install the first `.apk` they find there.

## Limits

- **No real TV was used.** Use the [checklist](REAL_TV_CHECKLIST.md).
- Netflix, Shahid, OSN+ and the other platforms: only that the page opens and Back returns. Films need accounts and protection the emulator lacks. On the old web view Netflix itself asks for an update.
- Not tested: signing in with a real account, voice calls, real remotes' extra keys, casting, Bluetooth.
- After changing the language, the film at the top of the start screen keeps its old words until that screen loads again. "Looking for lyrics…" is English in Arabic too.
- During testing on a computer nearly out of memory (0.45 GB free) the test browser stopped answering three times, at different places. It did not happen again in 1,802 presses with memory free, nor on the emulators. The cause was not found.
- The jump fix was checked with IPTV films. Saved offline songs use the same code but were not tried.
- The test APK is signed with GitHub's temporary test key: an older Sahra TV test app must be uninstalled first.
- Emulator speed is not a TV's speed: it draws with the processor.
