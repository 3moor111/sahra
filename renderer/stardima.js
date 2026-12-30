/* Stardima inside Sahra: the site rebuilt as Sahra's own screens. Home (the top picks and the site's rows),
 * Films, Series, Newly added, search, a title's page with its seasons and episodes, and playback in Sahra's
 * own player. Nothing of the site's pages is ever shown, so none of its ads, pop-ups or betting pages can
 * open: Sahra reads the site's data (stardima-core.js turns it into plain lists), finds the video file
 * inside the video server's page, and plays that file alone.
 * Playing: the title's player page → its video page (v2.hyperwatching.com) → the servers in Sahra's order →
 * the first server whose video file answers → Sahra's player. When a server's video stops, the next server
 * takes over from the same minute. Continue watching keeps the title's page, so it opens again here.
 * Cartoon songs: the songs of music.stardima.com, listed in Sahra and played in Sahra's own music player, with
 * the site's own karaoke words (synced line by line) in the player's Lyrics tab. */
const Stardima = {
  page: null, // the page showing: { view: 'home'|'list'|'search'|'title'|'songs'|'downloads', ... }
  songIds: new Map(), // a song's YouTube id -> its id on the songs site, for its karaoke words
  songsPaint: null, // repaints the songs page's list as the search box changes
  pages: [], // the pages before it, for Back
  cache: new Map(), // address -> { at, text }
  CACHE_MS: 10 * 60 * 1000,
  playing: null, // { servers, i, hash, info } of the video playing
  START_WAIT: 20000, // a server's video that hasn't started by then gives way to the next server

  ar() { return settings.get().lang === 'ar'; },
  body() { return $('#sdBody'); },
  available() { return !!window.sahra?.stardimaGet; },
  canSave() { return !!window.sahra?.stardimaDownloads; },

  // ---------- Reading the site ----------
  async get(url, { json, referer, fresh } = {}) {
    const key = (json ? 'j:' : 'h:') + url;
    const c = !fresh && this.cache.get(key);
    if (c && Date.now() - c.at < this.CACHE_MS) return c.res;
    const res = await window.sahra.stardimaGet(url, { json, referer });
    if (res?.checked) throw new Error('site check');
    if (!res || res.status >= 400) throw new Error(`HTTP ${res?.status || 0}`);
    if (!/\/(embed|watch|p)\//.test(url) && !/uqload|lulu|mixdrop|mxdrop|savefiles|hgcloud|streamhg|tnmr|mxcontent/.test(url)) this.cache.set(key, { at: Date.now(), res });
    return res;
  },
  async text(url, opts) { return (await this.get(url, opts)).text; },

  // ---------- Header and moving between pages ----------
  bind() {
    if (this.bound) return;
    this.bound = true;
    if (!this.canSave() && !(typeof Offline !== 'undefined' && Offline.available())) $('#sdTabs [data-sd="downloads"]')?.remove();
    if (this.canSave()) window.sahra.stardimaDownloads.on((j) => this.dlUpdate(j));
    for (const b of $$('#sdTabs button')) b.addEventListener('click', () => this.tab(b.dataset.sd));
    const box = $('#sdSearch');
    this.suggestWire(box);
    box.addEventListener('search', () => {
      if (this.page?.view === 'songs') return this.songsFilter(box.value);
      if (!box.value.trim() && this.page?.view === 'search') this.back();
    });
    ReadySite.onRemoteChange('stardima', () => { if (App.screen === 'stardima' && this.page?.view === 'mylist') this.render(); });
    document.addEventListener('readysite-history', () => { if (App.screen === 'stardima' && this.page?.view === 'continue') this.render(); });
    $('#sdBack').addEventListener('click', () => { if (!this.back()) App.back(); });
  },
  /** Suggestions under the search box while typing, from the site's own search. */
  suggestWire(box) {
    const list = el('div', { class: 'sd-suggest hidden', role: 'listbox', id: 'sdSuggest' });
    box.closest('.tv-search').append(list);
    box.setAttribute('aria-controls', 'sdSuggest');
    let timer = 0, seq = 0, items = [], at = -1;
    const close = () => { list.classList.add('hidden'); list.replaceChildren(); items = []; at = -1; };
    const mark = () => $$('.sd-sug', list).forEach((b, n) => b.classList.toggle('on', n === at));
    const pick = (it) => { close(); box.blur(); if (App.screen !== 'stardima') App.go('stardima'); this.openTitle(it); };
    const paint = (q, found) => {
      // The site lists some titles more than once: one row each, the one with a picture first.
      const seen = new Set();
      items = [...found].sort((a, b) => !!b.poster - !!a.poster)
        .filter((it) => { const k = [it.kind, it.title, it.year].join('|'); if (seen.has(k)) return false; seen.add(k); return true; })
        .sort((a, b) => found.indexOf(a) - found.indexOf(b)).slice(0, 8);
      at = -1;
      if (!items.length) return close();
      list.replaceChildren(
        ...items.map((it) => el('button', { class: 'sd-sug', type: 'button', role: 'option', onmousedown: (e) => { e.preventDefault(); pick(it); } },
          it.poster ? el('img', { class: 'sd-sug-pic', src: it.poster, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' }) : el('span', { class: 'sd-sug-pic' }),
          el('span', { class: 'sd-sug-text' }, el('b', {}, it.title),
            el('small', {}, [t(it.kind === 'movie' ? 'sd.movie' : 'sd.show'), it.year].filter(Boolean).join(' · '))))),
        el('button', { class: 'sd-sug sd-sug-all', type: 'button', onmousedown: (e) => { e.preventDefault(); close(); this.searchFor(q); } }, icon('i-search'), t('sd.suggestAll', { q })));
      list.classList.remove('hidden');
    };
    const ask = async () => {
      if (this.page?.view === 'songs') { close(); return this.songsFilter(box.value); }
      const q = box.value.trim(), mine = ++seq;
      if (q.length < 2) return close();
      try {
        const found = StardimaCore.suggestions((await this.get(StardimaCore.suggestAddress(q), { json: true })).text);
        if (mine === seq && document.activeElement === box) paint(q, found);
      } catch { if (mine === seq) close(); }
    };
    box.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(ask, 300); });
    box.addEventListener('blur', () => setTimeout(close, 150));
    box.addEventListener('keydown', (e) => {
      const n = list.classList.contains('hidden') ? 0 : items.length;
      if (e.key === 'ArrowDown' && n) { e.preventDefault(); at = (at + 1) % n; mark(); }
      else if (e.key === 'ArrowUp' && n) { e.preventDefault(); at = (at - 1 + n) % n; mark(); }
      else if (e.key === 'Escape' && n) { e.preventDefault(); close(); }
      else if (e.key === 'Enter') {
        e.preventDefault(); clearTimeout(timer); seq++;
        if (at >= 0 && items[at]) pick(items[at]);
        else { close(); this.searchFor(box.value); }
      }
    });
  },
  enter() {
    this.bind();
    if (!this.available()) return this.notHere();
    if (!this.page) this.show({ view: 'home' }, { root: true });
  },
  /** Back inside Stardima: true when it moved back a page. */
  back() {
    if (!this.pages.length) return false;
    this.page = this.pages.pop();
    this.render({ back: true });
    return true;
  },
  show(page, { root } = {}) {
    if (root) this.pages = [];
    else if (this.page) this.pages.push({ ...this.page, scroll: this.body()?.scrollTop || 0 });
    this.page = page;
    this.render();
  },
  tab(which) {
    $('#sdSearch').value = '';
    if (which === 'home') this.show({ view: 'home' }, { root: true });
    else if (which === 'downloads') this.show({ view: 'downloads' }, { root: true });
    else if (which === 'songs') this.show({ view: 'songs' }, { root: true });
    else if (which === 'mylist' || which === 'continue') this.show({ view: which }, { root: true });
    else this.show({ view: 'list', which, n: 1 }, { root: true });
  },
  searchFor(q) {
    q = String(q || '').trim();
    if (this.page?.view === 'songs' && App.screen === 'stardima') return this.songsFilter(q);
    if (!q) return;
    $('#sdSearch').value = q;
    $('#sdSearch').blur();
    if (App.screen !== 'stardima') App.go('stardima');
    this.show({ view: 'search', q, n: 1 }, { root: this.page?.view === 'search' && !this.pages.length });
  },
  markTab() {
    const v = this.page?.view, which = v === 'home' || v === 'downloads' || v === 'songs' || v === 'mylist' || v === 'continue' ? v : v === 'list' ? this.page.which : '';
    $$('#sdTabs button').forEach((b) => b.classList.toggle('active', b.dataset.sd === which));
    const box = $('#sdSearch');
    if (box) box.placeholder = t(v === 'songs' ? 'sd.songsSearch' : 'sd.search');
    if (v !== 'songs') this.songsPaint = null;
  },

  async render({ back } = {}) {
    const body = this.body(), p = this.page;
    if (!body || !p) return;
    this.markTab();
    const token = (this.token = {});
    body.replaceChildren(this.loading());
    body.scrollTop = 0;
    try {
      const nodes = p.view === 'home' ? await this.homeView()
        : p.view === 'list' ? await this.listView(p)
          : p.view === 'search' ? await this.searchView(p)
            : p.view === 'downloads' ? await this.downloadsView()
            : p.view === 'songs' ? await this.songsView(p)
            : p.view === 'mylist' ? this.myListView()
            : p.view === 'continue' ? this.continueView()
            : await this.titleView(p);
      if (this.token !== token) return;
      body.replaceChildren(...[].concat(nodes).filter(Boolean));
      for (const s of $$('.strip', body)) RowArrows.wire(s);
      if (back && p.scroll) body.scrollTop = p.scroll;
    } catch (e) {
      if (this.token !== token) return;
      body.replaceChildren(this.problem(e));
    }
  },
  loading() { return el('div', { class: 'loading-block' }, App.spinner()); },
  problem(e) {
    console.warn('Stardima', e);
    const why = String(e?.message || e || '').replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
    return el('div', { class: 'empty' }, el('b', {}, t('sd.failT')), el('span', {}, t(why === 'site check' ? 'sd.checkS' : 'sd.failS')),
      why && why !== 'site check' ? el('small', { class: 'muted sd-why' }, why) : null,
      e?.detail ? el('button', { class: 'btn btn-glass btn-sm', type: 'button', onclick: (ev) => { navigator.clipboard.writeText(e.detail).then(() => { ev.target.textContent = t('sd.copied'); }).catch(() => {}); } }, t('sd.copyDetail')) : null,
      el('button', { class: 'btn btn-white btn-sm', type: 'button', onclick: () => { this.cache.clear(); this.render(); } }, t('sd.retry')));
  },
  notHere() {
    this.body()?.replaceChildren(el('div', { class: 'empty' }, el('b', {}, t('sd.notHereT')), el('span', {}, t('sd.notHereS'))));
  },

  // ---------- Pages ----------
  async homeView() {
    const C = StardimaCore;
    const home = C.BASE + '/';
    let res = await this.get(home);
    let h = C.home(res.text);
    this.homeFrom = 'page';
    const notes = [];
    if (!h.rows.length && !h.hero.length && window.sahra.stardimaRender) {
      // Some viewers get the home page in a shape Sahra's reader doesn't know: the page is drawn in a hidden
      // window and its rows are read from what the browser drew. Kept for the cache's ten minutes.
      this.cache.delete('h:' + home);
      let drawn = this.cache.get('r:' + home);
      drawn = drawn && Date.now() - drawn.at < this.CACHE_MS ? drawn.res : null;
      if (!drawn) {
        drawn = await window.sahra.stardimaRender(home).catch((e) => ({ ok: false, error: String(e?.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, ''), rows: [] }));
        if (drawn.ok) this.cache.set('r:' + home, { at: Date.now(), res: drawn });
      }
      const fromHtml = drawn.html ? C.home(drawn.html) : { hero: [], rows: [] };
      if (fromHtml.rows.length) { h = fromHtml; this.homeFrom = 'drawn page'; }
      else { const rows = C.fromLinks(drawn.rows); if (rows.length) { h = { hero: [], rows }; this.homeFrom = 'drawn links'; } }
      notes.push(`drawn: ${drawn.why || ''} ${Math.round((drawn.ms || 0) / 1000)} s · links ${drawn.links || 0} · rows ${(drawn.rows || []).length} · ${drawn.title || ''} ${drawn.error || ''}`.trim());
      if (drawn.html) notes.push('drawn page: ' + C.scan(drawn.html));
    }
    if (!h.rows.length && !h.hero.length) {
      // Still nothing: the rows come from the site's lists instead.
      this.cache.delete('h:' + home);
      this.homeFrom = 'lists';
      const which = ['series', 'movies', 'new'];
      const lists = await Promise.all(which.map((w) => this.get(C.listAddress(w, 1), { json: true })
        .then((r) => { const l = C.list(r.text); if (!l.items.length) notes.push(`${w}: ${r.status} · 0 items · ${Math.round(String(r.text).length / 1024)} KB · ${String(r.text).replace(/\s+/g, ' ').slice(0, 80)}`); return l; })
        .catch((e) => { notes.push(`${w}: ${String(e?.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')}`); return null; })));
      which.forEach((w, i) => { if (lists[i]?.items.length) h.rows.push({ title: t('sd.tab.' + w), items: lists[i].items }); });
      if (!h.rows.length) {
        const page = String(res.text);
        const title = (page.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '';
        let where = ''; try { const u = new URL(res.url); where = u.hostname + u.pathname; } catch {}
        const clean = (x) => x.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<svg[\s\S]*?<\/svg>/gi, '').replace(/\s+/g, ' ');
        const main = page.indexOf('<main');
        const card = page.search(/\/(tvshow|movie)\//);
        const e = new Error(`empty home · HTTP ${res.status} · ${where} · ${C.text(title).slice(0, 60)} · ${C.scan(page)}`);
        e.detail = [`${res.status} ${res.url}`, 'page: ' + C.scan(page), ...notes,
          '--- main', clean(page.slice(Math.max(0, main), Math.max(0, main) + 6000)).slice(0, 1800),
          '--- first title link', card < 0 ? 'none' : clean(page.slice(Math.max(0, card - 1500), card + 1500)).slice(0, 1800)].join('\n');
        throw e;
      }
    }
    for (const r of h.rows) if (!r.title) r.title = t('sd.tab.new');
    const out = [];
    if (h.hero.length) out.push(this.hero(h.hero));
    const rows = el('div', { class: 'rows sd-rows' + (h.hero.length ? '' : ' no-hero') });
    const cont = this.continueRow();
    if (cont) rows.append(cont);
    for (const r of h.rows) rows.append(this.row(r.title, r.items, r.sub));
    out.push(rows);
    return out;
  },
  hero(slides) {
    let i = 0;
    const box = el('section', { class: 'hero sd-hero' });
    const dots = el('div', { class: 'sd-dots' }, slides.map((_, n) => el('button', { type: 'button', 'aria-label': String(n + 1), onclick: () => { i = n; paint(); restart(); } })));
    const paint = () => {
      const s = slides[i];
      box.replaceChildren(
        el('div', { class: 'hero-bg', style: s.backdrop ? `background-image:url("${s.backdrop.replace(/"/g, '%22')}")` : '' }),
        s.poster ? el('div', { class: 'hero-poster', style: `background-image:url("${s.poster.replace(/"/g, '%22')}")` }) : null,
        el('div', { class: 'hero-text' },
          el('h1', { class: 'hero-title' }, s.title),
          el('div', { class: 'meta' }, el('span', { class: 'badge' }, t(s.kind === 'movie' ? 'sd.movie' : 'sd.show')), ...s.facts.slice(0, 3).map((f) => el('span', {}, f))),
          s.story ? el('p', { class: 'hero-plot' }, s.story) : null,
          el('div', { class: 'hero-actions' },
            el('button', { class: 'btn btn-white', type: 'button', onclick: () => this.openTitle(s, { autoplay: true }) }, icon('i-play'), t(s.kind === 'movie' ? 'sd.watch' : 'sd.watchShow')),
            el('button', { class: 'btn btn-glass', type: 'button', onclick: () => this.openTitle(s) }, icon('i-info'), t('sd.more')))),
        dots,
        slides.length > 1 ? el('button', { class: 'sd-hero-arrow prev', type: 'button', 'aria-label': t('sd.prev'), onclick: () => { i = (i - 1 + slides.length) % slides.length; paint(); restart(); } }, icon('i-chevron')) : null,
        slides.length > 1 ? el('button', { class: 'sd-hero-arrow next', type: 'button', 'aria-label': t('sd.next'), onclick: () => { i = (i + 1) % slides.length; paint(); restart(); } }, icon('i-chevron')) : null);
      $$('.sd-dots button', box).forEach((d, n) => d.classList.toggle('on', n === i));
    };
    let timer;
    const restart = () => { clearInterval(timer); timer = slides.length > 1 && setInterval(() => { if (!box.isConnected) return clearInterval(timer); i = (i + 1) % slides.length; paint(); }, 9000); };
    paint();
    restart();
    return box;
  },
  row(title, items, sub) {
    const strip = el('div', { class: 'strip' }, items.map((it, i) => this.card(it, i)));
    return el('section', { class: 'row' },
      el('div', { class: 'row-head' }, el('h3', {}, title, sub ? el('small', { class: 'sd-sub' }, sub) : null)),
      strip);
  },
  card(item, i) {
    const fact = item.facts?.find((f) => /مدبلج|مترجم/.test(f)) || item.year || '';
    // Some of the site's posters are missing on its server: then its wide picture, then the name.
    const pics = [item.poster, item.backdrop].filter(Boolean);
    const img = pics.length ? el('img', { class: 'sd-pic', src: pics[0], alt: '', loading: 'lazy', decoding: 'async', onerror: (e) => { pics.shift(); if (pics.length) e.target.src = pics[0]; else this.posterFromPage(item, e.target); } }) : el('span', { class: 'sd-noimg' }, item.title);
    return el('button', { class: 'poster-card sd-card' + (item.members ? ' sd-members' : ''), type: 'button', title: item.title, style: `--i:${i}`, onclick: () => this.openTitle(item) },
      el('div', { class: 'poster-img' },
        img,
        item.members ? el('span', { class: 'badge badge-gold poster-rating', title: t('sd.membersT') }, icon('i-star'), t('sd.members')) : null,
        el('span', { class: 'poster-play' }, el('span', {}, icon('i-play')))),
      el('span', { class: 'poster-name' }, item.title),
      fact ? el('small', { class: 'sd-fact' }, fact) : null);
  },
  /** A card whose pictures are missing on the site's server: the title's own page usually has a working one. */
  async posterFromPage(item, img) {
    const name = el('span', { class: 'sd-noimg' }, item.title);
    img.replaceWith(name);
    try {
      const d = StardimaCore.details(await this.text(item.url), item.url);
      const pic = d.poster || d.backdrop;
      if (!pic || pic === item.poster || pic === item.backdrop) return;
      const good = el('img', { class: 'sd-pic', src: pic, alt: '', decoding: 'async', onerror: () => good.replaceWith(name) });
      good.addEventListener('load', () => name.isConnected && name.replaceWith(good), { once: true });
    } catch {}
  },
  grid(items, more) {
    const g = el('div', { class: 'grid sd-grid' }, items.map((it, i) => this.card(it, i)));
    if (!more) return [g];
    const btn = el('button', { class: 'btn btn-glass sd-more', type: 'button' }, t('sd.loadMore'));
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      try {
        const r = await more();
        g.append(...r.items.map((it, i) => this.card(it, i)));
        if (r.page >= r.last) btn.remove();
      } catch { toast(t('sd.failS')); }
      btn.disabled = false;
    });
    return [g, el('div', { class: 'sd-more-wrap' }, btn)];
  },
  async listView(p) {
    let n = 1;
    const f = p.filter || {};
    const ask = async (page) => StardimaCore.list((await this.get(StardimaCore.listAddress(p.which, page, f), { json: true })).text);
    const [r, groups] = await Promise.all([ask(1), p.which === 'new' ? [] : this.filterGroups(p.which)]);
    const on = Object.entries(f).filter(([, v]) => v && v !== 'all');
    if (!r.items.length && !on.length) throw new Error('empty list');
    const more = r.last > 1 ? async () => { const x = await ask(++n); return x; } : null;
    const out = [el('div', { class: 'browse-head' }, el('h2', {}, t('sd.tab.' + p.which)))];
    if (groups.length) out.push(this.filterBar(f, groups));
    if (!r.items.length) out.push(el('div', { class: 'empty' }, el('b', {}, t('sd.noMatchT')), el('span', {}, t('sd.noMatchS')),
      el('button', { class: 'btn btn-white btn-sm', type: 'button', onclick: () => this.setFilter(null) }, t('sd.clearFilters'))));
    else out.push(...this.grid(r.items, more));
    return out;
  },
  /** The site's own filters for a list (language, free or members, status, categories), read from its page. */
  async filterGroups(which) {
    try { return StardimaCore.filters((await this.get(StardimaCore.listAddress(which, 1))).text); } catch { return []; }
  },
  /** The filters as chips under a list's name: the short groups side by side, the categories in their own row. */
  filterBar(f, groups) {
    const chip = (g, o) => {
      const cur = f[g.name] || 'all';
      return el('button', { class: 'chip' + (cur === o.value ? ' active' : ''), type: 'button', 'aria-pressed': String(cur === o.value),
        onclick: () => this.setFilter(g.name, o.value) }, o.value === 'all' && g.name !== 'sort' ? t('sd.all') : o.label);
    };
    const small = groups.filter((g) => g.options.length <= 8);
    const big = groups.filter((g) => g.options.length > 8);
    const bar = el('div', { class: 'sd-filters' },
      small.length ? el('div', { class: 'sd-filter-groups' }, small.map((g) => el('div', { class: 'sd-filter-group', role: 'group', 'aria-label': g.title },
        el('span', { class: 'sd-filter-name' }, g.title), el('div', { class: 'chip-row' }, g.options.map((o) => chip(g, o)))))) : null,
      ...big.map((g) => el('div', { class: 'sd-filter-cats', role: 'group', 'aria-label': g.title },
        el('span', { class: 'sd-filter-name' }, g.title), el('div', { class: 'strip chip-row sd-cat-strip' }, g.options.map((o) => chip(g, o))))));
    if (Object.values(f).some((v) => v && v !== 'all')) bar.append(el('button', { class: 'btn btn-glass btn-sm sd-clear', type: 'button', onclick: () => this.setFilter(null) }, icon('i-x'), t('sd.clearFilters')));
    return bar;
  },
  setFilter(name, value) {
    if (this.page?.view !== 'list') return;
    const f = name ? { ...(this.page.filter || {}), [name]: value } : {};
    for (const k of Object.keys(f)) if (!f[k] || f[k] === 'all') delete f[k];
    this.page = { ...this.page, filter: f, n: 1 };
    this.render();
  },
  // ---------- Cartoon songs (music.stardima.com) ----------
  async songsView(p) {
    const C = StardimaCore;
    const [all, lists] = await Promise.all([
      this.get(C.songsAddress(), { json: true }).then((r) => C.songs(r.text)),
      this.get(C.playlistsAddress(), { json: true }).then((r) => C.playlists(r.text)).catch(() => []),
    ]);
    if (!all.length) throw new Error('no songs');
    this.hookLyrics();
    for (const x of all) if (x.lyrics) this.songIds.set(x.videoId, x.id);
    const listName = (id) => lists.find((l) => l.id === id)?.name || '';
    const from = t('sd.songsTitle');
    const track = (x) => ({ videoId: x.videoId, title: x.title, artist: t('sd.songsBy'), album: listName(x.playlist), art: x.art, duration: x.duration });
    const play = (songs, i) => { if (typeof Music !== 'undefined') Music.play(songs.map(track), i, { keep: true, from }); };
    const shuffle = (songs) => { if (typeof Music !== 'undefined') Music.playShuffled(songs.map(track), { from }); };
    const sorts = {
      new: (a, b) => b.added - a.added,
      liked: (a, b) => b.likes - a.likes || b.plays - a.plays,
      played: (a, b) => b.plays - a.plays || b.likes - a.likes,
      name: (a, b) => a.title.localeCompare(b.title, 'ar'),
    };
    const n = (x) => Number(x || 0).toLocaleString(this.ar() ? 'ar-EG' : 'en');
    const card = (x, i, row) => el('button', { class: 'sd-song-card', type: 'button', title: x.title, style: `--i:${i}`, onclick: () => play(row, i) },
      el('div', { class: 'sd-song-pic' },
        el('img', { src: x.pic, alt: '', loading: 'lazy', decoding: 'async', referrerpolicy: 'no-referrer', onerror: (e) => { if (e.target.src !== x.art) e.target.src = x.art; } }),
        x.duration ? el('span', { class: 'sd-song-dur num' }, x.duration) : null,
        el('span', { class: 'poster-play' }, el('span', {}, icon('i-play')))),
      el('span', { class: 'sd-song-name' }, x.title),
      el('small', { class: 'sd-song-stats' }, el('span', { title: t('sd.songPlays') }, icon('i-headset'), n(x.plays)), el('span', { title: t('sd.songLikes') }, icon('i-heart'), n(x.likes))));
    const strip = (title, row) => el('section', { class: 'row' },
      el('div', { class: 'row-head' }, el('h3', {}, title)),
      el('div', { class: 'strip sd-song-strip' }, row.map((x, i) => card(x, i, row))));
    const chip = (label, on, onclick) => el('button', { class: 'chip' + (on ? ' active' : ''), type: 'button', 'aria-pressed': String(on), onclick }, label);

    const head = el('div', { class: 'browse-head sd-songs-head' },
      el('div', { class: 'sd-songs-title' }, el('h2', {}, t('sd.tab.songs')), el('small', { class: 'muted' }, t('sd.songsAbout'))),
      el('div', { class: 'sd-songs-actions' },
        el('button', { class: 'btn btn-white btn-sm', type: 'button', onclick: () => play(pick(), 0) }, icon('i-play'), t('sd.playAll')),
        el('button', { class: 'btn btn-glass btn-sm', type: 'button', onclick: () => shuffle(pick()) }, icon('i-shuffle'), t('sd.shuffleAll'))));
    const listChips = el('div', { class: 'chip-row sd-song-lists', role: 'group', 'aria-label': t('sd.songsLists') });
    const about = el('p', { class: 'muted sd-song-about' });
    const rows = el('div', { class: 'sd-song-rows' });
    const listHead = el('div', { class: 'sd-song-listhead' });
    const listBox = el('ol', { class: 'song-list sd-song-list' });
    const pick = () => {
      const base = p.list ? all.filter((x) => x.playlist === p.list) : all;
      return C.findSongs(base, p.q || '').sort(sorts[p.sort] || sorts.new);
    };
    const paint = () => {
      listChips.replaceChildren(chip(t('sd.all'), !p.list, () => { p.list = ''; paint(); }),
        ...lists.filter((l) => all.some((x) => x.playlist === l.id)).map((l) => chip(l.name, p.list === l.id, () => { p.list = l.id; paint(); })));
      const chosen = lists.find((l) => l.id === p.list);
      about.textContent = chosen?.about || '';
      about.classList.toggle('hidden', !chosen?.about);
      // The site's own rows, when nothing is picked or searched.
      const plain = !p.list && !(p.q || '').trim();
      rows.replaceChildren(...(plain ? [
        strip(t('sd.songsNew'), all.slice().sort(sorts.new).slice(0, 16)),
        strip(t('sd.songsLiked'), all.slice().sort(sorts.liked).slice(0, 16)),
        strip(t('sd.songsPlayed'), all.slice().sort(sorts.played).slice(0, 16)),
      ] : []));
      rows.classList.toggle('hidden', !plain);
      for (const st of $$('.strip', rows)) RowArrows.wire(st);
      const l = pick();
      const title = p.q?.trim() ? t('sd.results', { q: p.q.trim() }) : chosen?.name || t('sd.songsAll');
      listHead.replaceChildren(
        el('h3', {}, title, el('small', { class: 'sd-sub' }, t('sd.songsCount', { n: n(l.length) }))),
        el('div', { class: 'chip-row sd-song-sorts', role: 'group', 'aria-label': t('sd.sortBy') },
          ...['new', 'liked', 'played', 'name'].map((k) => chip(t('sd.sort.' + k), (p.sort || 'new') === k, () => { p.sort = k; paint(); }))));
      const now = (typeof Player !== 'undefined' && Player.source?.videoId) || '';
      listBox.replaceChildren(...l.map((x, i) => Music.songRow(track(x), i, () => play(l, i), now === x.videoId, null, { addQueue: true })));
      empty.classList.toggle('hidden', !!l.length);
      listBox.classList.toggle('hidden', !l.length);
    };
    const empty = el('div', { class: 'empty hidden' }, el('b', {}, t('sd.noSongsT')), el('span', {}, t('sd.noSongsS')),
      el('button', { class: 'btn btn-white btn-sm', type: 'button', onclick: () => { p.q = ''; p.list = ''; $('#sdSearch').value = ''; paint(); } }, t('sd.clearFilters')));
    const box = $('#sdSearch');
    if (box && p.q && box.value !== p.q) box.value = p.q;
    this.songsPaint = () => { if (this.page === p) paint(); };
    paint();
    return [head, listChips, about, rows, el('section', { class: 'sd-song-all' }, listHead, listBox, empty)];
  },
  /** The search box on the songs page filters the list as you type. */
  songsFilter(q) {
    if (this.page?.view !== 'songs') return;
    this.page.q = String(q || '');
    if (this.songsPaint) this.songsPaint(); else this.render();
  },
  /** The player's Lyrics tab: a song from the songs site shows the site's own karaoke words. */
  hookLyrics() {
    if (this.lyricsHooked || typeof YTM === 'undefined') return;
    this.lyricsHooked = true;
    const before = YTM.lyrics.bind(YTM);
    YTM.lyrics = (track) => {
      const id = track?.videoId && this.songIds.get(track.videoId);
      if (!id) return before(track);
      const key = 'ly:' + track.videoId;
      if (!YTM.cache.has(key)) {
        YTM.cache.set(key, this.get(StardimaCore.songLyricsAddress(id), { json: true })
          .then((r) => { const lrc = StardimaCore.songLyrics(r.text); return lrc ? { lines: YTM.parseLrc(lrc), plain: '', wordSynced: false, source: 'stardima' } : null; })
          .catch(() => null)
          .then((ly) => { if (ly) return ly; YTM.cache.delete(key); this.songIds.delete(track.videoId); return before(track); }));
      }
      return YTM.cache.get(key);
    };
  },
  async searchView(p) {
    let n = 1;
    // Only the works (films and series): an episode the site lists on its own shows as its series, once.
    const shown = new Set();
    const ask = async (page) => {
      const l = StardimaCore.list((await this.get(StardimaCore.searchAddress(p.q, page), { json: true })).text);
      return { ...l, items: StardimaCore.works(l.items).filter((it) => { const k = it.kind + ':' + it.id; if (shown.has(k)) return false; shown.add(k); return true; }) };
    };
    const r = await ask(1);
    const head = el('div', { class: 'browse-head' }, el('h2', {}, t('sd.results', { q: p.q })));
    if (!r.items.length) return [head, el('div', { class: 'empty' }, t('sd.noResults'))];
    return [head, ...this.grid(r.items, r.last > 1 ? () => ask(++n) : null)];
  },

  // ---------- A title's page: its picture, story, seasons and episodes ----------
  openTitle(item, { autoplay } = {}) {
    if (App.screen !== 'stardima') App.go('stardima');
    this.show({ view: 'title', url: item.url, item, autoplay });
  },
  async titleView(p) {
    const d = StardimaCore.details(await this.text(p.url), p.url);
    const item = p.item || {};
    const title = d.title || item.title || '';
    const backdrop = d.backdrop || item.backdrop || '';
    const poster = d.poster || item.poster || '';
    const info = { kind: d.kind, id: d.id, title, poster, backdrop, url: p.url, play: d.play, members: d.members };
    const actions = el('div', { class: 'hero-actions sd-actions' });
    const head = el('section', { class: 'hero sd-title' },
      el('div', { class: 'hero-bg', style: backdrop ? `background-image:url("${backdrop.replace(/"/g, '%22')}")` : '' }),
      poster ? el('div', { class: 'hero-poster', style: `background-image:url("${poster.replace(/"/g, '%22')}")` }) : null,
      el('div', { class: 'hero-text' },
        el('h1', { class: 'hero-title' }, title),
        el('div', { class: 'meta' },
          el('span', { class: 'badge' }, t(d.kind === 'movie' ? 'sd.movie' : 'sd.show')),
          d.year ? el('span', {}, d.year) : null, d.lang ? el('span', {}, d.lang) : null,
          d.rating ? el('span', { class: 'badge badge-gold' }, icon('i-star'), d.rating) : null,
          d.members ? el('span', { class: 'badge badge-gold' }, t('sd.members')) : null),
        d.story ? el('p', { class: 'hero-plot sd-plot' }, d.story) : null,
        actions));
    const out = [head];
    const listBtn = () => this.listButton({ kind: d.kind === 'movie' ? 'movie' : 'show', id: d.id, url: p.url, title, poster, backdrop, year: d.year, facts: item.facts, members: item.members });
    if (d.kind === 'movie') {
      const saved = this.savedFor(p.url, d.id, 'movie');
      if (saved) {
        actions.append(el('button', { class: 'btn btn-white', type: 'button', onclick: () => this.playMovie(info, saved.position) }, icon('i-play'), t('sd.resume', { t: fmtTime(saved.position) })),
          el('button', { class: 'btn btn-glass', type: 'button', onclick: () => this.playMovie(info, 0) }, t('sd.fromStart')));
      } else actions.append(el('button', { class: 'btn btn-white', type: 'button', onclick: () => this.playMovie(info, 0) }, icon('i-play'), t('sd.watch')));
      actions.append(listBtn());
      if (this.canSave() && !info.members) actions.append(el('button', { class: 'btn btn-glass sd-save', type: 'button', onclick: () => this.saveMovie(info) }, icon('i-download'), t('sd.save')));
      if (p.autoplay) { p.autoplay = false; setTimeout(() => this.playMovie(info, saved ? saved.position : 0), 0); }
      this.checkOut(info, actions);
      return out;
    }
    // A series: its page lists its seasons; each season's page lists its episodes.
    const seasons = this.seasonNames(d.seasons);
    if (!seasons.length) { actions.replaceChildren(this.notOut('show')); return out; }
    const saved = this.savedFor(p.url, d.id, 'show');
    const savedEp = saved && StardimaCore.route(saved.source?.url || '')?.ep;
    const eps = el('div', { class: 'sd-eps' });
    const chips = el('div', { class: 'chip-row sd-seasons' });
    const shows = { info, seasons };
    const pick = async (sid) => {
      $$('button', chips).forEach((c) => c.classList.toggle('active', c.dataset.id === sid));
      eps.replaceChildren(this.loading());
      try {
        const s = await this.season(sid);
        if (!s.episodes.length && seasons.length === 1) { actions.replaceChildren(this.notOut('show')); eps.replaceChildren(); return; }
        eps.replaceChildren(...(s.episodes.length ? s.episodes.map((e, i) => this.episodeCard(shows, sid, s.episodes, i, savedEp)) : [el('div', { class: 'muted' }, t('sd.noEpisodes'))]));
        const cur = eps.querySelector('.sd-ep.now');
        if (cur) cur.scrollIntoView({ block: 'nearest', inline: 'center' });
      } catch (e) { eps.replaceChildren(this.problem(e)); }
    };
    let startSeason = seasons[0].id;
    if (saved?.source?.season && seasons.some((s) => s.id === saved.source.season)) startSeason = saved.source.season;
    for (const s of seasons) chips.append(el('button', { class: 'chip', type: 'button', 'data-id': s.id, onclick: () => pick(s.id) }, s.name));
    out.push(el('section', { class: 'sd-episodes' },
      el('div', { class: 'row-head' }, el('h3', {}, t('ep.list')), seasons.length > 1 ? null : el('span', { class: 'muted' }, seasons[0].name)),
      seasons.length > 1 ? chips : null, eps));
    // The main button: carry on from the episode left, or play the first one.
    if (savedEp) {
      actions.append(el('button', { class: 'btn btn-white', type: 'button', onclick: () => this.resumeEpisode(shows, saved) }, icon('i-play'), t('sd.continueEp', { n: saved.source.number || '' })));
    } else {
      actions.append(el('button', { class: 'btn btn-white', type: 'button', onclick: async () => {
        const s = await this.season(seasons[0].id).catch(() => null);
        const i = s?.episodes.findIndex((e) => !e.members) ?? -1;
        if (i >= 0) this.playEpisode(shows, seasons[0].id, s.episodes, i, 0); else toast(t('sd.membersT'));
      } }, icon('i-play'), t('sd.firstEp')));
    }
    actions.append(listBtn());
    pick(startSeason);
    if (p.autoplay) { p.autoplay = false; setTimeout(() => actions.querySelector('.btn-white')?.click(), 0); }
    return out;
  },
  seasonNames(list) { return (list || []).map((s) => ({ ...s, name: t('ep.season', { n: s.number }) })); },
  /** A title Stardima lists but hasn't put up yet: said on its page, in place of the buttons. */
  notOut(kind) {
    return el('div', { class: 'sd-notout', role: 'status' }, icon('i-history'),
      el('div', {}, el('b', {}, t(kind === 'show' ? 'sd.notOutShowT' : 'sd.notOutT')), el('span', {}, t('sd.notOutS'))));
  },
  /** Looks, once a film's page is open, whether its video is up on the site yet; if not, says so there. */
  async checkOut(info, actions) {
    try {
      const pp = StardimaCore.playPage(await this.text(info.play || `${StardimaCore.BASE}/play/${info.id}`));
      let none = !pp.video;
      if (!none) {
        const hash = StardimaCore.hashOf(pp.video);
        const vp = hash ? await this.videoServers(hash) : { servers: [] };
        none = !vp.servers.length;
      }
      if (none && actions.isConnected) actions.replaceChildren(this.notOut('movie'));
    } catch { /* the buttons stay; playing says what went wrong */ }
  },
  /** Every episode of a season: the site hands them out 24 at a time. */
  async season(id) {
    const episodes = [];
    for (let url = StardimaCore.seasonAddress(id), n = 0; url && n < 60; n++) {
      const page = StardimaCore.season(await this.text(url), id);
      episodes.push(...page.episodes.filter((e) => !episodes.some((x) => x.id === e.id)));
      url = page.more;
    }
    return { episodes };
  },
  async videoServers(hash) { return StardimaCore.videoPage(await this.text(StardimaCore.videoAddress(hash), { referer: StardimaCore.BASE + '/' })); },
  episodeCard(show, sid, list, i, savedEp) {
    const e = list[i];
    const now = String(savedEp || '') === e.id;
    const mark = this.epMarks(show.info.id).get(String(e.id));
    // An episode left half-way carries on from there; a finished one starts again.
    const play = () => (e.members ? toast(t('sd.membersT'), 5000) : this.playEpisode(show, sid, list, i, mark && !mark.watched ? mark.pos : 0));
    const save = this.canSave() && !e.members ? el('button', { class: 'icon-btn sd-ep-save', type: 'button', title: t('sd.saveEp'), 'aria-label': t('sd.saveEp'),
      onclick: (ev) => { ev.stopPropagation(); this.saveEpisode(show, e); } }, icon('i-download')) : null;
    return el('div', { class: 'sd-ep' + (e.members ? ' sd-members' : '') + (now ? ' now' : ''), role: 'button', tabindex: '0', onclick: play,
      onkeydown: (ev) => { if (ev.key === 'Enter' && ev.target === ev.currentTarget) play(); } },
      el('span', { class: 'sd-ep-num' }, String(e.number)),
      el('span', { class: 'sd-ep-text' }, el('b', {}, t('ep.episode', { n: e.number })), e.title ? el('small', {}, e.title) : null),
      e.members ? el('span', { class: 'badge badge-gold' }, t('sd.members')) : now ? el('span', { class: 'badge' }, t('sd.lastWatched')) : mark?.watched ? el('span', { class: 'sd-ep-check', title: t('ep.watched'), 'aria-label': t('ep.watched') }, icon('i-check')) : icon('i-play'), save,
      !e.members && mark && !mark.watched && mark.pct > 0.5 ? el('i', { class: 'sd-prog' }, el('i', { style: `width:${mark.pct}%` })) : null);
  },

  /** Continue watching's Stardima rows, newest first (one per title). */
  continueRows() {
    return ReadySite.continueRows('stardima', (h) => !!StardimaCore.route(h.source.url || ''));
  },
  /** How far each episode of a series was watched: Map episode id -> { pos, dur, pct, watched }. */
  epMarks(showId) {
    const out = new Map();
    const h = this.continueRows().find((x) => { const r = StardimaCore.route(x.source.url); return r && r.id === showId && (r.kind === 'episode' || r.kind === 'show'); });
    if (!h) return out;
    const add = (id, pos, dur) => out.set(String(id), { pos, dur, pct: dur > 0 ? Math.min(100, (pos / dur) * 100) : 0, watched: HistoryCore.watchedTo(pos, dur) });
    for (const e of h.source.eps || []) if (Array.isArray(e)) add(e[0], e[1], e[2]);
    const cur = StardimaCore.route(h.source.url)?.ep;
    if (cur && !out.has(String(cur))) add(cur, h.position, h.duration || 0);
    return out;
  },
  // ---------- My list and Continue watching (the tabs every ready site has: see ready-site.js) ----------
  myListView() {
    const items = ReadySite.mylist('stardima');
    const head = el('div', { class: 'browse-head' }, el('h2', {}, t('rs.myList')));
    if (!items.length) return [head, el('div', { class: 'empty' }, el('b', {}, t('rs.myListEmptyT')), el('span', {}, t('rs.myListEmptyS')))];
    const g = el('div', { class: 'grid sd-grid' }, items.map((it, i) => {
      const card = this.card(it, i);
      card.append(el('span', { class: 'sd-card-x', role: 'button', tabindex: '0', title: t('rs.remove'), 'aria-label': t('rs.remove') + ': ' + it.title,
        onclick: (e) => { e.stopPropagation(); ReadySite.toggle('stardima', it); this.render(); toast(t('rs.removedList'), 5000, { label: t('cw.undo'), onclick: () => { ReadySite.toggle('stardima', it); if (this.page?.view === 'mylist') this.render(); } }); },
        onkeydown: (e) => { if (e.key === 'Enter') e.currentTarget.click(); } }, icon('i-x')));
      return card;
    }));
    return [head, g];
  },
  continueView() {
    const rows = this.continueRows();
    const head = el('div', { class: 'browse-head' }, el('h2', {}, t('rs.continue')));
    if (!rows.length) return [head, el('div', { class: 'empty' }, el('b', {}, t('rs.contEmptyT')), el('span', {}, t('rs.contEmptyS')))];
    const g = el('div', { class: 'grid sd-grid' }, rows.map((h, i) => {
      const card = this.continueCard(h, i);
      card.append(el('span', { class: 'sd-card-x', role: 'button', tabindex: '0', title: t('cw.remove'), 'aria-label': t('cw.remove') + ': ' + h.title,
        onclick: async (e) => { e.stopPropagation(); await ReadySite.removeContinue(h); this.render(); },
        onkeydown: (e) => { if (e.key === 'Enter') e.currentTarget.click(); } }, icon('i-x')));
      return card;
    }));
    return [head, g];
  },
  /** The title page's "My list" button: adds or takes the title off, and says which it is now. */
  listButton(info) {
    const on = () => ReadySite.has('stardima', info);
    const b = el('button', { class: 'btn btn-glass sd-listbtn', type: 'button' });
    const paint = () => { b.classList.toggle('on', on()); b.setAttribute('aria-pressed', String(on())); b.replaceChildren(icon(on() ? 'i-check' : 'i-plus'), t(on() ? 'rs.inList' : 'rs.addList')); };
    b.addEventListener('click', () => { const now = ReadySite.toggle('stardima', info); paint(); toast(t(now ? 'rs.added' : 'rs.removedList'), 3000); });
    paint();
    return b;
  },
  /** The "Continue watching" row on Stardima's home: what was started here, with how far each one got. */
  continueRow() {
    const rows = this.continueRows().slice(0, 20); // the Continue watching tab has them all
    if (!rows.length) return null;
    const card = (h, i) => this.continueCard(h, i);
    const strip = el('div', { class: 'strip' }, rows.map(card));
    return el('section', { class: 'row sd-cont-row' }, el('div', { class: 'row-head' }, el('h3', {}, t('browse.continue'))), strip);
  },
  /** A Continue watching card opens the title's page (its Continue button is there), like an IPTV title does. */
  openFromHistory(h) {
    const r = StardimaCore.route(h.source?.url || '');
    if (!r) return App.resume(h);
    const url = `${StardimaCore.BASE}/${r.kind === 'episode' || r.kind === 'show' ? 'tvshow' : 'movie'}/${r.id}`;
    this.bind();
    this.openTitle({ url, title: String(h.title || '').split(' · ')[0], poster: h.source.image || h.source.page?.image || '' });
  },
  continueCard(h, i) {
    {
      const s = h.source, pct = h.duration ? Math.min(100, (h.position / h.duration) * 100) : 0;
      const done = HistoryCore.watchedTo(h.position, h.duration);
      const img = s.image || s.page?.image || '';
      const sub = s.number ? t('ep.episode', { n: s.number }) : fmtTime(h.position);
      return el('button', { class: 'poster-card sd-card sd-cont', type: 'button', title: h.title, style: `--i:${i}`, onclick: () => this.openFromHistory(h) },
        el('div', { class: 'poster-img' },
          img ? el('img', { class: 'sd-pic', src: img, alt: '', loading: 'lazy', decoding: 'async', referrerpolicy: 'no-referrer', onerror: (e) => e.target.remove() }) : el('span', { class: 'sd-noimg' }, h.title),
          el('span', { class: 'poster-play' }, el('span', {}, icon('i-play'))),
          pct && !done ? el('i', { class: 'sd-prog sd-prog-card' }, el('i', { style: `width:${pct}%` })) : null),
        el('span', { class: 'poster-name' }, String(h.title).split(' · ')[0]),
        el('small', { class: 'sd-fact' }, done ? t('ep.watched') : sub));
    }
  },
  /** What Continue watching saved for this title (the newest), or null. */
  savedFor(url, id, kind) {
    const list = (typeof Account !== 'undefined' && Account.history) || [];
    const match = (h) => {
      const r = StardimaCore.route(h.source?.url || '');
      if (!r) return false;
      if (kind === 'movie') return (r.kind === 'play' || r.kind === 'movie') && r.id === id;
      return (r.kind === 'episode' || r.kind === 'show') && r.id === id;
    };
    const h = list.find(match);
    if (!h || !(h.position > 5)) return null;
    if (kind === 'movie' && h.duration && h.position > h.duration - 120) return null; // finished
    return h;
  },

  // ---------- Playing ----------
  async playMovie(info, at) {
    if (info.members) return toast(t('sd.membersT'), 5000);
    const playUrl = info.play || `${StardimaCore.BASE}/play/${info.id}`;
    this.busy(true);
    try {
      const pp = StardimaCore.playPage(await this.text(playUrl));
      if (!pp.video) throw new Error('no video page: not out');
      await this.playVideo(pp.video, { title: info.title, image: info.poster, page: playUrl }, at);
    } catch (e) { this.failed(e); }
    this.busy(false);
  },
  async playEpisode(show, sid, list, i, at) {
    const e = list[i];
    if (!e) return;
    if (e.members) return toast(t('sd.membersT'), 5000);
    const page = `${StardimaCore.BASE}/tvshow/${show.info.id}/play/${e.id}`;
    const title = `${show.info.title} · ${t('ep.episode', { n: e.number })}`;
    this.busy(true);
    try {
      let video = e.video;
      if (!video) video = StardimaCore.playPage(await this.text(page)).video;
      const nav = { show, sid, list, i };
      await this.playVideo(video, { title, image: show.info.poster, page, season: sid, number: e.number }, at, nav);
    } catch (err) { this.failed(err); }
    this.busy(false);
  },
  async resumeEpisode(show, saved) {
    const r = StardimaCore.route(saved.source.url);
    // A season saved before the site was rebuilt has a number Sahra can't ask for: the episode's page says.
    const sid = show.seasons.find((x) => x.id === saved.source.season)?.id;
    if (!sid) return this.openUrl(saved.source.url, { resumeAt: saved.position });
    const s = await this.season(sid).catch(() => null);
    const i = s ? s.episodes.findIndex((e) => e.id === r.ep) : -1;
    if (i < 0) return this.openUrl(saved.source.url, { resumeAt: saved.position });
    const done = saved.duration && saved.position > saved.duration - 120;
    if (done && s.episodes[i + 1]) return this.playEpisode(show, sid, s.episodes, i + 1, 0);
    this.playEpisode(show, sid, s.episodes, i, done ? 0 : saved.position);
  },

  /** A video page (v2.hyperwatching.com) → its servers → the first video file that answers → Sahra's player. */
  async playVideo(videoUrl, info, at, nav) {
    const hash = StardimaCore.hashOf(videoUrl);
    if (!hash) throw new Error('no video: not out');
    const vp = await this.videoServers(hash);
    const servers = StardimaCore.orderServers(vp.servers);
    if (!servers.length) throw new Error('no servers: not out');
    const run = { hash, servers, info, nav, token: {} };
    this.playing = run;
    return this.tryServers(run, 0, at);
  },
  /** expect: the video playing when a server change was asked (onDead, the Server button). If the viewer has
   *  left it meanwhile, no other server starts. */
  async tryServers(run, from, at, expect) {
    for (let i = from; i < run.servers.length; i++) {
      if (this.playing !== run) return;
      const m = await this.resolve(run.hash, run.servers[i]).catch((e) => { console.warn('Stardima server', run.servers[i].name, e.message || e); return null; });
      if (this.playing !== run || (expect && Player.source !== expect)) return;
      if (!m) continue;
      run.i = i;
      return this.start(run, m, at);
    }
    throw new Error('no server played');
  },
  /** One server: its page → the video file inside it, checked that it answers. { url, kind, referer } or null. */
  async resolve(hash, server) {
    const j = await this.text(StardimaCore.serverUrlAddress(hash, server.id), { json: true, referer: StardimaCore.videoAddress(hash) });
    const pageUrl = StardimaCore.serverPage(j);
    if (!pageUrl) return null;
    const pg = await this.get(pageUrl, { referer: `${StardimaCore.VIDEO_HOST}/` });
    const m = StardimaCore.mediaIn(pg.text);
    if (!m) return null;
    const referer = new URL(pg.url || pageUrl).origin + '/';
    if (m.kind === 'hls') {
      const list = await this.get(m.url, { referer }).catch(() => null);
      if (!list || !/#EXTM3U/.test(list.text)) return null;
    }
    return { ...m, referer, server: server.name };
  },
  async start(run, m, at) {
    await window.sahra.mediaPrepare({ url: m.url, referer: m.referer, domain: true });
    const { info } = run;
    const site = this.ar() ? 'ستارديما' : 'Stardima';
    const source = { kind: 'media', url: m.url, title: info.title, image: info.image || undefined, referer: m.referer,
      page: { url: info.page, title: info.title, image: info.image || undefined, platform: 'stardima', site, season: info.season, number: info.number } };
    const onDead = (pos) => {
      if (this.playing !== run || Player.source !== source) return;
      if (run.i + 1 < run.servers.length) {
        toast(t('sd.nextServer'), 4000);
        this.tryServers(run, run.i + 1, pos, source).catch((e) => this.failed(e));
      } else toast(t('sd.allFailed'), 7000);
    };
    App.startPlayback('media', source, { url: m.url, hls: m.kind === 'hls', onDead }, at > 5 ? at : 0);
    if (Player.source !== source) return;
    this.controls(run, source);
    // A server whose video never starts (its video host not answering): after a while the next one takes over.
    const v = Player.adapter?.video;
    if (!v) return;
    let moved = false, from = null;
    const tick = () => { if (from == null) from = v.currentTime; else if (v.currentTime > from + 0.3) { moved = true; v.removeEventListener('timeupdate', tick); } };
    v.addEventListener('timeupdate', tick);
    setTimeout(() => { if (!moved && Player.source === source && this.playing === run) onDead(at); }, this.START_WAIT);
  },
  /** The player's own buttons for Stardima: change server, and the next episode. */
  controls(run, source) {
    const c = Player.adapter?.controls;
    if (!c) return;
    // Two buttons, each with its own icon: the servers (switch the video server) and, for a series, the episodes.
    const close = () => c.ui.querySelectorAll('.vp-eps').forEach((x) => x.remove());
    const panel = (cls, head, body) => {
      const box = el('div', { class: 'vp-eps ' + cls, role: 'dialog', 'aria-label': head }, el('div', { class: 'vp-eps-head' }, el('b', {}, head),
        el('button', { class: 'vp-btn', type: 'button', 'aria-label': t('common.close'), title: t('common.close'), onclick: (e) => { e.stopPropagation(); box.remove(); } }, icon('i-x'))), body);
      box.addEventListener('click', (e) => e.stopPropagation());
      return box;
    };
    const toggle = (cls, build) => {
      const had = c.ui.querySelector('.' + cls);
      close();
      if (!had) { const box = build(); c.ui.append(box); box.querySelector('.on')?.scrollIntoView({ block: 'center' }); }
    };
    const nav = run.nav;
    if (nav) {
      const nowEp = nav.list[nav.i];
      c.addButton('list', t('ep.list'), () => toggle('sd-eps-panel', () => {
        const list = el('div', { class: 'vp-eps-list' });
        const marks = this.epMarks(nav.show.info.id);
        const sel = el('select', { class: 'input input-sm', 'aria-label': t('ep.seasonLabel') }, nav.show.seasons.map((x) => el('option', { value: x.id, selected: x.id === nav.sid }, x.name)));
        sel.addEventListener('click', (e) => e.stopPropagation());
        const paint = async () => {
          list.replaceChildren(this.loading());
          const eps = sel.value === nav.sid ? nav.list : (await this.season(sel.value).catch(() => ({ episodes: [] }))).episodes;
          list.replaceChildren(...eps.map((e, i) => {
            const on = sel.value === nav.sid && e.id === nowEp.id, m = marks.get(String(e.id));
            return el('button', { class: 'vp-ep' + (on ? ' on' : ''), type: 'button', 'aria-current': on ? 'true' : 'false',
              onclick: (ev) => { ev.stopPropagation(); if (on) return; if (e.members) return toast(t('sd.membersT'), 5000); close(); this.playEpisode(nav.show, sel.value, eps, i, m && !m.watched ? m.pos : 0); } },
              el('span', { class: 'vp-ep-n num' }, String(e.number)),
              el('span', { class: 'vp-ep-t' }, t('ep.episode', { n: e.number })),
              on ? el('span', { class: 'vp-ep-now' }, t('ep.now')) : e.members ? el('span', { class: 'badge badge-gold' }, t('sd.members')) : null,
              m?.watched && !on ? el('span', { class: 'vp-ep-check', title: t('ep.watched'), 'aria-label': t('ep.watched') }) : !on && m && m.pct > 0.5 ? el('i', { class: 'vp-ep-bar' }, el('i', { style: `width:${m.pct}%` })) : null);
          }));
          list.querySelector('.on')?.scrollIntoView({ block: 'center' });
        };
        sel.addEventListener('change', paint);
        const box = panel('sd-eps-panel', nav.show.info.title, list);
        if (nav.show.seasons.length > 1) box.querySelector('.vp-eps-head b').after(sel);
        paint();
        return box;
      }));
    }
    if (run.servers.length > 1) {
      c.addButton('server', `${t('sd.servers')} · ${run.servers[run.i].name}`, () => toggle('sd-srv-panel', () => {
        const list = el('div', { class: 'vp-eps-list' }, run.servers.map((sv, k) => el('button', { class: 'vp-ep' + (k === run.i ? ' on' : ''), type: 'button', 'aria-current': k === run.i ? 'true' : 'false',
          onclick: (ev) => {
            ev.stopPropagation();
            if (Player.source !== source || k === run.i) return close();
            close();
            const at = Player.adapter?.video?.currentTime || 0;
            toast(t('sd.switching', { name: sv.name }), 3000);
            this.tryServers(run, k, at, source).catch(() => this.tryServers(run, 0, at, source).catch((e) => this.failed(e)));
          } },
          el('span', { class: 'vp-ep-n num' }, String(k + 1)), el('span', { class: 'vp-ep-t' }, sv.name), k === run.i ? el('span', { class: 'vp-ep-now' }, t('ep.now')) : null)));
        return panel('sd-srv-panel', t('sd.servers'), list);
      }));
    }
    if (!nav) return;
    const nx = nav.list.slice(nav.i + 1).findIndex((e) => !e.members);
    if (nx < 0) return;
    const ni = nav.i + 1 + nx, ne = nav.list[ni];
    const go = () => { if (Player.source === source) this.playEpisode(nav.show, nav.sid, nav.list, ni, 0); };
    c.addButton('next', `${t('ep.next')} · ${t('ep.episode', { n: ne.number })}`, go);
    // Near the end the next episode is offered; when this one ends it starts by itself.
    const v = Player.adapter.video;
    v?.addEventListener('ended', () => { if (Player.source === source) { toast(`${t('ep.next')} · ${t('ep.episode', { n: ne.number })}`, 3000); setTimeout(go, 2500); } }, { once: true });
  },
  busy(on) {
    clearTimeout(this.busyTimer);
    if (on) this.busyTimer = setTimeout(() => toast(t('sd.preparing'), 8000), 250);
  },
  failed(e) {
    console.warn('Stardima play', e);
    const m = String(e?.message || '');
    toast(t(/not out/.test(m) ? 'sd.notOutToast' : /no server played/.test(m) ? 'sd.allFailed' : 'sd.playFail'), 7000);
  },

  // ---------- Downloads: the same video file Sahra plays, saved in the computer's Videos\Sahra ----------
  saving: new Map(), // id -> the download's latest state
  savePrefer: null, // a server's name to try first (the live check uses it)
  /** The first download asks where to save (a message says it can be changed in Settings); true when it may go on. */
  async ensureDir() {
    const D = window.sahra?.stardimaDownloads;
    if (!D?.dir) return true;
    const cur = await D.dir();
    if (cur.chosen) return true;
    return new Promise((resolve) => {
      let done = false;
      const fin = (v) => { if (!done) { done = true; resolve(v); } };
      Sheet.open({ title: t('sd.dirTitle'), sub: t('sd.dirAsk'), onClose: () => fin(false), items: [
        { icon: 'i-folder', label: t('sd.dirChoose'), onclick: async () => fin(!!(await D.chooseDir())) },
        { icon: 'i-download', label: t('sd.dirDefault', { dir: cur.def }), onclick: async () => { await D.useDefaultDir(); fin(true); } },
      ] });
    });
  },
  async saveMovie(info) {
    if (!(await this.ensureDir())) return;
    const playUrl = info.play || `${StardimaCore.BASE}/play/${info.id}`;
    toast(t('sd.saveStarting'), 4000);
    try {
      const pp = StardimaCore.playPage(await this.text(playUrl));
      if (!pp.video) throw new Error('no video page');
      await this.saveVideo(pp.video, { title: info.title, image: info.poster, page: playUrl });
    } catch (e) { this.saveFailed(e); }
  },
  async saveEpisode(show, e) {
    if (!(await this.ensureDir())) return;
    const page = `${StardimaCore.BASE}/tvshow/${show.info.id}/play/${e.id}`;
    toast(t('sd.saveStarting'), 4000);
    try {
      const video = e.video || StardimaCore.playPage(await this.text(page)).video;
      await this.saveVideo(video, { title: `${show.info.title} - ${t('ep.episode', { n: e.number })}`, image: show.info.poster, page });
    } catch (err) { this.saveFailed(err); }
  },
  /** The same server order as playing (the best picture first). */
  async saveVideo(videoUrl, info) {
    const hash = StardimaCore.hashOf(videoUrl);
    if (!hash) throw new Error('no video');
    const vp = await this.videoServers(hash);
    const servers = StardimaCore.orderServers(vp.servers);
    const order = this.savePrefer ? [...servers.filter((s) => s.name.toLowerCase() === this.savePrefer), ...servers.filter((s) => s.name.toLowerCase() !== this.savePrefer)] : servers;
    for (const s of order) {
      const m = await this.resolve(hash, s).catch(() => null);
      if (!m) continue;
      await window.sahra.mediaPrepare({ url: m.url, referer: m.referer, domain: true });
      const j = await window.sahra.stardimaDownloads.start({ url: m.url, hls: m.kind === 'hls', referer: m.referer, name: info.title, image: info.image || '', page: info.page });
      this.dlUpdate(j);
      toast(t('sd.saveStarted', { name: info.title }), 5000);
      return j;
    }
    throw new Error('no server played');
  },
  saveFailed(e) {
    console.warn('Stardima save', e);
    toast(t(/no server played|no servers/.test(String(e?.message)) ? 'sd.saveNoServer' : 'sd.saveFail'), 7000);
  },
  dlUpdate(j) {
    if (!j?.id) return;
    const before = this.saving.get(j.id);
    this.saving.set(j.id, j);
    if (before?.state === 'run' && j.state === 'done') toast(t('sd.saveDone', { name: j.name }), 6000);
    if (before?.state === 'run' && j.state === 'fail') toast(t('sd.saveFail'), 7000);
    const row = document.querySelector(`.sd-dl[data-id="${CSS.escape(j.id)}"]`);
    if (row) row.replaceWith(this.dlRow(j));
    else if (this.page?.view === 'downloads' && App.screen === 'stardima') this.render();
  },
  dlRow(j) {
    const D = window.sahra.stardimaDownloads;
    const pct = j.total ? Math.min(100, Math.round((j.got / j.total) * 100)) : 0;
    const size = (b) => (b > 1e9 ? (b / 1e9).toFixed(1) + ' GB' : Math.max(1, Math.round(b / 1e6)) + ' MB');
    const line = j.state === 'run' ? (j.total ? (j.unit === 'bytes' ? t('sd.dlBytes', { a: size(j.got), b: size(j.total) }) : t('sd.dlPct', { p: pct })) : t('sd.dlStarting'))
      : j.state === 'done' ? (j.size ? t('sd.dlDone') + ' · ' + size(j.size) : t('sd.dlDone'))
        : j.state === 'stopped' ? t('sd.dlStopped') : t('sd.dlFailed');
    const acts = el('div', { class: 'sd-dl-acts' });
    if (j.state === 'run') acts.append(el('button', { class: 'btn btn-glass btn-sm', type: 'button', onclick: () => D.stop(j.id) }, icon('i-x'), t('sd.dlStop')));
    if (j.state === 'done' && j.file) {
      acts.append(el('button', { class: 'btn btn-white btn-sm', type: 'button', onclick: () => D.open(j.file) }, icon('i-play'), t('sd.dlOpen')),
        el('button', { class: 'btn btn-glass btn-sm', type: 'button', onclick: () => D.show(j.file) }, icon('i-folder'), t('sd.dlShow')),
        el('button', { class: 'icon-btn', type: 'button', title: t('sd.dlDelete'), 'aria-label': t('sd.dlDelete'), onclick: async () => { await D.remove(j.file); this.saving.delete(j.id); this.render(); } }, icon('i-trash')));
    }
    return el('div', { class: 'sd-dl sd-dl-' + j.state, 'data-id': j.id },
      j.image ? el('img', { class: 'sd-dl-pic', src: j.image, alt: '', onerror: (e) => e.target.remove() }) : el('span', { class: 'sd-dl-pic sd-dl-nopic' }, icon('i-download')),
      el('div', { class: 'sd-dl-text' }, el('b', {}, j.name), el('small', {}, line),
        j.state === 'run' ? el('i', { class: 'sd-dl-bar' }, el('i', { style: `width:${pct}%` })) : null),
      acts);
  },
  /** Cartoon songs saved from this site (Sahra's music downloads, by their credit "Stardima"), listed on the Downloads tab. */
  songDownloads() {
    if (typeof Offline === 'undefined' || !Offline.available()) return null;
    const mine = (s) => /^(stardima|ستارديما)$/i.test(String(s.artist || '').trim());
    const box = el('section', { class: 'sd-dl-songs' });
    const paint = () => {
      const songs = Offline.songs().filter(mine);
      const now = (typeof Player !== 'undefined' && Player.source?.videoId) || '';
      box.replaceChildren(el('div', { class: 'browse-head sd-dl-songs-head' }, el('h2', {}, t('sd.tab.songs')),
        songs.length ? el('div', { class: 'sd-songs-actions' },
          el('button', { class: 'btn btn-white btn-sm', type: 'button', onclick: () => Music.play(songs, 0, { keep: true, from: t('sd.songsTitle') }) }, icon('i-play'), t('sd.playAll')),
          el('button', { class: 'btn btn-glass btn-sm', type: 'button', onclick: () => Music.playShuffled(songs, { from: t('sd.songsTitle') }) }, icon('i-shuffle'), t('sd.shuffleAll'))) : null),
        songs.length ? el('ol', { class: 'song-list sd-song-list' }, songs.map((x, i) => Music.songRow(x, i, () => Music.play(songs, i, { keep: true, from: t('sd.songsTitle') }), now === x.videoId)))
          : el('p', { class: 'muted sd-dl-note' }, t('sd.dlSongsNone')));
    };
    paint();
    const off = Offline.on(() => { if (!box.isConnected) return off(); paint(); });
    return box;
  },
  async downloadsView() {
    const head = el('div', { class: 'browse-head' }, el('h2', {}, t('sd.tab.downloads')));
    const songs = this.songDownloads();
    if (!this.canSave()) return songs ? [head, songs] : [head, el('div', { class: 'empty' }, t('sd.dlNotHere'))];
    const list = await window.sahra.stardimaDownloads.list();
    for (const j of list) if (!j.id.startsWith('f:')) this.saving.set(j.id, j);
    const where = await window.sahra.stardimaDownloads.dir?.().catch(() => null);
    const note = el('p', { class: 'muted sd-dl-note' }, where ? t('sd.dlWhereDir', { dir: where.dir }) : t('sd.dlWhere'),
      el('button', { class: 'btn btn-glass btn-sm', type: 'button', onclick: () => window.sahra.stardimaDownloads.show('') }, icon('i-folder'), t('sd.dlFolder')));
    if (!list.length) return [head, note, songs && Offline.songs().some((s) => /^(stardima|ستارديما)$/i.test(String(s.artist || '').trim())) ? null : el('div', { class: 'empty' }, el('b', {}, t('sd.dlNoneT')), el('span', {}, t('sd.dlNoneS'))), songs];
    return [head, note, el('div', { class: 'sd-dls' }, list.map((j) => this.dlRow(j))), songs];
  },

  // ---------- A stardima.com address opened from anywhere (Continue watching, a pasted link) ----------
  async openUrl(url, resume) {
    const r = StardimaCore.route(url);
    App.go('stardima');
    this.bind();
    if (!this.available()) return this.notHere();
    if (!this.page) this.show({ view: 'home' }, { root: true });
    if (!r) return;
    const at = resume?.resumeAt || 0;
    if (r.kind === 'movie' || r.kind === 'show') return this.show({ view: 'title', url: `${StardimaCore.BASE}/${r.kind === 'movie' ? 'movie' : 'tvshow'}/${r.id}` });
    this.busy(true);
    try {
      if (r.kind === 'play') {
        const pp = StardimaCore.playPage(await this.text(url));
        await this.playVideo(pp.video, { title: pp.title || '', page: url }, at);
      } else {
        const showUrl = `${StardimaCore.BASE}/tvshow/${r.id}`;
        const d = StardimaCore.details(await this.text(showUrl), showUrl);
        const pp = StardimaCore.playPage(await this.text(url));
        const seasons = this.seasonNames(d.seasons);
        const sid = (seasons.find((x) => x.number === pp.season) || seasons[0])?.id;
        const show = { info: { kind: 'show', id: r.id, title: d.title, poster: d.poster, backdrop: d.backdrop, url: showUrl, play: d.play }, seasons };
        const s = sid ? await this.season(sid) : { episodes: [] };
        const i = s.episodes.findIndex((e) => e.id === r.ep);
        if (i < 0) await this.playVideo(pp.video, { title: d.title, image: d.poster, page: url }, at);
        else await this.playEpisode(show, sid, s.episodes, i, at);
      }
    } catch (e) { this.failed(e); }
    this.busy(false);
  },
};

Object.assign(I18N.ar, {
  'sd.dirTitle': 'فين تحب نحفظ التحميلات؟', 'sd.dirAsk': 'اختار فولدر لملفات الفيديو اللي هتحملها. تقدر تغيّره بعد كده من الإعدادات.',
  'sd.dirChoose': 'اختار فولدر…', 'sd.dirDefault': 'استخدم الفولدر الافتراضي ({dir})', 'sd.dlWhereDir': 'التحميلات بتتحفظ كملفات فيديو في {dir}، وبتشتغل على أي برنامج فيديو. تقدر تغيّر المكان من الإعدادات.',
  'set.dlDir': 'فولدر تحميل الفيديو', 'set.dlDirChange': 'غيّر الفولدر',
  'sd.dlSongsNone': 'مفيش أغاني كرتون متحملة. دوس ⋯ جنب أي أغنية في تبويب أغاني الكرتون واختار "تحميل".',
  'rs.myList': 'قايمتي', 'rs.continue': 'كمّل المشاهدة', 'rs.addList': 'أضف لقايمتي', 'rs.inList': 'في قايمتي', 'rs.added': 'اتضاف لقايمتي',
  'rs.removedList': 'اتشال من قايمتي', 'rs.remove': 'شيل من القايمة',
  'rs.myListEmptyT': 'قايمتك فاضية', 'rs.myListEmptyS': 'دوس "أضف لقايمتي" في صفحة أي فيلم أو مسلسل عشان ترجعله بسرعة.',
  'rs.contEmptyT': 'مفيش حاجة لسه تكمّلها', 'rs.contEmptyS': 'أي فيلم أو حلقة تبدأ تتفرج عليها هنا هتلاقيها مكانها بالظبط.',
  'sd.tab.songs': 'أغاني الكرتون', 'sd.songsTitle': 'أغاني الكرتون من ستارديما', 'sd.songsBy': 'ستارديما',
  'sd.songsAbout': 'شارات الكرتون من موقع نوستالجيا ستارديما، وكلماتها ماشية مع الأغنية زي الكاريوكي في تبويب الكلمات.',
  'sd.playAll': 'شغّل الكل', 'sd.shuffleAll': 'عشوائي', 'sd.songsLists': 'قوائم الأغاني', 'sd.songsSearch': 'دوّر في الأغاني',
  'sd.songsNew': 'أحدث الشارات المضافة', 'sd.songsLiked': 'الأكثر إعجابًا', 'sd.songsPlayed': 'الأكثر استماعًا', 'sd.songsAll': 'كل الأغاني',
  'sd.songsCount': '{n} أغنية', 'sd.sortBy': 'الترتيب', 'sd.sort.new': 'الأحدث', 'sd.sort.liked': 'الأكثر إعجابًا', 'sd.sort.played': 'الأكثر استماعًا', 'sd.sort.name': 'بالاسم',
  'sd.songPlays': 'مرات الاستماع على الموقع', 'sd.songLikes': 'الإعجابات على الموقع',
  'sd.noSongsT': 'مفيش أغاني بالشكل ده', 'sd.noSongsS': 'جرّب كلمة تانية أو قائمة تانية.',
  'sd.title': 'ستارديما', 'sd.tab.home': 'الرئيسية', 'sd.tab.movies': 'أفلام', 'sd.tab.series': 'مسلسلات', 'sd.tab.new': 'المضاف حديثًا',
  'sd.search': 'دوّر في ستارديما', 'sd.movie': 'فيلم', 'sd.show': 'مسلسل', 'sd.watch': 'شاهد', 'sd.watchShow': 'شاهد الحلقات', 'sd.more': 'التفاصيل',
  'sd.members': 'للمشتركين', 'sd.membersT': 'ده للمشتركين في ستارديما بس، ومش هيشتغل هنا.', 'sd.loadMore': 'اعرض أكتر',
  'sd.results': 'نتايج "{q}"', 'sd.noResults': 'مفيش نتايج. جرّب اسم تاني أو اكتبه بالإنجليزي.', 'sd.resume': 'كمّل من {t}', 'sd.fromStart': 'من الأول',
  'sd.firstEp': 'شغّل الحلقة الأولى', 'sd.continueEp': 'كمّل الحلقة {n}', 'sd.noEpisodes': 'الحلقات مش ظاهرة دلوقتي.', 'sd.lastWatched': 'آخر حلقة',
  'sd.preparing': 'بجهّز الفيديو…', 'sd.playFail': 'الفيديو مفتحش. جرّب تاني بعد شوية.', 'sd.allFailed': 'ولا سيرفر من سيرفرات الفيديو اشتغل دلوقتي. جرّب تاني بعد شوية.',
  'sd.prev': 'السابق', 'sd.next': 'التالي', 'sd.all': 'الكل', 'sd.clearFilters': 'امسح الفلاتر',
  'sd.noMatchT': 'مفيش حاجة بالاختيارات دي', 'sd.noMatchS': 'جرّب تغيّر الفلتر أو تمسحه.',
  'sd.notOutT': 'الفيلم ده لسه مانزلش على ستارديما', 'sd.notOutShowT': 'المسلسل ده لسه حلقاته مانزلتش على ستارديما',
  'sd.notOutS': 'هو موجود في القايمة بس الفيديو نفسه لسه مش مرفوع. ارجعله بعدين.', 'sd.notOutToast': 'ده لسه مانزلش على ستارديما. ارجعله بعدين.',
  'sd.suggestAll': 'كل النتايج لـ «{q}»',
  'sd.tab.downloads': 'التحميلات', 'sd.save': 'تحميل', 'sd.saveEp': 'حمّل الحلقة دي', 'sd.saveStarting': 'بجهّز ملف الفيديو للتحميل…',
  'sd.saveStarted': 'بيتحمّل “{name}”. تابعه من التحميلات.', 'sd.saveDone': 'اتحمّل “{name}”', 'sd.saveFail': 'التحميل وقف. جرّب تاني بعد شوية.',
  'sd.saveNoServer': 'ولا سيرفر من سيرفرات الفيديو شغال دلوقتي، فمفيش حاجة اتحمّلت. جرّب تاني بعد شوية.',
  'sd.dlStarting': 'بيبدأ…', 'sd.dlPct': 'بيتحمّل · {p}٪', 'sd.dlBytes': 'بيتحمّل · {a} من {b}', 'sd.dlDone': 'اتحمّل', 'sd.dlStopped': 'اتوقف', 'sd.dlFailed': 'مكملش',
  'sd.dlStop': 'وقّف', 'sd.dlOpen': 'شغّل', 'sd.dlShow': 'وريني مكانه', 'sd.dlDelete': 'امسح الملف', 'sd.dlFolder': 'افتح الفولدر',
  'sd.dlWhere': 'التحميلات بتتحفظ كملفات فيديو في Videos > Sahra على الكمبيوتر، وبتشتغل على أي برنامج فيديو.',
  'sd.dlNoneT': 'مفيش تحميلات لسه', 'sd.dlNoneS': 'دوس "تحميل" في صفحة أي فيلم، أو زرار التحميل جنب أي حلقة.', 'sd.dlNotHere': 'التحميل شغال في سهرة على الكمبيوتر بس دلوقتي.',
  'sd.copyDetail': 'انسخ التفاصيل لـ Claude', 'sd.copied': 'اتنسخت',
  'sd.checkS': 'ستارديما طلبت تتأكد إنك مش روبوت، والتأكيد مكملش. دوس "جرّب تاني"، ولو فتح شباك صغير لستارديما كمّل التأكيد فيه.',
  'sd.nextServer': 'السيرفر ده مش بيرد، بجرّب اللي بعده…', 'sd.server': 'السيرفر', 'sd.servers': 'السيرفرات', 'sd.switching': 'بغيّر لـ {name}…',
  'sd.failT': 'ستارديما مش بترد دلوقتي', 'sd.failS': 'اتأكد إن النت شغال وجرّب تاني.', 'sd.retry': 'جرّب تاني',
  'sd.notHereT': 'ستارديما مش جاهزة على الجهاز ده لسه', 'sd.notHereS': 'حدّث سهرة لآخر نسخة.',
});
Object.assign(I18N.en, {
  'sd.dirTitle': 'Where should downloads be saved?', 'sd.dirAsk': 'Choose a folder for the video files you download. You can change it later in Settings.',
  'sd.dirChoose': 'Choose a folder…', 'sd.dirDefault': 'Use the default folder ({dir})', 'sd.dlWhereDir': 'Downloads are saved as video files in {dir}, and play in any video player. You can change the place in Settings.',
  'set.dlDir': 'Video download folder', 'set.dlDirChange': 'Change folder',
  'sd.dlSongsNone': 'No cartoon songs downloaded yet. Press ⋯ beside any song on the Cartoon songs tab and choose “Download”.',
  'rs.myList': 'My list', 'rs.continue': 'Continue watching', 'rs.addList': 'Add to my list', 'rs.inList': 'In my list', 'rs.added': 'Added to my list',
  'rs.removedList': 'Removed from my list', 'rs.remove': 'Remove from the list',
  'rs.myListEmptyT': 'Your list is empty', 'rs.myListEmptyS': 'Press “Add to my list” on any film or series to come back to it fast.',
  'rs.contEmptyT': 'Nothing to continue yet', 'rs.contEmptyS': 'Start any film or episode here and it will wait for you at the same minute.',
  'sd.tab.songs': 'Cartoon songs', 'sd.songsTitle': 'Stardima cartoon songs', 'sd.songsBy': 'Stardima',
  'sd.songsAbout': 'Cartoon theme songs from Stardima\'s nostalgia site, with karaoke words that follow the song in the Lyrics tab.',
  'sd.playAll': 'Play all', 'sd.shuffleAll': 'Shuffle', 'sd.songsLists': 'Song lists', 'sd.songsSearch': 'Search the songs',
  'sd.songsNew': 'Newly added theme songs', 'sd.songsLiked': 'Most liked', 'sd.songsPlayed': 'Most played', 'sd.songsAll': 'All songs',
  'sd.songsCount': '{n} songs', 'sd.sortBy': 'Order', 'sd.sort.new': 'Newest', 'sd.sort.liked': 'Most liked', 'sd.sort.played': 'Most played', 'sd.sort.name': 'By name',
  'sd.songPlays': 'Plays on the site', 'sd.songLikes': 'Likes on the site',
  'sd.noSongsT': 'No songs like that', 'sd.noSongsS': 'Try another word or another list.',
  'sd.title': 'Stardima', 'sd.tab.home': 'Home', 'sd.tab.movies': 'Films', 'sd.tab.series': 'Series', 'sd.tab.new': 'Newly added',
  'sd.search': 'Search Stardima', 'sd.movie': 'Film', 'sd.show': 'Series', 'sd.watch': 'Watch', 'sd.watchShow': 'Watch episodes', 'sd.more': 'Details',
  'sd.members': 'Members', 'sd.membersT': 'This is for Stardima members only and doesn\'t play here.', 'sd.loadMore': 'Show more',
  'sd.results': 'Results for "{q}"', 'sd.noResults': 'Nothing found. Try another name, or in English.', 'sd.resume': 'Resume from {t}', 'sd.fromStart': 'From the start',
  'sd.firstEp': 'Play episode 1', 'sd.continueEp': 'Continue episode {n}', 'sd.noEpisodes': 'Episodes aren\'t showing right now.', 'sd.lastWatched': 'Last watched',
  'sd.preparing': 'Getting the video ready…', 'sd.playFail': 'The video didn\'t open. Try again in a bit.', 'sd.allFailed': 'None of the video servers is working right now. Try again in a bit.',
  'sd.prev': 'Previous', 'sd.next': 'Next', 'sd.all': 'All', 'sd.clearFilters': 'Clear filters',
  'sd.noMatchT': 'Nothing matches these filters', 'sd.noMatchS': 'Try another filter, or clear them.',
  'sd.notOutT': 'This film isn\'t out on Stardima yet', 'sd.notOutShowT': 'This show\'s episodes aren\'t out on Stardima yet',
  'sd.notOutS': 'It\'s listed, but the video itself isn\'t up yet. Check back later.', 'sd.notOutToast': 'This isn\'t out on Stardima yet. Check back later.',
  'sd.suggestAll': 'All results for “{q}”',
  'sd.nextServer': 'This server isn\'t answering, trying the next one…', 'sd.server': 'Server', 'sd.servers': 'Servers', 'sd.switching': 'Switching to {name}…',
  'sd.copyDetail': 'Copy the details for Claude', 'sd.copied': 'Copied',
  'sd.checkS': 'Stardima asked to check you\'re not a robot, and the check didn\'t finish. Press Try again: if a small Stardima window opens, finish the check in it.',
  'sd.failT': 'Stardima isn\'t answering right now', 'sd.failS': 'Check your connection and try again.', 'sd.retry': 'Try again',
  'sd.tab.downloads': 'Downloads', 'sd.save': 'Download', 'sd.saveEp': 'Download this episode', 'sd.saveStarting': 'Getting the video file ready to download…',
  'sd.saveStarted': 'Downloading “{name}”. Follow it in Downloads.', 'sd.saveDone': '“{name}” is downloaded', 'sd.saveFail': 'The download stopped. Try again in a bit.',
  'sd.saveNoServer': 'None of the video servers is working right now, so nothing was downloaded. Try again in a bit.',
  'sd.dlStarting': 'Starting…', 'sd.dlPct': 'Downloading · {p}%', 'sd.dlBytes': 'Downloading · {a} of {b}', 'sd.dlDone': 'Downloaded', 'sd.dlStopped': 'Stopped', 'sd.dlFailed': 'Didn\'t finish',
  'sd.dlStop': 'Stop', 'sd.dlOpen': 'Play', 'sd.dlShow': 'Show in folder', 'sd.dlDelete': 'Delete the file', 'sd.dlFolder': 'Open the folder',
  'sd.dlWhere': 'Downloads are saved as video files in Videos > Sahra on this computer, and play in any video player.',
  'sd.dlNoneT': 'No downloads yet', 'sd.dlNoneS': 'Press “Download” on a film, or the download button beside an episode.', 'sd.dlNotHere': 'Downloading works in Sahra on the computer for now.',
  'sd.notHereT': 'Stardima isn\'t ready on this device yet', 'sd.notHereS': 'Update Sahra to the newest version.',
});
