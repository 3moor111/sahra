# "What do we watch tonight?" vote — design

Date: 2026-12-05. Status: approved 2026-12-05.

## Intent
A room often spends the first ten minutes deciding what to watch. Let anyone in the room suggest titles (an IPTV movie or series episode, a YouTube link, a Netflix title or any web link), let everyone vote, and start the winner for the whole room. While suggesting, show **where the title is available among the sources the room actually has**, without any outside catalog service.

## Goals
- Host (or a guest with control) opens and closes a round, and can start any suggestion, overruling the vote.
- Anyone in the app suggests titles; everyone (app + browser guest page) votes.
- Live vote counts; one vote per person, changeable until close.
- Winner starts for the room through the existing `source` path.
- "Where is it?" search inside the suggest box: my own IPTV catalog, YouTube, a "Search on Netflix" button, and "Ask the room" to search other members' IPTV catalogs.

## Non-goals
- No TMDB, JustWatch, TVmaze or any outside metadata/availability service (decided by user: option 1, local sources only).
- No posters/ratings beyond what IPTV and YouTube already return.
- No saved history of rounds; nothing written to Supabase.
- No suggesting from the browser guest page (it has no IPTV and no search).
- No scheduled/timed rounds; the host closes the round.

## Anti-goals
- Leaking an IPTV login, server address or stream URL through suggestions, `found` replies or the server. Suggestions carry only what `IPTV.roomSource()` already sends.
- A winner that nobody can play (owner left, nothing loads) silently leaving the room on a blank screen.
- Breaking rooms on older servers or older apps (feature-gated).

## Constraints
- Electron renderer, plain JS, no bundler. Same renderer is packaged for Android (rebuild APK to ship there).
- Room server on Render deploys from `main`: deploy server before the app release.
- Server state is in memory; a round is lost on server restart (acceptable).
- IPTV playback for others works only through the owner's app: the owner plays it locally and relays (`want-stream` → `relayMyPlayer`), or a guest with their own login on the same Xtream host plays directly (`IPTV.resolveForGuest`). `Room.setSource()` requires `canControl`.

## Approaches
1. **Search only what the room already has (picked).** Own IPTV catalog + YouTube (`ytWeb('search')`) + Netflix search link + ask other members' apps to search their IPTV. No key, no outside service. Shows only sources the room has.
2. Option 1 + TVmaze (free, no key): adds the network/streaming service for series only; nothing for movies, no per-country data. Rejected: partial value.
3. Option 1 + JustWatch unofficial GraphQL: full data, but undocumented and against its terms; can break or block. Rejected.

## Design

### Room round (server, `server/server.js`)
State on the room: `room.vote = { id, open: true, suggestions: [...], votes: Map(memberId -> suggestionId) } | null`.
A suggestion: `{ id, by, owner, ref, source, at }`
- `by` = who suggested, `owner` = whose app plays it (usually `by`; differs when suggesting another member's IPTV hit), `ref` = opaque string (≤ 40 chars) the owner's app uses to find the item locally, `source` = `cleanSource()` output (`ownerId` overwritten with `owner`).

Messages (all ignored when not in a room; all add `'vote'` to `FEATURES`):
| Client → server | Rule | Server does |
|---|---|---|
| `vote-open` | `canControl`; no open round | create round, broadcast `vote-state` |
| `suggest {source, ref, owner?}` | round open; sender not web; ≤ 3 per `by`, ≤ 12 total; `cleanSource` ok; `owner` (if given) is a member; duplicate (same kind + same url/streamId/videoId) rejected | add, broadcast `vote-state` |
| `unsuggest {id}` | by the suggester or `canControl` | remove + its votes, broadcast |
| `vote {id \| null}` | round open; id exists | set/clear, broadcast `vote-state` |
| `vote-close {pick?}` | `canControl` | decide winner (below), broadcast `vote-result`, clear round |
| `vote-cancel` | `canControl` | clear round, broadcast `vote-state {vote:null}` |
| `find {q}` | q ≤ 80 chars; rate limit 1 per 3 s per sender | relay `find {q, from, fid}` to others (`fid` = server id for the request) |
| `found {fid, to, hits}` | `to` is a member; ≤ 10 hits; each hit `{ref, source}` cleaned | relay to `to` only, with `from` |

- `vote-state` carries the whole round: suggestions (without `ref`), counts per suggestion, and each member's choice (votes are visible — friends' room).
- `joined` includes `vote` so late joiners see the round.
- **Dropped connection (my call):** a dropped connection is not leaving the round. Suggestions (`by`, `owner`), votes and `pendingPlay.owner` are remapped on resume, the same way `room.source.ownerId` is today (server.js resume block). Until the person comes back, their suggestions stay and their vote counts.
- **Real leave (my call):** on an intentional `leave`, a kick, or the 2-minute empty-room expiry, the person's vote is removed and every `iptv` suggestion they **own** is removed (the server cannot know who else has a login on that Xtream host, so it does not try). Their `web`/`music` suggestions stay (the host can play those). Broadcast. When a round closes, a winner whose owner is currently disconnected is treated like a failed start (below).
- **Winner (decided by user: host can overrule):** `vote-close {pick?}`. With `pick` (any suggestion id), that suggestion wins, whatever the votes. Without `pick`: most votes wins; on a tie the server replies `vote-tie {ids}` to the closer and keeps the round open. No votes at all → every suggestion is tied.
- `vote-result {suggestion, by}` goes to everyone. The server sets `room.pendingPlay = { owner, suggestionId, until: now + 30 s }`. A `source` message from `owner` within that window is allowed even without `canControl`, **only if it matches the winning suggestion** (same kind and same `url` / `streamId` / `videoId` / `title` for relay-only IPTV) (my call). Then `pendingPlay` is cleared.
- **Owner's control (decided by user: the guest):** when the winner's owner is not the host, the server gives the owner temporary control: `room.sourceControl = owner`. `canControl` also returns true for `room.sourceControl`. The owner's app becomes the sync leader for that source (sends `heartbeat`; server accepts heartbeats from `room.sourceControl` instead of the host while it is set). The host keeps control (play/pause/seek/change source). `room.sourceControl` is cleared when `room.source` changes to anything else (any `source` message, or the owner's real leave clearing it). Broadcast in `members` as `control`-like flag `leader: true` so apps know who leads sync. Client changes: `Room.canControl` and the heartbeat sender in `renderer/room.js` read this flag; the host, watching a `stream`, sends play/pause/seek as `sync` and the owner's player applies them (the owner is the one with the real player).

### Starting the winner (apps)
- The **owner's** app, on `vote-result` naming it as owner, looks up `ref` in its local map, loads the item in its own player (IPTV: from its own login; web/YouTube/Netflix: the URL) and calls `Room.setSource()` — the normal path, so relay and sync work as today.
- If the owner's app has no such `ref` (restarted) or fails to load within 30 s: the server, at `until`, sends `vote-result` failure `{failed: true}`; the host sees "Couldn't start <title>" and can reopen or pick manually.
- `web` / `music` winners whose owner left or is disconnected: the host's app plays them (they need no owner). Server sets `pendingPlay.owner` to the host in that case, and no `sourceControl` is given.
- Host's own suggestions: normal path, host already has control.

### Suggest box (app, room drawer)
- Text field + results list. Typing (debounced 300 ms, ≥ 2 chars):
  - **My IPTV:** search names of movies and series across all my saved accounts (Xtream: `get_vod_streams` / `get_series` lists, cached per account; M3U: parsed entries of kind `movies`/`series`). Case/diacritic-insensitive substring match; Arabic and Latin. Series hit → pick an episode via existing `seriesInfo()`.
  - **YouTube:** existing `YouTube.search(q)`, top 5.
  - **Netflix:** a "Search on Netflix" button opens `https://www.netflix.com/search?q=<q>` in the in-app web player; a "Suggest this page" button on the web player bar suggests the current URL as a `web` source.
  - **Paste a link:** any http(s) URL suggests as `web` (YouTube links get `yt` like today's flow).
- **Ask the room:** button sends `find`. Each replying member is shown as "<name>'s IPTV: <titles>". Choosing a hit suggests it with `owner` = that member and their `ref`.
- Each app keeps `refs: Map(ref -> item)` for its own suggestions and the hits it answered, for the session.

### Answering `find` (apps)
- Settings switch "Let the room search my IPTV" (default on). Off → ignore `find`.
- On `find`: search own catalog (same function as above), reply `found` with up to 10 hits as `{ref, source: iptv.roomSource(item)}`. Never URLs or logins. Series hits are offered as the series (owner picks first episode S1E1 unless the asker picked an episode — builder: start with S1E1).

### Vote panel (app + `web/guest.js`)
- Shown in the room drawer while a round is open, plus a toast "Vote: what do we watch?" when it opens.
- Each suggestion: title, kind badge (IPTV / YouTube / Netflix / Link), "by <name>", vote count with member color dots, vote button. Host: "Close vote", "Cancel", and on tie a picker.
- Web guest page: same list, vote only.

### Tests
- `test/server.test.js`: open/close permissions, limits, duplicate rejection, vote change, leave cleanup (real leave vs dropped + resume remap), tie flow, host `pick` overrule, `pendingPlay` allows one matching `source` and refuses a different one, `sourceControl` grants control + heartbeat and clears on source change, `find`/`found` routing and rate limit, `joined` includes round, no `ref` in `vote-state`.

## Calls made without the user (check these)
- Round entries survive a dropped connection and move on resume.
- Real leave drops the leaver's IPTV suggestions; web/music ones stay.
- The owner's one-time `source` must match the winner.
- Votes are visible to everyone (who voted for what).
- Limits: 3 suggestions per person, 12 per round; `find` 1 per 3 s.
- Series hits from other members start at S1E1.
- Duplicate keys for M3U items without `streamId` and series `streamType` handling are left to the builder.

## Left to the builder
- Exact UI layout and strings (Arabic + English, like the rest of the app).
- Catalog search caching and match details.
- Whether `vote-state` is sent whole or as diffs (whole is fine at ≤ 12 suggestions).
