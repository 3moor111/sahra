/* Songs saved for playing with no internet, inside Sahra only (like YouTube Music's downloads): never a
 * file for the user to take out. The files live in Sahra's own folder (offline-store.js on the desktop,
 * OfflineStore.java on Android) and play through sahra-song:// or http://localhost/_offline/.
 *
 * What can be saved, as in YouTube Music: one song, a whole album, a YouTube playlist, a Sahra playlist,
 * all your liked songs (kept in step: a song you like is saved, one you unlike is removed), and smart
 * downloads (songs picked from what you listen to, refreshed every day). Settings: quality, Wi-Fi only,
 * smart downloads on/off and how many. The Downloads part of the music library shows them all.
 * The pure parts (refs, list sync, smart picks) are in offline-core.js. */

Object.assign(I18N.ar, {
  'off.download': 'تحميل', 'off.downloaded': 'متحملة', 'off.downloading': 'بتتحمل…', 'off.waiting': 'مستنية دورها', 'off.remove': 'شيل التحميل', 'off.removed': 'اتشال التحميل',
  'off.cancel': 'وقف التحميل', 'off.title': 'التحميلات', 'off.chip': 'التحميلات', 'off.songsN': '{n} أغنية', 'off.of': '{a} من {b}',
  'off.saved': 'هتتحمل وتشتغل من غير نت', 'off.savedN': '{n} أغنية هتتحمل وتشتغل من غير نت', 'off.savedSet': '«{p}» هتتحمل كلها وتفضل متحدثة',
  'off.none': 'لسه مفيش أغاني متحملة. دوس «تحميل» في أي ألبوم أو قائمة أو على ⋯ جنب أي أغنية، وهتشتغل من غير نت جوا سهرة.',
  'off.offlineNote': 'إنت من غير نت دلوقتي. دي الأغاني المتحملة، وبتشتغل عادي.', 'off.offlineToast': 'إنت من غير نت. الأغاني المتحملة شغالة عادي.',
  'off.cantPlay': 'الأغنية دي مش متحملة ومفيش نت، فهعدّيها', 'off.storage': '{used} للتحميلات · {free} فاضية على الجهاز',
  'off.progress': 'بيتحمل {n} أغنية', 'off.pause': 'وقف مؤقت', 'off.resume': 'كمّل', 'off.paused': 'التحميل واقف مؤقتًا',
  'off.waitNet': 'مستني النت عشان يكمل التحميل', 'off.waitWifi': 'مستني واي فاي (التحميل على واي فاي بس)', 'off.useData': 'حمّل على باقة الموبايل المرة دي',
  'off.failedN': '{n} أغنية معرفتش أحملها', 'off.retry': 'جرب تاني', 'off.lists': 'القوائم المتحملة', 'off.songs': 'كل الأغاني المتحملة',
  'off.settings': 'إعدادات التحميل', 'off.quality': 'جودة التحميل', 'off.q.high': 'عالية', 'off.q.normal': 'عادية', 'off.q.low': 'قليلة (مساحة أقل)',
  'off.wifiOnly': 'حمّل على واي فاي بس', 'off.smart': 'التحميل الذكي', 'off.smartOff': 'مقفول', 'off.smartN': '{n} أغنية',
  'off.smartTitle': 'تحميلات ذكية', 'off.smartSub': 'أغاني من اللي بتسمعه، بتتحدث كل يوم', 'off.smartOn': 'التحميل الذكي شغال: {n} أغنية من اللي بتسمعه',
  'off.deleteAll': 'امسح كل التحميلات', 'off.deleteAllQ': 'أمسح كل الأغاني المتحملة ({n})؟', 'off.deleteYes': 'أيوه، امسحها كلها', 'off.deletedAll': 'اتمسحت كل التحميلات',
  'off.removeSet': 'شيل تحميل «{p}»', 'off.setDone': 'متحملة', 'off.setSaving': '{a} من {b}', 'off.liked': 'الأغاني اللي عجبتك',
  'off.noRoom': 'الجهاز مفيهوش مساحة كفاية، فوقفت التحميل', 'off.notHere': 'التحميل مش متاح في النسخة دي من سهرة', 'off.qualityNext': 'الجودة الجديدة للتحميلات الجاية',
  'off.keepNote': 'الأغاني المتحملة بتفضل جوا سهرة بس، وبتشتغل من غير نت.', 'off.removeAllSongs': 'شيل تحميل كل الأغاني دي',
});
Object.assign(I18N.en, {
  'off.download': 'Download', 'off.downloaded': 'Downloaded', 'off.downloading': 'Downloading…', 'off.waiting': 'Waiting', 'off.remove': 'Remove download', 'off.removed': 'Download removed',
  'off.cancel': 'Stop downloading', 'off.title': 'Downloads', 'off.chip': 'Downloads', 'off.songsN': '{n} songs', 'off.of': '{a} of {b}',
  'off.saved': 'Downloading, so it plays with no internet', 'off.savedN': 'Downloading {n} songs, so they play with no internet', 'off.savedSet': 'Downloading all of “{p}”, and keeping it up to date',
  'off.none': 'No downloads yet. Press “Download” on any album or playlist, or in the ⋯ menu of a song, and it plays in Sahra with no internet.',
  'off.offlineNote': "You're offline. These are your downloads, and they play as usual.", 'off.offlineToast': "You're offline. Your downloads still play.",
  'off.cantPlay': "This song isn't downloaded and there's no internet, so I skipped it", 'off.storage': '{used} of downloads · {free} free on this device',
  'off.progress': 'Downloading {n} songs', 'off.pause': 'Pause', 'off.resume': 'Resume', 'off.paused': 'Downloads paused',
  'off.waitNet': 'Waiting for the internet to carry on', 'off.waitWifi': 'Waiting for Wi-Fi (downloads use Wi-Fi only)', 'off.useData': 'Use mobile data this time',
  'off.failedN': "{n} songs couldn't be downloaded", 'off.retry': 'Try again', 'off.lists': 'Downloaded lists', 'off.songs': 'All downloaded songs',
  'off.settings': 'Download settings', 'off.quality': 'Download quality', 'off.q.high': 'High', 'off.q.normal': 'Normal', 'off.q.low': 'Low (less space)',
  'off.wifiOnly': 'Download over Wi-Fi only', 'off.smart': 'Smart downloads', 'off.smartOff': 'Off', 'off.smartN': '{n} songs',
  'off.smartTitle': 'Smart downloads', 'off.smartSub': 'Songs from what you listen to, refreshed every day', 'off.smartOn': 'Smart downloads on: {n} songs from what you listen to',
  'off.deleteAll': 'Delete all downloads', 'off.deleteAllQ': 'Delete all {n} downloaded songs?', 'off.deleteYes': 'Yes, delete them all', 'off.deletedAll': 'All downloads deleted',
  'off.removeSet': 'Remove download of “{p}”', 'off.setDone': 'Downloaded', 'off.setSaving': '{a} of {b}', 'off.liked': 'Liked songs',
  'off.noRoom': 'There is not enough space on this device, so downloads stopped', 'off.notHere': "Downloads aren't available in this version of Sahra", 'off.qualityNext': 'The new quality is for the next downloads',
  'off.keepNote': 'Downloaded songs stay inside Sahra and play with no internet.', 'off.removeAllSongs': 'Remove the download of all these songs',
});

const Offline = {
  idx: OfflineCore.emptyIndex(),
  ready: false,
  queue: [], // ids to download, in order
  active: new Map(), // id -> { name, bytes, total }
  failed: new Map(), // id -> reason
  paused: false,
  useDataOnce: false,
  net: { online: true, metered: false, at: 0 },
  subs: new Set(),
  api() { return window.sahra?.offline || null; },
  available() { return !!this.api(); },
  log(...a) { try { console.log('[offline]', ...a); } catch {} },

  /* ---------- Settings ---------- */
  opts() {
    const s = settings.get();
    return {
      quality: ['high', 'normal', 'low'].includes(s.offlineQuality) ? s.offlineQuality : 'high',
      wifiOnly: s.offlineWifiOnly === true,
      smart: [0, 20, 50, 100, 200, 500].includes(s.offlineSmart) ? s.offlineSmart : 0,
    };
  },
  setOpts(patch) {
    const map = { quality: 'offlineQuality', wifiOnly: 'offlineWifiOnly', smart: 'offlineSmart' };
    settings.set(Object.fromEntries(Object.entries(patch).map(([k, v]) => [map[k], v])));
    this.emit();
    this.pump();
  },

  /* ---------- Start ---------- */
  async init() {
    const api = this.api();
    if (!api || this.ready) return;
    try {
      const text = await api.read('index.json');
      if (text) this.idx = OfflineCore.normalize(JSON.parse(text));
    } catch (e) { this.log('index unreadable', e?.message); }
    // A song is saved only if its file is really there (a cleaned folder, a crash mid-save).
    try {
      const files = new Map((await api.list()).map((f) => [f.name, f.bytes]));
      for (const [id, e] of Object.entries(this.idx.songs)) {
        if (e.done && !files.get(e.file)) { e.done = false; e.file = ''; }
        if (e.art && !files.has(e.art)) e.art = '';
        if (e.lyrics && !files.has(id + '.lyrics.json')) e.lyrics = false;
      }
      // Files no song holds any more (removed while a save was running) are cleaned up.
      const keep = new Set(['index.json']);
      for (const [id, e] of Object.entries(this.idx.songs)) { keep.add(e.file); keep.add(e.art); keep.add(id + '.lyrics.json'); }
      const stray = [...files.keys()].filter((n) => !keep.has(n) && !n.endsWith('.part') && !n.endsWith('.tmp'));
      const ids = new Set(Object.keys(this.idx.songs));
      const parts = [...files.keys()].filter((n) => n.endsWith('.part') && !ids.has(n.split('.')[0]));
      if (stray.length || parts.length) api.remove([...stray, ...parts]).catch(() => {});
    } catch {}
    this.ready = true;
    for (const [id, e] of Object.entries(this.idx.songs)) if (!e.done) this.queue.push(id);
    api.onProgress?.((p) => this.onProgress(p));
    window.addEventListener('online', () => { this.net.at = 0; this.emit(); this.pump(); this.refreshAll(); });
    window.addEventListener('offline', () => { this.net = { online: false, metered: false, at: Date.now() }; this.emit(); this.onWentOffline(); });
    this.patchPlayer();
    this.emit();
    this.pump();
    setTimeout(() => this.refreshAll(), 8000); // keep saved lists in step, once the app has settled
    setInterval(() => this.refreshAll(), 3 * 3600e3);
  },

  /* ---------- Asking what is saved ---------- */
  entry(id) { return id ? this.idx.songs[id] : null; },
  has(id) { return !!this.entry(id)?.done; },
  count() { return OfflineCore.counts(this.idx).done; },
  state(id) {
    const e = this.entry(id);
    if (!e) return null;
    if (e.done) return 'done';
    if (this.active.has(id)) return 'saving';
    if (this.failed.has(id)) return 'failed';
    return 'waiting';
  },
  percent(id) {
    const a = this.active.get(id);
    return a && a.total > 0 ? Math.min(99, Math.floor((a.bytes / a.total) * 100)) : 0;
  },
  /** The song as a stream the audio player can play: the saved file. */
  stream(id) {
    const e = this.entry(id);
    return { url: this.api().url(e.file), loudnessDb: e.ldb, duration: e.dur, offline: true };
  },
  /** The saved picture of a song, or its own address. */
  artOf(s) {
    const e = this.entry(s?.videoId);
    return e?.art ? this.api().url(e.art) : (s?.art || '');
  },
  /** Saved songs, newest first. */
  songs() {
    return Object.values(this.idx.songs).filter((e) => e.done).sort((a, b) => b.at - a.at).map((e) => e.s);
  },
  /** Is the device online (as far as the system says), and may downloads run now? */
  async network() {
    if (Date.now() - this.net.at < 10000) return this.net;
    let n = { online: navigator.onLine, metered: false };
    try { n = { ...n, ...(await this.api().network()) }; } catch {}
    this.net = { ...n, at: Date.now() };
    return this.net;
  },
  async blocked() {
    if (this.paused) return 'paused';
    const n = await this.network();
    if (!n.online) return 'net';
    if (this.opts().wifiOnly && n.metered && !this.useDataOnce) return 'wifi';
    return '';
  },

  /* ---------- Changes ---------- */
  on(fn) { this.subs.add(fn); return () => this.subs.delete(fn); },
  emit(ids) {
    clearTimeout(this.emitT);
    if (!ids) this.emitIds = null; // everything
    else if (this.emitIds !== null) this.emitIds = [...(this.emitIds || []), ...ids];
    this.emitT = setTimeout(() => {
      const list = this.emitIds;
      this.emitIds = undefined;
      this.paintRows(list);
      for (const fn of this.subs) { try { fn(); } catch {} }
    }, 120);
  },
  saveIndex() {
    clearTimeout(this.saveT);
    this.saveT = setTimeout(() => {
      this.api()?.write('index.json', JSON.stringify(this.idx)).catch((e) => this.log('index save failed', e?.message));
    }, 400);
  },

  /* ---------- Saving and removing ---------- */
  enqueue(ids) {
    for (const id of ids) { this.failed.delete(id); if (!this.queue.includes(id) && !this.active.has(id)) this.queue.push(id); }
    this.saveIndex();
    this.emit(ids);
    this.pump();
  },
  /** Save songs by themselves (the ⋯ menu, a song's own button). */
  saveSongs(songs) {
    if (!this.available()) return toast(t('off.notHere'));
    songs = songs.filter((s) => s?.videoId);
    for (const s of songs) for (const set of Object.values(this.idx.sets)) set.skip = set.skip.filter((x) => x !== s.videoId);
    const fresh = OfflineCore.addRefs(this.idx, songs, 'one');
    this.enqueue(fresh);
    this.saveIndex();
    this.emit(songs.map((s) => s.videoId));
    toast(songs.length > 1 ? t('off.savedN', { n: songs.length }) : t('off.saved'), 2400);
  },
  /** Remove a song from the device, whatever list saved it. */
  async removeSong(id) {
    const e = this.entry(id);
    if (!e) return;
    OfflineCore.removeSong(this.idx, id);
    await this.deleteFiles([id], [e]);
    this.saveIndex();
    this.emit([id]);
  },
  async deleteFiles(ids, entries = []) {
    const api = this.api();
    const names = [];
    ids.forEach((id, i) => {
      this.queue = this.queue.filter((x) => x !== id);
      this.failed.delete(id);
      if (this.active.has(id)) { api.abort(this.active.get(id).name).catch(() => {}); this.active.get(id).cancelled = true; }
      const e = entries[i];
      for (const x of ['m4a', 'webm', 'mp3', 'ogg']) names.push(id + '.' + x); // remove() takes the .part with each
      names.push(id + '.jpg', id + '.lyrics.json');
      if (e?.file && !names.includes(e.file)) names.push(e.file);
    });
    if (names.length) await api.remove(names).catch(() => {});
  },
  async dropIds(ids) {
    if (!ids.length) return;
    await this.deleteFiles(ids);
  },

  /** A saved list: liked songs, a Sahra playlist, a YouTube playlist, an album, smart downloads. */
  setKey(kind, id) { return kind === 'liked' || kind === 'smart' ? kind : kind + ':' + id; },
  async saveSet(key, meta, songs) {
    if (!this.available()) return toast(t('off.notHere'));
    const { added, gone } = OfflineCore.syncSet(this.idx, key, meta, songs);
    this.enqueue(added);
    await this.dropIds(gone);
    this.saveIndex();
    this.emit(this.idx.sets[key]?.ids || []);
    return { added, gone };
  },
  async removeSet(key) {
    const ids = this.idx.sets[key]?.ids || [];
    const gone = OfflineCore.dropSet(this.idx, key);
    await this.dropIds(gone);
    this.saveIndex();
    this.emit(ids);
  },
  async removeAll() {
    const ids = Object.keys(this.idx.songs);
    for (const a of this.active.values()) a.cancelled = true;
    for (const a of this.active.values()) this.api().abort(a.name).catch(() => {});
    this.queue = [];
    this.failed.clear();
    this.idx = OfflineCore.emptyIndex();
    const names = (await this.api().list().catch(() => [])).map((f) => f.name).filter((n) => n !== 'index.json');
    if (names.length) await this.api().remove(names).catch(() => {});
    this.saveIndex();
    this.emit(ids);
  },

  /* ---------- The download worker ---------- */
  async pump() {
    if (!this.ready || this.pumping) return;
    this.pumping = true;
    try {
      const max = document.documentElement.classList.contains('android') || /Android/i.test(navigator.userAgent) ? 2 : 3;
      while (this.queue.length && this.active.size < max) {
        const why = await this.blocked();
        if (why) { this.waitReason = why; break; }
        this.waitReason = '';
        const id = this.queue.shift();
        if (!this.entry(id) || this.entry(id).done || this.active.has(id)) continue;
        this.run(id);
      }
      if (!this.queue.length && !this.active.size) { this.waitReason = ''; this.useDataOnce = false; }
    } finally { this.pumping = false; }
    this.emit();
    // Waiting for the internet or Wi-Fi: look again in a while (the 'online' event also wakes it).
    clearTimeout(this.retryT);
    if (this.queue.length && this.waitReason && this.waitReason !== 'paused') this.retryT = setTimeout(() => { this.net.at = 0; this.pump(); }, 30000);
  },

  /** The song's audio address, the same one the player uses (asked again when YouTube's runs out). */
  resolve(id, quality) { return window.sahra.audio(id, quality); },

  async run(id) {
    const api = this.api();
    const job = { name: '', bytes: 0, total: 0 };
    this.active.set(id, job);
    this.emit([id]);
    const e = () => this.entry(id);
    try {
      const q = this.opts().quality;
      let stream = null, name = '';
      for (let tries = 0; ; tries++) {
        stream = await this.resolve(id, q);
        if (!stream?.url) throw new Error('no stream');
        name = id + '.' + OfflineCore.extOf(stream.mimeType);
        job.name = name;
        job.total = stream.size || 0;
        if (job.cancelled || !e()) return;
        try {
          const r = await api.download({ name, url: stream.url, size: stream.size || 0, chunked: true });
          job.bytes = r?.bytes || job.total;
          break;
        } catch (err) {
          // YouTube's address ran out: ask for a new one and carry on from the bytes already saved.
          if (/expired/i.test(err?.message || '') && tries < 3) continue;
          throw err;
        }
      }
      if (job.cancelled || !e()) { api.remove([name]).catch(() => {}); return; }
      const s = e().s;
      // The picture and the words, so the player looks the same with no internet.
      let art = '';
      const artUrl = OfflineCore.bigArt(s.art);
      if (artUrl) {
        try { await api.download({ name: id + '.jpg', url: artUrl, size: 0, chunked: false }); art = id + '.jpg'; } catch {}
      }
      let lyrics = false;
      try {
        const r = await window.sahra.lyrics({ videoId: id, title: s.title, artist: s.artist, album: s.album, duration: toSeconds(s.duration) || stream.duration || 0 });
        await api.write(id + '.lyrics.json', JSON.stringify(r || null));
        lyrics = true;
      } catch {}
      if (job.cancelled || !e()) { api.remove([name, id + '.jpg', id + '.lyrics.json']).catch(() => {}); return; }
      Object.assign(e(), { done: true, file: name, art, lyrics, bytes: job.bytes || stream.size || 0, q, ldb: Number.isFinite(stream.loudnessDb) ? stream.loudnessDb : null, dur: stream.duration || toSeconds(s.duration) || 0, at: Date.now() });
      this.saveIndex();
    } catch (err) {
      const msg = String(err?.message || err);
      if (!/cancelled/i.test(msg) && e()) {
        this.log('failed', id, msg);
        if (/ENOSPC|No space|not enough space/i.test(msg)) { this.paused = true; toast(t('off.noRoom'), 5000); }
        // A dropped connection waits for the internet; anything else is a failed song (Try again).
        if (!navigator.onLine || /fetch failed|network|ETIMEDOUT|ENOTFOUND|ECONN|EAI_AGAIN|Unable to resolve|timeout/i.test(msg)) { this.queue.unshift(id); this.net.at = 0; }
        else this.failed.set(id, msg);
      }
    } finally {
      this.active.delete(id);
      this.emit([id]);
      setTimeout(() => this.pump(), 50);
    }
  },

  onProgress(p) {
    if (!p?.name) return;
    const id = p.name.split('.')[0];
    const job = this.active.get(id);
    if (!job || job.name !== p.name) return;
    job.bytes = p.got ?? p.bytes ?? 0; // both stores send { name, got, total }
    if (p.total) job.total = p.total;
    this.emit([id]);
  },

  retryFailed() { const ids = [...this.failed.keys()]; this.failed.clear(); this.enqueue(ids); },
  setPaused(on) { this.paused = !!on; this.net.at = 0; this.emit(); if (!on) this.pump(); },

  /* ---------- Keeping saved lists in step ---------- */
  likedSongs: async () => {
    const lib = MusicUI.lib.load();
    const all = [...lib.liked];
    if (YouTube.status?.signedIn && !MusicUI.ytActive()) { // kept on YouTube: Sahra's own list is that list
      const theirs = await YouTube.likedSongs(); // a failure stops the sync: nothing is removed when YouTube can't be read
      const seen = new Set(all.map((x) => x.videoId));
      for (const x of theirs) if (!seen.has(x.videoId) && !MusicUI.isDisliked(x)) { seen.add(x.videoId); all.push(x); }
    }
    return all;
  },
  async smartSongs(n) {
    const top = MusicUI.stats.summary().songs;
    const history = Music.history();
    const liked = MusicUI.lib.load().liked;
    const seed = top[0] || history[0];
    let radio = [];
    if (seed) radio = await YTM.queue({ videoId: seed.videoId }).catch(() => []);
    if (top[1]) radio = radio.concat(await YTM.queue({ videoId: top[1].videoId }).catch(() => []));
    return OfflineCore.smartPick({ top, history, liked, radio, disliked: MusicUI.lib.load().disliked || [], n });
  },
  /** Read a saved list again and bring the device in step with it. Online only. */
  async refresh(key) {
    const set = this.idx.sets[key];
    if (!set || !navigator.onLine) return;
    try {
      let songs = null;
      if (key === 'liked') songs = await this.likedSongs();
      else if (key === 'smart') songs = await this.smartSongs(this.opts().smart || set.ids.length || 50);
      else if (key.startsWith('pl:')) { const p = MusicUI.lib.playlist(key.slice(3)); if (!p) return this.removeSet(key); songs = p.songs; }
      else if (key.startsWith('yt:')) songs = await Music.collectionSongs(set.src || { playlistId: key.slice(3) });
      else if (key.startsWith('al:')) songs = (await YTM.detail(key.slice(3))).songs;
      if (!songs || (!songs.length && set.ids.length > 3 && !key.startsWith('pl:') && key !== 'liked')) return; // an empty answer is a failed read, not an emptied list
      await this.saveSet(key, {}, songs);
    } catch (e) { this.log('refresh failed', key, e?.message); }
  },
  async refreshAll({ local = false } = {}) {
    if (!this.ready) return;
    // Smart downloads: on, off, or a new size.
    const smart = this.opts().smart;
    if (!smart && this.idx.sets.smart) await this.removeSet('smart');
    if (smart && !this.idx.sets.smart && navigator.onLine) await this.saveSet('smart', { kind: 'smart', title: t('off.smartTitle') }, await this.smartSongs(smart).catch(() => []));
    const day = 24 * 3600e3;
    for (const key of Object.keys(this.idx.sets)) {
      const set = this.idx.sets[key];
      const mine = key === 'liked' || key.startsWith('pl:'); // these change on this device: always in step
      if (local && !mine) continue;
      if (mine || Date.now() - set.checkedAt > (key === 'smart' ? day : day / 2)) await this.refresh(key);
    }
  },
  /** The library changed (a like, a playlist edit): bring liked songs and Sahra playlists in step. */
  libraryChanged() {
    clearTimeout(this.libT);
    this.libT = setTimeout(() => this.refreshAll({ local: true }), 1500);
  },

  /* ---------- The player with no internet ---------- */
  patchPlayer() {
    if (this.patched) return;
    this.patched = true;
    // A saved song always plays from its file: at once, with no internet, and with no data used.
    const get = AudioStreams.get.bind(AudioStreams);
    AudioStreams.get = (videoId) => (this.has(videoId) ? Promise.resolve(this.stream(videoId)) : get(videoId));
    const warm = AudioStreams.warm.bind(AudioStreams);
    AudioStreams.warm = (videoId) => { if (!this.has(videoId)) warm(videoId); };
    // Saved words show with no internet too.
    const lyrics = YTM.lyrics.bind(YTM);
    YTM.lyrics = async (track) => {
      const e = this.entry(track?.videoId);
      if (e?.done && e.lyrics) {
        const key = 'ly:' + track.videoId;
        if (!YTM.cache.has(key) || !navigator.onLine) {
          const p = this.api().read(track.videoId + '.lyrics.json').then((txt) => {
            const r = txt ? JSON.parse(txt) : null;
            return r ? { lines: YTM.parseLrc(r.synced), plain: r.plain, wordSynced: !!r.wordSynced, source: r.source, language: r.language } : null;
          }).catch(() => null);
          YTM.cache.set(key, p);
        }
        return YTM.cache.get(key);
      }
      return lyrics(track);
    };
    const changed = MusicUI.changed.bind(MusicUI);
    MusicUI.changed = () => { changed(); this.libraryChanged(); };
  },
  /** With no internet, a song that is not saved is skipped (it would only spin). */
  skipIfOffline(videoId) {
    if (navigator.onLine || this.has(videoId)) return false;
    return true;
  },
  onWentOffline() {
    if (!this.count()) return;
    toast(t('off.offlineToast'), 3500);
    if (typeof Music !== 'undefined' && $('#app')?.dataset.screen === 'music' && Music.view === 'home') Music.renderView('home');
  },

  /* ---------- Drawing ---------- */
  /** The little mark beside a song's name: saved, on the way (with how far), or waiting. */
  mark(videoId) {
    const span = el('span', { class: 'song-dl', 'data-dl': videoId || '' });
    this.paintMark(span);
    return span;
  },
  paintMark(span) {
    const id = span.dataset.dl;
    const st = this.state(id);
    span.className = 'song-dl' + (st ? ' ' + st : '');
    span.title = st === 'done' ? t('off.downloaded') : st === 'saving' ? t('off.downloading') : st === 'waiting' ? t('off.waiting') : '';
    if (st === 'done') span.replaceChildren(icon('i-downloaded'));
    else if (st === 'saving') span.replaceChildren(el('i', { class: 'dl-ring', style: `--p:${this.percent(id)}` }));
    else if (st === 'waiting') span.replaceChildren(icon('i-download'));
    else if (st === 'failed') span.replaceChildren(icon('i-x'));
    else span.replaceChildren();
  },
  paintRows(ids) {
    if (ids && !ids.length) return;
    const sel = ids ? [...new Set(ids)].map((id) => `[data-dl="${CSS.escape(id)}"]`).join(',') : '[data-dl]';
    document.querySelectorAll(sel).forEach((s) => this.paintMark(s));
  },

  /** The Download button of an album, a playlist or liked songs. getSongs() gives the list's songs. */
  setButton(key, meta, getSongs) {
    if (!this.available()) return null;
    const b = el('button', { class: 'btn btn-glass dl-btn', type: 'button' });
    const draw = () => {
      if (!b.isConnected && b.dataset.drawn) { off(); return; }
      b.dataset.drawn = '1';
      const p = OfflineCore.setProgress(this.idx, key);
      if (!p) { b.classList.remove('on'); b.replaceChildren(icon('i-download'), t('off.download')); b.title = t('off.download'); return; }
      const done = p.total && p.done === p.total;
      b.classList.toggle('on', !!done);
      b.replaceChildren(done ? icon('i-downloaded') : el('i', { class: 'dl-ring', style: `--p:${p.total ? Math.floor((p.done / p.total) * 100) : 0}` }), done ? t('off.setDone') : t('off.setSaving', { a: p.done, b: p.total }));
    };
    const off = this.on(draw);
    b.addEventListener('click', async () => {
      if (this.idx.sets[key]) {
        const title = this.idx.sets[key].title || meta.title;
        return Sheet.open({ title, items: [{ icon: 'i-trash', label: t('off.removeSet', { p: title }), danger: true, onclick: async () => { await this.removeSet(key); toast(t('off.removed'), 2000); } }] });
      }
      b.disabled = true;
      try {
        const songs = await getSongs();
        await this.saveSet(key, meta, songs);
        toast(t('off.savedSet', { p: meta.title }), 2600);
      } catch { toast(t('music.loadError')); }
      b.disabled = false;
      draw();
    });
    draw();
    return b;
  },

  /** The ⋯ menu's line for one song. */
  menuItem(song) {
    if (!this.available() || !song?.videoId) return null;
    const st = this.state(song.videoId);
    if (st === 'done') return { icon: 'i-downloaded', label: t('off.remove'), onclick: async () => { await this.removeSong(song.videoId); toast(t('off.removed'), 2000); } };
    if (st) return { icon: 'i-x', label: t('off.cancel'), onclick: () => this.removeSong(song.videoId) };
    return { icon: 'i-download', label: t('off.download'), onclick: () => this.saveSongs([song]) };
  },

  /** Downloads, in the music library: space used, what is on the way, saved lists, every saved song. */
  renderView(view, { offlineNote = false } = {}) {
    view.classList.add('dl-view');
    const status = el('div', { class: 'dl-status' });
    const lists = el('div', { class: 'music-grid dl-lists' });
    const list = el('ol', { class: 'song-list' });
    const filter = el('input', { class: 'input ml-filter', type: 'search', placeholder: t('ml.filter'), 'aria-label': t('ml.filter') });
    const storage = el('p', { class: 'dl-storage muted' });
    const head = el('div', { class: 'music-lib-head' }, el('h2', {}, t('off.title')),
      el('div', { class: 'music-detail-actions' },
        el('button', { class: 'btn btn-primary btn-sm dl-play', type: 'button', onclick: () => { const s = this.songs(); if (s.length) Music.play(s, 0, { keep: true, from: t('off.title') }); } }, icon('i-play'), t('music.playAll')),
        el('button', { class: 'btn btn-glass btn-sm dl-shuffle', type: 'button', onclick: () => Music.playShuffled(this.songs(), { from: t('off.title') }) }, icon('i-shuffle'), t('music.shuffle')),
        el('button', { class: 'btn btn-glass btn-sm', type: 'button', 'aria-label': t('off.settings'), title: t('off.settings'), onclick: () => this.settingsSheet() }, icon('i-settings'))));
    if (offlineNote) view.append(el('p', { class: 'music-note dl-offline' }, t('off.offlineNote')));
    view.append(head, storage, status, lists, el('div', { class: 'ml-tools' }, filter), list);
    let lastIds = '';
    const drawStatus = () => {
      const c = OfflineCore.counts(this.idx);
      const busy = c.waiting;
      const lines = [];
      if (busy) {
        const why = this.paused ? t('off.paused') : this.waitReason === 'net' ? t('off.waitNet') : this.waitReason === 'wifi' ? t('off.waitWifi') : '';
        const pct = [...this.active.keys()].map((id) => this.percent(id));
        lines.push(el('div', { class: 'dl-busy' },
          el('i', { class: 'dl-ring' + (this.active.size ? ' spin' : ''), style: `--p:${pct.length ? Math.round(pct.reduce((a, b) => a + b, 0) / pct.length) : 0}` }),
          el('span', {}, t('off.progress', { n: busy }), why ? el('small', {}, why) : null),
          this.waitReason === 'wifi' ? el('button', { class: 'btn btn-ghost btn-sm', type: 'button', onclick: () => { this.useDataOnce = true; this.net.at = 0; this.pump(); } }, t('off.useData')) : null,
          el('button', { class: 'btn btn-ghost btn-sm', type: 'button', onclick: () => this.setPaused(!this.paused) }, icon(this.paused ? 'i-play' : 'i-pause'), t(this.paused ? 'off.resume' : 'off.pause'))));
      }
      if (this.failed.size) lines.push(el('div', { class: 'dl-failed' }, el('span', {}, t('off.failedN', { n: this.failed.size })), el('button', { class: 'btn btn-ghost btn-sm', type: 'button', onclick: () => this.retryFailed() }, t('off.retry'))));
      status.replaceChildren(...lines);
      this.api().space().then((sp) => { if (storage.isConnected) storage.textContent = t('off.songsN', { n: c.done }) + ' · ' + t('off.storage', { used: OfflineCore.fmtBytes(c.bytes), free: OfflineCore.fmtBytes(sp?.free || 0) }); }).catch(() => { storage.textContent = t('off.songsN', { n: c.done }) + ' · ' + OfflineCore.fmtBytes(c.bytes); });
    };
    const drawLists = () => {
      const cards = Object.entries(this.idx.sets).map(([key, set], i) => {
        const p = OfflineCore.setProgress(this.idx, key);
        const first = set.ids.map((id) => this.entry(id)).find((e) => e?.art);
        const art = first ? this.api().url(first.art) : '';
        const title = key === 'liked' ? t('off.liked') : key === 'smart' ? t('off.smartTitle') : set.title;
        return el('button', { class: 'music-card', type: 'button', style: `--i:${i}`, onclick: () => this.openSet(key) },
          el('div', { class: 'music-art' + (art ? '' : ' liked-art'), style: art ? `background-image:url("${art.replace(/"/g, '%22')}")` : '' }, art ? null : icon(key === 'liked' ? 'i-heart-fill' : 'i-downloaded')),
          el('span', { class: 'music-title' }, title), el('span', { class: 'music-sub' }, p.done === p.total ? t('off.songsN', { n: p.total }) : t('off.of', { a: p.done, b: p.total })));
      });
      lists.replaceChildren(...cards);
      lists.previousElementSibling?.classList?.contains('dl-lists-h') || (cards.length && lists.before(el('h3', { class: 'dl-lists-h' }, t('off.lists'))));
    };
    const drawSongs = () => {
      const q = filter.value.trim().toLowerCase();
      const all = this.songs();
      const songs = all.filter((x) => !q || (x.title + ' ' + x.artist + ' ' + (x.album || '')).toLowerCase().includes(q));
      const ids = songs.map((s) => s.videoId).join(',');
      if (ids === lastIds && list.childElementCount) return;
      lastIds = ids;
      if (!all.length && !OfflineCore.counts(this.idx).waiting) { list.replaceChildren(el('p', { class: 'music-note' }, t('off.none'))); return; }
      list.replaceChildren(...songs.map((x, i) => Music.songRow(x, i, () => Music.play(songs, i, { keep: true, from: t('off.title') }), Player.source?.videoId === x.videoId)));
    };
    filter.addEventListener('input', drawSongs);
    const draw = () => { if (!view.isConnected) { off(); return; } drawStatus(); drawLists(); drawSongs(); };
    const off = this.on(draw);
    drawStatus(); drawLists(); drawSongs();
  },

  /** One saved list's songs, from the device (works with no internet). */
  openSet(key) {
    const set = this.idx.sets[key];
    if (!set) return;
    const title = key === 'liked' ? t('off.liked') : key === 'smart' ? t('off.smartTitle') : set.title;
    const songs = set.ids.map((id) => this.entry(id)).filter((e) => e?.done).map((e) => e.s);
    const body = el('div', {});
    body.append(el('ol', { class: 'song-list msheet-songs' }, songs.map((s, i) => Music.songRow(s, i, () => { Sheet.close(); Music.play(songs, i, { keep: true, from: title }); }, false, null, { menu: false }))));
    Sheet.open({ title, sub: key === 'smart' ? t('off.smartSub') : t('off.songsN', { n: songs.length }), body, items: [
      songs.length ? { icon: 'i-play', label: t('music.playAll'), onclick: () => Music.play(songs, 0, { keep: true, from: title }) } : null,
      songs.length ? { icon: 'i-shuffle', label: t('music.shuffle'), onclick: () => Music.playShuffled(songs, { from: title }) } : null,
      { icon: 'i-trash', label: t('off.removeSet', { p: title }), danger: true, onclick: async () => { if (key === 'smart') this.setOpts({ smart: 0 }); await this.removeSet(key); toast(t('off.removed'), 2000); } },
    ].filter(Boolean) });
  },

  settingsSheet() {
    const o = this.opts();
    const pick = (title, list, cur, name, set) => Sheet.open({ title, items: list.map((v) => ({ label: name(v), on: v === cur, onclick: () => set(v) })) });
    Sheet.open({ title: t('off.settings'), sub: t('off.keepNote'), items: [
      { icon: 'i-sliders', label: t('off.quality') + ': ' + t('off.q.' + o.quality), onclick: () => pick(t('off.quality'), ['high', 'normal', 'low'], o.quality, (q) => t('off.q.' + q), (q) => { this.setOpts({ quality: q }); toast(t('off.qualityNext'), 2200); }) },
      { icon: 'i-wifi', label: t('off.wifiOnly'), on: o.wifiOnly, onclick: () => this.setOpts({ wifiOnly: !o.wifiOnly }) },
      { icon: 'i-downloaded', label: t('off.smart') + ': ' + (o.smart ? t('off.smartN', { n: o.smart }) : t('off.smartOff')), onclick: () => pick(t('off.smart'), [0, 20, 50, 100, 200, 500], o.smart, (n) => (n ? t('off.smartN', { n }) : t('off.smartOff')), async (n) => {
        this.setOpts({ smart: n });
        if (this.idx.sets.smart) await this.removeSet('smart');
        if (n) { toast(t('off.smartOn', { n }), 2600); await this.refreshAll(); }
      }) },
      null,
      { icon: 'i-trash', label: t('off.deleteAll'), danger: true, onclick: () => {
        const n = Object.keys(this.idx.songs).length;
        Sheet.open({ title: t('off.deleteAllQ', { n }), items: [{ icon: 'i-trash', label: t('off.deleteYes'), danger: true, onclick: async () => { if (this.opts().smart) this.setOpts({ smart: 0 }); await this.removeAll(); toast(t('off.deletedAll'), 2200); } }, { label: t('ml.cancel'), onclick: () => {} }] });
      } },
    ] });
  },
};

if (typeof window !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => Offline.init());
  else setTimeout(() => Offline.init(), 0);
}
