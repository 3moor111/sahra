/* The person's own YouTube watch history, in both directions, when they are signed in to YouTube in the website views
 * or with Google in Sahra. Not an official YouTube feature: it reads the same page YouTube shows them (its
 * History), so if YouTube changes it, only this stops and Sahra's own history goes on.
 *
 * From YouTube: what they watched there and how far, for the YouTube screen's Continue watching, History page
 * and progress lines. A video that is also in Sahra's history moves to the newer place of the two.
 * To YouTube: yt-history.js sends each play and where it stopped. That way needs youtube.com's own sign-in in
 * the website views: YouTube takes no plays with the Google one. */
const YtSync = {
  KEY: 'sahra.ytWeb.on', // YouTube gave a person's history here before: worth asking
  DAYS: 'sahra.ytWeb.days', // when Sahra saw a video come into YouTube's history: { at, top: [ids], days: { id: ms } }
  SNAP: 'sahra.ytWeb.places', // how far YouTube said each video of Sahra's history was, the last time it was read
  FRESH: 3 * 60000,
  ENOUGH: 60, // videos to read before stopping (the Google sign-in gives 15 at a time)

  live: false, // YouTube's last answer was for the person signed in
  sections: [], // [{ title, items }] as YouTube groups them (Today, Yesterday, a date)
  more: '',
  tv: false, // it came with the Google sign-in: the next parts are asked for the same way
  readAt: 0,
  seen: new Map(), // video id → { position, duration } from any of YouTube's signed-in answers

  get on() { try { return (typeof YouTube !== 'undefined' && !!YouTube.status?.signedIn) || localStorage.getItem(this.KEY) === '1'; } catch { return false; } },
  /** Each video once, where it was watched last: YouTube lists it again under every day it was watched on. */
  get list() { const have = new Set(); return this.sections.flatMap((s) => s.items).filter((v) => v.kind === 'video' && !have.has(v.videoId) && have.add(v.videoId)); },

  /** A video as YouTube lists it → { position, duration } in seconds, or null when it was not started there.
   *  YouTube gives a whole percent, and sometimes the exact second too. */
  placeOf(v) {
    if (!v || !(v.watched > 0)) return null;
    const duration = YTParse.seconds(v.duration);
    if (!duration) return null;
    return { position: v.watched >= 100 ? duration : Math.min(duration, v.startAt || Math.round(duration * v.watched / 100)), duration };
  },
  /** Remember how far the videos in one of YouTube's answers were watched. */
  note(items) {
    for (const v of items || []) { const p = this.placeOf(v); if (p) this.seen.set(v.videoId, p); }
  },

  /** Which place wins for a video in both histories: YouTube's place, or null to leave Sahra's as it is.
   *  row: Sahra's row. place: YouTube's. before: YouTube's percent when it was last read (undefined: never).
   *  Times are not compared, since YouTube gives only the day: a percent that changed since the last read was
   *  watched there. The first time, the one further along wins. Small differences are the percent's rounding
   *  (exact: YouTube gave the second itself). */
  decide(row, place, watched, before, exact) {
    if (!row || !place) return null;
    const gap = exact ? 15 : Math.max(45, place.duration * 0.02);
    if (Math.abs(place.position - row.position) <= gap) return null;
    if (before === undefined) return place.position > row.position && !HistoryCore.isFinished(row) ? place : null;
    return watched !== before ? place : null;
  },

  /** YouTube's list comes without dates. What stands above the videos that led it at the last read was watched
   *  since then: if that read was today, it was watched today. Anything else stays without a date.
   *  ids: the list now. old: what was kept. Returns what to keep. */
  stamp(ids, old, now = Date.now()) {
    const top = old?.top || [], days = {};
    for (const id of ids) if (old?.days?.[id]) days[id] = old.days[id];
    // Where the old list goes on: a video with the same one after it as before. Only without one: its last video.
    let k = top.length ? ids.findIndex((id, i) => { const p = top.indexOf(id); return p >= 0 && (i === ids.length - 1 || ids[i + 1] === top[p + 1]); }) : 0;
    if (k < 0) k = ids.indexOf(top.at(-1));
    if (k < 0) k = ids.length;
    const today = old?.at && new Date(old.at).toDateString() === new Date(now).toDateString();
    for (let i = 0; top.length && i < k; i++) { if (today) days[ids[i]] = now - i * 1000; else delete days[ids[i]]; }
    return { at: now, top: ids.slice(0, 20), days };
  },
  days() { try { return JSON.parse(localStorage.getItem(this.DAYS) || '{}') || {}; } catch { return {}; } },

  /** One history out of the two. rows: Sahra's, newest first, one for each video. list: YouTube's. days: when
   *  each of YouTube's was watched, where that is known (stamp). A video in both stands once, where it was
   *  watched last. → { dated: [{ at, row? , v? }] newest first, undated: [v] } */
  merge(rows, list, days = {}) {
    const there = new Map(list.map((v) => [v.videoId, v])), here = new Map(rows.map((r) => [r.source.yt, r]));
    const dated = rows.map((row) => {
      const v = there.get(row.source.yt), at = Date.parse(row.updated_at) || 0, on = days[row.source.yt] || 0;
      return on > at + 60000 ? { at: on, v, row, yt: true } : { at, row, ...(v ? { v } : {}) };
    });
    const undated = [];
    for (const v of list) if (!here.has(v.videoId)) { if (days[v.videoId]) dated.push({ at: days[v.videoId], v, yt: true }); else undated.push(v); }
    return { dated: dated.sort((a, b) => b.at - a.at), undated };
  },

  snapshot() { try { return JSON.parse(localStorage.getItem(this.SNAP) || '{}') || {}; } catch { return {}; } },

  /** Sahra's rows follow what was watched on YouTube since the last read. */
  async reconcile() {
    const rows = HistoryCore.ytPlaces(Account.history), snap = this.snapshot(), patch = new Map();
    const playing = typeof Player !== 'undefined' && Player.source?.yt;
    const list = this.list;
    list.forEach((v, i) => {
      const row = rows.get(v.videoId), place = this.placeOf(v);
      if (!row || !place || v.videoId === playing) return;
      const before = snap[v.videoId];
      const win = this.decide(row, place, v.watched, before, !!v.startAt);
      snap[v.videoId] = v.watched;
      // Watched there since the last read: it comes first in Continue watching, in YouTube's order.
      if (win) patch.set(v.videoId, { ...win, ...(before === undefined ? {} : { updated_at: new Date(Date.now() - i * 1000).toISOString() }) });
    });
    if (patch.size) await Account.patchYt(patch);
    try { localStorage.setItem(this.SNAP, JSON.stringify(snap)); } catch {}
    return patch.size;
  },

  /** Read YouTube's History page (at most every few minutes). True when YouTube answered for the person. */
  refresh({ force } = {}) {
    if (!force && (!this.on || Date.now() - this.readAt < this.FRESH)) return Promise.resolve(this.live);
    return (this._reading ||= this.read().finally(() => { this._reading = null; }));
  },
  async read() {
    const run = this._run;
    let j;
    try { j = await YouTube.web('browse', { browseId: 'FEhistory' }); } catch { return this.live; }
    if (run !== this._run) return this.live;
    this.readAt = Date.now();
    this.live = !!j?.sahraSignedIn;
    if (!this.live) return false;
    this.tv = !!j.sahraTv;
    try { localStorage.setItem(this.KEY, '1'); } catch {}
    const h = YTParse.history(j);
    for (let k = 0, m; k < 4 && h.more && h.sections.flatMap((s) => s.items).length < this.ENOUGH; k++) {
      try { m = await this.next(h.more); } catch { break; }
      if (run !== this._run) return this.live; // another account meanwhile
      if (h.sections.length && m.sections[0] && m.sections[0].title === h.sections.at(-1).title) h.sections.at(-1).items.push(...m.sections.shift().items);
      h.sections.push(...m.sections);
      h.more = m.more;
    }
    this.sections = h.sections;
    this.more = h.more;
    this.note(this.list);
    try { localStorage.setItem(this.DAYS, JSON.stringify(this.stamp(this.list.map((v) => v.videoId), this.days()))); } catch {}
    await this.reconcile().catch((e) => console.warn('YouTube history', e));
    return true;
  },
  /** The next part of the History page: its sections; `more` moves on. */
  async next(token) {
    const h = YTParse.history(await YouTube.web('browse', { continuation: token }, { tv: this.tv }));
    this.note(h.sections.flatMap((s) => s.items));
    return h;
  },

  /** Continue watching on the YouTube screen: the videos left part way, here or on YouTube, newest first.
   *  mine: Sahra's rows, newest first. → [{ id, row } | { id, v }] */
  continuing(mine, max = 20) {
    const at = new Map(this.list.map((v, i) => [v.videoId, i]));
    const out = [], have = new Set(mine.map((h) => h.source.yt));
    mine.forEach((row, i) => {
      if (!(row.position > 10) || HistoryCore.isFinished(row)) return;
      const id = row.source.yt;
      // Played after YouTube's list was read: before it. In the list: at its place there. Neither: after it.
      const rank = Date.parse(row.updated_at) > this.readAt ? -1 : at.has(id) ? at.get(id) : at.size;
      out.push({ id, row, rank, i });
    });
    this.list.forEach((v, i) => {
      const p = this.placeOf(v);
      if (!p || have.has(v.videoId) || p.position <= 10 || p.position / p.duration >= HistoryCore.FINISHED) return;
      out.push({ id: v.videoId, v, rank: i, i });
    });
    return out.sort((a, b) => a.rank - b.rank || a.i - b.i).slice(0, max);
  },

  /** A video taken off YouTube's history. */
  drop(id) { for (const s of this.sections) s.items = s.items.filter((v) => v.videoId !== id); this.seen.delete(id); },

  /** Another account, or none: nothing of the last one stays. */
  reset() {
    this._run = {};
    this._reading = null;
    this.live = this.tv = false;
    this.sections = [];
    this.more = '';
    this.readAt = 0;
    this.seen.clear();
    try { localStorage.removeItem(this.KEY); localStorage.removeItem(this.SNAP); localStorage.removeItem(this.DAYS); } catch {}
  },

  start() {
    setTimeout(() => this.refresh(), 6000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) this.refresh(); });
  },
};
if (typeof module === 'object' && module.exports) module.exports = YtSync;
