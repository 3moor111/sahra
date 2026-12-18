# Ready sites: the template

> **بالعربي:** "مواقع جاهزة" هي مواقع بتتفتح جوه سهرة كأنها تطبيق: صفحات الموقع نفسه بس، من غير إعلانات
> ولا صفحات تانية بتفتح لوحدها، بإطار نضيف بيتحول لوضع سينما في الشاشة الكاملة، وأسهم للقوايم اللي بتتحرك
> بالعرض، وسهرة بتفتكر آخر حلقة. الملف ده فيه كل اللي اتعمل لستارديما، خطوة بخطوة، عشان نضيف أي موقع تاني بنفس الطريقة.

Stardima (stardima.com) was the first. Everything below is what it took, written so the next site is a
copy-and-fill job. Sahra never copies a site's catalog, titles or video links into its own screens: the
site's own pages are shown as they are, only cleaned up.

## 1. Study the site first (in a browser, as a visitor)

Walk the whole path a viewer takes and write down every host you land on:

| Step | Stardima |
| --- | --- |
| Home, search, lists | `www.stardima.com` |
| Film page | `/movie/<id>` |
| Film playing | `/play/<id>` |
| Episode playing | `/tvshow/<id>/play/<episode>` |
| Player frame | `v2.hyperwatching.com` (server list: Lulustream, Uqload, Mixdrop, Savefiles, Streamhg) |
| Players inside it | `lulustream.com` (JW player), `uqload.*`, `mixdrop.*`, `savefiles.com`, `hgcloud.to` |
| Download page | `v2.hyperwatching.com/download/<id>` (opens in a new tab) |
| File hosts it links to | `lulustream.com`, `uqload.*`, `mixdrop.*`, `savefiles.com`, `hgcloud.to`, `ddownload.com` |
| Nags to hide | Telegram and app-store bubbles, the VIP "membership" link, Google's search bar over the site's search |

Also note what can't be fixed: Stardima's file hosts have their own robot checks, wait timers (Ddownload:
60 seconds) and paid "premium" offers. Those are on another company's site; Sahra doesn't remove them.

## 2. Add the site in four places

1. **`renderer/util.js` → `READY_SITES`**: the tile in Any link > Ready sites.
   `{ id, name, nameAr, url, b1, b2 (tile colors), cinema: true, sub: 'rs.<id>' }` and the `rs.<id>` line in
   both languages of `I18N`.
2. **`popup-policy.js` → `READY_SITES`**: the family of hosts.
   - `site`: the site's own pages, e.g. `/(^|\.)stardima\.com$/i`
   - `extra`: its player and file hosts from the table above. Keep it tight: every host here may open tabs.
3. **`webview-preload.js` → `READY_SITE_PAGE`**: the same `site` pattern (turns on the row arrows).
4. **`webview-preload.js` and `mobile/webview-inject.js`**: a small block for the site's own nags and
   (optionally) its play pages, like the `Ready sites: Stardima` blocks. Copy that block and change:
   - `NAG`: links to hide (app stores, Telegram, membership/VIP)
   - the CSS line: boxes to hide
   - `playPage()` and `episodes()`: the site's play-page addresses, for Continue watching and Next episode

`test/popup-policy.test.js` fails if 1–3 don't agree.

The Android build picks up the host family and the arrows by itself (`mobile/build-web.js` writes them into
`sahra-adrules.json` and the page script; `SahraWeb.java` reads them).

## 3. What each piece does

### No ads, no pages opening by themselves

The ads Omar hit on Stardima were full pages (antivirus alerts, betting scratch cards, a fake "verify you are
human" page) that opened over the site. They came from two places, and both are closed:

- **New tabs and windows** (`popup-policy.js decide`, `main.js popupHandler`; Android `onCreateWindow`).
  From the site's own pages, only its own pages, players and file hosts may open; anything else is dropped,
  even after a click. This matters because ad networks hide their link under the player, so the click the
  person made on "play" *is* a click on the ad link. From a player or file host page, the one outside link
  the person clicked in the page itself (not inside a frame) may open, so a file host's real download
  button still works.
- **The page itself moving away** (`popup-policy.js readyNav / readyRedirect`, `main.js readySiteLock`;
  Android `shouldOverrideUrlLoading → readyMove`). The site's pages never move to another site, whether a
  link, the page's own script, a frame trying to move the whole page, or a server redirect does it. Moves
  Sahra makes itself (opening the site, Next episode) are not affected.
- Frames inside the page (the video players) are left as their sites made them, so playing keeps working.
  The usual ad-box sweep (webview-preload.js "ad sweep") and the ad host lists (`AD_HOSTS`) still apply.

### Clean frame and cinema mode

Generic, nothing per site: `renderer/player.js` WebAdapter (`cinemaSite`, `applyClean`, `wt-cinema`) and the
cinema pin in `webview-preload.js` (hides everything but the player box, follows the player into frames).
Normal view is the clean frame; full screen turns it into cinema mode.

### Arrows on rows that scroll sideways

`sahraRowArrows()` in `webview-preload.js` (copied into the Android page script). Any row that scrolls
sideways (`overflow-x: auto/scroll`) and holds pictures or links gets round ‹ › buttons in Sahra's colors
(dark #0b0b0e, ember red #d42d25 on hover). Each press moves most of a screen; a button shows only while
there's more that way; right-to-left rows work. Rows a site builds as sliders with its own script and no
scroll (some carousels) don't get them: check the site and add its own buttons if needed.

### Continue watching and Next episode

The site block sends `wt-meta` (title, picture, address) every 5 seconds on play pages and `wt-eps` (the
page's own links to the same show's episodes). Only what's on the page, nothing stored from the site.

## 4. Test before giving Omar a build

Walk it as a viewer and tick each:

- [ ] Home, search and a list open; no tab or page opens by itself for a few minutes of browsing
- [ ] Rows that scroll sideways have arrows and reach their end
- [ ] A film opens and plays; clicking around the player opens nothing else
- [ ] An episode plays; Next episode works; Continue watching shows it
- [ ] Full screen turns into cinema mode and back
- [ ] The download page opens; a file host opens from it (its own checks and wait timers are expected)
- [ ] `node --test test/*.test.js` passes (prayer, server, web need `npm ci` first)
- [ ] The Test build workflow (`.github/workflows/test-build.yml`) built both the Windows and Android files

Say plainly what wasn't tested live. Nothing is released without Omar's yes.
