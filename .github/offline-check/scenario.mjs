// Temporary (removed before merge): the offline-songs check, shared by the desktop and Android drivers.
// It drives the real app page over the DevTools protocol: saves many songs (single songs, an album, a
// playlist, liked songs, smart downloads), waits for every file, then (with no internet) plays them.
import fs from 'node:fs';
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));
/** A picture printed into the log in pieces (the log is what can be read back). */
export function printImage(name, buf) {
  const b = buf.toString('base64');
  for (let i = 0; i < b.length; i += 2000) console.log(`IMG ${name} ${String(i / 2000).padStart(4, '0')} ${b.slice(i, i + 2000)}`);
}
export const note = (...a) => console.log(a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' '));

/** A DevTools connection to a page: ev(fn, arg) runs fn in the page and returns its value. */
export async function connect(wsUrl, { onEvent } = {}) {
  const ws = new WebSocket(wsUrl);
  await new Promise((r, j) => { ws.addEventListener('open', r, { once: true }); ws.addEventListener('error', j, { once: true }); });
  let seq = 0; const pend = new Map();
  ws.addEventListener('message', (m) => {
    const d = JSON.parse(m.data);
    if (d.id && pend.has(d.id)) { pend.get(d.id)(d); pend.delete(d.id); return; }
    if (d.method === 'Runtime.exceptionThrown') note('PAGEERROR', JSON.stringify(d.params.exceptionDetails).slice(0, 500));
    else if (d.method === 'Runtime.consoleAPICalled' && (/error|warn/.test(d.params.type) || /\[offline\]/.test(String(d.params.args?.[0]?.value)))) note('CONSOLE', d.params.type, JSON.stringify(d.params.args.map((a) => a.value ?? a.description)).slice(0, 400));
    onEvent?.(d);
  });
  const cmd = (method, params = {}) => new Promise((r) => { const id = ++seq; pend.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
  await cmd('Runtime.enable');
  const ev = async (fn, arg) => {
    const d = await cmd('Runtime.evaluate', { expression: `(${fn})(${JSON.stringify(arg ?? null)})`, awaitPromise: true, returnByValue: true });
    if (d.result?.exceptionDetails) return { EXC: JSON.stringify(d.result.exceptionDetails).slice(0, 600) };
    return d.result?.result?.value;
  };
  return { ev, cmd, close: () => ws.close() };
}

/** Past What's new and the sign-in screen, into the music screen. */
export async function enterMusic(ev) {
  for (let k = 0; k < 30; k++) { if (await ev(() => typeof Offline !== 'undefined' && Offline.ready)) break; await wait(1000); }
  await ev(() => { [...document.querySelectorAll('button')].filter((b) => /^(Skip|تخطي)$/.test(b.textContent.trim()) && b.offsetWidth).forEach((b) => b.click()); });
  await wait(1200);
  await ev(() => document.getElementById('authOffline')?.offsetWidth && document.getElementById('authOffline').click());
  await wait(2500);
  await ev(() => { settings.set({ lang: 'ar' }); App.go('music'); });
  await wait(3000);
  return ev(() => ({ ready: Offline.ready, available: Offline.available(), online: navigator.onLine, screen: App.screen, saved: Offline.count(), ua: navigator.userAgent.slice(0, 120) }));
}

/** GitHub's test machines get no YouTube audio ("confirm you're not a bot"). When that happens, each song's
 * file comes from a small test server on the same machine (server.mjs) instead, through the very same
 * download, storage and playback path; only the address differs. The server answers YouTube's ?range=a-b,
 * Range headers, and some addresses stop working half way, like an expired YouTube address. */
export function standInFiles(base) {
  const dir = process.env.STANDINS || process.env.HOME + '/standins';
  const names = fs.readdirSync(dir).filter((n) => /\.(webm|m4a)$/.test(n)).sort((x, y) => (/^long/.test(y) - /^long/.test(x)) || x.localeCompare(y));
  const list = names.map((n) => ({
    url: `${base}/f/${n}`, size: fs.statSync(dir + '/' + n).size, title: n,
    mimeType: n.endsWith('.webm') ? 'audio/webm; codecs="opus"' : 'audio/mp4; codecs="mp4a.40.2"',
  }));
  note('STANDINS', list.length, list.map((x) => `${x.title} ${Math.round(x.size / 1e5) / 10}MB`));
  return list;
}

/** In the page: YouTube refused the test machine, so each song gets a test file (by its id). */
async function useStandIns(ev, list) {
  return ev((list) => {
    const calls = new Map();
    const firstTwo = (window.__singles || []).slice(0, 2).map((s) => s.videoId);
    Offline.resolve = async (id) => {
      let h = 0; for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
      const k = firstTwo.indexOf(id);
      const x = k >= 0 ? list[k] : list[2 + (h % (list.length - 2))];
      const n = (calls.get(id) || 0) + 1;
      calls.set(id, n);
      // Every fifth song: the first address expires after two pieces. Every fourth: no length given.
      const tok = h % 5 === 0 && n === 1 ? 'x' + id : 'ok' + n;
      return { url: x.url + '?tok=' + tok, mimeType: x.mimeType, size: h % 4 === 0 ? 0 : x.size, duration: 0, loudnessDb: null };
    };
    window.__resolveCalls = calls;
    const n = Offline.failed.size;
    Offline.retryFailed();
    return n;
  }, list);
}

const SINGLES = ['عمرو دياب تملي معاك', 'Adele Hello', 'Baby Shark Pinkfong', 'ام كلثوم انت عمري', 'Imagine Dragons Believer', 'ويجز البخت', 'فيروز كيفك انت', 'Eminem Lose Yourself', 'Queen Bohemian Rhapsody', 'محمد منير الليلة يا سمرة', 'Billie Eilish birds of a feather', 'BTS Dynamite'];

/** Phase 1 (online): save many kinds of things, wait for all of them. */
export async function saveMany(ev, { big = true, shot, standIns } = {}) {
  note('SAVE-START', await ev(async (q) => {
    const out = { singles: [], errors: [] };
    const singles = [];
    for (const s of q) {
      try { const r = await YTM.searchKind(s, 'songs'); if (r.songs[0]) { singles.push(r.songs[0]); out.singles.push(r.songs[0].title + ' / ' + r.songs[0].artist + ' ' + r.songs[0].duration); } else out.errors.push('no result ' + s); } catch (e) { out.errors.push(s + ': ' + e.message); }
    }
    window.__singles = singles;
    Offline.saveSongs(singles);
    return out;
  }, big ? SINGLES : SINGLES.slice(0, 6)));
  // An album, a YouTube playlist, liked songs, and smart downloads.
  note('SAVE-SETS', await ev(async (big) => {
    const out = {};
    try {
      const al = (await YTM.searchKind('Amr Diab Ayamna album', 'albums')).cards[0];
      const d = await YTM.detail(al.browseId);
      await Offline.saveSet('al:' + al.browseId, { kind: 'al', title: d.title, art: d.art, src: { browseId: al.browseId } }, d.songs);
      out.album = { title: d.title, songs: d.songs.length, key: 'al:' + al.browseId };
      window.__albumKey = 'al:' + al.browseId;
    } catch (e) { out.albumError = e.message; }
    if (big) {
      try {
        const pl = (await YTM.searchKind('Arabic hits 2024', 'playlists')).cards[0];
        const songs = (await Music.collectionSongs(pl)).slice(0, 60);
        const pid = pl.playlistId || String(pl.browseId || '').replace(/^VL/, '');
        await Offline.saveSet('yt:' + pid, { kind: 'yt', title: pl.title, src: { playlistId: pl.playlistId, browseId: pl.browseId } }, songs);
        out.playlist = { title: pl.title, songs: songs.length };
      } catch (e) { out.playlistError = e.message; }
    }
    try {
      const top = (await YTM.charts('EG')).top;
      top.slice(0, 3).forEach((s) => MusicUI.lib.setLiked(s, true));
      await Offline.saveSet('liked', { kind: 'liked', title: 'Liked' }, await Offline.likedSongs());
      window.__toLike = top[5];
      MusicUI.toggleLike(top[5]); // a song liked afterwards is saved by itself (liked songs stay in step)
      window.__unlike = top[0];
      out.liked = { first: Offline.idx.sets.liked.ids.length, toLike: top[5]?.title };
    } catch (e) { out.likedError = e.message; }
    if (big) {
      // Listening history for smart downloads: a few plays recorded as if heard.
      (window.__singles || []).slice(0, 4).forEach((s) => { Music.recordHistory(s); MusicUI.stats.play?.(s); });
      Offline.setOpts({ smart: 20 });
      await Offline.refreshAll();
      out.smart = Offline.idx.sets.smart?.ids.length || 0;
    }
    return out;
  }, big));
  await wait(4000);
  const refused = await ev(() => [...Offline.failed.values()].filter((m) => /LOGIN_REQUIRED|UNPLAYABLE|not a bot|isn.t available/i.test(m)).length);
  if (refused) {
    note('YOUTUBE REFUSED THE TEST MACHINE', refused, 'songs: using public-domain recordings for the files');
    note('STANDIN retried', await useStandIns(ev, standIns));
  }
  note('LIKED-SYNC', await ev(() => ({ ids: Offline.idx.sets.liked?.ids.length, hasNew: Offline.idx.sets.liked?.ids.includes(window.__toLike?.videoId) })));
  await ev(() => MusicUI.toggleLike(window.__unlike));
  await wait(4000);
  note('UNLIKE-SYNC', await ev(() => ({ ids: Offline.idx.sets.liked?.ids.length, stillThere: Offline.idx.sets.liked?.ids.includes(window.__unlike?.videoId), song: Offline.entry(window.__unlike?.videoId)?.refs })));
  if (shot) {
    await ev(() => { localStorage.setItem('sahra.musicLib', 'downloads'); Music.renderView('library'); });
    await wait(3000);
    await shot('downloading');
  }
  const t0 = Date.now();
  let last = '';
  for (;;) {
    const st = await ev(() => { const c = OfflineCore.counts(Offline.idx); return { ...c, active: Offline.active.size, queue: Offline.queue.length, failed: Offline.failed.size, why: Offline.waitReason }; });
    const line = JSON.stringify(st);
    if (line !== last) { note('PROGRESS', Math.round((Date.now() - t0) / 1000) + 's', st); last = line; }
    if (!st.active && !st.queue) break;
    if (Date.now() - t0 > 40 * 60e3) { note('TIMEOUT'); break; }
    await wait(5000);
  }
  note('SAVED', await ev(async () => {
    const files = await window.sahra.offline.list();
    const by = new Map(files.map((f) => [f.name, f.bytes]));
    const songs = Object.entries(Offline.idx.songs);
    return {
      took: 0, done: songs.filter(([, e]) => e.done).length, total: songs.length,
      failed: [...Offline.failed.entries()].map(([id, why]) => `${id} ${Offline.entry(id)?.s.title}: ${why}`),
      badSize: songs.filter(([, e]) => e.done && by.get(e.file) !== e.bytes).map(([id, e]) => `${id} ${e.bytes} vs ${by.get(e.file)}`),
      types: songs.reduce((m, [, e]) => { const x = e.file.split('.').pop() || 'none'; m[x] = (m[x] || 0) + 1; return m; }, {}),
      withArt: songs.filter(([, e]) => e.art).length, withLyrics: songs.filter(([, e]) => e.lyrics).length,
      files: files.length, mb: Math.round(files.reduce((n, f) => n + f.bytes, 0) / 1048576),
      longest: songs.map(([, e]) => [e.dur, e.s.title, Math.round(e.bytes / 1048576) + 'MB']).sort((a, b) => b[0] - a[0]).slice(0, 3),
      sets: Object.fromEntries(Object.entries(Offline.idx.sets).map(([k, s]) => [k, OfflineCore.setProgress(Offline.idx, k)])),
      space: await window.sahra.offline.space(),
    };
  }));
  try {
    const st = await (await fetch('https://127.0.0.1:8443/stats')).json();
    delete st.files;
    note('SERVER', st, 'songs asked again after an expired address:', await ev(() => [...(window.__resolveCalls || new Map()).values()].filter((n) => n > 1).length));
  } catch (e) { note('SERVER stats failed', e.message); }
  if (shot) {
    await ev(() => { localStorage.setItem('sahra.musicLib', 'downloads'); Music.renderView('library'); });
    await wait(2500);
    await shot('downloads-done');
  }
}

/** Phase 2 (no internet, app just opened): the downloads show and play, seek, go to the next song. */
export async function playOffline(ev, { shot } = {}) {
  note('OFFLINE-START', await ev(() => ({ online: navigator.onLine, saved: Offline.count(), home: !!document.querySelector('#musicBody .dl-view'), note: document.querySelector('.dl-offline')?.textContent })));
  if (shot) await shot('offline-home');
  const res = await ev(async () => {
    const out = [];
    const songs = Offline.songs();
    const longest = songs.slice().sort((a, b) => (Offline.entry(b.videoId).bytes - Offline.entry(a.videoId).bytes))[0];
    const order = [longest, ...songs.filter((s) => s !== longest)];
    window.__order = order;
    Music.play(order, 0, { keep: true });
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const state = () => { const e = Player.adapter?.engine; const a = e?.cur; return { id: Player.source?.videoId, title: Player.source?.title, src: (a?.src || '').slice(0, 60), t: a ? Math.round(a.currentTime * 10) / 10 : null, paused: a?.paused, err: a?.error?.code || null, ready: a?.readyState, dur: a ? Math.round(a.duration) : null, lyrics: Player.adapter?.lines?.length || 0, plain: !!Player.adapter?.plainLyrics, cover: (Player.adapter?.cover?.style.backgroundImage || '').slice(0, 50) }; };
    await sleep(6000);
    out.push(['start', state()]);
    await sleep(5000);
    out.push(['5s later', state()]);
    const to = Math.min(1800, Math.floor((Player.adapter.engine.cur.duration || 600) * 0.7));
    Player.adapter.seekTo(to); // far into the biggest file
    await sleep(4000);
    out.push(['seek to ' + to + 's', state()]);
    for (let k = 0; k < 3; k++) { Music.next(); await sleep(6000); out.push(['next', state()]); }
    return out;
  });
  if (Array.isArray(res)) for (const r of res) note('PLAY', r); else note('PLAY', res);
  if (shot) await shot('offline-player');
  // A song that is not downloaded is passed over with no internet.
  note('SKIP', await ev(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const saved = Offline.songs()[1];
    const notSaved = { videoId: 'dQw4w9WgXcQ', title: 'Not downloaded', artist: 'x' };
    Music.play([notSaved, saved], 0, { keep: true });
    await sleep(15000);
    return { now: Player.source?.videoId, expected: saved.videoId, ok: Player.source?.videoId === saved.videoId, t: Player.adapter?.engine?.cur?.currentTime };
  }));
  await ev(() => { localStorage.setItem('sahra.musicLib', 'downloads'); Music.renderView('library'); });
  await wait(2500);
  if (shot) await shot('offline-downloads');
}

/** Phase 3: removing a song and a whole list deletes their files. */
export async function removeSome(ev) {
  note('REMOVE', await ev(async () => {
    const names = async () => new Set((await window.sahra.offline.list()).map((f) => f.name));
    const before = (await names()).size;
    const one = window.__order?.[2] || Offline.songs()[2];
    await Offline.removeSong(one.videoId);
    await new Promise((r) => setTimeout(r, 800));
    const after1 = await names();
    const key = window.__albumKey || Object.keys(Offline.idx.sets).find((k) => k.startsWith('al:'));
    const ids = Offline.idx.sets[key]?.ids || [];
    await Offline.removeSet(key);
    await new Promise((r) => setTimeout(r, 800));
    const after2 = await names();
    return { before, songGone: ![...after1].some((n) => n.startsWith(one.videoId + '.')), setRemoved: !Offline.idx.sets[key], albumFilesLeft: ids.filter((id) => [...after2].some((n) => n.startsWith(id + '.')) && !Offline.entry(id)).length, after: after2.size, saved: Offline.count() };
  }));
}
