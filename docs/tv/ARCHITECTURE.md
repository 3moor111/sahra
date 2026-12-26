# Sahra TV architecture

Sahra TV is a separate Android TV app built from the same repository as Sahra. It has its own app id, its own name and banner on the TV home screen, and its own remote-control layer. It shares the backend, accounts, rooms, IPTV, YouTube, music and player code with the phone app.

## Builds

| Build | Gradle task | App id | Name | Signed with | Who uses it |
|---|---|---|---|---|---|
| Phone test | `assembleDebug` | `app.sahra.watchtogether.test` | Sahra test | debug key | Test build workflow (unchanged) |
| Phone release | `assembleRelease` | `app.sahra.watchtogether` | Sahra | release key | Android release workflow (unchanged) |
| **Sahra TV test** | `assembleTvDebug` | `app.sahra.watchtogether.tv.test` | Sahra TV | debug key | Sahra TV workflow, emulator tests |
| **Sahra TV** | `assembleTvRelease` | `app.sahra.watchtogether.tv` | Sahra TV | release key (when present) | Not published by any workflow yet |

Sahra TV uses two extra Gradle build types (`tvDebug` and `tvRelease`), not product flavors. With flavors, `assembleRelease` would build two apps and the APK path would change, which would break `android-release.yml`. With build types, the phone app's tasks and output paths stay exactly as before, and the release workflow can never publish the TV app as the phone app.

Both TV build types take extra files from `android/app/src/tv/`:

- `AndroidManifest.xml` is merged on top of the main manifest. It requires `android.software.leanback`, keeps the activity landscape, and removes what only phones use: home screen widgets, Android Auto, the camera permission (QR scanning) and "display over other apps".
- `res/values/strings.xml` sets the name to Sahra TV.
- `res/drawable*/banner.png` is the TV home screen banner with a "TV" mark.
- `assets/public/tv/` holds `tv.js` and `tv.css`. They are copied there from `mobile/tv/` by `node mobile/tv/build-tv.js` and are not committed. Only the TV builds read this folder, so the phone APK never contains the TV layer. The CI checks this.

## How the TV app starts

1. `MainActivity` checks `isTvApp()` (package name ends in `.tv` or contains `.tv.`). In the TV app it:
   - adds `SahraTVApp` to the web view's user agent (next to `SahraAndroid SahraTV`, which TV devices already got);
   - turns on the wide viewport with overview mode, so the page can choose its own layout width.
2. `mobile/android.js` (shared with the phone app) sees `SahraTVApp` and writes `tv/tv.css` and `tv/tv.js` into the page while it is still loading, before the app's own scripts. It also:
   - skips its old geometric TV remote block (it still serves the phone app on a TV device);
   - asks `SahraTV.back()` first when the remote's Back is pressed;
   - converts the positions of native website views from canvas units to screen units;
   - strips `SahraTVApp` from the user agent sent to websites, as it already did for `SahraAndroid`/`SahraTV`.
3. `tv.js` sets the page width to 1280 CSS pixels. The web view scales that canvas to the screen. All Android TV screens (720p at tvdpi, 1080p at xhdpi, 4K at xxxhdpi) report about 960x540 dp, so the canvas is shown at the same size on all of them, sharp at the screen's real resolution. A box with an unusual density gets the same layout, scaled up. This is not a fixed CSS zoom: `android.css`'s old `zoom: .75` is turned off in the TV app.

Everything else (accounts, Supabase, rooms, sync, IPTV, the players, music through Media3, native web views for websites) is the same code as the phone app.

One line of the shared player changed for every app: `renderer/player.js` no longer shows "This video format could not be played" for an error event that has no media error behind it. The TV tests caught that note flashing up as films started while they played fine. The phone and desktop apps get the same fix.

## The remote-control layer (`mobile/tv/tv.js`)

See [REMOTE_NAVIGATION.md](REMOTE_NAVIGATION.md) for the rules. In short:

- **Layers.** Only one layer takes the remote at a time. From the top: small menus (player menu, saved-link menu, found-media menu), dialogs added to the page (What's new, YouTube code, room password, song sheet), the room panel, a film's details, then the screen with its header and corner buttons.
- **Movement.** Left and right stay in the same row, and in a row that scrolls sideways they never leave it except for something right next to it. Up and down go to the nearest row, and come back to the item that had focus last time in that row. When there is nothing further, the list scrolls so more comes into view.
- **Memory.** It remembers the last item of every sideways row and every screen. When a menu or dialog closes, focus goes back to what opened it. A periodic check puts focus back on the top layer if it is ever lost.
- **Text boxes** are read-only while focus passes over them, so the TV keyboard does not pop up. OK opens the keyboard. Back closes it.
- **Player.** With the controls hidden, OK plays or pauses, left and right skip (10 s, more when held), and up or down show the controls. With the controls showing, the D-pad moves between them, and Back hides them before it leaves. Media keys work whatever has focus. Live channels have no seek bar and no skipping.

## External configuration and what changes with a new app id

| Thing | Effect of the new app id | Needed? |
|---|---|---|
| Supabase accounts | Same project and keys. Sign-in by QR code (`tv_logins` table + `tv-login` function, live since 1.1.4) works for any app. | Nothing |
| Google sign-in (Supabase OAuth) | Comes back through the `app.sahra.watchtogether://auth` link. The TV app keeps the same link, so it works where a browser exists. Most TVs have no browser, so the TV hides this button and opens on the QR code. If phone and TV app are on the same device, Android asks which app should open the link. | Nothing. QR is the TV path |
| YouTube account | Device-code sign-in ("TVs and Limited Input devices" client in `renderer/oauth.js`, written by CI from the `SAHRA_OAUTH_JS` secret). The client is not tied to an app id. | Nothing |
| Room links | `sahra://room/CODE` opens the TV app too. The verified `https://sahra-rooms.onrender.com/r/` link only verifies for apps listed in the room server's `assetlinks.json`. | Optional: add `app.sahra.watchtogether.tv` and the release key's SHA-256 to `assetlinks.json` on the room server |
| Updates | The in-app updater reads the latest GitHub release. The phone app takes the `.apk` that is not `-tv.apk`; Sahra TV takes only a `-tv.apk`. No `-tv.apk` is published, so Sahra TV says it is up to date and never offers the phone app. A test checks both rules. | Before releasing Sahra TV: add `Sahra-<version>-tv.apk` (from `assembleTvRelease`) to the release |
| Local data | A separate app has its own storage, so IPTV logins, settings and the session are not shared with the phone app on the same device. | Nothing |
| Secrets | None in the repository. `oauth.js` comes from a CI secret, as before. | Nothing |

## Not done, on purpose

- No workflow publishes Sahra TV. `release.yml` and `android-release.yml` are unchanged. Publishing it needs Omar's yes and a decision on how updates reach TVs.
- The TV app uses the same release key as the phone app when built with `assembleTvRelease` on a machine that has it.
