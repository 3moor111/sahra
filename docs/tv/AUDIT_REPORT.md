# Sahra TV audit report

Branch `feature/sahra-tv-audit`, started from `feature/sahra-tv` at `3636bea`. Nothing was merged, released or published. No real TV was used: everything below was checked on Android TV emulators and in a browser standing in for the TV's web view.

## Why the real TV differed from the passing tests

1. **The tests only ran on Android 14.** On Android 12 and older the app closed at launch: `SahraWeb` called `InputStream.readAllBytes()`, which Android has only since 13. Many TVs and boxes run 9, 11 or 12.
2. **A TV's web view is often old.** Android 11 and 12 TV images start with Chrome 90 and 91. Rules the web view does not know are thrown away without a message, which is what put text over text.
3. **The test provider answered at once.** With a slow or silent provider, focus sat on nothing or on Back, and presses were lost or landed on content that appeared a moment later.
4. **The tests looked at the dark theme and at screens at rest.** They did not end the page's process, cut the network, put the TV to sleep or press keys quickly.

## Important for the phone app

`main`, the released phone app, contains the same two `readAllBytes()` calls. It very likely closes at launch on Android 12 and older too. That was read in the code, not tried on a phone. `main` was not touched; the fix is in `SahraWeb.java` on this branch.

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
| 12 | P2 | Loading circle stayed over a playing film, and turned unseen for the whole film | `waiting` can come after `playing`; the animation never stopped | Removed once the picture moves; stopped when hidden (TV) | Emulator pictures, `player-buttons` |
| 13 | P2 | Artists of one album written over the next | The text was not cut on the TV's web view | Cards clip their text | Emulator pictures |
| 14 | P2 | QR sign-in card overflowed; streaming tiles had no background; some icons black on black | `:has()`, `color-mix()` and shared icon colours on old web views | Rules that old web views know | Emulator pictures, Android 11 and 12 |
| 15 | P2 | Yearly recap: its last buttons could not be reached | Focus moved off them while they faded in | The recap keeps its own focus | `yearly-recap` |
| 16 | P2 | Headers, tabs, margins and cards out of line; two focus rings at once | Per-screen rules that disagreed | One header line, one margin, one ring | `screens-*` (4 sizes and languages) |
| 17 | P2 | Picture-in-picture and full screen buttons that cannot work on a TV | Phone controls shown | Hidden on TV | `player-buttons` |
| 18 | P3 | English words in the Arabic screens | Written in the code | Translated | `screens-ar-*` |
| 19 | P2 | The room pill lay over the player's own room button | Two room buttons in one corner | The corner is empty in the player, except in a call | `watch-together`, emulator pictures |
| 20 | P1 | A film stopped for good at a spot that cannot be decoded | It was opened again at the same second each time until the tries ran out | The second time it goes on just after the spot (phone and desktop too) | `film-bad-spot` |
| 21 | P3 | "From your computer" and "Drop a video here" on a TV | The desktop words were remembered before Android's arrived | Both places are set | `tv-words` |
| 22 | P3 | A playlist with only small categories looked empty | Categories under 8 items were skipped | Its fullest one is shown | Code only |

The page checks were also run on the original app: 10 of the 12 behaviour checks failed there, which shows they catch these faults.

@@RESULTS@@

## Files changed

| File | Why |
|---|---|
| `android/.../SahraWeb.java`, `MediaProxy.java` | Java calls older Android lacks; lost website views; focus back to the page |
| `android/.../MainActivity.java`, `strings.xml` | TV only: page made again after its process ends, old web view message, focus kept |
| `mobile/android.js` | Lost website views, outside links as a QR code, a TV's words |
| `mobile/tv/tv.js`, `tv.css`, `tv-lite.css` | Remote and focus, layout, old web views, no unseen animation |
| `renderer/app.js`, `util.js`, `styles.css` | Try again, late answers, small playlists, translations |
| `renderer/vplayer.js`, `player.js` | Loading circle; bad spots in films |
| `tests/tv/*`, `test/tv-layer.test.js`, `.github/workflows/sahra-tv.yml` | Page checks, stability scenarios, six emulators |

`renderer/*`, `mobile/android.js`, `SahraWeb.java` and `MediaProxy.java` are shared with the phone app, `renderer/*` with the desktop app too.

## Limits

- **No real TV was used.** Use the [checklist](REAL_TV_CHECKLIST.md).
- Netflix, Shahid, OSN+ and the other platforms: only that the page opens and Back returns. Films need accounts and protection the emulator lacks. On the old web view Netflix itself asks for an update.
- Not tested: signing in with a real account, voice calls, real remotes' extra keys, casting, Bluetooth.
- After changing the language, the film at the top of the start screen keeps its old words until that screen loads again. "Looking for lyrics…" is English in Arabic too.
- During testing on a computer nearly out of memory (0.45 GB free) the test browser stopped answering three times, at different places. It did not happen again in 1,802 presses with memory free, nor on the emulators. The cause was not found.
- Emulator speed is not a TV's speed: it draws with the processor.
