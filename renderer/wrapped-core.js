/* The yearly recap ("سهرتك", like Spotify Wrapped): pure parts (no DOM), tested in node.
 * - kindOf(source): what something playing is, for the record: { cat, item, title, meta } or null.
 * - createLedger(storage): the record kept on this device until it reaches the account (pending), and the
 *   record of someone signed out (local). A row is one day, one kind, one thing: { d, c, i, t, m, s, p }
 *   (day, cat, item, title, meta, seconds, plays), exactly as the account table keeps it.
 * - summarize(rows, year): everything the recap shows, from those rows. */
const WrappedCore = (() => {
  const CONTENT = ['movie', 'series', 'live', 'platform', 'youtube', 'music', 'video'];
  const HELPERS = ['hour', 'room', 'people'];
  const PLAY_AFTER = { music: 30, default: 60 }; // a play counts once this many seconds were watched or heard
  const str = (v, n = 200) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);
  const pad = (n) => String(n).padStart(2, '0');
  /** The local day of a time, 'YYYY-MM-DD'. */
  const dayOf = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

  /** "Name S01E02" / "Name 1x02" → series name, or null. */
  function seriesName(title) {
    const s = String(title || '');
    const m = s.match(/^(.*?)[\s._\-|·:]*\bS(\d{1,3})[\s._-]*E(\d{1,4})\b/i) || s.match(/^(.*?)[\s._\-|·:]*\b(\d{1,2})x(\d{1,3})\b/i);
    if (!m) return null;
    let n = m[1].trim().replace(/\s*\.{2,}.*$/, '');
    if (!/\s/.test(n) && /\./.test(n)) n = n.replace(/\./g, ' ');
    n = n.replace(/[\s\-|·:_]+$/, '').trim();
    return n || null;
  }
  const keyName = (s) => str(s, 200).toLowerCase();

  /** What a source playing in Sahra is, for the record. extra: { channel } (a YouTube video's channel). */
  /** A picture's web address (http or https only), or ''. */
  function pic(u) { const v = str(u, 400); return /^https?:\/\//i.test(v) ? v : ''; }
  function kindOf(source, extra = {}) {
    if (!source || typeof source !== 'object') return null;
    const title = str(source.title);
    if (source.kind === 'music') {
      if (!source.videoId) return null;
      return { cat: 'music', item: str(source.videoId, 60), title, meta: clean({ a: str(source.artist, 120), art: str(source.art, 400) }) };
    }
    if (source.kind === 'iptv') {
      const img = clean({ img: pic(source.image) });
      if (source.live || source.streamType === 'live') return title ? { cat: 'live', item: keyName(title), title, meta: img } : null;
      if (source.streamType === 'episode' || source.seriesId) {
        const name = str(source.seriesName) || seriesName(title) || title;
        return name ? { cat: 'series', item: keyName(name), title: name, meta: img, part: keyName(title) } : null;
      }
      const sn = seriesName(title);
      if (sn) return { cat: 'series', item: keyName(sn), title: sn, meta: img, part: keyName(title) };
      return title ? { cat: 'movie', item: keyName(title), title, meta: img } : null;
    }
    if (source.yt) {
      const id = typeof source.yt === 'string' ? source.yt : (source.yt.id || source.yt.videoId || '');
      if (!id && !title) return null;
      return { cat: 'youtube', item: str(id || keyName(title), 60), title, meta: clean({ ch: str(extra.channel, 120) }) };
    }
    if (source.platform || source.page) {
      const page = source.page || {};
      const name = str(page.title || title);
      if (!name) return null;
      const pf = str(source.platform || page.platform, 40);
      const sn = seriesName(name);
      const img = pic(page.image || source.image);
      return sn ? { cat: 'series', item: keyName(sn), title: sn, meta: clean({ pf, img }), part: keyName(name) } : { cat: 'platform', item: keyName(name), title: name, meta: clean({ pf, img }) };
    }
    if (source.kind === 'media' || source.kind === 'web' || source.kind === 'file' || source.kind === 'local') {
      if (!title) return null;
      const sn = seriesName(title);
      return sn ? { cat: 'series', item: keyName(sn), title: sn, meta: {}, part: keyName(title) } : { cat: 'video', item: keyName(title), title, meta: {} };
    }
    return null;
  }
  function clean(o) { const out = {}; for (const [k, v] of Object.entries(o)) if (v !== '' && v != null) out[k] = v; return out; }

  /* ---------- The record on this device ---------- */
  const KEY = 'sahra.activity.v1';
  const MAX_PENDING = 6000; // rows waiting for the account (about two months of heavy use offline)
  const MAX_LOCAL = 12000; // rows of someone signed out (a year and a bit)
  function createLedger(storage) {
    const store = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
    const load = () => {
      try {
        const s = JSON.parse(store.getItem(KEY) || 'null');
        if (s && typeof s === 'object') return { pending: s.pending && typeof s.pending === 'object' ? s.pending : {}, local: s.local && typeof s.local === 'object' ? s.local : {}, merged: s.merged && typeof s.merged === 'object' ? s.merged : {}, seeded: s.seeded && typeof s.seeded === 'object' ? s.seeded : {} };
      } catch {}
      return { pending: {}, local: {}, merged: {}, seeded: {} };
    };
    const trim = (box, max) => {
      const keys = Object.keys(box);
      if (keys.length <= max) return;
      keys.sort(); // oldest days first ('YYYY-MM-DD|...')
      for (const k of keys.slice(0, keys.length - max)) delete box[k];
    };
    const save = (s) => {
      trim(s.pending, MAX_PENDING); trim(s.local, MAX_LOCAL);
      try { store.setItem(KEY, JSON.stringify(s)); } catch {}
    };
    const keyOf = (r) => `${r.d}|${r.c}|${r.i}`;
    function addTo(box, r) {
      const k = keyOf(r);
      const o = box[k] || (box[k] = { d: r.d, c: r.c, i: r.i, t: '', m: {}, s: 0, p: 0 });
      o.s = Math.round((o.s + (r.s || 0)) * 10) / 10;
      o.p += r.p || 0;
      if (r.t) o.t = r.t;
      if (r.m && Object.keys(r.m).length) o.m = { ...o.m, ...r.m };
    }
    return {
      load, keyOf,
      /** Add rows: to the account's queue when signed in, to the device's own record otherwise. */
      add(rows, signedIn) {
        const s = load();
        for (const r of rows) addTo(signedIn ? s.pending : s.local, r);
        save(s);
      },
      /** Up to n rows waiting for the account, whole seconds (the rest stays for next time). */
      batch(n = 400) {
        const s = load();
        return Object.values(s.pending).filter((r) => r.s >= 1 || r.p > 0).slice(0, n).map((r) => ({ ...r, s: Math.floor(r.s) }));
      },
      /** Those rows reached the account: take what was sent off the queue. */
      sent(rows) {
        const s = load();
        for (const r of rows) {
          const k = keyOf(r), o = s.pending[k];
          if (!o) continue;
          o.s = Math.round((o.s - r.s) * 10) / 10; o.p -= r.p;
          if (o.s < 0.05 && o.p <= 0) delete s.pending[k];
        }
        save(s);
      },
      /** First sign-in of this account on this device: what was recorded signed out goes to the account too. */
      mergeLocalInto(uid) {
        const s = load();
        if (!uid || s.merged[uid]) return 0;
        const rows = Object.values(s.local);
        for (const r of rows) addTo(s.pending, r);
        s.merged[uid] = 1;
        save(s);
        return rows.length;
      },
      /** Months of listening that the music player counted before the record existed (MusicStats): added once,
       *  as estimates on the first of each month (they count toward totals and top songs, not toward days). */
      seedMusic(owner, months, signedIn) {
        const s = load();
        if (!owner || s.seeded[owner]) return 0;
        const box = signedIn ? s.pending : s.local;
        let n = 0;
        for (const [ym, m] of Object.entries(months || {})) {
          if (!/^\d{4}-\d{2}$/.test(ym) || !m || typeof m.songs !== 'object') continue;
          for (const [id, e] of Object.entries(m.songs)) {
            if (!e || !(e.sec >= 1)) continue;
            addTo(box, { d: `${ym}-01`, c: 'music', i: str(id, 60), t: str(e.title), m: clean({ a: str(e.artist, 120), art: str(e.art, 400), est: 1 }), s: Math.round(e.sec), p: e.n || 0 });
            n++;
          }
        }
        s.seeded[owner] = 1;
        save(s);
        return n;
      },
      /** Every row this device holds for a year: the queue (signed in) or the device's record (signed out). */
      rows(year, signedIn) {
        const s = load();
        const box = signedIn ? s.pending : s.local;
        return Object.values(box).filter((r) => !year || String(r.d).startsWith(String(year)));
      },
      /** Forget everything recorded on this device. */
      clear() { const s = load(); s.pending = {}; s.local = {}; save(s); },
    };
  }

  /** Rows from several places (the account and this device's queue) as one list, same rows added up. */
  function mergeRows(...lists) {
    const out = new Map();
    for (const list of lists) for (const r of list || []) {
      const k = `${r.d}|${r.c}|${r.i}`;
      const o = out.get(k);
      if (!o) { out.set(k, { d: r.d, c: r.c, i: r.i, t: r.t || '', m: { ...(r.m || {}) }, s: Number(r.s) || 0, p: Number(r.p) || 0 }); continue; }
      o.s += Number(r.s) || 0; o.p += Number(r.p) || 0;
      if (r.t) o.t = r.t;
      if (r.m) o.m = { ...o.m, ...r.m };
    }
    return [...out.values()];
  }

  /** A row from the account table ({ day, cat, item, title, meta, sec, plays }) as a ledger row. */
  const fromDb = (r) => ({ d: String(r.day).slice(0, 10), c: r.cat, i: r.item, t: r.title || '', m: r.meta || {}, s: r.sec || 0, p: r.plays || 0 });

  /* ---------- The recap ---------- */
  function top(map, n) { return [...map.values()].sort((a, b) => (b.sec - a.sec) || (b.plays - a.plays)).slice(0, n); }
  function bump(map, key, title, r, extra) {
    if (!key) return null;
    const o = map.get(key) || { key, title: title || key, sec: 0, plays: 0, days: new Set(), ...(extra || {}) };
    o.sec += r.s; o.plays += r.p;
    if (title) o.title = title;
    if (!r.m?.est) {
      o.days.add(r.d);
      if (!o.first || r.d < o.first) o.first = r.d;
      if (!o.best || r.s > o.best.sec) o.best = { day: r.d, sec: r.s }; // the most time on one day
      if (r.p > 0 && (!o.repeat || r.p > o.repeat.n)) o.repeat = { day: r.d, n: r.p }; // the most plays on one day
    }
    if (r.m?.art && !o.art) o.art = r.m.art;
    if (r.m?.a && !o.artist) o.artist = r.m.a;
    if (r.m?.pf && !o.platform) o.platform = r.m.pf;
    if (r.m?.img && !o.img) o.img = r.m.img;
    if (r.m?.ch && !o.channel) o.channel = r.m.ch;
    map.set(key, o);
    return o;
  }
  /** Inside a group (an artist, a channel, a platform): the things in it, to count them and find its top one. */
  function within(o, r) {
    if (!o) return;
    if (!o.subs) o.subs = new Map();
    const x = o.subs.get(r.i) || { key: r.i, title: r.t || r.i, sec: 0, plays: 0 };
    x.sec += r.s; x.plays += r.p;
    if (r.t) x.title = r.t;
    if (r.m?.art && !x.art) x.art = r.m.art;
    if (r.m?.img && !x.img) x.img = r.m.img;
    o.subs.set(r.i, x);
  }
  const plain = (list) => list.map((o) => {
    const { subs, ...rest } = o;
    const out = { ...rest, days: o.days ? o.days.size : 0 };
    if (subs) {
      out.n = subs.size;
      const ranked = [...subs.values()].sort((a, b) => (b.sec - a.sec) || (b.plays - a.plays));
      out.top = ranked[0] || null;
      out.items = ranked.slice(0, 8);
    }
    return out;
  });
  /** Morning, afternoon, evening and night shares of 24 hourly seconds. */
  function dayParts(h) {
    const sum = (a, b) => h.slice(a, b).reduce((x, y) => x + y, 0);
    return { morning: sum(5, 12), afternoon: sum(12, 17), evening: sum(17, 22), night: sum(22, 24) + sum(0, 5) };
  }

  /** Everything the recap shows for a year (a number like 2026), from ledger rows. */
  function summarize(rows, year) {
    const y = String(year);
    const mine = (rows || []).filter((r) => String(r.d).startsWith(y));
    const byCat = Object.fromEntries(CONTENT.map((c) => [c, 0]));
    const items = Object.fromEntries(CONTENT.map((c) => [c, new Map()]));
    const artists = new Map(), ytChannels = new Map(), platforms = new Map(), people = new Map();
    const rooms = new Set();
    const months = Array(12).fill(0), hours = Array(24).fill(0);
    const monthsBy = Object.fromEntries(CONTENT.map((c) => [c, Array(12).fill(0)]));
    const hoursBy = Object.fromEntries(CONTENT.map((c) => [c, Array(24).fill(0)]));
    const days = new Map(); // day → seconds (measured days only)
    let total = 0, plays = 0, roomSec = 0;
    for (const r of mine) {
      if (!(r.s > 0) && !(r.p > 0)) continue;
      if (r.c === 'hour') { // "23", or "23|music" for the hour of one kind of thing
        const [hs, kind] = String(r.i).split('|');
        const h = Number(hs);
        if (h >= 0 && h < 24) { hours[h] += r.s; if (hoursBy[kind]) hoursBy[kind][h] += r.s; }
        continue;
      }
      if (r.c === 'room') { rooms.add(r.i); roomSec += r.s; continue; }
      if (r.c === 'people') { bump(people, r.i, r.t, r); continue; }
      if (!CONTENT.includes(r.c)) continue;
      total += r.s; plays += r.p; byCat[r.c] += r.s;
      const mo = Number(String(r.d).slice(5, 7)) - 1;
      if (mo >= 0 && mo < 12) { months[mo] += r.s; monthsBy[r.c][mo] += r.s; }
      if (!r.m?.est) days.set(r.d, (days.get(r.d) || 0) + r.s);
      bump(items[r.c], r.i, r.t, r);
      if (r.c === 'music' && r.m?.a) within(bump(artists, keyName(r.m.a), r.m.a, { ...r, m: { ...r.m, art: undefined } }), r);
      if (r.c === 'youtube' && r.m?.ch) within(bump(ytChannels, keyName(r.m.ch), r.m.ch, { ...r, m: { ...r.m, img: undefined } }), r);
      if (r.m?.pf) within(bump(platforms, keyName(r.m.pf), r.m.pf, { ...r, m: { ...r.m, img: undefined } }), r);
    }
    // Longest run of days in a row with something watched or heard (a minute at least).
    const active = [...days.entries()].filter(([, s]) => s >= 60).map(([d]) => d).sort();
    let streak = 0, run = 0, prev = null, streakEnd = null;
    for (const d of active) {
      const t = Date.parse(d + 'T12:00:00Z');
      run = prev != null && Math.round((t - prev) / 86400000) === 1 ? run + 1 : 1;
      if (run > streak) { streak = run; streakEnd = d; }
      prev = t;
    }
    let busiestDay = null;
    for (const [d, s] of days) if (!busiestDay || s > busiestDay.sec) busiestDay = { day: d, sec: s };
    const busiestMonth = months.some((s) => s > 0) ? months.indexOf(Math.max(...months)) : -1;
    const hourTotal = hours.reduce((a, b) => a + b, 0);
    const peakHour = hourTotal > 0 ? hours.indexOf(Math.max(...hours)) : -1;
    const night = hours.slice(0, 5).reduce((a, b) => a + b, 0) + hours[23];
    // Songs heard for the first time, month by month (the year's discoveries).
    const found = Array(12).fill(0);
    for (const o of items.music.values()) if (o.first) found[Number(o.first.slice(5, 7)) - 1] += 1;
    const per = (c) => ({
      months: monthsBy[c], hours: hoursBy[c], parts: dayParts(hoursBy[c]),
      plays: [...items[c].values()].reduce((a, o) => a + o.plays, 0),
      days: new Set([...items[c].values()].flatMap((o) => [...o.days])).size,
    });
    const out = {
      year: Number(year), total, plays, byCat,
      activeDays: active.length, streak, streakEnd, busiestDay, busiestMonth, months, hours, peakHour,
      nightShare: hourTotal ? night / hourTotal : 0,
      series: plain(top(items.series, 5)), movies: plain(top(items.movie, 5)), live: plain(top(items.live, 5)),
      platformTitles: plain(top(items.platform, 5)), videos: plain(top(items.youtube, 5)), songs: plain(top(items.music, 5)),
      artists: plain(top(artists, 5)), ytChannels: plain(top(ytChannels, 5)), platforms: plain(top(platforms, 5)),
      other: plain(top(items.video, 5)),
      roomSec, rooms: rooms.size, people: plain(top(people, 5)),
      counts: Object.fromEntries(CONTENT.map((c) => [c, items[c].size])),
      artistsN: artists.size, ytChannelsN: ytChannels.size,
      by: Object.fromEntries(CONTENT.map((c) => [c, per(c)])),
      found,
      rewatched: [...items.movie.values()].filter((o) => o.plays >= 2).length,
    };
    out.persona = persona(out);
    return out;
  }

  /** The recap's "who you were this year", from the shares of time. */
  function persona(s) {
    if (!(s.total >= 600)) return 'starter';
    const share = (sec) => sec / s.total;
    if (s.roomSec >= 0.4 * s.total && s.people.length) return 'social';
    if (s.nightShare >= 0.45) return 'owl';
    const films = s.byCat.movie + s.byCat.platform;
    const ranked = [
      ['binger', share(s.byCat.series)], ['cinephile', share(films)], ['dj', share(s.byCat.music)],
      ['tuber', share(s.byCat.youtube)], ['live', share(s.byCat.live)],
    ].sort((a, b) => b[1] - a[1]);
    return ranked[0][1] >= 0.4 ? ranked[0][0] : 'explorer';
  }

  /** The recap is offered on the home screen from December 1 to January 31 (for the year that is ending). */
  function seasonYear(now = new Date()) {
    const m = now.getMonth();
    if (m === 11) return now.getFullYear();
    if (m === 0) return now.getFullYear() - 1;
    return null;
  }

  const api = { dayParts, CONTENT, HELPERS, PLAY_AFTER, KEY, dayOf, seriesName, kindOf, createLedger, mergeRows, fromDb, summarize, persona, seasonYear, str };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  return api;
})();
