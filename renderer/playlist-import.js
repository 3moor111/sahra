/* Import a playlist from another music service (Spotify, Anghami, Deezer, YouTube) into Sahra's own library.
 *
 * Paste a link → Sahra reads the songs → finds each one on YouTube Music → shows what it found, with the songs
 * it isn't sure about to look over → saves it as a Sahra playlist that plays like any other.
 *
 * How each service is read (renderer/playlist-import-core.js has the readers):
 *   Spotify  its public embed page (window.sahra.playlistGet), up to 100 songs; a longer playlist is read on
 *            its public page in a web view shown in the sheet.
 *   Anghami  its public playlist page in a web view shown in the sheet (the page draws its list itself).
 *   Deezer   its public API.
 *   YouTube  YouTube Music's own playlist page (nothing to match).
 * The playlist stays in Sahra (and on the Sahra account): it isn't copied to the YouTube account, because each
 * song added there costs part of YouTube's daily allowance shared by everyone who uses Sahra. */

Object.assign(I18N.ar, {
  'pli.button': 'استيراد قائمة', 'pli.title': 'استيراد قائمة تشغيل', 'pli.sub': 'من سبوتيفاي أو أنغامي أو ديزر أو يوتيوب',
  'pli.placeholder': 'الصق رابط القائمة هنا', 'pli.paste': 'لصق', 'pli.go': 'استيراد', 'pli.how': 'في التطبيق التاني: افتح القائمة ← مشاركة ← نسخ الرابط، وبعدين الصقه هنا.',
  'pli.bad': 'الرابط ده مش رابط قائمة من سبوتيفاي أو أنغامي أو ديزر أو يوتيوب.', 'pli.notYet': 'قوائم {s} لسه مش مدعومة. جرّب رابط من سبوتيفاي أو أنغامي أو ديزر أو يوتيوب.',
  'pli.reading': 'بقرا الأغاني من {s}…', 'pli.readingN': 'بقرا الأغاني من {s}… {n}', 'pli.matching': 'بدوّر على الأغاني في يوتيوب ميوزك… {n} من {t}',
  'pli.readFail': 'معرفتش أقرا القائمة من {s}. اتأكد إن القائمة عامة (Public) وإن النت شغال، وجرّب تاني.', 'pli.empty': 'القائمة دي فاضية.',
  'pli.found': 'لقيت {n} من {t} أغنية', 'pli.allFound': 'لقيت الـ {t} أغنية كلهم', 'pli.check': 'أغاني محتاجة تبص عليها ({n})', 'pli.checkHint': 'دول أنا مش متأكد منهم. دوس على أي واحدة عشان تختار الصح أو تشيلها.',
  'pli.notFound': 'ملقتهاش', 'pli.removed': 'اتشالت', 'pli.pick': 'اختار الأغنية الصح', 'pli.skip': 'شيلها من القائمة', 'pli.searchMore': 'دوّر بنفسك',
  'pli.name': 'اسم القائمة', 'pli.save': 'احفظ القائمة ({n})', 'pli.saved': 'اتحفظت «{p}» ({n} أغنية)', 'pli.cancel': 'إلغاء', 'pli.retry': 'جرّب تاني',
  'pli.partial': 'قريت أول {n} أغنية بس من القائمة دي.', 'pli.from': 'من {s}', 'pli.pasteOffer': 'ده رابط قائمة من {s}. تحب تستوردها لسهرة؟', 'pli.yes': 'استوردها',
  'pli.stayNote': 'القائمة هتتحفظ في سهرة وعلى كل أجهزتك اللي عليها حسابك.',
});
Object.assign(I18N.en, {
  'pli.button': 'Import playlist', 'pli.title': 'Import a playlist', 'pli.sub': 'From Spotify, Anghami, Deezer or YouTube',
  'pli.placeholder': 'Paste the playlist link here', 'pli.paste': 'Paste', 'pli.go': 'Import', 'pli.how': 'In the other app: open the playlist → Share → Copy link, then paste it here.',
  'pli.bad': "That isn't a playlist link from Spotify, Anghami, Deezer or YouTube.", 'pli.notYet': "{s} playlists aren't supported yet. Try a link from Spotify, Anghami, Deezer or YouTube.",
  'pli.reading': 'Reading the songs from {s}…', 'pli.readingN': 'Reading the songs from {s}… {n}', 'pli.matching': 'Finding the songs on YouTube Music… {n} of {t}',
  'pli.readFail': "Couldn't read the playlist from {s}. Check that it's public and you're online, then try again.", 'pli.empty': 'This playlist is empty.',
  'pli.found': 'Found {n} of {t} songs', 'pli.allFound': 'Found all {t} songs', 'pli.check': 'Songs to look over ({n})', 'pli.checkHint': "I'm not sure about these. Tap one to pick the right song or remove it.",
  'pli.notFound': 'Not found', 'pli.removed': 'Removed', 'pli.pick': 'Pick the right song', 'pli.skip': 'Remove from the playlist', 'pli.searchMore': 'Search yourself',
  'pli.name': 'Playlist name', 'pli.save': 'Save playlist ({n})', 'pli.saved': 'Saved “{p}” ({n} songs)', 'pli.cancel': 'Cancel', 'pli.retry': 'Try again',
  'pli.partial': 'Only the first {n} songs of this playlist could be read.', 'pli.from': 'From {s}', 'pli.pasteOffer': 'That’s a playlist link from {s}. Import it into Sahra?', 'pli.yes': 'Import it',
  'pli.stayNote': 'The playlist is kept in Sahra and on every device signed in to your account.',
});

const PlaylistImport = {
  NAMES: { spotify: 'Spotify', anghami: 'Anghami', deezer: 'Deezer', youtube: 'YouTube', apple: 'Apple Music', soundcloud: 'SoundCloud' },
  run: 0,

  /** The import sheet. `link`: a link to start with (pasted in the music search). */
  open(link = '') {
    const input = el('input', { class: 'input pli-input', type: 'url', inputmode: 'url', dir: 'ltr', placeholder: t('pli.placeholder'), 'aria-label': t('pli.placeholder'), value: link });
    const msg = el('p', { class: 'pli-msg', role: 'alert' });
    const go = () => {
      const p = PlaylistImportCore.parseLink(input.value);
      if (!p) { msg.textContent = t('pli.bad'); input.focus(); return; }
      if (p.unsupported && !p.short) { msg.textContent = p.kind ? t('pli.bad') : t('pli.notYet', { s: this.NAMES[p.service] || p.service }); return; }
      if (p.kind === 'track') { msg.textContent = t('pli.bad'); return; }
      this.start(p);
    };
    const paste = el('button', { class: 'btn btn-glass btn-sm', type: 'button', onclick: async () => {
      try { const v = await navigator.clipboard.readText(); if (v) { input.value = v.trim(); msg.textContent = ''; if (PlaylistImportCore.parseLink(v)) go(); } } catch { input.focus(); }
    } }, icon('i-link'), t('pli.paste'));
    const form = el('form', { class: 'msheet-form pli', onsubmit: (e) => { e.preventDefault(); go(); } },
      el('div', { class: 'pli-row' }, input, paste),
      el('div', { class: 'pli-logos', 'aria-hidden': 'true' }, ['spotify', 'anghami', 'deezer', 'youtube'].map((s) => el('span', { class: 'pli-logo pli-' + s }, this.NAMES[s]))),
      el('p', { class: 'muted pli-how' }, t('pli.how')),
      msg,
      el('div', { class: 'msheet-btns' },
        el('button', { class: 'btn btn-ghost', type: 'button', onclick: () => Sheet.close() }, t('pli.cancel')),
        el('button', { class: 'btn btn-primary', type: 'submit' }, icon('i-import'), t('pli.go'))));
    Sheet.open({ title: t('pli.title'), sub: t('pli.sub'), body: form });
    this.sheet = Sheet.cur;
    if (link && PlaylistImportCore.parseLink(link)) setTimeout(go, 50);
    else setTimeout(() => input.focus(), 60);
  },

  /** The sheet is still the one this import drew (not closed, not replaced). */
  alive(run) { return run === this.run && Sheet.cur && Sheet.cur === this.sheet && Sheet.cur.back.isConnected; },

  /** Swap the sheet's body (keeps the sheet itself, so its title and the drag to close stay). */
  body(...nodes) {
    const panel = this.sheet?.back.querySelector('.msheet');
    if (!panel) return null;
    panel.querySelector('.msheet-form, .pli-body')?.remove();
    const box = el('div', { class: 'pli-body' }, ...nodes);
    panel.append(box);
    return box;
  },

  async start(link) {
    const run = ++this.run;
    const name = this.NAMES[link.service] || link.service;
    const status = el('p', { class: 'pli-status' }, t('pli.reading', { s: name }));
    const bar = el('div', { class: 'pli-bar' }, el('i'));
    const view = el('div', { class: 'pli-view' });
    const live = el('ol', { class: 'pli-live' });
    this.body(status, bar, view, live);
    const setBar = (n, total) => { bar.firstChild.style.width = total ? Math.min(100, Math.round((n / total) * 100)) + '%' : ''; bar.classList.toggle('busy', !total); };
    setBar(0, 0);
    let got;
    try {
      got = await this.read(link, { run, view, onCount: (n, total) => { if (this.alive(run)) { status.textContent = t('pli.readingN', { s: name, n: total ? `${n} / ${total}` : n }); setBar(n, total); } } });
    } catch (e) {
      console.warn('Playlist import read failed:', e);
      got = null;
    }
    view.replaceChildren(); // the service's page is gone once the songs are read
    if (!this.alive(run)) return;
    if (!got || !got.tracks) return this.failed(link, t('pli.readFail', { s: name }));
    if (!got.tracks.length) return this.failed(link, t('pli.empty'));
    let results;
    if (got.songs) {
      // Already YouTube Music songs: nothing to look for.
      results = got.songs.map((s) => ({ track: { title: s.title, artists: [s.artist] }, song: s, tier: 'sure', alts: [] }));
    } else {
      const total = got.tracks.length;
      status.textContent = t('pli.matching', { n: 0, t: total });
      setBar(0, total);
      results = await PlaylistImportCore.matchAll(got.tracks, (q, kind) => this.search(q, kind), {
        concurrency: 4,
        onProgress: (n, all, r) => {
          if (!this.alive(run)) return;
          status.textContent = t('pli.matching', { n, t: all });
          setBar(n, all);
          live.prepend(el('li', { class: 'pli-li ' + r.tier }, el('b', { dir: 'auto' }, r.track.title), ' ', el('small', { dir: 'auto' }, r.song ? '→ ' + [r.song.title, r.song.artist].filter(Boolean).join(' · ') : t('pli.notFound'))));
          while (live.children.length > 6) live.lastChild.remove();
        },
        signal: { get aborted() { return !PlaylistImport.alive(run); } },
      });
    }
    if (!this.alive(run)) return;
    this.last = { link, got, results };
    this.review(run, link, got, results);
  },

  failed(link, text) {
    this.body(el('p', { class: 'pli-msg' }, text),
      el('div', { class: 'msheet-btns' },
        el('button', { class: 'btn btn-ghost', type: 'button', onclick: () => Sheet.close() }, t('pli.cancel')),
        el('button', { class: 'btn btn-primary', type: 'button', onclick: () => this.start(link) }, t('pli.retry'))));
  },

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
  async read(link, { run, view, onCount }) {
    const C = PlaylistImportCore;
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
      onCount(pl.tracks.length, 0);
      if (pl.maybeMore && link.kind === 'playlist') {
        // More than the embed's 100: Spotify's own page lists them all as it scrolls.
        const page = await this.readPage('spotify', link.url, { run, view, onCount: (n, total) => onCount(Math.max(n, pl.tracks.length), total), want: 101 }).catch(() => null);
        if (page && page.rows.length > pl.tracks.length) return { title: pl.title || page.title, art: pl.art, tracks: C.rowsToTracks(page.rows) };
        return { ...pl, partial: true };
      }
      return pl;
    }
    if (link.service === 'deezer') {
      const head = C.parseDeezer((await get(`https://api.deezer.com/${link.kind}/${link.id}`)).text);
      if (!head) throw new Error('deezer');
      const tracks = [];
      for (let i = 0; i < 40; i++) {
        const page = C.parseDeezer((await get(`https://api.deezer.com/${link.kind}/${link.id}/tracks?limit=100&index=${i * 100}`)).text);
        if (!page || !page.tracks.length) break;
        tracks.push(...page.tracks);
        onCount(tracks.length, head.total);
        if (!page.next || (head.total && tracks.length >= head.total)) break;
      }
      return { title: head.title, art: head.art, tracks };
    }
    if (link.service === 'youtube') {
      const d = await YTM.detail('VL' + link.id);
      return { title: d.title, art: d.art, tracks: d.songs.map((s) => ({ title: s.title, artists: [s.artist] })), songs: d.songs };
    }
    if (link.service === 'anghami') {
      const page = await this.readPage('anghami', link.url, { run, view, onCount });
      if (!page) throw new Error('anghami');
      return { title: C.anghamiTitle(page.title, page.docTitle), tracks: C.rowsToTracks(page.rows) };
    }
    throw new Error('unsupported');
  },

  /**
   * Open the service's public page in a web view shown in the sheet and read its songs with the reader for that
   * service, pressing "More" and scrolling as it goes, until the count stops growing (or reaches the total).
   */
  async readPage(service, url, { run, view, onCount, want = 0 }) {
    const C = PlaylistImportCore;
    const w = el('webview', { src: url, partition: 'persist:web', class: 'pli-web', allowpopups: false });
    view.replaceChildren(w);
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const best = { title: '', docTitle: '', total: 0, rows: [] };
    const t0 = Date.now();
    let same = 0, pressed = false, lastN = -1;
    try {
      while (Date.now() - t0 < 120000) {
        await wait(1200);
        if (!this.alive(run)) return null;
        let r = null;
        try { r = await w.executeJavaScript(C.READERS[service]); } catch { r = null; }
        if (!r || typeof r !== 'object') continue;
        if (service === 'anghami' && !/play\.anghami\.com\/(playlist|album)\//.test(r.url || '')) continue; // a share link still on its way
        if (r.title && !best.title) best.title = r.title;
        if (r.docTitle && !best.docTitle) best.docTitle = r.docTitle;
        if (r.total && !best.total) best.total = r.total;
        if ((r.rows || []).length > best.rows.length) best.rows = r.rows;
        const n = best.rows.length;
        onCount(n, best.total);
        if (r.more && service === 'anghami') { pressed = true; same = 0; lastN = n; continue; }
        if (best.total && n >= best.total) break;
        if (want && n >= want && !r.more) break;
        same = n === lastN ? same + 1 : 0;
        lastN = n;
        if (n && same >= (pressed ? 4 : 6)) break;
        if (!n && Date.now() - t0 > 45000) break;
      }
    } finally {
      w.remove();
    }
    return best.rows.length ? best : null;
  },

  /** What was found: the songs to look over first, then the name and Save. */
  review(run, link, got, results) {
    const name = this.NAMES[link.service] || link.service;
    const total = results.length;
    const nameInput = el('input', { class: 'input', maxlength: 80, value: (got.name ?? got.title ?? name).slice(0, 80), placeholder: t('pli.name'), 'aria-label': t('pli.name'), dir: 'auto', oninput: (e) => { got.name = e.target.value; } });
    const doubtHead = el('div', { class: 'pli-check-head' });
    const head = el('p', { class: 'pli-status' });
    const list = el('ol', { class: 'pli-check' });
    const save = el('button', { class: 'btn btn-primary', type: 'button' });
    const draw = () => {
      const found = results.filter((r) => r.song).length;
      head.replaceChildren(icon(found === total ? 'i-check' : 'i-list'), ' ', found === total ? t('pli.allFound', { t: total }) : t('pli.found', { n: found, t: total }));
      const doubt = results.map((r, i) => [r, i]).filter(([r]) => r.tier === 'unsure' || r.tier === 'none' || r.edited);
      list.replaceChildren(...doubt.map(([r, i]) => el('li', { class: 'pli-row-check ' + (r.song ? r.tier : 'none') },
        el('button', { class: 'pli-item', type: 'button', onclick: () => this.fix(r, () => this.review(run, link, got, results)) },
          el('span', { class: 'pli-from' }, el('b', { dir: 'auto' }, r.track.title), el('small', { dir: 'auto' }, (r.track.artists || []).join('، '))),
          icon('i-back', 'ic pli-arrow'),
          r.song
            ? el('span', { class: 'pli-to' }, r.song.art ? el('img', { src: r.song.art, alt: '', loading: 'lazy' }) : null, el('span', {}, el('b', { dir: 'auto' }, r.song.title), el('small', { dir: 'auto' }, r.song.artist)))
            : el('span', { class: 'pli-to none' }, r.removed ? t('pli.removed') : t('pli.notFound'))))));
      doubtHead.replaceChildren(el('b', {}, t('pli.check', { n: doubt.length })), el('small', { class: 'muted' }, t('pli.checkHint')));
      doubtHead.hidden = list.hidden = !doubt.length;
      const n = PlaylistImportCore.songsToSave(results).length;
      save.replaceChildren(icon('i-check'), t('pli.save', { n }));
      save.disabled = !n;
    };
    save.onclick = () => {
      const songs = PlaylistImportCore.songsToSave(results);
      if (!this.alive(run)) return;
      const p = MusicUI.lib.createPlaylist(nameInput.value.trim() || got.title || name, songs);
      if (!p) return;
      Sheet.close();
      MusicUI.changed();
      toast(t('pli.saved', { p: p.name, n: p.songs.length }), 3000);
      if (typeof Music !== 'undefined') Music.openSahraPlaylist(p.id);
    };
    this.body(head, got.partial ? el('p', { class: 'muted pli-note' }, t('pli.partial', { n: total })) : null,
      el('label', { class: 'pli-name' }, el('small', { class: 'muted' }, t('pli.name')), nameInput),
      doubtHead, list,
      el('p', { class: 'muted pli-note' }, t('pli.stayNote')),
      el('div', { class: 'msheet-btns' }, el('button', { class: 'btn btn-ghost', type: 'button', onclick: () => Sheet.close() }, t('pli.cancel')), save));
    draw();
  },

  /** One song to look over: the other results to pick from, a search of your own, or remove it. back(): to the review. */
  fix(r, back) {
    const pick = (s) => { r.song = s; r.tier = 'sure'; r.edited = true; r.removed = false; back(); };
    const rows = el('div', { class: 'pli-alts' });
    const show = (alts) => rows.replaceChildren(...alts.map((s) => el('button', { class: 'pli-alt' + (r.song && r.song.videoId === s.videoId ? ' on' : ''), type: 'button', onclick: () => pick(s) },
      s.art ? el('img', { src: s.art, alt: '', loading: 'lazy' }) : el('span', { class: 'pli-noart' }),
      el('span', {}, el('b', { dir: 'auto' }, s.title), el('small', { dir: 'auto' }, [s.artist, s.duration].filter(Boolean).join(' · '))))));
    show(r.alts || []);
    const q = el('input', { class: 'input', type: 'search', dir: 'auto', value: [r.track.title, (r.track.artists || [])[0]].filter(Boolean).join(' '), 'aria-label': t('pli.searchMore') });
    const find = el('form', { class: 'pli-row', onsubmit: async (e) => {
      e.preventDefault();
      const v = q.value.trim();
      if (!v) return;
      try { show(await this.search(v, 'songs')); } catch {}
    } }, q, el('button', { class: 'btn btn-glass btn-sm', type: 'submit' }, icon('i-search'), t('pli.searchMore')));
    this.body(
      el('div', { class: 'pli-from big' }, el('b', { dir: 'auto' }, r.track.title), el('small', { dir: 'auto' }, (r.track.artists || []).join('، '))),
      el('small', { class: 'muted' }, t('pli.pick')), rows, find,
      el('div', { class: 'msheet-btns' },
        el('button', { class: 'btn btn-ghost danger', type: 'button', onclick: () => { r.song = null; r.tier = 'none'; r.removed = true; r.edited = true; back(); } }, icon('i-trash'), t('pli.skip')),
        el('button', { class: 'btn btn-glass', type: 'button', onclick: back }, t('pli.cancel'))));
  },

  /** A pasted playlist link in the music search: offer to import it instead of searching for the address. */
  offerFor(text) {
    const p = PlaylistImportCore.parseLink(text);
    if (!p || p.kind === 'track' || (p.unsupported && !p.short)) return false;
    Sheet.open({ title: t('pli.title'), sub: t('pli.pasteOffer', { s: this.NAMES[p.service] }), items: [
      { icon: 'i-import', label: t('pli.yes'), onclick: () => setTimeout(() => this.open(text), 240) },
    ] });
    return true;
  },
};
