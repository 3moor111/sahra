# Ready sites: the template

> **بالعربي:** "مواقع جاهزة" هي مواقع بنبنيها من جديد جوه سهرة بشاشات سهرة نفسها: رئيسية، أفلام،
> مسلسلات، بحث، صفحة العمل والحلقات، ومشغّل سهرة، وتحميل. صفحات الموقع الأصلي مبتظهرش خالص، فمفيش أي
> إعلان أو تاب بتفتح لوحدها. الملف ده فيه كل خطوة اتعملت لستارديما عشان نعمل أي موقع تاني بنفس الطريقة.

Stardima (stardima.com) was the first. The first try (v1, v2) showed the site's own pages in a web view and
tried to clean them: ads, betting tabs and "verify you're human" overlays still got through. What works is
the opposite: **never show the site**. Sahra reads the site's data, draws its own screens, finds the video
file inside the video server's page, and plays or saves that file alone.

## 1. Study the site (in a browser, as a viewer)

Write down where each piece of data comes from. For Stardima:

| What | Where |
| --- | --- |
| Home (top picks + rows) | `https://www.stardima.com/` HTML |
| Films / Series / Newly added | `/aflam`, `/mosalsalat`, `/newrelases` with `X-Requested-With: XMLHttpRequest` (JSON, paged) |
| Search | `/search?query=<q>` (same JSON) |
| A title's page (story, poster, year) | `/movie/<id>`, `/tvshow/<id>` HTML |
| Its player page (video page, seasons) | `/play/<id>`, `/tvshow/<id>/play/<episode>` HTML |
| A season's episodes | `/series/season/<id>` JSON |
| Video page (server list) | `v2.hyperwatching.com/watch/<hash>`, Inertia `data-page` |
| One server's page | `/embed/<hash>/server/<id>/url` JSON gives it |
| The video file | in that page's (often packed) script: an `.m3u8` or `.mp4` |

Then try every server live and keep only the ones whose file plays. Stardima (Dec 2026): Uqload (HLS 1080p)
and Mixdrop (mp4 720p) work; Lulustream's file host times out often; Streamhg and Savefiles give no file.
Some list posters are missing on the site's server: a card then tries the wide picture, then the title's
own page (its `og:image`).

## 2. The parts to write

| File | What it does |
| --- | --- |
| `renderer/<site>-core.js` | Pure parsing, no DOM: home, lists, title page, play page, seasons, video page, server page, the file inside it (unpacks `eval(function(p,a,c,k,e,d)…)`). Server order. Unit-tested in `test/<site>-core.test.js` with saved samples. |
| `renderer/<site>.js` | The screens: a page stack (Back), tabs, search, home rows with `RowArrows`, grids with "Show more", the title page, seasons as chips, episodes, playback through `App.startPlayback('media', …)`, the Server button, Next episode, Continue watching, Downloads. |
| `main.js` | `<site>:get`: https only, an allowlist of the site's hosts, fetched in the `persist:web` session with the referer each host wants. `media:prepare` with `domain: true` so every piece host of the video gets the page as referer. Downloads (`stardima:download` and friends). |
| `preload.js`, `mobile/android.js` | Expose the fetch (Android: CapacitorHttp, same allowlist). |
| `renderer/index.html`, `styles.css`, `app.js` | The screen, its header and tabs, back, links to the site (Any link, Continue watching) open the Sahra screen. |

## 3. Playing

Title → player page → video page → servers in order → the first server whose file answers (an HLS list must
start with `#EXTM3U`) → Sahra's player. If the video's time hasn't moved after 20 seconds, or it stops, the
next server takes over from the same minute. The Server button cycles servers by hand. Continue watching
saves the title's page; a series keeps one row (key `web:<site>:show:<id>`).

## 4. Downloads (desktop)

Same server order as playing (best picture first). Saved in `Videos\Sahra`:
- mp4: in 8 MB ranges, four at a time (servers slow down each connection: one connection ran at 0.5 MB/s,
  four ranged ones saved 690 MB in about 30 s);
- HLS: the best quality, four pieces at a time, joined into one `.ts` (or `.mp4` for fMP4 pieces); AES-128
  pieces opened with their key; other encryption is refused.

The Downloads tab shows progress, Stop, Play (the computer's video player), Show in folder, Delete.
Android: not yet.

## 4b. What a viewer expects on every ready site

Things Omar asked for once Stardima worked; build them in from the start next time:
- Arrows on every row and on the top carousel (`RowArrows.wire`, shown without hovering).
- The site's own filters (language, free or members, categories, status) as chips above each list. Read
  them from the list page's form so new categories show up by themselves; pass them as the list's query.
- Suggestions under the search box while typing (300 ms after the last key, keyboard Up/Down/Enter/Escape),
  one row per title even when the site lists it twice.
- A title with nothing to play yet says so on its page ("not out yet"), never a play error.

## 4b2. My list and Continue watching (required on every ready site)

Every ready site has two tabs after its lists: **My list** and **Continue watching**. Don't rewrite them: use
`renderer/ready-site.js` (`ReadySite`), which every site shares.
- **My list:** `ReadySite.toggle(site, item)` adds or removes a title (it follows the Sahra account to every device through `UserDocs`, kind `rs_<site>`, so the site id is lower-case letters only; no database change is needed), `ReadySite.mylist(site)` reads it, `ReadySite.has` says if it's there. The title's
  page gets an "Add to my list" button; the tab shows the titles as cards, each with a × to remove (with Undo).
- **Continue watching:** `ReadySite.continueRows(site, mine)` gives the site's rows from Sahra's watch history
  (`site` is the `platform` the player saves; `mine(h)` says a row's address is the site's). The tab shows cards with
  a progress bar and × (`ReadySite.removeContinue`); the site's home also shows the same as its first row.
  A series keeps each episode's place in its one row (`source.eps`, see `Account.saveProgress`), so the episode
  list shows bars and ✓, and an episode left half-way resumes there.
- Copy `myListView`, `continueView`, `listButton`, `continueRow` and `epMarks` from `renderer/stardima.js`,
  add the two tab buttons to the site's header (`data-sd="mylist"`, `data-sd="continue"`), and the `rs.*` words
  (already in Arabic and English) are reused as they are.

## 4c. A site's side sections (Stardima's cartoon songs)

`music.stardima.com` is a separate React app. Its data is plain JSON: `/api/songs` (every song: YouTube id,
duration, list, likes, plays, date, credits), `/api/playlists` (its lists), `/api/songs/<id>/lyrics`
(karaoke words as LRC). The songs are YouTube videos, so Sahra lists them in its own screen (newest, most
liked, most played, lists, sort, search as you type) and plays them in **Sahra's music player**, which
already has the queue, shuffle, repeat, like, playlists and offline. The player's Lyrics tab gets the site's
own synced words through a small hook on `YTM.lyrics`. Anything that needs an account on the site (like,
comment, edit karaoke, suggest a song) is left out; Sahra's own like and playlists stand in for it.

## 5. Test it live before handing it over

`.github/workflows/live-check.yml` runs Sahra on Windows with `SAHRA_PROBE=1` (`probe/live-probe.js`): real
mouse clicks through every screen in Arabic, a film and an episode played (time moving, a real video frame
saved), every server tried, the Server switch, Continue watching, an episode and a film downloaded and the
files checked (mp4 has its `moov` index, `.ts` packets start with `0x47`), then deleted. It logs any new web
view or window and any request to an ad host: there must be none. Read the results from the job log
(`==FILE name==` blocks, gzip + base64).
