# Sahra: Android Auto audit (version 1.6.0)

Date: 2026-12-29. Branch: `audit/android-auto`, from `release/1.6.0` (commit `2933b9f`). The changes are not committed.

## 1. Executive summary

Sahra's Android Auto music support works on an emulator when driven through Android's media APIs, the same APIs Android Auto uses. It has **not** been seen on an Android Auto screen: the Desktop Head Unit and a real car were not available.

Eleven defects were found and fixed: 1 High, 6 Medium, 4 Low. The most serious one: after a list changed, tapping a song in the car could play a different song.

**Production readiness:** the fixes are safe to ship after review. Android Auto support as a whole is **not yet proven** ready, because nothing was checked on a head unit (section 13).

## 2. Architecture and implementation map

The page (`renderer/*.js`, inside a Capacitor WebView) owns the queue and decides what plays. Android code shows it to the car and plays the sound.

| Part | File | Role |
|---|---|---|
| Car browse service | `SahraCarService.java` | `MediaBrowserServiceCompat`; four tabs (Home, Liked, Playlists, Recent), playlists, search |
| Media session | `SahraSession.java` | one framework `MediaSession` for the car and the notification; buttons, state, errors |
| Player | `SahraPlayer.java` | Media3 ExoPlayer; audio focus, unplugged headphones, retries |
| Notification service | `MusicService.java` | foreground media playback, wake and Wi-Fi locks |
| Cold start | `SahraWake.java` | opens Sahra from the car; needs "Display over other apps" |
| Covers | `SahraArtProvider.java` | `content://` covers for the car |
| Page bridge | `SahraNative.java`, `mobile/android.js` | messages between page and Android |
| Car library | `CarLib` in `renderer/player.js` | builds the lists the car shows and runs car requests |
| Declaration | `AndroidManifest.xml`, `res/xml/automotive_app_desc.xml` | declares a `media` car app |

Library: page → `SahraNative.carLibrary` → `SahraCarService.save` → `files/car-library.json` → `notifyChildrenChanged`.

Tap: car → `onPlayFromMediaId` → `SahraCarService.resolve` → `carPlay` message → `Music.play`.

State: page → `musicShow` → `MusicService` → `SahraSession.publish` → car.

## 3. Test environment

| Item | Value |
|---|---|
| Emulator | AVD `vgtest`, API 35, `google_apis`, headless, no audio output, 2048 MB |
| Android Auto on it | `AndroidAutoStubPrebuilt` 1.2.542030-stub only (cannot project) |
| Desktop Head Unit | 2.0, installed, not usable: needs real Android Auto on a physical phone |
| App under test | debug build `app.sahra.watchtogether.test`, minSdk 24, target 36 |
| Libraries | `androidx.media` 1.7.0, Media3 1.8.0 |
| Physical devices | no phone with Android Auto connected; a connected Honor tablet has no Android Auto and was not used for tests |

Commands (Git Bash; `JAVA_HOME` = Android Studio `jbr`):

```bash
npm ci --ignore-scripts
node --test --test-concurrency=2 --test-timeout=60000 test/
node mobile/build-web.js && npx cap sync android
cd android && ./gradlew :app:assembleDebug :app:assembleDebugAndroidTest
emulator -avd vgtest -no-window -no-audio -no-boot-anim -no-snapshot-save -memory 2048
adb -s emulator-5554 install -r -g app/build/outputs/apk/debug/app-debug.apk
adb -s emulator-5554 install -r -g app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk
adb -s emulator-5554 shell am force-stop app.sahra.watchtogether.test
adb -s emulator-5554 shell am instrument -w -e class app.sahra.watchtogether.CarServiceTest app.sahra.watchtogether.test.test/androidx.test.runner.AndroidJUnitRunner
# the same for CarColdStartTest and CarPlaybackTest
adb -s emulator-5554 shell svc wifi disable; adb -s emulator-5554 shell svc data disable   # offline test
adb -s emulator-5554 shell cmd media_session dispatch next
adb -s emulator-5554 emu gsm call 5551234; adb -s emulator-5554 emu gsm cancel 5551234      # call test
```

## 4. Features tested

PASS means observed on the emulator through `MediaBrowserCompat` / `MediaControllerCompat`, adb, or (where stated) unit tests. It does **not** mean seen on an Android Auto screen. BLOCKED means the needed equipment was missing.

| Area | Feature | Result | Evidence |
|---|---|---|---|
| Discovery | App appears in the Android Auto launcher | BLOCKED | needs real Android Auto |
| Discovery | Browse service connects, session token given | PASS | CarServiceTest, CarPlaybackTest |
| Discovery | Unknown app refused | PASS | CarServiceTest (calls `onGetRoot`) |
| Browsing | Four root tabs, every tab and playlist lists songs | PASS | CarServiceTest |
| Browsing | Empty library loads | PASS | CarServiceTest |
| Browsing | 300 liked songs, 1000-song playlist | PASS | CarServiceTest, section 9 |
| Browsing | Thousands of songs on a head unit | NOT TESTED | |
| Browsing | Tap after the list changed plays the shown song | PASS | CarServiceTest |
| Browsing | Open playlist refreshes when saved | NOT TESTED | fix from code reading |
| Playback | Tap, pause, resume, seek, next, previous, queue jump | PASS | CarPlaybackTest |
| Playback | Repeat one, next song at end | PASS | CarPlaybackTest |
| Playback | Shuffle | NOT TESTED | only pressed in the random-press run, result not checked |
| Playback | 80 random presses | PASS | no crash, ended playing |
| Playback | Stop, then play | PASS | CarPlaybackTest |
| Metadata | Title, artist, duration, art, source set | PASS | CarPlaybackTest |
| Artwork | `content://` addresses, other hosts refused | PASS | CarServiceTest |
| Artwork | Covers drawn on the car screen | BLOCKED | |
| Search | Search box results, late answer dropped | PASS | CarServiceTest, unit test |
| Voice | Play by name, "play music" | PASS | CarPlaybackTest (`playFromSearch`) |
| Voice | Arabic, mixed Arabic and English, nonsense words | PASS | section 8 |
| Voice | Spoken commands through Assistant or Gemini | BLOCKED | only the session call was tested |
| Voice | Slow network | NOT TESTED | after the fix (a DNS failure was seen before it) |
| Audio focus | Short and permanent loss, pause during interruption | PASS | CarPlaybackTest |
| Audio focus | Incoming call | PASS | `emu gsm`, before the offline fix |
| Audio focus | Navigation prompts ducking, Bluetooth, unplugging | NOT TESTED | |
| Network | Next with no internet keeps music playing | PASS | section 8 |
| Network | Next with no internet skips to a downloaded song | PASS (unit only) | `test/music-offline-next.test.js` |
| Lifecycle | Tap with app closed, no overlay permission: message shown | PASS | CarColdStartTest |
| Lifecycle | Tap with app closed, screen off: plays | PASS | CarColdStartTest |
| Lifecycle | Reconnect after unplugging the car, phone restart, process killed mid-song | NOT TESTED | |
| Navigation | Back, tabs, Now Playing screen | BLOCKED | drawn by Android Auto |
| Stability | No fatal exception in logcat | PASS | all runs |
| Physical car | Everything | NOT TESTED | |

## 5. Android Auto compatibility findings

Compared with Google's car app quality and media app pages (developer.android.com).

| Requirement | State |
|---|---|
| No autoplay on connect (MA-1) | Met in code; not seen on a head unit |
| Voice "play" commands | `onPlayFromSearch` implemented; assistants not tested |
| Buttons respond within 2 s | Pause met in tests; a new song took about 1 s (next) to 4.5 s (first tap) |
| Content within 10 s | Met on the emulator |
| At most four root tabs | Met |
| `content://` artwork | Met |
| Unknown callers get no root | Met after the fix |
| Errors carry a localized message | Met; no error code is set (gap) |
| Restore the last song after relaunch | Gap: Play resumes from history, nothing is shown before it |
| `onPrepare` (used by Android Automotive OS) | Not implemented; Automotive OS is out of scope |

Apps installed outside Google Play (Sahra's GitHub APK) normally need "Unknown sources" enabled in Android Auto's developer settings. This was not verified here.

## 6. Reference apps

From general public knowledge of Spotify and YouTube Music. Neither was run or observed in this audit, so treat this as unverified.

| Behaviour | Spotify / YouTube Music | Sahra |
|---|---|---|
| Home, library and recent tabs | Yes | Yes |
| Voice search for songs, artists, albums, playlists | Yes | Songs only; search extras ignored |
| Downloads browsable offline | Yes | No Downloads tab |
| Last song shown ready on connect | Yes | No |
| Empty tabs explain themselves | Usually | Blank |

## 7. Defects, root causes and changes

| ID | Severity | Defect and root cause | How known | Fix |
|---|---|---|---|---|
| D1 | High | Tap plays the wrong song after a list changed: item ids held positions only | Test failed before fix | Ids are `list|videoId|place`; playlists by id; a vanished song plays nothing |
| D2 | Medium (security) | Any app got a browse root and the session token | Test failed before fix | `onGetRoot` returns null |
| D3 | Medium | A late search answer shown under new words | Test failed before fix | The answer carries its query; old ones dropped |
| D4 | Medium | Voice searches could finish out of order, or replace a tapped song | Code reading | Latest request wins (unit tests) |
| D5 | Medium | Voice search: no loading state, silence when nothing found | 34 s silent observed | `STATE_CONNECTING`, "not found" error, 30 s limit |
| D6 | Medium | 1000-song playlist took 1.2 s on the main thread: a URI permission grant per cover | Measured | One prefix grant |
| D7 | Medium | Next with no internet silenced the music | Observed | Go to a downloaded song, or keep playing and say so |
| D8 | Low | Pause or stop with Sahra closed showed an error | Test failed before fix | No error for pause or close |
| D9 | Low | Like and Unlike labels not translated | Code reading | Localized; not seen on a car |
| D10 | Low | Cover permission to Android Auto blocked by package visibility before it connected | Inferred from `AppsFilter` log | `<queries>` entry |
| D11 | Low | An open playlist did not refresh when the library was saved | Code reading | Notify each playlist; no test |

Files modified:

- `android/app/src/main/AndroidManifest.xml`
- `android/app/src/main/java/app/sahra/watchtogether/` `SahraArtProvider.java`, `SahraCarService.java`, `SahraNative.java`, `SahraSession.java`
- `mobile/android.js`
- `renderer/music-ui.js`, `renderer/music.js`, `renderer/player.js`, `renderer/util.js`

No architectural change was made and no existing test was removed or weakened.

## 8. Test results

| Suite | Result |
|---|---|
| All unit tests (includes 8 new) | 446 / 446 |
| CarServiceTest (17) | passed, repeatedly; final run twice |
| CarColdStartTest (2) | passed twice |
| CarPlaybackTest (1 journey, 28 steps) | passed twice in the final run |

Before the fixes, CarServiceTest had 14 tests and 6 failed (stale tap in liked, recent and playlists; unknown app; late search; pause error).

`npm test` once failed with `process out of memory` on the test PC and hung. The same tests passed with `--test-concurrency=2`. This was the PC, not the app.

Tests created:

- `android/app/src/androidTest/java/app/sahra/watchtogether/CarServiceTest.java`
- `.../CarPlaybackTest.java` (needs internet; real YouTube songs)
- `.../CarColdStartTest.java` (changes the overlay permission of the test package; force-stop the app first)
- `test/car-lib.test.js`
- `test/music-offline-next.test.js`

Offline Next after the fix (emulator, network off, Next pressed twice): the song stayed `S1`, state 3 (playing), position advancing 61 s to 117 s. After the network returned, Next moved to `S2`.

Voice search after the fix, time until playing:

| Words | Result |
|---|---|
| `عمرو دياب تملي معاك` | played "Tamally Maak" (7.2 s) |
| `عمرو دياب Nour El Ein` | played "Nour El Ein" (3.4 s) |
| `Fairuz` | played "Kifak Inta" (2.0 s) |
| nonsense words | error "No songs found. Check the connection and try again." (1.1 s) |
| empty | resumed (1.2 s) |

## 9. Performance (emulator)

| Measurement | Before | After |
|---|---|---|
| 300 liked songs to the browser | 376 ms | 11 to 22 ms |
| 1000-song playlist | 1206 ms | 24 to 49 ms |
| Page ready for the car after launch | 6.7 s | 6.3 s |
| Tap to playing | 4.2 s | 4.5 s |
| Tap with app closed to playing | 7.6 s | not re-measured |

Emulator timings do not predict phone timings. Memory, CPU, battery and long-drive stability were not measured.

## 10. Limitations of this audit

- No Android Auto screen was ever shown, so there are no screenshots of the car interface.
- The emulator had no audio output: "playing" means session state and position, not heard sound.
- Reference apps were not observed.
- The car tests call the service from Sahra's own package, so Android Auto's own connection was not exercised.

## 11. Open issues (not fixed)

- The car's search box returns nothing, with no message, when Sahra is closed.
- No last song shown after the process dies or the phone restarts.
- Errors have no error code.
- Starting from the car needs "Display over other apps".
- Empty tabs are blank; no Downloads tab; no offline search of the own library.
- A guest in a room who taps a song in the car gets no response.
- State flips between buffering and paused during offline retries.
- The Gemini app is not in the allowed caller list. Whether it connects under another listed package is not verified.

## 12. Recommendations

1. Run section 13 before calling Android Auto support ready.
2. Test Assistant and Gemini voice commands, then add any refused caller to the list.
3. Show the last song on connect (restore the queue from the saved state).
4. Add a Downloads tab and a message for empty tabs.
5. Set error codes with `setErrorMessage(code, text)`.
6. These need product decisions, so ask the owner first: starting without the overlay permission, and richer search.

## 13. Tests needing physical hardware

Phone with Android Auto, using the Desktop Head Unit (start the head unit server in Android Auto's developer settings), then a real car:

1. Sahra appears in the launcher.
2. Tabs, covers, grids, Now Playing and Back.
3. Spoken "play ... on Sahra" in Arabic and English.
4. Calls, navigation prompts, Bluetooth and USB disconnect and reconnect.
5. Start with the phone locked and Sahra closed.
6. A drive of 30 minutes or more: battery, heat, stopping by the system.
