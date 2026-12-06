# "What do we watch tonight?" vote — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Room members suggest titles (IPTV, YouTube, Netflix, any link), everyone votes, the winner starts for the room; the suggest box shows where a title is available among the room's own sources.

**Architecture:** Round logic is a pure module `server/vote.js` used by `server/server.js` (new message types, `pendingPlay`, `sourceControl`). The app gets a pure helper `renderer/vote-core.js` (title matching, source keys), a state/messages module `renderer/vote.js` (`Vote`), and UI `renderer/vote-ui.js` (`VoteUI`). The browser guest page only shows the round and votes.

**Tech Stack:** Node ≥ 18 + `ws` (server), Electron renderer plain JS with script tags (no bundler), `node:test`.

**Spec:** `docs/superpowers/specs/2026-12-05-watch-vote-design.md`

## Global Constraints
- No TMDB, JustWatch, TVmaze or any outside metadata service.
- Never send an IPTV username, password, server address or stream URL in a suggestion, `found` hit or `vote-state`. IPTV sources are only what `IPTV.roomSource(item)` returns.
- Suggestable kinds: `iptv` and `web` only (music/file/screen are not suggested).
- Limits: 3 suggestions per person, 12 per round; `find` at most 1 per 3 s per sender; `find.q` ≤ 80 chars; ≤ 10 hits per `found`; `ref` ≤ 40 chars.
- Start window for the winner's owner: 30 s (`VOTE_PLAY_MS` env, default `30000`, so tests can shorten it).
- New feature flag `'vote'` in `FEATURES`; the app shows vote UI only when `Room.has('vote')`.
- Every new UI string in both `I18N.en` and `I18N.ar` (`renderer/util.js`) and the guest page dictionary (`web/guest.js`).
- New renderer files: add `<script>` tags in `renderer/index.html` after `room.js` (`vote-core.js`, `vote.js`, `vote-ui.js`); `package.json` already ships `renderer/**`; Android picks them up through `mobile/build-web.js` (rebuild APK to ship).
- Release order: deploy server (Render, from `main`) before the app release.
- This folder is not a git repository: skip commit steps unless the user sets one up.

## Review Focus
1. Owner's app cannot start the winner (restarted, ref lost, load error) → after 30 s everyone gets `vote-result {failed:true}`; host sees "Couldn't start <title>". Test in Task 2.
2. Owner's connection drops between `vote-result` and its `source` → when they come back, `pendingPlay.owner` follows them; if not back in time, failed as above. Test in Task 2.
3. Host changes the source by hand during `pendingPlay` → `pendingPlay` cleared, no stale one-time pass. Test in Task 2.
4. Host leaves or promotes someone mid-round → the new host can close/cancel (permission uses the current `canControl`). Test in Task 2.
5. Same title suggested twice (same YouTube video from two people, same IPTV stream) → second refused with `vote-error {code:'duplicate'}`, UI says "Already suggested". Tests in Tasks 1 and 2.

---

### Task 1: Round logic (`server/vote.js`)

**Files:**
- Create: `server/vote.js`
- Test: `test/vote.test.js`

**Interfaces:**
- Produces (CommonJS `module.exports`):
  - `LIMITS = { PER_PERSON: 3, PER_ROUND: 12 }`
  - `createRound() -> Round` where `Round = { id: string, suggestions: Suggestion[], votes: Map<memberId, suggestionId>, gone: Map<memberId, { device, token }> }`
  - `Suggestion = { id: string, by: string, owner: string, ref: string, source: object, at: number }`
  - `sourceKey(source) -> string`: `web` with `yt` → `yt:<yt>`; other `web` → `web:<url>`; `iptv` with `streamId` → `iptv:<host>:<streamType>:<streamId>`; relay-only `iptv` → `iptvm:<ownerId>:<title lowercased>`.
  - `addSuggestion(round, { by, owner, ref, source, at }) -> { ok: true, suggestion } | { ok: false, code: 'limit-person' | 'limit-round' | 'duplicate' }` (`source.ownerId` set to `owner`; per-person limit counts `by`).
  - `removeSuggestion(round, sid) -> boolean` (also drops votes for it).
  - `castVote(round, memberId, sid | null) -> boolean` (false if `sid` unknown).
  - `decide(round, pick?) -> { winner: Suggestion } | { tie: string[] }` (`pick` any existing id wins; no votes → all ids tie; single suggestion with no votes → that one wins).
  - `publicState(round) -> { id, suggestions: [{ id, by, owner, source, votes: string[] }] }` — never contains `ref`; `votes` = member ids who chose it.
  - `remapMember(round, from, to)`: `by`, `owner`, `source.ownerId`, and vote key.
  - `dropMember(round, memberId) -> boolean`: removes their vote and every `iptv` suggestion they own; keeps their `web` ones.
  - `matchesWinner(source, winner) -> boolean`: `sourceKey(source) === sourceKey(winner.source)` (compare with `ownerId` of the winner).

- [ ] **Step 1: Write the failing tests** in `test/vote.test.js` (`node:test`, `assert/strict`, `const V = require('../server/vote.js')`):
  - `limits`: 4th suggestion by same `by` → `{ok:false, code:'limit-person'}`; 13th in round (from 5 people) → `'limit-round'`.
  - `duplicate`: two `web` sources with same `yt: 'abc'` but different urls → second `'duplicate'`; two iptv with same host/streamType/streamId → `'duplicate'`.
  - `votes`: `castVote(r,'a',s1)` then `castVote(r,'a',s2)` → `publicState(r).suggestions` shows `a` only under `s2`; `castVote(r,'a','nope') === false`; `castVote(r,'a',null)` clears.
  - `decide`: 2 vs 1 → winner is the 2; 1 vs 1 → `{tie:[s1,s2]}`; `decide(r, s3)` with s3 having 0 votes → winner s3; no votes, two suggestions → tie of both.
  - `no ref leak`: `JSON.stringify(V.publicState(r))` does not include the ref string `'secret-ref'`.
  - `remap`: after `remapMember(r,'a','a2')` suggestion `by`/`owner`/`source.ownerId` and vote are `a2`.
  - `dropMember`: member owning one iptv + one web suggestion → iptv gone, web kept, their vote gone.
  - `matchesWinner`: same yt → true; different streamId → false.
- [ ] **Step 2: Run** `node --test test/vote.test.js` → FAIL (`Cannot find module '../server/vote.js'`).
- [ ] **Step 3: Implement `server/vote.js`** with the interfaces above. Ids: `crypto.randomBytes(6).toString('hex')`.
- [ ] **Step 4: Run** `node --test test/vote.test.js` → all pass.

---

### Task 2: Server messages (`server/server.js`)

**Files:**
- Modify: `server/server.js` (FEATURES line 13; room create ~251; `joined` ~254 and ~299; resume block ~288-296; `source` ~314; `sync` heartbeat rule ~325; `memberList` ~204; `leave()` ~450; `canControl` ~472; new cases next to `chat`)
- Test: `test/server.test.js` (new `describe('watch vote', …)` using existing `create`/`join` helpers; start server with `{ VOTE_PLAY_MS: '300' }`)

**Interfaces:**
- Consumes: Task 1 exports.
- Produces (wire protocol, used by Tasks 4–6):
  - Client → server: `vote-open`, `vote-cancel`, `suggest {source, ref, owner?}`, `unsuggest {id}`, `vote {id|null}`, `vote-close {pick?}`, `find {q}`, `found {fid, to, hits:[{ref, source}]}`.
  - Server → client: `vote-state {vote: publicState | null, from}`, `vote-error {code}` (`limit-person`, `limit-round`, `duplicate`, `bad`), `vote-tie {ids}` (closer only), `vote-result {suggestion: {id,by,owner,source}, owner, failed?: true, ref?}` (`ref` only in the copy sent to the owner), `find {q, from, fid}`, `found {fid, from, hits}`.
  - `joined` gains `vote: publicState | null`.
  - `memberList` entries gain `leader: true` for `room.sourceControl`.
  - `room.pendingPlay = { owner, sid, source, timer }`, `room.sourceControl = memberId | null`.
- Rules (from the spec): `vote-open`/`vote-close`/`vote-cancel` need `canControl`; `suggest` refused for `web` members and kinds other than `iptv`/`web` (`cleanSource` must pass); `owner` must be a current member; `find` relayed to everyone except sender with a fresh `fid`; `found` only to `to`, hits re-cleaned with `cleanSource`, `ref` trimmed to 40.
- `vote-close`: `decide()`; tie → `vote-tie` to closer, round stays. Winner whose owner is not a member: `web` → owner = `room.hostId`; `iptv` → immediate `vote-result {failed:true}`. Otherwise broadcast `vote-result` to all, clear `room.vote`, set `pendingPlay` with a `VOTE_PLAY_MS` timer that broadcasts `vote-result {failed:true}` and clears it.
- `source` case: if sender lacks `canControl` but `pendingPlay?.owner === id` and `matchesWinner(clean, pendingPlay)` → accept. On any accepted `source`: clear `pendingPlay` (and its timer); set `room.sourceControl = (accepted via pendingPlay && id !== room.hostId) ? id : null`; broadcast `members` if `sourceControl` changed.
- `canControl(room,id)` also true for `room.sourceControl === id`. Heartbeat accepted from `room.sourceControl ?? room.hostId`.
- `leave()`: if `room.source` cleared there, also clear `sourceControl`. Intentional or kick → `dropMember` + broadcast `vote-state`; plain close → `room.vote.gone.set(id, {device, token})`, nothing removed.
- Join (fresh, not resumed) with `device` matching a `gone` entry → `remapMember(gone, new)` for round, `pendingPlay.owner`; delete gone entry; broadcast `vote-state`. Resume block also remaps round, `pendingPlay.owner`, `sourceControl`.

- [ ] **Step 1: Write failing tests** in `test/server.test.js`:
  - `hello announces vote` (features include `'vote'`).
  - `open/close need control; guest suggests and votes; late joiner sees round` — guest `vote-open` ignored; host opens; guest suggests `{kind:'web', url:'https://youtube.com/watch?v=abc', yt:'abc', title:'A'}` with `ref:'r1'`; host gets `vote-state` with 1 suggestion and no `'r1'` in JSON; a third member's `joined.vote.suggestions.length === 1`.
  - `duplicate and limits` — same yt from another member → `vote-error {code:'duplicate'}`; 4th suggestion from one person → `'limit-person'`.
  - `web guest cannot suggest but can vote` — join with `web:true`; suggest → no `vote-state`; `vote {id}` → `vote-state` shows their id.
  - `tie asks the closer; pick overrules` — 1–1 → host gets `vote-tie` with both ids, round stays; `vote-close {pick: s2}` → everyone gets `vote-result` with s2.
  - `winner owner gets one matching source + control and leads heartbeats` — guest-owned iptv `{kind:'iptv', title:'M', host:'tv.example.com', streamType:'movies', streamId:'9', ext:'mp4'}` wins; guest sends a different source → refused (no `source` at host); guest sends the matching source → host gets `source`; host gets `members` with guest `leader:true`; guest `sync pause` relayed; guest `heartbeat` relayed; host's new `source` clears `leader`.
  - `start window expires` — winner owner sends nothing; within ~600 ms all get `vote-result {failed:true}`.
  - `host changes source during pendingPlay` — after `vote-result`, host sends another source; then owner's matching source is refused.
  - `real leave drops iptv suggestions; dropped connection keeps them and remaps on return` — `leave` → iptv suggestion gone; another member `close()` then rejoin with same `device` → their web suggestion and vote now under the new id.
  - `new host can close after host leaves` — host `leave`, next member closes the round → `vote-result`.
  - `find/found routing` — A `find {q:'matrix'}` → B and C get `find` with `fid`; second `find` within 3 s dropped; B `found {fid, to:A.id, hits:[{ref:'x', source:{kind:'iptv',…}}]}` → only A gets `found`, C does not.
- [ ] **Step 2: Run** `node --test test/server.test.js` → new tests FAIL.
- [ ] **Step 3: Implement** the rules above in `server/server.js` (`const Vote = require('./vote')`; `const VOTE_PLAY_MS = Number(process.env.VOTE_PLAY_MS) || 30000`).
- [ ] **Step 4: Run** `npm test` → all suites pass (old ones too).

---

### Task 3: Title search helpers (`renderer/vote-core.js`)

**Files:**
- Create: `renderer/vote-core.js` (UMD like `renderer/prayer.js`: `window.SahraVote` in the app, `require()` in tests)
- Test: `test/vote-core.test.js`

**Interfaces:**
- Produces:
  - `normTitle(s) -> string`: lowercase, strip Latin diacritics (`NFD` + remove `\p{M}`), strip Arabic tashkeel and tatweel, unify `أإآ→ا`, `ة→ه`, `ى→ي`, drop years in brackets and `[...]` / `(...)` tags, collapse non-letters/digits to single spaces.
  - `matchTitles(items, q, limit = 20) -> items[]`: items with `name`; every word of `normTitle(q)` appears in `normTitle(name)`; ranked: exact > starts-with > contains, then shorter name first.
  - `sourceKey(source)`: same rules as `server/vote.js` (keep both in step; test the same cases).
  - `badge(source) -> 'iptv' | 'youtube' | 'netflix' | 'link'` (`netflix` when url host ends with `netflix.com`).
  - `netflixSearchUrl(q) -> 'https://www.netflix.com/search?q=' + encodeURIComponent(q)`.
- [ ] **Step 1: Failing tests:** `normTitle('Al-Ḥubb (2019) [4K]') === 'al hubb'`; `normTitle('الحُبّ') === normTitle('الحب')`; `normTitle('أحمد') === normTitle('احمد')`; `matchTitles([{name:'The Matrix Reloaded'},{name:'The Matrix'},{name:'Matrixx'}], 'matrix')` → first is `'The Matrix'`; `'reloaded matrix'` matches only Reloaded; `badge({kind:'web', url:'https://www.netflix.com/title/1'}) === 'netflix'`; `netflixSearchUrl('a b')` ends with `a%20b`.
- [ ] **Step 2: Run** `node --test test/vote-core.test.js` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** → pass.

---

### Task 4: App round state, catalog search and starting the winner (`renderer/vote.js`, `renderer/room.js`, `renderer/app.js`)

**Files:**
- Create: `renderer/vote.js` (global `Vote`)
- Modify: `renderer/room.js` (`canControl` line 35, `heartbeat()` ~463, `onLocal` ~443, `setSource` ~508, `handle()` switch, `joined` case, `members` resumed branch), `renderer/app.js` (`startPlayback` ~840 gets `force`), `renderer/index.html` (script tags)

**Interfaces:**
- Consumes: Task 2 wire protocol; Task 3 `SahraVote`; `App.accounts`, `IPTV`, `App.epItem(series, s, ep)`, `YouTube.search(q)`.
- Produces (used by Task 5):
  - `Vote.round` (`publicState | null`), `Vote.tieIds` (`string[] | null`), `Vote.hits` (`Map<memberId, hit[]>` for the current `find`).
  - `Vote.open()`, `Vote.cancel()`, `Vote.close(pick?)`, `Vote.choose(id | null)`, `Vote.suggest(source, ref, owner?)`, `Vote.unsuggest(id)`, `Vote.ask(q)` (sends `find`, resets `hits`).
  - `Vote.searchMine(q, { resolveSeries }) -> Promise<[{ ref, item, source, series?: true }]>`: for every account in `App.accounts`, an `IPTV` instance cached in `Vote.iptvs` (by account id); `items('movies','all')` + `items('series','all')`; `SahraVote.matchTitles`. Series rows: when `resolveSeries` (always for `found` replies, and when the person picks a series row in the suggest box) turn the series into its first episode with `iptv.seriesInfo(id)` + `App.epItem(series, firstSeason, firstEp)`, title `<series> · S1E1`; the episode item is what gets suggested and played. `source = { ...iptv.roomSource(item), relay: 'ondemand', image: item.logo }`; `ref = 'r' + counter` (session-unique, short); stores `Vote.refs.set(ref, { iptv, item })`.
  - `Vote.onMessage(msg)` for `vote-state`, `vote-error`, `vote-tie`, `vote-result`, `find`, `found`; calls `VoteUI.render()` / toasts.
  - `Room.leaderId` getter: `members.find(m => m.leader)?.id || hostId`.
- Behaviour:
  - `find` from others: if `settings.get().roomSearchIptv !== false` and I have accounts → `searchMine(q)`, reply `found` with ≤ 10 `{ref, source}`.
  - `vote-result` with `owner === Room.id` and not `failed`: if `suggestion.source.kind === 'web'` → `App.startPlayback('web', suggestion.source, { url }, 0, { force: true })`; if `iptv` → `Vote.refs.get(msg.ref)` → `startPlayback('media', suggestion.source, { url: iptv.streamUrl(item), live: false }, 0, { force: true })` (sending the winner's exact `source` so the server's `matchesWinner` passes). Ref not found → toast `vote.failed` and do nothing (server times out for the room).
  - `vote-result {failed:true}` → toast `vote.failed` with title, system line.
  - `startPlayback(kind, source, opts, seekTo, { force } = {})`: skip `canStart()` when `force`; `Room.setSource(source, { force })` skips its `canControl` check when `force`.
  - `canControl` getter adds `|| !!this.me?.leader`. `heartbeat()` sends when `this.id === this.leaderId` (instead of `isHost`). In `onLocal`, when `Player.kind === 'stream'` and `this.leaderId !== this.id` and `canControl`: send `sync` with `time: this.expectedTime(this.lastState)` (play/pause only). If `StreamAdapter` never fires `onLocal`, add play/pause to its controls wired to `Room.onLocal`.
  - `joined`: `Vote.round = msg.vote || null`. `members.resumed`: nothing extra (server remaps).
- [ ] **Step 1:** Add script tags `vote-core.js`, `vote.js` after `room.js` in `renderer/index.html`; `Room.handle` forwards the six message types to `Vote.onMessage`.
- [ ] **Step 2:** Implement `Vote` per the interfaces; `force` in `startPlayback`/`setSource`; `leaderId`, `canControl`, `heartbeat`, `onLocal` changes.
- [ ] **Step 3: Run** `npm test` → all pass (no renderer unit tests here; behaviour is checked in Task 7).

---

### Task 5: Vote panel and suggest box (`renderer/vote-ui.js`, `renderer/index.html`, `renderer/styles.css`, `renderer/util.js`)

**Files:**
- Create: `renderer/vote-ui.js` (global `VoteUI`)
- Modify: `renderer/index.html` (room drawer: `<section id="voteBox" class="hidden">` above the chat label at line ~480; suggest dialog `#suggestDlg`; Settings switch `#roomSearchIptv`; web player bar button `#suggestPage`), `renderer/styles.css`, `renderer/util.js` (I18N en + ar), `renderer/room.js` (`RoomUI.render` calls `VoteUI.render()`)

**Interfaces:**
- Consumes: Task 4 `Vote.*`, `SahraVote.badge`, `SahraVote.netflixSearchUrl`, `YouTube.search`.
- Produces: `VoteUI.render()`, `VoteUI.openSuggest()`.
- Behaviour:
  - Drawer, no round: controller sees button "Start a vote" (`vote.start`). Round open: list of suggestions (title, badge, "by <name>", voter colour dots, count, vote button highlighted when mine; ✕ on my own or for controller), buttons "Suggest" (everyone in app), "Close vote" + "Cancel" (controller). `Vote.tieIds` → inline picker "It's a tie — pick one" listing tied titles.
  - Toast `vote.opened` when a round opens (not for the opener).
  - Suggest dialog: input (debounce 300 ms, ≥ 2 chars) → sections "My IPTV" (`Vote.searchMine`, top 8; series rows show "Series · starts at episode 1"), "YouTube" (`YouTube.search`, top 5 → `{kind:'web', url:'https://www.youtube.com/watch?v=<id>', yt:id, title, image: thumb}`), button "Search on Netflix" (opens `netflixSearchUrl(q)` through the existing web player path `App.openLink`-style flow — use the same call the Links screen uses at `app.js:914`), button "Ask the room" (`Vote.ask(q)`; results appear as "<name>'s IPTV" sections from `Vote.hits`). Pasting an http(s) URL shows one row "Suggest this link".
  - Web player bar `#suggestPage` (visible when `Vote.round` and `Player.kind === 'web'`): suggests `{kind:'web', url: current url, title: page title}`.
  - Settings switch "Let the room search my IPTV" → `settings.set({ roomSearchIptv })`, default on.
  - `vote-error` codes → toasts `vote.dup`, `vote.limitMe`, `vote.limitRound`.
- Strings (en / ar), keys: `vote.start` Start a vote / ابدأ تصويت; `vote.title` What do we watch? / نتفرج على إيه؟; `vote.opened` {n} started a vote: what do we watch? / {n} بدأ تصويت: نتفرج على إيه؟; `vote.suggest` Suggest / اقترح; `vote.close` Close vote / إنهاء التصويت; `vote.cancel` Cancel vote / إلغاء التصويت; `vote.by` by {n} / من {n}; `vote.tie` It's a tie. Pick one: / تعادل. اختر واحداً:; `vote.won` {s} won. Starting… / فاز {s}. جارٍ التشغيل…; `vote.failed` Couldn't start {s}. / تعذّر تشغيل {s}.; `vote.dup` Already suggested / مقترح بالفعل; `vote.limitMe` You can suggest up to 3 titles / يمكنك اقتراح 3 عناوين فقط; `vote.limitRound` This vote is full (12 titles) / التصويت ممتلئ (12 عنواناً); `vote.mine` My IPTV / IPTV الخاص بي; `vote.theirs` {n}'s IPTV / IPTV الخاص بـ{n}; `vote.yt` YouTube / يوتيوب; `vote.netflix` Search on Netflix / ابحث في نتفليكس; `vote.ask` Ask the room / اسأل الغرفة; `vote.nothing` Not found / لا نتائج; `vote.link` Suggest this link / اقترح هذا الرابط; `vote.page` Suggest this page / اقترح هذه الصفحة; `vote.series` Series · starts at episode 1 / مسلسل · يبدأ من الحلقة 1; `vote.letSearch` Let the room search my IPTV / اسمح للغرفة بالبحث في IPTV الخاص بي.
- [ ] **Step 1:** Markup + script tag `vote-ui.js` after `vote.js`; strings in both languages.
- [ ] **Step 2:** Implement `VoteUI`; style to match the drawer (reuse existing `.btn`, `.switch`, `.micro` classes; follow `DESIGN.md`).
- [ ] **Step 3: Run** `npm test` → pass.

---

### Task 6: Browser guest page votes (`web/guest.js`, `web/guest.css`, `web/index.html`)

**Files:**
- Modify: `web/guest.js` (message switch ~690; `joined` sets `this.vote`; its `t()` dictionary at ~95), `web/guest.css`, `web/index.html`
- Test: `test/web.test.js`

**Interfaces:**
- Consumes: `vote-state`, `vote-result` from Task 2; `joined.vote`.
- Behaviour: a "What do we watch?" card in the side panel when a round is open: titles, badge, "by <name>", counts, a vote button per row (sends `{type:'vote', id}`; tap again to clear). No suggest, no close. `vote-result` → system line "{s} won". Strings in the guest dictionary (en + ar), same wording as Task 5.
- [ ] **Step 1: Failing test** in `test/web.test.js`: `guest page has the vote panel` — served `/r/ABCDEF` HTML contains `id="voteCard"`.
- [ ] **Step 2: Run** `node --test test/web.test.js` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test` → pass.

---

### Task 7: Check it in the real app

- [ ] **Step 1:** `npm run server` (local room server) and run two app instances against it (same method as earlier room features: second instance with a separate user-data dir), plus the guest page at `http://localhost:<port>/r/<CODE>` in the browser pane.
- [ ] **Step 2:** Host opens a vote; guest A suggests an IPTV movie from their catalog, host suggests a YouTube link, guest A uses "Ask the room" for a title only the host's IPTV has and suggests that hit; web guest votes.
- [ ] **Step 3:** Close → guest A's IPTV movie wins: guest A's app plays it, host sees "Streaming from A…", guest A can pause and the host follows; host pause also works. Host picks a new source → A's leader flag goes away.
- [ ] **Step 4:** Tie → picker appears for host only. Kill guest A's app after a win → host sees "Couldn't start …" after 30 s.
- [ ] **Step 5:** Screenshot the drawer with an open round and the suggest dialog with all sections.
