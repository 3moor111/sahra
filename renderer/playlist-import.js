/* Import a playlist from another music service (Spotify, Anghami, Deezer, YouTube) into Sahra's own library.
 *
 * Paste a link → Sahra reads the songs → finds each one on YouTube Music → saves a Sahra playlist that plays like
 * any other. The import runs as a job: its sheet shows only the progress, and "Continue in the background" closes
 * the sheet while it keeps going (a chip in Sahra, the notification shade on Android, the taskbar on Windows),
 * with a notification when it's done.
 *
 * How each service is read (renderer/playlist-import-core.js has the readers):
 *   Spotify  its public embed page (window.sahra.playlistGet), up to 100 songs; a longer playlist is read on its
 *            public page in a web view nobody sees.
 *   Anghami  its public playlist page (the computer version) in a web view nobody sees.
 *   Deezer   its public API.
 *   YouTube  YouTube Music's own playlist page (nothing to match).
 * The playlist stays in Sahra (and on the Sahra account): it isn't copied to the YouTube account, because each
 * song added there costs part of YouTube's daily allowance shared by everyone who uses Sahra. */

Object.assign(I18N.ar, {
  'pli.button': 'استيراد قائمة', 'pli.title': 'استيراد قائمة تشغيل', 'pli.sub': 'سبوتيفاي · أنغامي · ديزر · يوتيوب',
  'pli.placeholder': 'الصق رابط القائمة', 'pli.paste': 'لصق', 'pli.go': 'استيراد', 'pli.clipEmpty': 'مفيش رابط منسوخ',
  'pli.bad': 'ده مش رابط قائمة من سبوتيفاي أو أنغامي أو ديزر أو يوتيوب.', 'pli.notYet': 'قوائم {s} لسه مش مدعومة.',
  'pli.reading': 'بقرا الأغاني من {s}', 'pli.matching': 'بدوّر عليها في يوتيوب ميوزك', 'pli.bg': 'كمّل في الخلفية', 'pli.cancel': 'إلغاء',
  'pli.readFail': 'معرفتش أقرا القائمة من {s}. اتأكد إن القائمة عامة وإن النت شغال وجرّب تاني.', 'pli.empty': 'القائمة دي فاضية.', 'pli.retry': 'جرّب تاني',
  'pli.found': 'لقيت {n} من {t} أغنية', 'pli.allFound': 'لقيت الـ {t} أغنية كلهم', 'pli.check': '{n} محتاجين تبص عليهم', 'pli.checkHint': 'دوس على أي واحدة عشان تختار الصح أو تشيلها.',
  'pli.notFound': 'ملقتهاش', 'pli.removed': 'اتشالت', 'pli.notSure': 'مش متأكد', 'pli.pick': 'اختار الأغنية الصح', 'pli.skip': 'شيلها', 'pli.searchMore': 'دوّر',
  'pli.name': 'اسم القائمة', 'pli.save': 'احفظ القائمة', 'pli.doneBtn': 'تمام', 'pli.saved': 'اتحفظت «{p}» ({n} أغنية)', 'pli.back': 'رجوع',
  'pli.partial': 'قريت أول {n} أغنية بس من القائمة دي.', 'pli.pasteOffer': 'ده رابط قائمة من {s}. تحب تستوردها؟', 'pli.yes': 'استوردها',
  'pli.chip': 'استيراد «{p}» {n}/{t}', 'pli.chipRead': 'بقرا «{p}»…', 'pli.nTitle': 'بستورد قائمة من {s}', 'pli.nDone': 'قائمة «{p}» جاهزة', 'pli.nDoneText': 'اتحفظت {n} أغنية في سهرة.', 'pli.nDoneCheck': 'اتحفظت {n} أغنية، و{m} محتاجين تبص عليهم.',
  'pli.nFail': 'الاستيراد وقف', 'pli.look': 'شوفهم', 'pli.busy': 'فيه استيراد شغال دلوقتي.',
});
Object.assign(I18N.en, {
  'pli.button': 'Import playlist', 'pli.title': 'Import a playlist', 'pli.sub': 'Spotify · Anghami · Deezer · YouTube',
  'pli.placeholder': 'Paste the playlist link', 'pli.paste': 'Paste', 'pli.go': 'Import', 'pli.clipEmpty': 'No copied link',
  'pli.bad': "That isn't a playlist link from Spotify, Anghami, Deezer or YouTube.", 'pli.notYet': "{s} playlists aren't supported yet.",
  'pli.reading': 'Reading the songs from {s}', 'pli.matching': 'Finding them on YouTube Music', 'pli.bg': 'Continue in the background', 'pli.cancel': 'Cancel',
  'pli.readFail': "Couldn't read the playlist from {s}. Check that it's public and you're online, then try again.", 'pli.empty': 'This playlist is empty.', 'pli.retry': 'Try again',
  'pli.found': 'Found {n} of {t} songs', 'pli.allFound': 'Found all {t} songs', 'pli.check': '{n} to look over', 'pli.checkHint': 'Tap one to pick the right song or remove it.',
  'pli.notFound': 'Not found', 'pli.removed': 'Removed', 'pli.notSure': 'Not sure', 'pli.pick': 'Pick the right song', 'pli.skip': 'Remove', 'pli.searchMore': 'Search',
  'pli.name': 'Playlist name', 'pli.save': 'Save playlist', 'pli.doneBtn': 'Done', 'pli.saved': 'Saved “{p}” ({n} songs)', 'pli.back': 'Back',
  'pli.partial': 'Only the first {n} songs of this playlist could be read.', 'pli.pasteOffer': 'That’s a playlist link from {s}. Import it?', 'pli.yes': 'Import it',
  'pli.chip': 'Importing “{p}” {n}/{t}', 'pli.chipRead': 'Reading “{p}”…', 'pli.nTitle': 'Importing a playlist from {s}', 'pli.nDone': '“{p}” is ready', 'pli.nDoneText': '{n} songs saved in Sahra.', 'pli.nDoneCheck': '{n} songs saved, {m} to look over.',
  'pli.nFail': 'The import stopped', 'pli.look': 'Look over', 'pli.busy': 'An import is already running.',
});

const PlaylistImport = {
  NAMES: { spotify: 'Spotify', anghami: 'Anghami', deezer: 'Deezer', youtube: 'YouTube', apple: 'Apple Music', soundcloud: 'SoundCloud' },
  job: null, // the import running or last finished: { link, name, phase, n, total, title, got, results, savedId, error }
  shown: null, // what the sheet shows now: { job, kind, sheet }

  /* ---------- Entry points ---------- */

  /** The Import playlist button: the running import's progress, or a link box. `link`: a link to start with. */
  open(link = '') {
    const j = this.job;
    if (j && (j.phase === 'reading' || j.phase === 'matching')) return this.progressSheet(j);
    this.inputSheet(link);
  },

  /** A pasted playlist link in the music search: offer to import it instead of searching for the address. */
  offerFor(text) {
    const p = PlaylistImportCore.parseLink(text);
    if (!p || p.kind === 'track' || (p.unsupported && !p.short)) return false;
    Sheet.open({ title: t('pli.title'), sub: t('pli.pasteOffer', { s: this.NAMES[p.service] }), items: [
      { icon: 'i-import', label: t('pli.yes'), onclick: () => setTimeout(() => this.start(p), 240) },
    ] });
    return true;
  },

  /** The sheet still shows `kind` for `job` (not closed, not replaced). */
  showing(job, kind) { return !!(this.shown && this.shown.job === job && (!kind || this.shown.kind === kind) && this.shown.sheet === Sheet.cur && Sheet.cur && Sheet.cur.back.isConnected); },
  openSheet(job, kind, opts) {
    Sheet.open(opts);
    const sheet = Sheet.cur;
    this.shown = { job, kind, sheet };
    // Closed by dragging it down or tapping beside it while the import runs: it carries on in the background.
    const back = sheet.back, remove = back.remove.bind(back);
    back.remove = () => { remove(); if (job && !job.cancelled && (job.phase === 'reading' || job.phase === 'matching') && !this.showing(job)) this.background(job); };
  },

  /* ---------- The link box ---------- */
  inputSheet(link) {
    const input = el('input', { class: 'input pli-input', type: 'url', inputmode: 'url', dir: 'ltr', autocomplete: 'off', placeholder: t('pli.placeholder'), 'aria-label': t('pli.placeholder'), value: link });
    const msg = el('p', { class: 'pli-msg', role: 'alert' });
    const go = () => {
      const p = PlaylistImportCore.parseLink(input.value);
      if (!p || p.kind === 'track') { msg.textContent = t('pli.bad'); input.focus(); return; }
      if (p.unsupported && !p.short) { msg.textContent = t('pli.notYet', { s: this.NAMES[p.service] || p.service }); return; }
      this.start(p);
    };
    const paste = el('button', { class: 'pli-paste', type: 'button', 'aria-label': t('pli.paste'), onclick: async () => {
      let v = '';
      try { v = window.sahra?.clipboardText ? await window.sahra.clipboardText() : await navigator.clipboard.readText(); } catch { v = ''; }
      v = String(v || '').trim();
      if (!v) { msg.textContent = t('pli.clipEmpty'); input.focus(); return; }
      input.value = v; msg.textContent = '';
      if (PlaylistImportCore.parseLink(v)) go();
    } }, icon('i-link'), el('span', {}, t('pli.paste')));
    const form = el('form', { class: 'msheet-form pli', onsubmit: (e) => { e.preventDefault(); go(); } },
      el('div', { class: 'pli-field' }, input, paste),
      msg,
      el('button', { class: 'btn btn-primary pli-wide', type: 'submit' }, icon('i-import'), t('pli.go')));
    this.openSheet(null, 'input', { title: t('pli.title'), sub: t('pli.sub'), body: form });
    if (link && PlaylistImportCore.parseLink(link)) setTimeout(go, 50);
    // On a phone the keyboard would cover the sheet and its Paste button, so the box waits for a tap there.
    else if (!document.documentElement.classList.contains('android')) setTimeout(() => input.focus(), 60);
  },

  /* ---------- The job ---------- */
  start(link) {
    const old = this.job;
    if (old && (old.phase === 'reading' || old.phase === 'matching')) { toast(t('pli.busy')); return this.progressSheet(old); }
    document.activeElement?.blur?.(); // the keyboard goes away while it works
    const job = { link, name: this.NAMES[link.service] || link.service, phase: 'reading', n: 0, total: 0, title: '', started: Date.now() };
    this.job = job;
    this.progressSheet(job);
    this.run(job);
  },

  async run(job) {
    let got = null;
    try { got = await this.read(job); } catch (e) { console.warn('Playlist import read failed:', e); }
    this.dropHost(job);
    if (job.cancelled) return;
    if (!got || !got.tracks) return this.fail(job, t('pli.readFail', { s: job.name }));
    if (!got.tracks.length) return this.fail(job, t('pli.empty'));
    job.got = got;
    job.title = got.title || job.title || job.name;
    job.read = Date.now();
    let results;
    if (got.songs) {
      // Already YouTube Music songs: nothing to look for.
      results = got.songs.map((s) => ({ track: { title: s.title, artists: [s.artist] }, song: s, tier: 'sure', alts: [] }));
    } else {
      job.phase = 'matching'; job.n = 0; job.total = got.tracks.length;
      this.update(job, true);
      results = await PlaylistImportCore.matchAll(got.tracks, (q, kind) => this.search(q, kind), {
        concurrency: 6,
        onProgress: (n) => { job.n = n; this.update(job); },
        signal: { get aborted() { return !!job.cancelled; } },
      });
    }
    if (job.cancelled) return;
    job.results = results;
    job.phase = 'review';
    job.ended = Date.now();
    this.chip(null);
    if (this.showing(job)) { this.notify(job, 'stop'); return this.reviewSheet(job); }
    // Finished in the background: saved as it is, with a word in the notification shade and in Sahra.
    this.save(job);
    const m = this.doubts(job).length;
    this.notify(job, 'done');
    toast(t('pli.saved', { p: job.savedName, n: job.savedCount }), 6000, m ? { label: t('pli.look'), onclick: () => { job.seen = true; this.reviewSheet(job); } } : { label: t('pli.doneBtn'), onclick: () => { job.seen = true; this.openPlaylist(job); } });
  },

  fail(job, text) {
    job.phase = 'failed'; job.error = text;
    this.chip(null);
    if (this.showing(job)) { this.notify(job, 'stop'); return this.failSheet(job); }
    this.notify(job, 'failed');
    toast(text, 6000, { label: t('pli.retry'), onclick: () => this.start(job.link) });
  },

  cancel(job) {
    job.cancelled = true;
    job.phase = 'cancelled';
    this.dropHost(job);
    this.chip(null);
    this.notify(job, 'stop');
    if (this.job === job) this.job = null;
  },

  background(job) {
    if (job.cancelled || (job.phase !== 'reading' && job.phase !== 'matching')) return;
    job.bg = true;
    if (this.showing(job)) { this.shown = null; Sheet.close(); }
    this.update(job, true);
  },

  /** Draw the progress where it shows: the sheet, or the chip in Sahra and the notification shade / taskbar. */
  update(job, now = false) {
    if (job.cancelled || this.job !== job) return;
    const pct = this.percent(job);
    const label = job.phase === 'reading' ? t('pli.reading', { s: job.name }) : t('pli.matching');
    const count = job.total ? `${job.n} / ${job.total}` : job.n ? String(job.n) : '';
    if (this.showing(job, 'progress')) {
      const box = this.shown.box;
      box.querySelector('.pli-step').textContent = label;
      box.querySelector('.pli-count').textContent = count;
      box.querySelector('.pli-title').textContent = job.title || job.name;
      const bar = box.querySelector('.pli-bar');
      bar.classList.toggle('busy', pct == null);
      bar.firstChild.style.width = pct == null ? '' : pct + '%';
      return;
    }
    if (!job.bg) return;
    this.chip(job);
    const at = Date.now();
    if (now || at - (job.notified || 0) > 1500) { job.notified = at; this.notify(job, 'running'); }
  },
  /** Overall progress (0..100): reading is the first 15%, finding the songs the rest. null while it can't tell. */
  percent(job) {
    if (job.phase === 'reading') return job.total ? Math.round((Math.min(job.n, job.total) / job.total) * 15) : null;
    if (job.phase === 'matching') return 15 + Math.round((job.total ? job.n / job.total : 0) * 85);
    return 100;
  },
  notify(job, state) {
    const f = window.sahra?.importProgress;
    if (!f) return;
    const n = job.savedCount || 0, m = this.doubts(job).length;
    const msg = state === 'running'
      ? { title: t('pli.nTitle', { s: job.name }), text: [job.title, job.total ? `${job.n} / ${job.total}` : ''].filter(Boolean).join(' · '), done: job.phase === 'matching' ? job.n : 0, total: job.phase === 'matching' ? job.total : 0 }
      : state === 'done' ? { title: t('pli.nDone', { p: job.savedName || job.title }), text: m ? t('pli.nDoneCheck', { n, m }) : t('pli.nDoneText', { n }) }
      : state === 'failed' ? { title: t('pli.nFail'), text: job.error || '' } : {};
    try { const r = f({ state, ...msg }); if (r && r.catch) r.catch(() => {}); } catch {}
  },
  /** A small pill at the bottom of Sahra while an import runs in the background; tap it for the progress. */
  chip(job) {
    let c = document.getElementById('pliChip');
    if (!job) { c?.remove(); return; }
    if (!c) {
      c = el('button', { id: 'pliChip', class: 'pli-chip', type: 'button', onclick: () => this.open() }, icon('i-import'), el('span', { dir: 'auto' }), el('i'));
      document.body.append(c);
    }
    c.querySelector('span').textContent = job.phase === 'reading' ? t('pli.chipRead', { p: job.title || job.name }) : t('pli.chip', { p: job.title || job.name, n: job.n, t: job.total });
    c.querySelector('i').style.width = (this.percent(job) || 3) + '%';
  },

  /* ---------- Sheets ---------- */
  progressSheet(job) {
    job.bg = false;
    const box = el('div', { class: 'pli-body' },
      el('b', { class: 'pli-title', dir: 'auto' }, job.title || job.name),
      el('div', { class: 'pli-bar' }, el('i')),
      el('div', { class: 'pli-line' }, el('span', { class: 'pli-step' }), el('span', { class: 'pli-count', dir: 'ltr' })),
      el('div', { class: 'pli-btns' },
        el('button', { class: 'btn btn-ghost', type: 'button', onclick: () => { this.cancel(job); Sheet.close(); } }, t('pli.cancel')),
        el('button', { class: 'btn btn-glass', type: 'button', onclick: () => this.background(job) }, t('pli.bg'))));
    this.openSheet(job, 'progress', { title: t('pli.title'), sub: job.name, body: box });
    this.shown.box = box;
    this.chip(null);
    this.notify(job, 'stop');
    this.update(job);
  },

  failSheet(job) {
    this.openSheet(job, 'failed', { title: t('pli.title'), sub: job.name, body: el('div', { class: 'pli-body' },
      el('p', { class: 'pli-msg' }, job.error),
      el('div', { class: 'pli-btns' },
        el('button', { class: 'btn btn-ghost', type: 'button', onclick: () => Sheet.close() }, t('pli.cancel')),
        el('button', { class: 'btn btn-primary', type: 'button', onclick: () => this.start(job.link) }, t('pli.retry')))) });
  },

  doubts(job) { return (job.results || []).filter((r) => r.tier === 'unsure' || r.tier === 'none' || r.edited); },

  /** The result: how many were found, the name, the songs to look over (if any), Save. After a background
   *  import it was saved already, and changes here go straight into that playlist. */
  reviewSheet(job) {
    const results = job.results || [];
    const total = results.length, found = results.filter((r) => r.song).length;
    const name = el('input', { class: 'input', maxlength: 80, dir: 'auto', value: (job.savedName || job.nameDraft || job.title || job.name).slice(0, 80), 'aria-label': t('pli.name'), placeholder: t('pli.name'), oninput: (e) => { job.nameDraft = e.target.value; } });
    const doubts = this.doubts(job);
    const open = doubts.length > 0 && job.listOpen !== false;
    const list = el('ol', { class: 'pli-check' }, doubts.map((r) => el('li', {},
      el('button', { class: 'pli-item', type: 'button', onclick: () => this.fixSheet(job, r) },
        el('span', { class: 'pli-from' }, el('b', { dir: 'auto' }, r.track.title), el('small', { dir: 'auto' }, (r.track.artists || []).join('، '))),
        r.song
          ? el('span', { class: 'pli-to' + (r.edited ? ' ok' : ' warn'), dir: 'auto' }, r.edited ? r.song.title : t('pli.notSure'))
          : el('span', { class: 'pli-to none' }, r.removed ? t('pli.removed') : t('pli.notFound'))))));
    list.hidden = !open;
    const save = el('button', { class: 'btn btn-primary pli-wide', type: 'button', onclick: () => {
      if (job.savedId) { this.rename(job, name.value); Sheet.close(); return this.openPlaylist(job); }
      job.nameDraft = name.value;
      if (!this.save(job)) return;
      Sheet.close();
      toast(t('pli.saved', { p: job.savedName, n: job.savedCount }), 3000);
      this.openPlaylist(job);
    } }, icon('i-check'), job.savedId ? t('pli.doneBtn') : t('pli.save'));
    const toggle = doubts.length ? el('button', { class: 'pli-toggle', type: 'button', 'aria-expanded': String(open), onclick: (e) => { list.hidden = !list.hidden; job.listOpen = !list.hidden; e.currentTarget.setAttribute('aria-expanded', String(!list.hidden)); } },
      el('span', {}, t('pli.check', { n: doubts.length })), el('small', { class: 'muted' }, t('pli.checkHint'))) : null;
    const body = el('div', { class: 'pli-body' },
      el('div', { class: 'pli-result' }, icon(found === total ? 'i-check' : 'i-list'), el('b', {}, found === total ? t('pli.allFound', { t: total }) : t('pli.found', { n: found, t: total }))),
      job.got?.partial ? el('small', { class: 'muted' }, t('pli.partial', { n: total })) : null,
      name, toggle, doubts.length ? list : null, save);
    this.openSheet(job, 'review', { title: job.savedName || job.title || t('pli.title'), sub: job.name, body });
  },

  /** One song to look over: the other results to pick from, a search of your own, or remove it. */
  fixSheet(job, r) {
    const back = () => { if (job.savedId) this.applyToSaved(job); this.reviewSheet(job); };
    const pick = (s) => { r.song = s; r.tier = 'sure'; r.edited = true; r.removed = false; back(); };
    const rows = el('div', { class: 'pli-alts' });
    const show = (alts) => rows.replaceChildren(...alts.map((s) => el('button', { class: 'pli-alt' + (r.song && r.song.videoId === s.videoId ? ' on' : ''), type: 'button', onclick: () => pick(s) },
      s.art ? el('img', { src: s.art, alt: '', loading: 'lazy' }) : el('span', { class: 'pli-noart' }),
      el('span', {}, el('b', { dir: 'auto' }, s.title), el('small', { dir: 'auto' }, [s.artist, s.duration].filter(Boolean).join(' · '))))));
    show(r.alts || []);
    const q = el('input', { class: 'input', type: 'search', dir: 'auto', value: [r.track.title, (r.track.artists || [])[0]].filter(Boolean).join(' '), 'aria-label': t('pli.searchMore') });
    const find = el('form', { class: 'pli-field', onsubmit: async (e) => { e.preventDefault(); const v = q.value.trim(); if (v) { try { show(await this.search(v, 'songs')); } catch {} } } },
      q, el('button', { class: 'pli-paste', type: 'submit', 'aria-label': t('pli.searchMore') }, icon('i-search'), el('span', {}, t('pli.searchMore'))));
    this.openSheet(job, 'fix', { title: r.track.title, sub: (r.track.artists || []).join('، '), body: el('div', { class: 'pli-body' },
      el('small', { class: 'muted' }, t('pli.pick')), rows, find,
      el('div', { class: 'pli-btns' },
        el('button', { class: 'btn btn-ghost danger', type: 'button', onclick: () => { r.song = null; r.tier = 'none'; r.removed = true; r.edited = true; back(); } }, icon('i-trash'), t('pli.skip')),
        el('button', { class: 'btn btn-glass', type: 'button', onclick: back }, t('pli.back')))) });
  },

  /* ---------- Saving ---------- */
  save(job) {
    const songs = PlaylistImportCore.songsToSave(job.results);
    const p = MusicUI.lib.createPlaylist((job.nameDraft || '').trim() || job.title || job.name, songs);
    if (!p) return null;
    job.savedId = p.id; job.savedName = p.name; job.savedCount = p.songs.length;
    MusicUI.changed();
    return p;
  },
  applyToSaved(job) {
    const songs = PlaylistImportCore.songsToSave(job.results);
    const lib = MusicUI.lib.load();
    if (!lib.playlists.some((p) => p.id === job.savedId)) return;
    MusicUI.lib.save({ ...lib, playlists: lib.playlists.map((p) => (p.id === job.savedId ? { ...p, songs } : p)) });
    job.savedCount = songs.length;
    MusicUI.changed();
  },
  rename(job, name) {
    const n = String(name || '').trim();
    if (n && n !== job.savedName && MusicUI.lib.renamePlaylist(job.savedId, n)) { job.savedName = n; MusicUI.changed(); }
  },
  openPlaylist(job) {
    if (!job.savedId || typeof Music === 'undefined') return;
    if (typeof App !== 'undefined' && App.screen !== 'music') App.go('music');
    setTimeout(() => Music.openSahraPlaylist(job.savedId), 60);
  },

  /* ---------- Reading and searching ---------- */
  /** YouTube Music search for matching: one kind of result (songs or videos), as YouTube Music's chips. */
  async search(q, kind) {
    const data = await YTM.call('search', { query: q, params: SEARCH_FILTERS[kind] || SONGS_FILTER }, 'US', 'en');
    const rows = YTM.collect(data, 'musicResponsiveListItemRenderer');
    const out = [], seen = new Set();
    for (const r of rows) {
      const s = YTM.fromListItem(r);
      if (!s || seen.has(s.videoId)) continue;
      seen.add(s.videoId);
      const vt = YTM.first(r, 'musicVideoType') || '';
      out.push({ ...s, kind: vt === 'MUSIC_VIDEO_TYPE_ATV' ? 'song' : kind === 'videos' ? 'video' : 'song' });
    }
    return out;
  },

  /** Read the playlist's songs: { title, art, tracks: [{ title, artists, durationMs }], partial, songs? } */
  async read(job) {
    const C = PlaylistImportCore;
    let link = job.link;
    const count = (n, total) => { if (job.cancelled) return; job.n = n; job.total = total || 0; this.update(job); };
    const get = async (url) => {
      const r = await window.sahra.playlistGet(url);
      if (!r || r.status >= 400) throw new Error('HTTP ' + (r && r.status));
      return r;
    };
    // A share link: open it to learn which playlist it is (Anghami's opens in the page reader below).
    if (link.short && link.service !== 'anghami') {
      const r = await get(link.url);
      const real = C.linkIn(r.url, link.service) || C.linkIn(r.text, link.service);
      if (!real) throw new Error('short link');
      link = real;
    }
    if (link.service === 'spotify') {
      const r = await get(`https://open.spotify.com/embed/${link.kind}/${link.id}`);
      const pl = C.parseSpotifyEmbed(r.text);
      if (!pl) throw new Error('spotify embed');
      job.title = pl.title;
      count(pl.tracks.length, 0);
      if (pl.maybeMore && link.kind === 'playlist') {
        // More than the embed's 100: Spotify's own page lists them all as it scrolls.
        const page = await this.readPage(job, 'spotify', link.url, { onCount: (n, total) => count(Math.max(n, pl.tracks.length), total), min: pl.tracks.length + 1 }).catch(() => null);
        if (page && page.rows.length > pl.tracks.length) return { title: pl.title || page.title, art: pl.art, tracks: C.rowsToTracks(page.rows) };
        return { ...pl, partial: true };
      }
      return pl;
    }
    if (link.service === 'deezer') {
      const head = C.parseDeezer((await get(`https://api.deezer.com/${link.kind}/${link.id}`)).text);
      if (!head) throw new Error('deezer');
      job.title = head.title;
      const tracks = [];
      for (let i = 0; i < 40 && !job.cancelled; i++) {
        const page = C.parseDeezer((await get(`https://api.deezer.com/${link.kind}/${link.id}/tracks?limit=100&index=${i * 100}`)).text);
        if (!page || !page.tracks.length) break;
        tracks.push(...page.tracks);
        count(tracks.length, head.total);
        if (!page.next || (head.total && tracks.length >= head.total)) break;
      }
      return { title: head.title, art: head.art, tracks };
    }
    if (link.service === 'youtube') {
      const d = await YTM.detail('VL' + link.id);
      return { title: d.title, art: d.art, tracks: d.songs.map((s) => ({ title: s.title, artists: [s.artist] })), songs: d.songs };
    }
    if (link.service === 'anghami') {
      const page = await this.readPage(job, 'anghami', link.url, { onCount: count });
      if (!page) throw new Error('anghami');
      const tracks = C.rowsToTracks(page.rows);
      return { title: C.anghamiTitle(page.title, page.docTitle), tracks, partial: tracks.length < page.total };
    }
    throw new Error('unsupported');
  },

  /** A place off the screen for the web view that reads a service's page: it works there, and nobody sees it. */
  host() {
    let h = document.getElementById('pliHost');
    if (!h) { h = el('div', { id: 'pliHost', 'aria-hidden': 'true' }); document.body.append(h); }
    return h;
  },
  dropHost(job) { job.web?.remove(); job.web = null; },

  /**
   * Open the service's public page (the computer version) in a web view off the screen and read its songs with
   * the reader for that service, pressing "More" and scrolling as it goes, until the count stops growing (or
   * reaches the total).
   */
  async readPage(job, service, url, { onCount, min = 0 }) {
    const C = PlaylistImportCore;
    const w = el('webview', { src: url, partition: 'persist:web', class: 'pli-web', 'data-desktop': '', useragent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36' });
    this.host().replaceChildren(w);
    job.web = w;
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const best = { title: '', docTitle: '', total: 0, rows: [] };
    const t0 = Date.now();
    let same = 0, pressed = false, lastN = -1;
    try {
      while (Date.now() - t0 < 120000) {
        await wait(900);
        if (job.cancelled) return null;
        let r = null;
        try { r = await w.executeJavaScript(C.READERS[service]); } catch { r = null; }
        if (!r || typeof r !== 'object') continue;
        if (service === 'anghami' && !/play\.anghami\.com\/(playlist|album)\//.test(r.url || '')) continue; // a share link still on its way
        if (r.title && !best.title) { best.title = r.title; if (service === 'anghami') job.title = C.anghamiTitle(r.title, r.docTitle); }
        if (r.docTitle && !best.docTitle) best.docTitle = r.docTitle;
        if (r.total && r.total >= min && r.total > best.total) best.total = r.total; // a count below what we already know is only the part shown
        if ((r.rows || []).length > best.rows.length) best.rows = r.rows;
        const n = best.rows.length;
        onCount(n, best.total || (min ? 0 : r.total || 0));
        if (r.more && service === 'anghami') { pressed = true; same = 0; lastN = n; continue; }
        if (best.total && n >= best.total) break;
        same = n === lastN ? same + 1 : 0;
        lastN = n;
        // Short of the page's own count, the rest is still on its way (a slow connection): wait much longer.
        if (n && same >= (best.total && n < best.total ? 20 : pressed ? 4 : 6)) break;
        if (!n && Date.now() - t0 > 45000) break;
      }
    } finally {
      if (job.web === w) this.dropHost(job);
    }
    return best.rows.length ? best : null;
  },
};

// Back in Sahra after a background import ended (from its notification): its result, to look over.
(() => {
  const showDone = () => {
    const j = PlaylistImport.job;
    if (!j || j.phase !== 'review' || !j.savedId || j.seen || Sheet.cur) return;
    j.seen = true;
    if (PlaylistImport.doubts(j).length) PlaylistImport.reviewSheet(j);
    else PlaylistImport.openPlaylist(j);
  };
  window.sahra?.onImportOpen?.(showDone);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && /SahraAndroid/.test(navigator.userAgent)) setTimeout(showDone, 400); });
})();
