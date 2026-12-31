# Sahra TV feature parity matrix

This is the list of every Sahra feature and where it stands in Sahra TV, the separate Android TV app on branch `feature/sahra-tv`. Part A is the status of each feature. Part B (below) is the full inventory of screens, buttons and native pieces read from the code, which Part A is built on.

Nothing was removed from the app. Sahra TV runs the same screens and code as the phone app, with a TV remote layer on top (`mobile/tv/tv.js`, `mobile/tv/tv.css`) and a TV manifest that leaves out phone-only pieces (widgets, Android Auto, camera QR scanning).

## Status words

| Status | Meaning |
|---|---|
| **Tested** | Done with the remote on an Android TV emulator by `tests/tv/run.js`, and the result checked (focus, playback, sync). |
| **Reachable** | Opened and walked with the remote on the emulator (focus reaches it, screenshot taken). Deeper use not checked. |
| **Not tested** | Should work with the TV remote layer, but no test opened it on the emulator. |
| **Needs a real device or account** | Cannot be proven on the emulator (DRM, accounts, microphone, real remote keys). |
| **Off on TV** | Left out of the TV app on purpose, with the reason. |

Emulator: Android TV 14 (API 34) x86 system image, 1080p (density 320) and 720p (density 213), WebView 113, in GitHub Actions. See [TEST_REPORT.md](TEST_REPORT.md) for the latest run.

## Part A. TV status of every feature

### Start, sign-in and home

| Feature | TV status | Evidence / note |
|---|---|---|
| Opens from the Android TV launcher, own banner and name | Tested | `launch`: listed under LEANBACK_LAUNCHER, opens, 1280x720 canvas at both resolutions |
| Installs next to the phone app | Tested | CI installs the phone test app and Sahra TV on the same emulator; separate ids checked in the build job |
| QR sign-in (scan with the phone) | Tested (screen) | `qr-sign-in`: QR and code show, focus on the screen. Approving needs a signed-in phone: not done |
| Username sign-in, create account, forgotten password | Reachable | `continue-without-account` walks the form. Typing a real account was not done (no credentials used) |
| Continue without an account | Tested | `continue-without-account` |
| Google sign-in | Off on TV | Needs a browser, which most TVs lack. The QR code replaces it |
| What's new card | Tested | Closed with Back on first start (`launch`) |
| Home: greeting, hero slides, Watch together switch, 6 cards | Tested | `home-navigation`: rows, end of row, every item with an id reachable |
| Share screen card | Off on TV | A TV has no screen of its own to share (card hidden) |
| Continue watching row | Reachable | Appears after a film is watched; reached in later scenarios |
| Yearly recap banner and overlay | Not tested | Recap turns its own pages with the remote (existing key handling kept) |
| Friends strip | Not tested | Needs an account with friends |

### IPTV

| Feature | TV status | Evidence / note |
|---|---|---|
| Add an Xtream playlist (server, username, password) | Tested | `iptv-add-xtream`: every box filled with the remote and the TV keyboard, Add |
| Add an M3U playlist | Tested | `mpegts-m3u` |
| Pick a playlist (Android's list picker) | Tested | `mpegts-m3u`, `arabic-rtl` use Android's own picker with the remote |
| IPTV home: hero, rows, Trending | Tested | `iptv-browse`: everything with an id reachable |
| Live TV, categories | Tested | `live-tv-hls` |
| Live HLS playback | Tested | `live-tv-hls`: plays, marked live, no seek bar, Left does not skip |
| MPEG-TS playback (mpegts.js) | Tested | `mpegts-m3u` |
| Movies, categories, posters, ratings | Tested | `movie-details-and-player` |
| Film details page | Tested | Opens on Play; Back returns to the poster |
| Series, seasons, episodes | Tested | `series-episodes` |
| Continue watching / My list chips | Reachable | Shown in Movies; not opened |
| Search, "Where to watch" | Not tested | Search box takes the TV keyboard like the others |
| Letterboxd "Rate" | Not tested | Opens a website; many TVs have no browser |
| Channel up/down while watching | Not tested | `tv.js` sends Channel up/down to the app if it offers zapping; the app has no zapping yet |
| EPG (programme guide) | Not in Sahra | Sahra has no EPG on any device |

### Player

| Feature | TV status | Evidence / note |
|---|---|---|
| OK play/pause, Left/Right ±10 s with controls hidden | Tested | `movie-details-and-player` |
| Held Left/Right skip further | Not tested | Implemented (10, 20, 30 up to 60 s); the test does not hold the key |
| Up/Down show the controls, D-pad between buttons | Tested | `live-tv-hls`, `movie-details-and-player` |
| Seek bar with the remote | Tested | Right on the focused bar moves it |
| Media keys Play, Pause, Play/Pause, Fast forward, Rewind | Tested | `movie-details-and-player` (whatever has focus) |
| Back hides controls, then leaves | Tested | `live-tv-hls`, `movie-details-and-player` |
| Settings menu (speed, quality, audio) | Tested | Opens with focus inside, Back closes it, focus back on the gear |
| Subtitles | Tested | `hls-audio-and-subtitles`: turned on from the menu with the remote |
| Audio language | Tested (offered) | Two languages listed; switching was not checked by ear |
| Quality | Not tested | Fixture has one quality |
| Live: no seek, Live badge | Tested | `live-tv-hls` |
| Buffering ring, error recovery | Reachable | Ring seen on screenshots; network loss not simulated |
| Volume | Not tested | The TV's own volume keys (system) |
| Picture in picture | Off on TV | Phone and computer feature (button hidden) |
| Next episode, episode list in the player | Not tested | Buttons are in the control row, reachable like the others |

### Watch together

| Feature | TV status | Evidence / note |
|---|---|---|
| Create a room (Watch together switch) | Tested | `watch-together` |
| Join by code typed with the remote | Tested | `watch-together-guest` |
| TV as host: guest told what plays, pause reaches guest | Tested | `watch-together` (guest played by `tests/tv/lib/guest.js`) |
| TV as guest: follows host's play, pause and seek | Tested | `watch-together-guest` |
| Chat from others shows in the room panel | Tested | `watch-together` |
| Room panel open/close with the remote | Tested | `watch-together` |
| Typing chat on the TV | Not tested | Same TV keyboard handling |
| Invitations, room links | Not tested | `sahra://room/CODE` opens the TV app |
| Host controls (grant, lock, password, kick) | Reachable | Toggles in the room panel take focus |
| Voting | Not tested | |
| Voice call, voice notes | Needs a real device | Needs a microphone; the emulator has none |
| WebRTC relay of the host's picture to guests | Not tested | Needs a second player without the playlist |
| Screen share received from a phone | Not tested | Receiving is a stream like the relay |

### YouTube, Music, platforms, links

| Feature | TV status | Evidence / note |
|---|---|---|
| YouTube home, tabs, chips, rows | Tested | `youtube`: everything with an id reachable (needs internet) |
| YouTube sign-in (code at google.com/device) | Not tested | Device-code flow is the TV-friendly one |
| YouTube watch page, Shorts | Not tested | Opens in a website view; the remote drives the page |
| Music home, search, results | Tested | `music`: search by remote, results (needs internet) |
| Music Now playing, queue, lyrics | Reachable | Song opened from results; playback depends on YouTube streams from the runner |
| Music library, liked, history, downloads, sleep timer | Not tested | |
| Voice search in Music | Not tested | Uses Android's speech service, which TVs have on the remote's mic key |
| Streaming platforms grid (8 tiles) | Tested | `streaming-platforms`: tiles listed, a platform opens, Back returns |
| Netflix, Shahid, OSN+, Disney+, Prime Video, WATCH IT, Yango Play, Apple TV | Needs a real device or account | Pages open in a website view with a computer user agent. Playback needs an account and Widevine. Android TV web views offer Widevine, but services may refuse it there. Not verified. Fallback: the service's own TV app |
| Any link, Ready sites, Saved links | Reachable | `any-link-and-files` |
| Stardima | Not tested | Same screens; its suggestions use mousedown, which `tv.js` now sends on OK |
| Video file from the device | Reachable | `any-link-and-files`: the drop zone takes focus; Android's file picker on TV varies by device |

### Settings and the rest

| Feature | TV status | Evidence / note |
|---|---|---|
| Settings, all sections | Tested | `settings` walks the page; `arabic-rtl` uses the sections |
| Arabic and right-to-left | Tested | `arabic-rtl`: language changed with the remote, page is RTL, Left moves left |
| Prayer breaks | Not tested | |
| Profile, friends | Not tested | Needs an account |
| Diagnostics, About | Reachable | In Settings |
| Updates | Not ready for TV | The updater installs the phone APK, which cannot replace Sahra TV (different id). Needs a TV APK in releases first |
| Offline music | Not tested | |
| Home and back to the app (lifecycle) | Tested | `lifecycle`: no crash, focus kept, Back on the start screen leaves to the TV home |
| Network loss | Not tested | |
| Home screen widgets | Off on TV | TV launchers do not show app widgets |
| Android Auto | Off on TV | Car feature |
| QR scanner (sign in another TV) | Off on TV | Needs a camera |

---

## Part B. Full inventory from the code

> Part B was read from the code before Sahra TV was built. Its "Keys today" column and §0 describe the old TV mode of the phone app (the geometric focus mover in `mobile/android.js`), not Sahra TV. The risks in §6 are what Sahra TV's remote layer was built to fix: see Part A for where each feature stands now.

Repo state read: branch `main`, version 1.4.1 (commit 6bd62b6, "remove the Streaming section; back to 1.2.4").
That commit removed the addon/torrent "Streaming" library (library.js, addon-core.js…). The older **Streaming platforms** screen
(`#s-streaming`, the Netflix/Shahid/… tiles) is still in the code and is what this document calls "Streaming".

Read from the code: `renderer/index.html`, `renderer/*.js`, `mobile/android.js`, `mobile/android.css`,
`android/app/src/main/java/app/sahra/watchtogether/*.java`, `AndroidManifest.xml`, `server/server.js`, `supabase/*.sql`.
Nothing here was run on a TV or an emulator. Anything not traced end to end in code is marked **unverified**.

## 0. How the TV build works today (one APK for phone, tablet and TV)

- `MainActivity.isTv()` = UI mode TELEVISION, or FEATURE_LEANBACK, or no touchscreen. It appends ` SahraAndroid SahraTV` to the
  user agent; the main WebView gets focus on TV. Manifest: `LEANBACK_LAUNCHER`, `android:banner`, touchscreen and leanback `required=false`.
- `mobile/android.js` adds `html.android.tv` (else `html.android.touch`). `mobile/android.css` TV rules: `zoom:.75`, `cursor:none`,
  gold focus rings, hides the Share-screen card, hides volume slider and full-screen button in the video player, video fills the screen.
- **TV remote block** (`android.js`, `if (TV)`), one `keydown` listener on `window`, capture phase, runs before every other key handler:
  - Arrow keys: `preventDefault` + `stopImmediatePropagation`, then a geometric focus mover `move(dir)` over `candidates()`.
    Exceptions: left/right inside a text box that is being typed in, left/right on `input[type=range]`.
  - `candidates()` scope, in priority order: `.vp-pop:not(.hidden)` → `#roomDrawer` (open) → `.modal:not(.hidden), dialog[open], #detail:not(.hidden)` →
    otherwise the active `.screen` **plus only** `#updateCard`, `#nowPlaying`, `#roomPill`, `#profileBtn`.
    Focusable = `button:not([disabled]), a[href], input, select, textarea, [tabindex]:not(-1), label.tick, label.switch`.
  - Text inputs are made `readOnly` while focused by the mover (keyboard stays shut); **OK** (Enter) unlocks and opens the keyboard.
  - Enter on `label.tick`/`label.switch` clicks it. Other Enter presses are left to the browser (native `<button>` click).
  - Player screen with a `controls` object (VideoControls): media keys PlayPause(85)/Play(126)/Pause(127)/FF(90 → +30 s)/Rewind(89 → −30 s);
    with controls hidden: OK = play/pause, ←/→ = ∓10 s, ↑/↓ = show controls and focus the first `.vp-bottom .vp-btn`.
  - Any key on the player dispatches `mousemove` (keeps controls up). Every 400 ms a focused button inside hidden controls is blurred.
  - On each screen change the first `.card, .stream-tile, .channel-card, .poster, .cw-card, .tile` (else `.btn-primary`, else first) gets focus.
  - `.wrap-ov` (yearly recap) present → the TV block does nothing (the recap has its own keys).
- **Back** (`android.js` `App.backButton`), in order: leave a website's HTML full-screen (`SahraWeb.exitFullscreen`) → close `.vp-pop` →
  `Wrapped.close()` if `.wrap-ov` → on `menu`/`auth` with the room drawer closed: `SahraNative.minimize()` → else dispatch a synthetic
  `Escape` with `sahraBack=true` on `document`.
  Before that, a focused native website view (`SahraWeb.Site.dispatchKeyEvent`) eats KEYCODE_BACK while the site `canGoBack()`.
- **Escape handler** (`app.js bindShell`), in order: focused INPUT/TEXTAREA/SELECT → blur (phone/TV Back only; a real Escape is left to the box) →
  any `.yt-modal` present → `window.sahra.youtube.cancel()` and stop → `foundMenu` → close it → room drawer open → close it →
  web player + phone Back → site history back → video in "vfull" → `fullscreen(false)` → music player → minimise to mini player →
  else `App.back()` (not on menu/auth).
- **`App.back()`**: Music.back() / YouTube.back() / Stardima.back() (page stacks) → "Play video only" playback → back to its page →
  player (not music, not in a room) → `App.stop()` → IPTV `#detail` open → `closeDetail()` → `go(stack.pop() || 'menu')`.

Legend for the "Keys today" column: **D✓** reachable by the D-pad mover and OK works; **D~** reachable but something is off;
**D✗** not reachable by the mover; **K:** existing key handler. "Back" = what the remote/phone Back does from that element's context.

---

## 1. Screens and destinations

| Screen id | What it is | How you reach it | Sub-pages inside it |
|---|---|---|---|
| `#s-auth` | Sign in / create account | First run when signed out; Sign out | Google, QR code box (`#authQrBox`, opens by itself on TV), username sign-in / create tabs, forgot-password (2 steps), continue without account |
| `#s-menu` | Start screen | Default; `data-home` buttons; Back stack empty | Hero slides (`#homeFeature`), Watch-together bar, 7 cards (`data-pick`), Continue watching (`#sideRecent`), IPTV suggestions (`#homeSuggest`), friends strip, recap banner |
| `#s-iptv` | IPTV (Xtream / M3U) | Card `data-pick="iptv"`; hero picks; suggestions | Tabs Home / Trending / Live TV / Movies / Series (`#tvTabs`); category chips (+ Continue watching, My list); search results + "Where to watch"; `#detail` (film or series page: resume, play, my list, season select, episode search, episodes); trending-info page |
| `#s-streaming` | Streaming platforms grid | Card `data-pick="streaming"` | 8 tiles (no sub-pages); each opens `#s-player` in web mode |
| `#s-youtube` | YouTube | Card `data-pick="youtube"` | Tabs Home (chips All/Music/Gaming/News/Sports/Live) / Shorts / Subscriptions / Library; search (+suggestions, filter bar); channel (tabs); playlist; watch page lives in `#s-player` (`#ytWatch`) |
| `#s-music` | YouTube Music | Card `data-pick="music"`; mini player | Home / Explore / Library tabs; Library chips playlists, songs, albums, artists, history, stats, downloads; album / artist / playlist / podcast detail; search (kind chips all/songs/videos/albums/artists/playlists/podcasts); Now playing = `#s-player` music-mode |
| `#s-stardima` | Stardima rebuilt as Sahra screens | Any link > Ready sites > Stardima; a stardima.com link; history | Tabs Home / Continue / My list / Films / Series / Newly added / Cartoon songs / Downloads; search (+suggest); list with filters; title page (seasons, episodes); player add-ons (episodes, servers, next) |
| `#s-link` | Any link | Card `data-pick="link"` | Tabs Link / Ready sites; link box; Recent; Saved links with folders |
| `#s-file` | Play a video file | Card `data-pick="file"` | none (file picker) |
| `#s-screen` | Share screen | Card `data-pick="screen"` (card hidden on TV) | source grid (empty on TV: `screenSources()` returns `[]`) |
| `#s-together` | Room lobby (start / join) | **No entry point found in code** (only `onEnter('together')`); unverified | lobby card; `#tgLive` unused |
| `#s-player` | Player for every kind | `Player.load()` from anywhere; Now playing pill; mini players | kinds: `media` (IPTV/links/files, VideoControls), `web` (sites, YouTube watch page), `music` (Now playing), `stream` (room relay), `preview` (own screen share) |
| `#s-playlists` | IPTV playlists | Settings > Player & IPTV > "IPTV playlists"; IPTV empty state | list + add form (Xtream / M3U tabs) |
| `#s-settings` | Profile & settings | `#profileBtn`, `#playerSettings`, `#drawerSettings` | sections Account & friends / Look & language / Player & IPTV / Room & voice / Prayer times / About & updates |
| (dead) `mycima` | Referenced in `TITLES`, `back()`, `onEnter`, CSS | none: no `#s-mycima` section, no `mycima.js` loaded | dead code |
| overlay `#roomDrawer` | Watch-party panel | `#roomPill`, `#playerRoomBtn`, `#fsPartyBtn`, `#trOpen`, join | members, voice, host toggles, vote, chat |

---

## 2. Per-screen inventories

### 2.1 Shell (always on screen)

| Element | What it does | Back | Keys today | Depends on | Touch/mouse risk |
|---|---|---|---|---|---|
| `#btnBack` (header `.head`, simple screens) | `App.back()` | n/a | **D✗**: `.head` is outside `.screen`, not in TV scope | app.js | Back key is the only way back on TV |
| `#nowPlaying .np-open` | Opens `#s-player` | – | D✓ (in TV extra scope) | Player | – |
| `#nowPlaying .np-close` | Stops playback | – | D✓ | App.stop | – |
| `#voiceDock` `#vdPeople`/`#vdMute`/`#vdDeaf`/`#vdLeave` | Voice call people / mute / deafen / leave | – | **D✗** (not in TV extra scope); desktop hotkeys Ctrl+Shift+M/D only | voice.js, WebRTC, mic | mute unreachable on TV |
| `#roomPill` | Opens room drawer | – | D✓ | Room | – |
| `#profileBtn` | Settings | – | D✓ | – | – |
| `#toast` + `.toast-action` (Undo) | Messages, Undo after remove/clear | – | **D✗** (body, out of scope) | util.js | Undo unreachable on TV |
| `#inviteToast` "Not now" / "Join" | Friend's room invite | – | **D✗** | Account (Supabase realtime) | invite can't be accepted with remote |
| `.chat-toast` stack | Chat messages while drawer closed | – | display only | chattoasts.js | – |
| `#updateCard` buttons (Restart now / Download / ×) | APK update card | – | D✓ (in extra scope) | SahraNative.downloadUpdate/installUpdate, GitHub releases | install prompt is Android's own dialog |
| `#intro` | Opening animation; any key/click skips | – | K: any keydown | – | – |

### 2.2 `#s-auth` Sign in

| Element | What it does | Back | Keys today | Depends on | Touch/mouse risk |
|---|---|---|---|---|---|
| `#authGoogle` "Continue with Google" | Supabase OAuth via Capacitor Browser / openExternal, back via `app.sahra.watchtogether://auth` | minimises app | D✓ | Supabase auth, Browser plugin | TV: usually no browser; error text "Google sign-in needs a browser" |
| `#authQr` "Sign in with a QR code" | Shows `#authQrBox` (auto on TV when `Account.configured`) | minimises | D✓ (hidden on TV once QR shows) | qr-login.js, edge fn `tv-login`, `tv_logins` table | – |
| `#authQrBox` / `#authQrInner` | QR (`sahra://tv/CODE`) + typed code, polls every 2.5 s | minimises | display | Supabase `functions.invoke('tv-login')` | needs a signed-in phone |
| `#authQrBack` "Sign in with a username instead" | Back to the form | minimises | D✓ (focused on open) | – | – |
| `[data-auth=signin/signup]` tabs | Switch mode | – | D✓ | – | – |
| `#authUser`, `#authName`, `#authPass` | Inputs | blur, then minimise | D~ read-only until OK; OK opens keyboard | Supabase (`username_taken` RPC, profiles) | IME on TV |
| `#authSubmit` | Sign in / create | – | D✓ | Account.signIn/signUp | – |
| `#authForgot` → `#forgotForm` (`#forgotUser`, `#forgotCode`, `#forgotPass`, `#forgotSubmit`, `#forgotBack`) | Recovery email code → new password | – | D~ (inputs as above) | edge fn `password-reset`, `password_resets`, `recovery_emails` | – |
| `#authOffline` | Local-only use | – | D✓ | – | – |

### 2.3 `#s-menu` Start

| Element | What it does | Back | Keys today | Depends on | Touch/mouse risk |
|---|---|---|---|---|---|
| `#themeBtn` | Light/dark | minimises | D✓ | theme.js | – |
| `#homeFeature` slide: `.home-resume` | Resume last thing / Watch a pick (opens IPTV) | minimises | D✓ | HistoryCore, Ratings (TMDB via server `/tmdb/`), IPTV | – |
| `.home-dot` ×n, `.home-slide-arrow.prev/.next` | Pick slide | – | D✓ | – | auto-rotate pauses on `pointerenter` only (not on focus); swipe = touch |
| `.home-song` ×4 (music slide) | Play a song | – | D✓ | Music, YTM | `onpointerdown` pre-warm only |
| `#togetherToggle` (`label.tick`) | Watch together on/off (creates room on pick) | – | D✓ (Enter clicks label) | Room server WS | – |
| `#quickJoinCode` + Join | Join by code | – | D~ (keyboard) | Room server | – |
| `#trOpen` "Watch party" | Opens drawer | – | D✓ | – | – |
| `#wrapBanner` (+ `.wb-close` span role=button) | Opens recap; × hides | – | D✓; `.wb-close` has own Enter handler | wrapped.js, Activity (`activity_daily`) | – |
| `.card[data-pick]` ×7 | iptv, streaming, youtube, music, file, screen(hidden on TV), link | – | D✓ (first focus) | – | – |
| `#sideRecent` `.cw-filters` chips | Filter Continue watching | – | D✓ | HistoryCore | – |
| `.cw-card` | Resume item | – | D✓ | History (Supabase `watch_history`) | `.cw-play` hover/focus |
| `.cw-remove` (×) | Remove item (+Undo toast) | – | D~ opacity 0 until hover/focus-within; Undo **D✗** | Account | tiny target |
| `.cw-clear` / `.cw-yes` / Cancel | Clear all (confirm inline) | – | D✓ | – | Undo **D✗** |
| `#homeSuggest .sg-card` | IPTV suggestion → detail | – | D✓ | Ratings/TMDB, IPTV | – |
| `#friendsStrip .f` | Join / invite / settings / accept | – | D✓ | Account (friendships, presence) | – |

### 2.4 `#s-iptv` IPTV

| Element | What it does | Back | Keys today | Depends on | Touch/mouse risk |
|---|---|---|---|---|---|
| `.back[data-home]` | Start screen | Back → previous screen | D✓ | – | – |
| `#tvTabs` Home/Trending/Live/Movies/Series | Switch tab | – | D✓ | iptv.js (`player_api.php` via MediaProxy) | – |
| `#tvSearch` | Search (≥2 chars, 300 ms) | blur | D~ keyboard | IPTV, Ratings `where` | IME |
| `#accountSelect` | Active playlist (hidden <2) | – | D✓ native select dialog (unverified on TV) | `sahra.loadAccounts` (Preferences) | – |
| Home hero: Play/Episodes, More info | Play or open detail | – | D✓ | – | – |
| `.row-nav` See all / ‹ › | Row "see all", scroll strip | – | D✓ (arrows are mouse helpers) | – | – |
| `.channel-card` (live) / `.poster-card` (VOD) / history `.channel-card` | Play channel / open detail / resume | – | D✓ (first focus misses `.poster-card`: not in the first-focus list) | IPTV, hls.js/mpegts.js | `.poster-play` hover |
| Trending: movies/series seg, عربي/English seg, tiles | TMDB trending; in-playlist → detail, else info page | – | D✓ | Server `/tmdb/` proxy (or user TMDB key) | – |
| Category bar: `.chip-mine` Continue / My list, `.chip` categories, ‹ › nudges | Filter grid | – | D✓ (long horizontal chip row, unverified scroll) | IPTV, UserDocs (`user_docs`) | – |
| Search: results rows; `.where-art`, `.where-name`, `.where` chips (IPTV / platform) | Global "where to watch" | – | D✓ | TMDB, PLATFORMS | platform chip opens site |
| `#detail` `.back-glass` | Close detail | Back → closeDetail | D✓ (detail is a TV scope) | – | – |
| Detail resume / play / from start / "Play ep 1" | Play | – | D✓ | IPTV, History | – |
| Detail "Watch together" | Create room then play | – | D✓ | Room | – |
| `.mylist-btn` | Add/remove My list | – | D✓ | UserDocs (Supabase) | – |
| Letterboxd "Rate" | Opens letterboxd.com externally | – | D✓ | `sahra.openExternal` | TV: no browser (unverified) |
| Episode panel: season `<select>`, "Search episodes" input, `.episode` buttons | Choose and play | – | D✓ / D~ (input) | IPTV `get_series_info` | – |
| Trending info page (not in playlist): Back, Rate | Info only | Back → closeDetail | D✓ | TMDB | – |

### 2.5 `#s-streaming` Streaming platforms

| Element | What it does | Back | Keys today | Depends on | Touch/mouse risk |
|---|---|---|---|---|---|
| `.back[data-home]` | Start | prev screen | D✓ | – | – |
| `.stream-tile[data-platform]` ×8 | `openLink(url)` → `#s-player` web mode (native SahraWeb view) | – | D✓ (first focus) | SahraWeb, Widevine, favicon from google.com/s2 | `.st-open` hover label |
| `.st-forget` (×) under a tile | Forget the remembered sign-in mark | – | D✓ | `sahra.streamLogins` (cookie names via SahraWeb.cookieNames) | – |

### 2.6 `#s-youtube` YouTube

| Element | What it does | Back | Keys today | Depends on | Touch/mouse risk |
|---|---|---|---|---|---|
| `.back[data-home]` | YouTube.back() first, then Start | page stack | D✓ | – | – |
| `#ytSearch` + `#ytSuggest` buttons | Search, suggestions (own ↑/↓ handler) | blur | D~: suggestion buttons reachable by mover; their own ↑/↓ handler is pre-empted by the TV block; input blur hides list | `sahra.ytSuggest`, `ytWeb('search')` | IME |
| `#ytWebsite` | Opens youtube.com in the web player (sign in there) | – | D✓ | SahraWeb | site is a desktop page on TV |
| `#ytAccount` | Sign in (device code) / account menu `#ytAccountMenu` (Switch, Sign out) | – | D✓ (menu is inside `.tv-nav`) | Google device-code OAuth (`android.js youtube`), Preferences | menu closes only on outside click; Back leaves screen (unverified) |
| `.yt-tab` Home/Shorts/Subs/Library | Root pages | – | D✓ | – | – |
| `.ytw-chip` home chips | Topic feeds | – | D✓ | `ytWeb('browse')` | – |
| `.yt-card` (`[data-vid]`), shelves "see all", Continue row | Play video / open | – | D✓ (first focus list lacks `.yt-card`) | YTParse, `ytWeb` (+SahraWeb.ytAuth cookies) | `.poster-play` hover |
| Sign-in notes (`signInNote`, `webSignInNote`) buttons | Sign in / sign in on youtube.com | – | D✓ | – | – |
| Infinite scroll grid | More videos on scroll | – | D~ mover scrolls screen 300 px when nothing below (unverified trigger) | – | – |
| Search `filterBar` chips, `.yt-res` rows, `.yt-res-more` | Filters, play, row menu | – | D✓ / D~ (`.yt-res-more` opacity 0 until hover/focus) | – | – |
| Channel page head (subscribe, tabs), playlist page (play all…) | Browse | – | D✓ (unverified detail) | YouTube Data API (edit scope) | – |
| Library: liked, playlists, history, New playlist → `promptName` `.yt-modal` | Your things; name box | **Back on the name box only calls `youtube.cancel()`; box stays** | D✗ inside modal (out of scope) | YouTube Data API | – |
| Shorts: `.yt-short-stage` (embed web view), side `.up/.like/.comments/.share/.down` | Vertical shorts | – | side buttons D✓; K: ↑/↓/PageUp/PageDown handler is **pre-empted by the TV block** | SahraWeb embed, Data API like | swipe/wheel; share = clipboard |

### 2.7 YouTube watch page (`#ytWatch` inside `#s-player`, web mode with `source.yt`)

| Element | What it does | Back | Keys today | Depends on | Touch/mouse risk |
|---|---|---|---|---|---|
| Embed player (native web view) | YouTube's own player | Back → site history then `App.stop()` | **On TV, `place()` gives the native view focus in `#s-player.web-mode`** → D-pad goes into the embed, not Sahra's page (unverified on device) | SahraWeb, webview-inject.js | – |
| `.ytw-ctl` chips Theater / Full / Speed / Quality / Captions (`.ytw-menu`) | Player options via the page script | menu not closed by Back | D✗ while web view holds focus; menu out of scoping | `wt-*` messages to embed | – |
| Owner row: `.ytw-ch`, `.ytw-subscribe`, `.ytw-like`, `.ytw-dislike`, Save (`saveMenu`), Share | Account actions | – | as above | Data API (canEdit) | Share = clipboard |
| Description, linkified timestamps → seek | – | – | as above | – | – |
| `.ytw-c-card` → `.ytw-drawer` comments | Comments drawer | unverified | as above | `ytWeb('next')` | `dragToClose` pointer |
| `.ytw-rel` related rows, "Show more", autoplay countdown | Up next | – | as above | – | – |
| `#ytMiniBar` (`.ytw-mini-txt`, play, expand, ×) | Mini player after leaving the page | – | **D✗**: lives in `#s-player`, which is not the active screen then | – | – |

### 2.8 `#s-music` Music and the music player

| Element | What it does | Back | Keys today | Depends on | Touch/mouse risk |
|---|---|---|---|---|---|
| `#musicBack` | Music.back() or Start | page stack | D✓ | – | – |
| `#musicSearch` | Search; a Spotify/Anghami/Deezer/YT link offers import | blur, then page back | D~ keyboard | `sahra.ytm` (CapacitorHttp) | IME |
| `.ms-mic` | Android "Speak now" voice search/commands | – | D✓ | SahraNative.listen (RecognizerIntent) | TV mic = remote voice key (unverified) |
| `.ms-opt` suggestions (`div` with onclick) | Pick suggestion | – | **D✗** (divs not focusable; input ↑/↓ handler pre-empted) | YTM `get_search_suggestions` | – |
| `#musicAccount` | YouTube sign-in / account menu | – | D✓ | as YouTube | – |
| `.music-tab` Home/Explore/Library | Views | – | D✓ | – | – |
| Home shelves `.music-card`, quick picks, listen again, mixes | Play / open | – | D✓ | YTM `browse`, music-lib.js | `.poster-play` hover; `onpointerdown` pre-warm |
| Explore mood grid | Mood playlists | – | D✓ | YTM | – |
| Library chips playlists/songs/albums/artists/history/stats/downloads; "Import playlist" `.pli-open`; liked tile | Library | – | D✓ | music-lib (Supabase `music_library`), Offline, YouTube | – |
| Detail (album/artist/playlist/podcast): play all, shuffle, save, `.dl-btn` download | – | page back | D✓ | YTM, Offline (SahraOffline) | – |
| `.song-row` / `.song-li` (play), `.song-more` (⋯) → Sheet | Play; song menu | – | D✓ row; `.song-more` opacity 0 until hover/focus (D~) | – | long-press = `contextmenu` |
| `.drag-handle` rows (Sahra playlists, queue) | Reorder | – | **D✗ no keyboard alternative** | makeSortable (pointer) | drag only |
| Search kind chips | Filter results | – | D✓ | YTM | – |
| `.mini-player` (art/text, like, prev, play, next, ×) | Mini player on any screen | – | **D✗**: appended to `#app`, outside the active screen and TV scope (role=button + Enter handler exists) | Player | swipe up to open |
| Playlist import Sheet (`.pli-input`, `.pli-paste`, go, Cancel / Continue in background, name, fix rows, `.pli-alt`, search more) + `#pliChip` | Import job | Sheet closes on Back | **D✗** inside Sheet (body overlay, out of scope) | `sahra.playlistGet`, hidden web views, ImportService | Paste = `SahraNative.clipboardText` |
| Offline settings Sheet, downloads list buttons (play all, shuffle, settings, use data, pause, retry) | Offline music | – | list D✓; Sheet D✗ | SahraOffline/OfflineStore | – |

**Now playing (`#s-player.music-mode`, `MusicAdapter`)**

| Element | What it does | Back | Keys today | Depends on | Touch/mouse risk |
|---|---|---|---|---|---|
| `#playerBack` (chevron-down) | Minimise to mini player | Back → minimise | D✓ | – | – |
| `.np-seek` (range) | Seek | – | D✓; ←/→ pass through (range) | engine | – |
| `.np-mode` shuffle / repeat, `.np-skip` prev/next, `.np-play` | Transport | – | D✓; K: player.js music keys (Space, ←/→, Shift+←/→, ↑/↓, L,S,R,M,Q) are **pre-empted for arrows** by TV block; TV media keys not wired here (`controls` is undefined for music) — rely on MediaSession (unverified) | NativeAudioEngine (SahraPlayer/Media3) or WebviewEngine (YouTube embed) | swipe cover = touch |
| `.np-act` like / dislike / add to playlist / sleep (Sheet) / ⋯ (Sheet), `.np-soundbtn` (Sheet), `.np-volbtn` + `.np-vol` | Song actions | Sheet: Back closes | D✓ buttons; Sheets D✗ | MusicUI, Sheet | – |
| `.np-tabs` Lyrics / Up next / Queue / Comments, `.np-fold` | Right panel | – | D✓ | lyrics (media-core via CapacitorHttp), YT comments | – |
| Lyrics full mode, lyric offset | Synced lyrics | Escape leaves full lyrics (own capture handler) | D✓ (unverified) | LyricsTranslate | – |
| Queue rows (play, remove, drag) | Queue | – | D✓ / drag D✗ | – | drag |

### 2.9 `#s-stardima` Stardima

| Element | What it does | Back | Keys today | Depends on | Touch/mouse risk |
|---|---|---|---|---|---|
| `#sdBack` | Stardima.back() or leave | page stack | D✓ | – | – |
| `#sdTabs` (8 tabs; Downloads removed if no saving and no Offline) | Views | – | D✓ | `sahra.stardimaGet` (CapacitorHttp, host allow-list) | – |
| `#sdSearch` + `.sd-sug` suggestion buttons | Search | blur | **D~: suggestions fire on `onmousedown` only → OK (click) does nothing** | stardima-core | – |
| Hero slides, `.row` rows, `.sd-card` (+ `.sd-card-x` remove on Continue) | Open title | – | D✓ / `.sd-card-x` opacity until hover/focus-within | – | – |
| Grid + `filterBar` selects/chips | Filter | – | D✓ (unverified) | – | – |
| Title page: play/continue, My list, seasons, `.episode` cards, save buttons | Play | page back | D✓; save buttons hidden on Android (`stardimaDownloads` desktop only) | hyperwatching / server hosts | – |
| Cartoon songs list | Plays in music player with karaoke lyrics | – | D✓ | Music | – |
| Downloads view (Offline songs only on Android) | – | – | D✓ | Offline | – |
| Player add-ons (`c.addButton`): Episodes `sd-eps-panel`, Servers `sd-srv-panel`, Next episode | In VideoControls row | **Back does not close panels → exits vfull or stops video** | D✓ buttons; panel inside player (no scoping) | Stardima servers | – |

### 2.10 `#s-link` Any link

| Element | What it does | Back | Keys today | Depends on | Touch/mouse risk |
|---|---|---|---|---|---|
| `#linkTabs` Link / Ready sites | Tabs | prev screen | D✓ | – | – |
| `#readyGrid .ready-tile` (Stardima only) | `openLink` → Stardima screens | – | D✓ (first focus on first visit) | READY_SITES | – |
| `#linkInput` | Address | blur | D~ keyboard | – | typing URLs with remote |
| `#linkPaste` | Read clipboard and open | – | D✓ | `navigator.clipboard.readText` | TV has no clipboard source |
| `#linkSave` → `.sl-menu` folder picker (body) | Save to folder | Back: go() closes it (and leaves screen) | picker **D✗** (body overlay) | SavedLinks (`saved_links`) | – |
| Open (submit) | Media URL → MediaAdapter; page → web player | – | D✓ | MEDIA_EXT | – |
| Recent: `.recent-link`, `.rl-second` (save), `.rl-remove`, clear | – | – | D~ (opacity until focus-within) | localStorage | Undo D✗ |
| Saved: New folder, `.sl-folder-head`, `.sl-more` → folder menu (rename/delete), `.sl-add-here` + input, link rows (open/move/remove) | Folders | – | D✓/D~; menus D✗ | SavedLinks + Supabase | – |

### 2.11 `#s-file`, `#s-screen`, `#s-together`

| Element | What it does | Back | Keys today | Depends on | Touch/mouse risk |
|---|---|---|---|---|---|
| `#dropZone` (`label for=fileInput`) | Opens file picker; drag-drop on desktop | prev | **D✗: `label.drop` is not in FOCUSABLE; nothing focusable on this screen** | `<input type=file>` (system picker) | TV may have no document picker (unverified) |
| `#screenGrid` buttons | Pick screen source | prev | n/a on TV (card hidden, list empty) | SahraScreen, ScreenCaptureService | screen capture |
| `#btnCreate`, `#joinCode`, `#btnJoin` | Start / join room | prev | D✓ / D~ | Room server | no entry point (unverified) |

### 2.12 `#s-player` (shared player chrome) and `VideoControls`

| Element | What it does | Back | Keys today | Depends on | Touch/mouse risk |
|---|---|---|---|---|---|
| `#playerBack` | Stop (music: minimise) | see §0 | D✓ when controls shown | – | – |
| `#playerTitle` | Title | – | – | – | – |
| `#webBack` / `#webFwd` | Site history | – | D✓ but native view usually has focus in web mode on TV | WebAdapter | – |
| `#webUrl` | Address box (Enter loads) | blur | D~; hidden on phones only | – | IME |
| `#playFound` + `.found-menu` items | "Play video only" from sniffed streams | Back closes menu | D✓ (menu inside player) | SahraWeb media-found, found-media.js | – |
| `#suggestPage` | Suggest page to room vote | – | D✓ | Vote | – |
| `#cleanBtn` | Clean view | – | never shows on Android (`cleanReady` false under Capacitor) | – | – |
| `#syncBadge`, `#btnResync` | Room sync state, resync | – | D✓ | Room | – |
| `#playerRoomBtn`, `#fsPartyBtn` | Room drawer | – | D✓ | – | – |
| `#playerSettings` | Settings (video keeps playing) | Back returns to player | D✓ | – | – |
| `#webTabs` `.wtc-name` / `.wtc-x` | Extra site tabs | – | D✓ | sahra.onOpenTab | – |
| `.vp-bigplay`, `.vp-bottom` row (see §5) | Video controls | – | see §5 | vplayer.js | – |
| `.vp-menu` (settings/subtitles popover) | Menus | **Back does not close it**: android.js looks for `.vp-pop`, which no code creates → Back exits vfull / stops the video | D~ items reachable, not scoped | – | – |
| EpisodesUI: Episodes `vp-eps` panel (season select, `.vp-ep`), Next episode, end-card Play now / Cancel | Series in player | Back not handled for the panel | D✓ (unverified when controls hide) | IPTV series info | – |
| `.overlay-msg` | "Not responding" note | – | – | – | – |
| `#prayerCard` Resume | Prayer break | Back → leaves/stops player | D✓ (in player) | prayer.js (adhan), room `prayer` feature | – |
| `#reactionsLayer` | Floating emoji | – | – | Room chat | – |

### 2.13 `#s-playlists`

| Element | What it does | Back | Keys today | Depends on | Touch/mouse risk |
|---|---|---|---|---|---|
| `.account-row` Use / × (native `confirm()`) | Activate / remove playlist | prev | D✓; confirm = Android AlertDialog (unverified D-pad) | Preferences (`accounts`) | – |
| Tabs Xtream / M3U | Form mode | – | D✓ | – | – |
| `name`, `server`, `username`, `password`, `m3u` inputs | Login | blur | D~ keyboard | IPTV.login | long URLs by remote |
| Add playlist | Checks login, saves | – | D✓ | iptv.js | – |

### 2.14 `#s-settings`

| Element | What it does | Back | Keys today | Depends on | Touch/mouse risk |
|---|---|---|---|---|---|
| `#btnSignOut`, `#btnDeleteAcc` (confirm) | Sign out / delete | prev | D✓ | Supabase `delete_my_account` | – |
| `#setNav .set-tab` ×6 | Sections | – | D✓ | – | – |
| `#accPassBtn` → `#accPassForm` (3 password inputs, Cancel, Change) | Change password | – | D~ | Supabase auth | – |
| `#accRecBtn` → `#accRecForm` (email, Remove, Cancel, Save) | Recovery email | – | D~ | `recovery_emails` | – |
| `#accQrBtn` | Scanner to sign in a TV (phone feature) | QR modal: Back does not close it | D✓ but pointless on TV (camera) | getUserMedia camera, jsQR, `tv-login` | camera |
| `#accSignOutAll` (confirm) | Sign out everywhere | – | D✓ | Supabase | – |
| `#wrapOpen`, `#setWrapRecord` (switch), `#wrapForget` (confirm) | Recap | – | D✓ | Activity | – |
| `#setYtHistory` (switch) | Push plays to YouTube history | – | D✓ | `sahra.ytPlayed` (SahraWeb.ytAuth) | – |
| `#addFriendInput` + add, `#friendsList` (accept/join/invite/remove) | Friends | – | D✓ / D~; `.friend-remove` hover-dim | `friendships` | – |
| `#setTheme`, `#setLang` selects, `#setColor` swatches | Look | – | D✓ (swatches: unverified focusable) | – | – |
| `#setLiveFmt`, `#setRatings`, `#setRatingsCard`, `#setTmdbKey`, `#setOmdbKey` | Player & IPTV | – | D✓ / D~ | Ratings | API keys typed by remote |
| `#dlDirField` | Video download folder | – | desktop only (hidden) | – | – |
| `data-go="playlists"` | IPTV playlists | – | D✓ | – | – |
| `#setMicIn`, `#micTest`, `#micAllow`, `#setSpkOut` | Voice devices | – | D✓ (speaker row hidden on touch only, shows on TV) | getUserMedia, setSinkId | TV usually no mic |
| `#setVoiceMode` VAD / PTT, `#setPttKey` (captures a key) | Voice mode | – | D✓ / PTT key needs keyboard | voice.js | PTT not usable with remote |
| `#setChatSound`, `#setRoomSearch`, `#setDuck`, `#setDuckLevel`, `#setDuckSelf` | Room options | – | D✓ | – | – |
| `details.advanced > summary` → `#setServer`, `#setTurn` | Room server, TURN | – | **D✗: `<summary>` is not in FOCUSABLE** | – | – |
| `#setPrayer`, `#setPrayerCity` + `#prayerCityList .city-opt`, `#setPrayerMethod` | Prayer | – | **city list D✗** (divs; input ↑/↓ pre-empted) | prayer.js data | – |
| `#updCheck`, `#updInstall`, `#updWhatsNew` | Updates | – | D✓ | GitHub releases API, SahraNative | – |
| `#saveSettings` | Save | – | D✓ | – | – |

### 2.15 `#roomDrawer` (watch party)

| Element | What it does | Back | Keys today | Depends on | Touch/mouse risk |
|---|---|---|---|---|---|
| `#drawerSettings`, `#closeDrawer` | Settings / hide | Back closes drawer | D✓ (drawer is a TV scope) | – | head drag (PartyDrag, pointer) |
| `#copyCode`, `#copyLink` | Copy code / invite link | – | D✓ | clipboard | copy meaningless on TV; code is shown |
| `#drawerMembers` `.m-more` → host actions (make host, kick: `confirm()`, grant) | Member admin | – | D✓ | server `kick`/`promote`/`grant` | – |
| `#voiceJoin` | Join voice | – | D✓ | voice.js WebRTC, TURN | mic |
| `#guestCtl`, `#prayerOn`, `#lockRoom` (switches) | Host options | – | D✓ | server | – |
| `#roomPw`, `#roomPwSave` | Room password | – | D~ (TV mover toggles `readOnly` → a guest's read-only box becomes editable after focus-out; unverified side effect) | server `password` | – |
| `#voteStart`, `#voteList` items, `#voteTie`, `#voteSuggestBtn`, `#voteCancel`, `#voteClose`, `#voteQ`, `#voteAsk`, `#voteNetflix`, `#voteResults` | Vote | – | D✓ / D~ | vote.js, server `vote`, room IPTV search | – |
| `#chatLog` (voice-note play buttons) | Chat | – | D✓ (unverified) | NotePlayer | – |
| `#reactions` 6 emoji | Send reaction | – | D✓ | – | – |
| `#chatInput`, `#noteBtn`, send | Chat / record voice note | – | D~ / D✓ | MediaRecorder, mic | mic |
| `#recBar` `#recCancel`, `#recSend` | Voice note | – | D✓ | – | – |
| `#btnLeave` | Leave room | – | D✓ | – | – |

### 2.16 Dialogs, menus and popups

| Element | What it does | Back | Keys today | Depends on | Touch/mouse risk |
|---|---|---|---|---|---|
| `.vp-menu` (VideoControls cc/settings → speed/quality/audio, `.vp-backbtn`) | Player menus | **not closed** (wrong selector `.vp-pop`) | D~ not scoped | hls.js levels/tracks | – |
| `.msheet-back` Sheet (song menu, add to playlist + new name `Sheet.prompt`, sleep timer, sound menu, playlist import, offline settings) | Action sheets | Escape (capture, stopImmediate) closes | first item focused; **arrows escape behind it (D✗)** | music-ui.js | drag-down to close |
| `.yt-modal` YouTube code panel (code, Open google.com/device hidden on TV, Cancel) | Device sign-in | Back → `youtube.cancel()` → closes | Cancel focused; arrows D✗ | Google OAuth device flow | – |
| `.yt-modal.room-pw-modal` (input, Cancel, Join) | Room password ask | **Back only calls `youtube.cancel()`; box stays** | D✗ | Room | – |
| `.yt-modal.qr-modal` (camera, code input, Next, confirm, Cancel) | Scan a TV's QR (phone) | **Back not closing it** (its own Escape listener is on the box; synthetic Escape goes to `document`) | D✗ | camera, jsQR | camera |
| `.yt-modal` promptName (YouTube new playlist) | Name box | same as room-pw | D✗ | Data API | – |
| `#whatsNew` (`.wn-view-btn` one/all, slides, dots, Previous/Next, Got it) | What's new after update | Escape closes (app.js Escape also runs on same target; harmless on menu) | primary focused; its ←/→ handler **pre-empted**; arrows D✗ | whatsnew.js | swipe |
| `.found-menu` | Found videos list | Back closes | D✓ | – | – |
| `.sl-menu` (folder picker / folder menu, new-folder input) | Saved links | Back → `go()` closes it and leaves | D✗ (body) | SavedLinks | outside-click close |
| `.ytw-menu` (speed/quality/captions/save) | YouTube page menus | not handled | see §2.7 | – | outside-click close |
| `#ytAccountMenu` `.yt-menu` | YT account | not handled | D✓ (in `.tv-nav`) | – | outside-click close |
| `.wrap-ov` yearly recap (pause, close, `.wrap-tap` near/far, actions share/again/close, `.wrap-years` chips) | Story pages | `Wrapped.close()` (android.js) | K: own handler (←/→, PageUp/Down, Escape/GoBack); TV block steps aside | Activity, TMDB, `SahraNative.shareImage` | tap zones |
| `#prayerCard` | Prayer break overlay in player | see §2.12 | D✓ | – | – |
| `#updateCard` | Update card | – | D✓ | – | – |
| `#authQrBox` | TV QR sign-in | minimises app | D✓ (`#authQrBack`) | `tv-login` | – |
| `window.confirm()` (playlist remove, friend remove, sign out all, delete account, kick, make host, recap forget) | Native dialogs | Android dialog | unverified D-pad (Android AlertDialog normally works) | Capacitor WebChromeClient | – |

---

## 3. Native Android dependencies

| Java class | Kind | Used by (features) | TV sense |
|---|---|---|---|
| `MainActivity` | Activity | TV detection, UA flag, immersive mode, widget intents | Core; keep |
| `SahraNative` (plugin) | Capacitor plugin | info(tv), clipboardText (Paste, import), importProgress, diag/diagText, shareImage (recap), keepAwake (player), player (→ SahraPlayer), carLibrary/carSearchResult/carTake, musicShow/musicHide (MusicService), widgetContinue/widgetTake, openOverlaySettings, listen (voice search), openNotifySettings, minimize (Back on start), openExternal, openApp (Netflix app on phones), appMedia* (Netflix app sync on phones; **not called from current JS**), toFront, mediaPrepare (Referer for streams), downloadUpdate/installUpdate | Most yes. TV no: carX, widgetX, overlay settings, openApp (TV excluded), appMedia*. Maybe: openExternal (no browser on many TVs), shareImage (TV share sheet often missing), listen (needs speech service) |
| `SahraWeb` (plugin) + `SahraWeb.Site` | Native WebViews over the page | streaming platforms, Any link, YouTube watch page and Shorts (embed), Music WebviewEngine (YT embed), playlist import hidden pages, YouTube cookie auth (`ytAuth`), sign-in marks (`cookieNames`), media sniffing ("Play video only"), ad/adult blocking, ready-site rules, Widevine grant, HTML fullscreen | Yes, but focus handling on TV is the big question (native view takes D-pad focus in web mode) |
| `SahraWebViewClient` + `MediaProxy` + `ResumingStream` | Main WebView client | CORS-free IPTV/API fetches, offline song serving at `/_offline/`, resuming streams | Yes |
| `SahraMainWebView` | WebView subclass | keeps page timers alive while music plays in background | Yes (background music on TV is rarer) |
| `SahraPlayer` (Media3 ExoPlayer, via `SahraNative.player`) | Native audio player | audio-only music, gapless next song, audio focus | Yes |
| `MusicService` + `SahraSession` | Foreground service + MediaSession | music notification, lock screen, headset/remote media buttons, car | Session useful on TV for remote media keys (unverified); notification less so |
| `SahraCarService` + `SahraArtProvider` + `SahraWake` | Android Auto | car library, search, covers, wake-from-car | No |
| `SahraWidgets` + `ContinueWidget` + `MusicWidget` | App widgets | Continue watching, Now playing widgets | No (TV launchers don't host widgets); TV equivalent = Watch Next / channels (not implemented) |
| `SahraScreen` + `ScreenCaptureService` | MediaProjection | Share screen from phone | No (card hidden; `getDisplayMedia` not patched on TV) |
| `SahraMediaListener` (NotificationListener) + `AppSyncService` | Services | Netflix app sync on phones | No |
| `ImportService` | Foreground service | playlist import progress | Optional |
| `SahraOffline` + `OfflineStore` | Plugin + store | offline songs | Yes (storage small on many TVs) |
| `Diag` | Log | diagnostics | Yes |
| Capacitor plugins used from JS: `Preferences`, `CapacitorHttp`, `Browser`, `App` (appUrlOpen, backButton, resume, getLaunchUrl), `ScreenOrientation` | – | storage, native HTTP, OAuth browser, deep links, Back | Browser: often absent on TV |
| Manifest permissions | – | INTERNET, network state, REQUEST_INSTALL_PACKAGES, FOREGROUND_SERVICE (+ media projection, playback, data sync), WAKE_LOCK, RECORD_AUDIO, CAMERA (+ features not required), MODIFY_AUDIO_SETTINGS, POST_NOTIFICATIONS, SYSTEM_ALERT_WINDOW | TV store review: SYSTEM_ALERT_WINDOW, CAMERA, REQUEST_INSTALL_PACKAGES (self-update outside Play) worth reconsidering for a TV-only build |

---

## 4. Streaming platforms

Tiles (from `PLATFORMS` in `renderer/app.js`):

| id | Name | URL opened | Arabic badge |
|---|---|---|---|
| netflix | Netflix | https://www.netflix.com/browse | – |
| shahid | Shahid | https://shahid.mbc.net | ✓ |
| osn | OSN+ | https://www.osnplus.com | ✓ |
| disney | Disney+ | https://www.disneyplus.com | – |
| prime | Prime Video | https://www.primevideo.com | – |
| watchit | WATCH IT | https://www.watchit.com | ✓ |
| yango | Yango Play | https://play.yango.com | ✓ |
| apple | Apple TV | https://tv.apple.com | – |

How they open on Android:
- Tile → `App.openPlatform` → `openLink` → `window.sahra.platformApp(id)`: only on **phones** and only Netflix → opens `com.netflix.mediaclient`.
  On TV (`TV` true) and tablets it returns null, so every platform opens in `Player.load('web')` → `WebAdapter` → `<webview>` stand-in →
  native `SahraWeb.Site` WebView laid over `#stage`.
- User agent: "; wv" and "Version/x" removed; on large screens (sw ≥ 600dp, which includes TVs) and for STREAM hosts the UA is replaced with
  **desktop Linux Chrome** (`Mozilla/5.0 (X11; Linux x86_64) … Chrome/<same> Safari/537.36`). So TVs get the desktop sites.
- DRM: `WebChromeClient.onPermissionRequest` grants **only** `RESOURCE_PROTECTED_MEDIA_ID` and only for https origins (Widevine in Android WebView;
  security level depends on device, typically L1/L3 via MediaDrm — unverified per platform). Everything else (camera, mic) is denied.
- Code comment in `android.js platformApp`: Netflix's licence server rejects Android's protection when the page presents as a computer. That
  reasoning sends phones to the app; nothing does the same on TV, so **Netflix on TV likely fails in the web view** (unverified).
- No sniffing on DRM hosts (`NO_SNIFF` list), so "Play video only" never offers them. Clean view (Sahra controls over the site's video) is
  **disabled under Capacitor** (`cleanReady` returns false), so the site's own player UI is what the user drives.
- Sign-in marks: cookie names (`LOGIN_COOKIES`) and `stream:email`/`stream:signedin` messages from `webview-inject.js` → `#streamGrid .st-acct`.
- Pop-ups: Google/Apple/Facebook/Microsoft sign-in windows load in the same view; user-opened links become Sahra tabs; ads dropped.
- HTML5 fullscreen from the site → custom view added to the decor view; Back leaves it first.
- On TV the native site view gets focus in web mode, so the remote drives the desktop site; no virtual cursor exists (unverified usability).

## 5. Player capabilities (`renderer/vplayer.js` VideoControls, `renderer/player.js` adapters)

| Capability | Element / API | Notes | Keys that work today on TV |
|---|---|---|---|
| Play / pause | `.vp-bigplay`, `.vp-bottom .vp-btn[data-icon=play/pause]` (`playBtn`), click on picture, `toggle()` | flash icon `.vp-flash` | OK (controls hidden), MediaPlayPause/Play/Pause, OK on focused button |
| Skip ±10 s | `backBtn` (`back10`), `fwdBtn` (`fwd10`), `skip()` | no-op on live / `canSeek=false` | ←/→ with controls hidden (only if duration finite); FF/RW = ±30 s |
| Seek bar | `.vp-bar[role=slider][tabindex=0]` with `.vp-buf`, `.vp-fill`, `.vp-knob`, `.vp-tip` (hover time) | pointer scrub; own ←/→ = ±5 s | **bar's own ←/→ never fire on TV** (window capture handler moves focus instead) |
| Volume / mute | `volBtn`, `.vp-vol` range (hover-expand) | prefs remembered | slider and full button hidden on TV; remote volume = system |
| Time | `.vp-time` | hidden for live | – |
| Live | `.vp-live` badge (`goLive()`), `.behind` when >8 s behind, `is-live` class | hls.js `lowLatencyMode`, mpegts.js for `.ts` (`setLiveFmt`) | reachable by D-pad when controls up |
| Subtitles | `ccBtn` → `.vp-menu` kind `cc`; `toggleSubs()` | hls subtitleTracks / textTracks / site tracks | via menu; desktop key `c` |
| Settings menu | `gearBtn` → speed (0.5–2×, not live), quality (hls levels, Auto), audio (hls audioTracks / audioTracks) | `.vp-item`, `.vp-backbtn` | items reachable; Back doesn't close (see §2.16) |
| PiP | `pipBtn` | hidden when not enabled | likely hidden on TV (unverified) |
| "Fullscreen" | `fullBtn`, `fullscreen()` toggles `#s-player.vfull` (app window is always fullscreen); `opts.full` for IPTV | Back first leaves vfull | hidden on TV; **IPTV opens with vfull=true so the first Back only toggles vfull, the second stops** (unverified visual) |
| Desktop keys | `key()`: Space/K, ←/J, →/L, ↑/↓ volume, M, F, C | ignored in inputs and `.drawer` | arrows pre-empted on TV |
| Buffering / errors | `.vp-spinner`/`buffering` class; MediaAdapter: hls fatal → startLoad / recoverMediaError / `onDead`; `video.error` → `reload('error')` (films) or toast; `watchStalls` (up to 4 reloads); 15 s `.overlay-msg` "not responding" | – | – |
| Sound beside picture | `pairSound()` for "Play video only" split audio | found-media.js | – |
| Room sync | `MediaAdapter.state()`, `setSyncRate()` (catch-up rate nudge, `syncRate`), `onLocal` play/pause/seek → Room; `#syncBadge`, `#btnResync`; guests follow host; `guestControl` | sync-core.js, server WS | – |
| Relay | `captureStream()` for host streaming IPTV/file to guests (`StreamAdapter`) | WebRTC | – |
| Voice ducking | `duckable()` / `DuckRamp`, Settings duck level | voice.js | – |
| Prayer mute | `Player.prayerMute` | prayer-ui.js | – |
| Episodes | EpisodesUI: Episodes button (`list`), Next episode (`next`), end card (40 s before end, 8 s countdown) | IPTV series | buttons reachable |
| Stardima extras | Servers (`server`), Episodes, Next; failover to next server same minute | stardima.js | – |
| Web player | `WebAdapter`: site history (`webBack/webFwd`), tabs, `#webUrl`, found media, room navigation sync (`onWebNavigate`), site episode list `vp-eps` | SahraWeb | native view focus on TV |
| YouTube | embed in web view + `#ytWatch` (speed/quality/captions via page messages), mini bar | yt-watch.js | see §2.7 |
| Music | `MusicAdapter` (see §2.8) with `NativeAudioEngine` (Media3) or `WebviewEngine` (YT embed), lyrics, queue, EQ/crossfade (desktop engine only), sleep timer | – | media keys via MediaSession only (unverified) |

---

## 6. The 15 most important TV risks found

1. **Wrong menu selector**: `android.js` scopes focus and closes menus by `.vp-pop`, but no code creates `.vp-pop`; the player menu is `.vp-menu`. Back with a subtitle/settings menu open exits vfull or stops the video, and arrows wander out of the menu.
2. **No overlay is scoped**: the TV scope looks for `.modal` / `dialog[open]`, which nothing uses. Song Sheet (`.msheet-back`), What's new (`#whatsNew`), every `.yt-modal` (YouTube code, room password, YouTube playlist name, QR scanner), saved-link picker (`.sl-menu`) are on `<body>`: the first press of an arrow jumps to the screen behind them.
3. **Unreachable chrome outside `.screen`**: `#btnBack` header, `#voiceDock` (mute/leave voice), music `.mini-player`, YouTube `#ytMiniBar`, `#toast` Undo, `#inviteToast` Join, `#pliChip` are outside the TV scope.
4. **Native web view steals the D-pad** in `#s-player.web-mode` (`place()` sends `focus:true`): streaming platforms, Any link and the whole YouTube watch page (Sahra's like/subscribe/related/comments column) cannot be driven with Sahra's mover once the site has focus (unverified on device).
5. **Desktop streaming sites on TV**: desktop UA + no clean view on Android + no cursor = the user must drive Netflix/Shahid/OSN+ desktop pages with arrows; Netflix likely refuses Widevine in the web view (the phone path uses the Netflix app; TV has none).
6. **Key handlers pre-empted**: the TV capture listener swallows arrows before the seek bar (±5 s), What's new (←/→), Shorts (↑/↓), YouTube/Music suggestion lists, prayer city list and player.js music shortcuts.
7. **Seek bar not scrubbable by remote** (`.vp-bar` is a `div[role=slider]`, not a range input); only ±10 s / ±30 s jumps exist, no hold-to-scrub or step acceleration.
8. **Back closes too little or too much**: room-password, YouTube-name and QR boxes only trigger `youtube.cancel()`; episode/server panels and `.ytw-menu` aren't closed; IPTV video opens in `vfull` so the first Back looks like nothing happened.
9. **Items not focusable**: `#dropZone` label (Video file screen has nothing focusable), `details > summary` (Advanced room/TURN settings), music `.ms-opt` and prayer `.city-opt` divs.
10. **`onmousedown`-only actions**: Stardima search suggestions (`.sd-sug`) do nothing on OK.
11. **Text entry everywhere**: playlist server/username/password, M3U URLs, Any link URLs, TMDB/OMDb keys, room codes, chat, sign-in. No paste source on TV (`linkPaste`, import Paste use the clipboard), no QR/phone hand-off for these.
12. **Drag-only / pointer-only features**: reorder (`makeSortable` drag handles) has no keyboard path; party drawer drag; swipe-to-close sheets; long-press song menu (`contextmenu`); hover-revealed `.cw-remove`, `.song-more`, `.yt-res-more`, `.rl-remove`, `.sl-more` (reachable but invisible until focused, tiny).
13. **Phone-only features shown on TV**: QR scanner row (camera), voice/mic UI (no mic on many TVs), push-to-talk key, speaker picker, Google sign-in (needs browser), Letterboxd/openExternal links, copy code/link (clipboard), recap "Share picture" (share sheet).
14. **Media keys only half wired**: FF/RW/PlayPause work only when `Player.adapter.controls` exists (video); music, web/YouTube and room-stream kinds get nothing from the TV block; no Channel Up/Down zapping, number keys, Info/Menu keys, and no EPG at all for Live TV.
15. **Focus landing and scrolling heuristics**: first-focus list misses `.poster-card`, `.yt-card`, `.sd-card`, `.music-card`; row centring only for `.cw-row/.rail/.row-scroll/.channel-row` (IPTV uses `.strip`); down past the last item scrolls 300 px of `.screen.active` (may not be the scroller for `#tvBody`/`#musicBody`/`#ytBody`/`#detail`); the hero slide timer only pauses on pointer hover. All unverified on a device.

Also noted: dead `mycima` routes; `#s-together` has no entry point; `SahraNative.appMedia*` + `AppSyncService` unused by current JS;
the TV mover's read-only toggle can leave a guest's `#roomPw` editable after focus leaves it.
