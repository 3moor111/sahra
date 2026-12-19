/* Laroza inside Sahra: the site rebuilt as Sahra's own screens. Home (hero carousel + rows), Films (with
 * category & sort chips), Series (directory + series pages with episodes), Newly added, Most viewed, Search
 * (with live suggestions), Downloads, and playback in Sahra's own player with automatic server fallback and
 * manual Server switch. None of the site's pages are ever shown, so no ads or pop-ups can open. */
const Laroza = {
  page: null, // { view: 'home'|'movies'|'series'|'new'|'top'|'cat'|'search'|'title'|'downloads', ... }
  pages: [],
  cache: new Map(),
  CACHE_MS: 10 * 60 * 1000,
  playing: null, // { servers, i, info, episodes, epIndex }
  START_WAIT: 20000,
  saving: new Map(),
  catsCache: null,

  ar() { return settings.get().lang === 'ar'; },
  body() { return $('#lzBody'); },
  available() { return !!window.sahra?.larozaGet; },
  canSave() { return !!window.sahra?.stardimaDownloads; },

  // ---------- Reading the site ----------
  async get(url, { referer, fresh } = {}) {
    const key = 'h:' + url;
    const c = !fresh && this.cache.get(key);
    if (c && Date.now() - c.at < this.CACHE_MS) return c.res;
    const res = await window.sahra.larozaGet(url, { referer });
    if (res?.checked) throw new Error('site check');
    if (!res || res.status >= 400) throw new Error(`HTTP ${res?.status || 0}`);
    if (!/\/(embed|play\.php)/i.test(url) && !/okhd|film77|mixdrop|mxdrop|mxcontent|mp4plus|vidoba|anafast|cdnz|vidmoly|uqload|lulu|savefiles|hgcloud|streamhls|bysejikuar|voe|upzur|vidara/i.test(url)) {
      this.cache.set(key, { at: Date.now(), res });
    }
    return res;
  },
  async text(url, opts) { return (await this.get(url, opts)).text; },

  // ---------- Header, tabs & navigation ----------
  bind() {
    if (this.bound) return;
    this.bound = true;
    if (!this.canSave()) $('#lzTabs [data-lz="downloads"]')?.remove();
    else window.sahra.stardimaDownloads.on((j) => this.dlUpdate(j));
    for (const b of $$('#lzTabs button')) b.addEventListener('click', () => this.tab(b.dataset.lz));
    const box = $('#lzSearch');
    this.suggestWire(box);
    box.addEventListener('search', () => { if (!box.value.trim() && this.page?.view === 'search') this.back(); });
    $('#lzBack').addEventListener('click', () => { if (!this.back()) App.back(); });
  },
  suggestWire(box) {
    const list = el('div', { class: 'sd-suggest hidden', role: 'listbox', id: 'lzSuggest' });
    box.closest('.tv-search').append(list);
    box.setAttribute('aria-controls', 'lzSuggest');
    let timer = 0, seq = 0, items = [], at = -1;
    const close = () => { list.classList.add('hidden'); list.replaceChildren(); items = []; at = -1; };
    const mark = () => $$('.sd-sug', list).forEach((b, n) => b.classList.toggle('on', n === at));
    const pick = (it) => { close(); box.blur(); if (App.screen !== 'laroza') App.go('laroza'); this.openTitle(it); };
    const paint = (q, found) => {
      const seen = new Set();
      items = found.filter((it) => {
        const k = it.title.toLowerCase();
        if (seen.has(k)) return false;
        seen.add(k); return true;
      }).slice(0, 8);
      at = -1;
      if (!items.length) return close();
      list.replaceChildren(
        ...items.map((it) => el('button', { class: 'sd-sug', type: 'button', role: 'option', onmousedown: (e) => { e.preventDefault(); pick(it); } },
          it.poster ? el('img', { class: 'sd-sug-pic', src: it.poster, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' }) : el('span', { class: 'sd-sug-pic' }),
          el('span', { class: 'sd-sug-text' }, el('b', {}, it.title),
            el('small', {}, [t(it.kind === 'series' ? 'lz.show' : (it.kind === 'episode' ? 'lz.episode' : 'lz.movie')), it.year].filter(Boolean).join(' · '))))),
        el('button', { class: 'sd-sug sd-sug-all', type: 'button', onmousedown: (e) => { e.preventDefault(); close(); this.searchFor(q); } }, icon('i-search'), t('lz.suggestAll', { q })));
      list.classList.remove('hidden');
    };
    const ask = async () => {
      const q = box.value.trim(), mine = ++seq;
      if (q.length < 2) return close();
      try {
        const r = LarozaCore.list(await this.text(LarozaCore.searchAddress(q, 1)));
        if (mine === seq && document.activeElement === box) paint(q, r.items);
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
    if (which === 'home') this.show({ view: 'home' }, { root: true });
    else if (which === 'movies') this.show({ view: 'cat', slug: 'all_movies_13', title: t('lz.tab.movies') }, { root: true });
    else if (which === 'series') this.show({ view: 'series' }, { root: true });
    else if (which === 'new') this.show({ view: 'new' }, { root: true });
    else if (which === 'top') this.show({ view: 'top' }, { root: true });
    else if (which === 'downloads') this.show({ view: 'downloads' }, { root: true });
  },
  searchFor(q) {
    q = String(q || '').trim();
    if (!q) return;
    if (App.screen !== 'laroza') App.go('laroza');
    this.show({ view: 'search', q });
  },
  markTab() {
    const v = this.page?.view || 'home';
    const active = v === 'cat' ? 'movies' : v;
    for (const b of $$('#lzTabs button')) b.classList.toggle('active', b.dataset.lz === active);
  },
  notHere() {
    this.body()?.replaceChildren(el('div', { class: 'empty' }, el('b', {}, t('lz.notHereT')), el('span', {}, t('lz.notHereS'))));
  },
  failView(e) {
    const msg = String(e?.message || e || '');
    const why = /site check/.test(msg) ? 'check' : 'fail';
    const detail = e?.detail || `Laroza error: ${msg}`;
    const copyBtn = el('button', { class: 'btn btn-glass btn-sm', type: 'button', onclick: async (ev) => {
      try { await navigator.clipboard.writeText(detail); ev.currentTarget.textContent = t('lz.copied'); } catch {}
    } }, t('lz.copyDetail'));
    return el('div', { class: 'empty' },
      el('b', {}, t('lz.failT')),
      el('span', {}, t(why === 'check' ? 'lz.checkS' : 'lz.failS')),
      el('div', { class: 'hero-actions' },
        copyBtn,
        el('button', { class: 'btn btn-white btn-sm', type: 'button', onclick: () => { this.cache.clear(); this.render(); } }, t('lz.retry'))));
  },

  async render({ back } = {}) {
    this.markTab();
    const box = this.body();
    if (!box) return;
    const p = this.page;
    box.replaceChildren(el('div', { class: 'empty' }, el('div', { class: 'spinner' })));
    try {
      let nodes;
      if (p.view === 'home') nodes = await this.homeView();
      else if (p.view === 'cat') nodes = await this.catView(p);
      else if (p.view === 'series') nodes = await this.seriesListView(p);
      else if (p.view === 'new') nodes = await this.simpleListView(t('lz.tab.new'), (n) => LarozaCore.newAddress(n));
      else if (p.view === 'top') nodes = await this.simpleListView(t('lz.tab.top'), (n) => LarozaCore.topAddress(n));
      else if (p.view === 'search') nodes = await this.searchView(p);
      else if (p.view === 'title') nodes = await this.titleView(p);
      else if (p.view === 'downloads') nodes = await this.downloadsView();
      else nodes = await this.homeView();
      if (this.page !== p) return;
      box.replaceChildren(...nodes);
      for (const st of $$('.strip', box)) if (typeof RowArrows !== 'undefined') RowArrows.wire(st);
      if (back && p.scroll) box.scrollTop = p.scroll; else box.scrollTop = 0;
    } catch (e) {
      if (this.page !== p) return;
      console.warn('Laroza render', e);
      box.replaceChildren(this.failView(e));
    }
  },

  // ---------- Home ----------
  async homeView() {
    const html = await this.text(LarozaCore.homeAddress());
    const h = LarozaCore.home(html);
    if (!h.hero.length && !h.rows.length) {
      const err = new Error('empty home: ' + LarozaCore.scan(html));
      err.detail = `URL: ${LarozaCore.homeAddress()}\nScan: ${LarozaCore.scan(html)}\n${html.replace(/<script[\s\S]*?<\/script>/gi, '').slice(0, 2800)}`;
      throw err;
    }
    const nodes = [];
    if (h.hero.length) nodes.push(this.hero(h.hero));
    for (const r of h.rows) {
      if (r.items.length) nodes.push(this.row(r.title || t('lz.tab.new'), r.items, r.link));
    }
    return nodes;
  },
  hero(slides) {
    let i = 0;
    const box = el('section', { class: 'hero sd-hero' });
    const dots = slides.length > 1 ? el('div', { class: 'sd-dots' }, slides.map((_, n) =>
      el('button', { type: 'button', 'aria-label': String(n + 1), onclick: () => { i = n; paint(); restart(); } }))) : null;
    const paint = () => {
      const s = slides[i];
      box.replaceChildren(
        el('div', { class: 'hero-bg', style: s.backdrop ? `background-image:url("${s.backdrop.replace(/"/g, '%22')}")` : '' }),
        el('div', { class: 'hero-scrim' }),
        el('div', { class: 'hero-copy' },
          el('h1', {}, s.title),
          el('div', { class: 'meta' },
            el('span', { class: 'badge' }, t(s.kind === 'series' ? 'lz.show' : (s.kind === 'episode' ? 'lz.episode' : 'lz.movie'))),
            s.year ? el('span', {}, s.year) : null,
            s.rating ? el('span', { class: 'badge badge-gold' }, icon('i-star'), s.rating) : null,
            ...(s.facts || []).slice(0, 2).map((f) => el('span', {}, f))),
          s.story ? el('p', { class: 'plot' }, s.story) : null,
          el('div', { class: 'hero-actions' },
            el('button', { class: 'btn btn-white', type: 'button', onclick: () => this.openTitle(s, { autoplay: true }) }, icon('i-play'), t('lz.watch')),
            el('button', { class: 'btn btn-glass', type: 'button', onclick: () => this.openTitle(s) }, icon('i-info'), t('lz.more')))),
        dots,
        slides.length > 1 ? el('button', { class: 'sd-hero-arrow prev', type: 'button', 'aria-label': t('lz.prev'), onclick: () => { i = (i - 1 + slides.length) % slides.length; paint(); restart(); } }, icon('i-chevron')) : null,
        slides.length > 1 ? el('button', { class: 'sd-hero-arrow next', type: 'button', 'aria-label': t('lz.next'), onclick: () => { i = (i + 1) % slides.length; paint(); restart(); } }, icon('i-chevron')) : null);
      $$('.sd-dots button', box).forEach((d, n) => d.classList.toggle('on', n === i));
    };
    let timer;
    const restart = () => { clearInterval(timer); timer = slides.length > 1 && setInterval(() => { if (!box.isConnected) return clearInterval(timer); i = (i + 1) % slides.length; paint(); }, 9000); };
    paint();
    restart();
    return box;
  },
  row(title, items, link) {
    const strip = el('div', { class: 'strip' }, items.map((it, i) => this.card(it, i)));
    const seeAll = link ? el('button', { class: 'btn btn-glass btn-sm', type: 'button', onclick: () => this.openUrl(link) }, t('lz.seeAll')) : null;
    return el('section', { class: 'row' },
      el('div', { class: 'row-head' }, el('h3', {}, title), seeAll),
      strip);
  },
  card(item, i) {
    const fact = item.facts?.[0] || item.year || item.duration || '';
    const img = item.poster
      ? el('img', { class: 'sd-pic', src: item.poster, alt: '', loading: 'lazy', decoding: 'async', referrerpolicy: 'no-referrer', onerror: (e) => e.target.replaceWith(el('span', { class: 'sd-noimg' }, item.title)) })
      : el('span', { class: 'sd-noimg' }, item.title);
    return el('button', { class: 'poster-card sd-card', type: 'button', title: item.title, style: `--i:${i}`, onclick: () => this.openTitle(item) },
      el('div', { class: 'poster-img' }, img, el('span', { class: 'poster-play' }, el('span', {}, icon('i-play')))),
      el('span', { class: 'poster-name' }, item.title),
      fact ? el('small', { class: 'sd-fact' }, fact) : null);
  },
  grid(items, more) {
    const g = el('div', { class: 'grid sd-grid' }, items.map((it, i) => this.card(it, i)));
    if (!more) return [g];
    const btn = el('button', { class: 'btn btn-glass sd-more', type: 'button' }, t('lz.loadMore'));
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      try {
        const r = await more();
        g.append(...r.items.map((it, i) => this.card(it, i)));
        if (r.page >= r.last || !r.items.length) btn.remove();
      } catch { toast(t('lz.failS')); }
      btn.disabled = false;
    });
    return [g, el('div', { class: 'sd-more-wrap' }, btn)];
  },

  // ---------- Lists, categories & sort ----------
  async categories() {
    if (this.catsCache) return this.catsCache;
    try { this.catsCache = LarozaCore.categories(await this.text(LarozaCore.catsAddress())); }
    catch { this.catsCache = []; }
    return this.catsCache;
  },
  async catView(p) {
    let n = 1;
    const slug = p.slug || 'all_movies_13';
    const sort = p.sort || 'date';
    const ask = async (page) => LarozaCore.list(await this.text(LarozaCore.catAddress(slug, page, sort)));
    const [r, cats] = await Promise.all([ask(1), this.categories()]);
    const head = el('div', { class: 'browse-head' }, el('h2', {}, p.title || cats.find((c) => c.slug === slug)?.label || t('lz.tab.movies')));
    const out = [head];
    if (cats.length) {
      const catStrip = el('div', { class: 'strip chip-row sd-cat-strip', role: 'group', 'aria-label': t('lz.categories') },
        cats.map((c) => el('button', { class: 'chip' + (c.slug === slug ? ' active' : ''), type: 'button', onclick: () => { this.page = { ...p, slug: c.slug, title: c.label }; this.render(); } }, c.label)));
      out.push(el('div', { class: 'sd-filters' }, el('div', { class: 'sd-filter-cats' }, catStrip)));
    }
    const sortRow = el('div', { class: 'chip-row', role: 'group', 'aria-label': t('lz.sortBy') },
      ['date', 'views', 'rating', 'title'].map((s) => el('button', { class: 'chip' + (sort === s ? ' active' : ''), type: 'button', onclick: () => { this.page = { ...p, sort: s }; this.render(); } }, t('lz.sort.' + s))));
    out.push(sortRow);
    if (!r.items.length) out.push(el('div', { class: 'empty' }, t('lz.noResults')));
    else out.push(...this.grid(r.items, r.last > 1 ? () => ask(++n) : null));
    return out;
  },
  async seriesListView() {
    let n = 1;
    const ask = async (page) => LarozaCore.list(await this.text(LarozaCore.seriesListAddress(page)));
    const r = await ask(1);
    const head = el('div', { class: 'browse-head' }, el('h2', {}, t('lz.tab.series')));
    if (!r.items.length) return [head, el('div', { class: 'empty' }, t('lz.noResults'))];
    return [head, ...this.grid(r.items, r.last > 1 ? () => ask(++n) : null)];
  },
  async simpleListView(title, addrFn) {
    let n = 1;
    const ask = async (page) => LarozaCore.list(await this.text(addrFn(page)));
    const r = await ask(1);
    const head = el('div', { class: 'browse-head' }, el('h2', {}, title));
    if (!r.items.length) return [head, el('div', { class: 'empty' }, t('lz.noResults'))];
    return [head, ...this.grid(r.items, r.last > 1 ? () => ask(++n) : null)];
  },
  async searchView(p) {
    let n = 1;
    const ask = async (page) => LarozaCore.list(await this.text(LarozaCore.searchAddress(p.q, page)));
    const r = await ask(1);
    const head = el('div', { class: 'browse-head' }, el('h2', {}, t('lz.results', { q: p.q })));
    if (!r.items.length) return [head, el('div', { class: 'empty' }, t('lz.noResults'))];
    return [head, ...this.grid(r.items, r.last > 1 ? () => ask(++n) : null)];
  },

  // ---------- Title / Series / Episode page ----------
  openTitle(item, { autoplay } = {}) {
    if (App.screen !== 'laroza') App.go('laroza');
    this.show({ view: 'title', url: item.url, item, autoplay });
  },
  async titleView(p) {
    const r = LarozaCore.route(p.url);
    const html = await this.text(p.url);
    if (r?.kind === 'series') {
      const s = LarozaCore.seriesDetails(html, p.url);
      const item = p.item || {};
      const title = s.title || item.title || '';
      const poster = s.poster || item.poster || '';
      const head = el('section', { class: 'hero sd-title' },
        el('div', { class: 'hero-bg', style: poster ? `background-image:url("${poster.replace(/"/g, '%22')}")` : '' }),
        el('div', { class: 'hero-scrim' }),
        el('div', { class: 'hero-copy' },
          el('h1', {}, title),
          el('div', { class: 'meta' },
            el('span', { class: 'badge' }, t('lz.show')),
            s.category ? el('span', {}, s.category) : null,
            ...(s.facts || []).map((f) => el('span', {}, f))),
          s.story ? el('p', { class: 'plot' }, s.story) : null,
          el('div', { class: 'hero-actions' },
            s.episodes.length ? el('button', { class: 'btn btn-white', type: 'button', onclick: () => this.playEpisodeList(s.episodes, 0, { title, poster, seriesUrl: p.url }) }, icon('i-play'), t('lz.firstEp')) : null)));
      const epList = el('section', { class: 'row sd-eps' },
        el('div', { class: 'row-head' }, el('h3', {}, t('lz.episodes'))),
        s.episodes.length
          ? el('div', { class: 'ep-list' }, s.episodes.map((ep, idx) => el('div', { class: 'ep-row' },
            el('button', { class: 'ep-main', type: 'button', onclick: () => this.playEpisodeList(s.episodes, idx, { title, poster, seriesUrl: p.url }) },
              el('span', { class: 'ep-num num' }, String(ep.number)),
              el('span', { class: 'ep-name' }, ep.title)),
            this.canSave() ? el('button', { class: 'icon-btn', type: 'button', title: t('lz.saveEp'), onclick: () => this.saveVideoId(ep.id, `${title} - ${ep.title}`, poster, ep.url) }, icon('i-download')) : null)))
          : el('div', { class: 'empty' }, t('lz.notOutShowT')));
      if (p.autoplay && s.episodes.length) setTimeout(() => this.playEpisodeList(s.episodes, 0, { title, poster, seriesUrl: p.url }), 50);
      return [head, epList];
    }

    // Movie or single episode page
    const d = LarozaCore.videoDetails(html, p.url);
    const item = p.item || {};
    const title = d.title || item.title || '';
    const poster = d.poster || item.poster || '';
    const actions = el('div', { class: 'hero-actions sd-actions' },
      el('button', { class: 'btn btn-white', type: 'button', onclick: () => this.playById(d.id, { title, poster, page: p.url, episodes: d.episodes }) }, icon('i-play'), t('lz.watch')),
      this.canSave() ? el('button', { class: 'btn btn-glass', type: 'button', onclick: () => this.saveVideoId(d.id, title, poster, p.url) }, icon('i-download'), t('lz.save')) : null,
      d.seriesUrl ? el('button', { class: 'btn btn-glass', type: 'button', onclick: () => this.openUrl(d.seriesUrl) }, icon('i-list'), t('lz.allEpisodes')) : null);
    const head = el('section', { class: 'hero sd-title' },
      el('div', { class: 'hero-bg', style: poster ? `background-image:url("${poster.replace(/"/g, '%22')}")` : '' }),
      el('div', { class: 'hero-scrim' }),
      el('div', { class: 'hero-copy' },
        el('h1', {}, title),
        el('div', { class: 'meta' },
          el('span', { class: 'badge' }, t(d.kind === 'episode' ? 'lz.episode' : 'lz.movie')),
          d.year ? el('span', {}, d.year) : null),
        d.story ? el('p', { class: 'plot' }, d.story) : null,
        actions));
    const nodes = [head];
    if (d.episodes.length) {
      nodes.push(el('section', { class: 'row sd-eps' },
        el('div', { class: 'row-head' }, el('h3', {}, t('lz.episodes'))),
        el('div', { class: 'ep-list' }, d.episodes.map((ep, idx) => el('div', { class: 'ep-row' },
          el('button', { class: 'ep-main' + (ep.id === d.id ? ' active' : ''), type: 'button', onclick: () => this.playEpisodeList(d.episodes, idx, { title: ep.title, poster, seriesUrl: d.seriesUrl || p.url }) },
            el('span', { class: 'ep-num num' }, String(ep.number)),
            el('span', { class: 'ep-name' }, ep.title)),
          this.canSave() ? el('button', { class: 'icon-btn', type: 'button', title: t('lz.saveEp'), onclick: () => this.saveVideoId(ep.id, `${title} - ${ep.title}`, poster, ep.url) }, icon('i-download')) : null)))));
    }
    if (p.autoplay && d.id) setTimeout(() => this.playById(d.id, { title, poster, page: p.url, episodes: d.episodes }), 50);
    return nodes;
  },

  // ---------- Playback & Server fallback ----------
  async resolve(server) {
    const html = await this.text(server.url, { referer: LarozaCore.BASE + '/', fresh: true });
    const m = LarozaCore.mediaIn(html);
    if (!m || !/^https:\/\//i.test(m.url)) return null;
    if (m.kind === 'hls') {
      const check = await fetch(m.url).then((r) => r.ok ? r.text() : '').catch(() => '');
      // Some hosts check Referer; if browser fetch fails CORS, trust #EXTM3U from main session or allow it
      if (check && !check.trim().startsWith('#EXTM3U')) return null;
    }
    return { ...m, referer: new URL(server.url).origin + '/' };
  },
  async playEpisodeList(episodes, idx, meta) {
    const ep = episodes[idx];
    if (!ep) return;
    await this.playById(ep.id, { title: `${meta.title || ep.title} · ${ep.title}`.replace(/^(.+) · \1$/, '$1'), poster: ep.poster || meta.poster, page: ep.url, episodes, epIndex: idx, seriesTitle: meta.title, seriesUrl: meta.seriesUrl });
  },
  async playById(id, info = {}, startAt = 0) {
    if (!id) return toast(t('lz.playFail'));
    toast(t('lz.preparing'), 5000);
    try {
      const pp = LarozaCore.playPage(await this.text(LarozaCore.playAddress(id), { referer: LarozaCore.videoAddress(id), fresh: true }));
      const servers = LarozaCore.orderServers(pp.servers);
      if (!servers.length) return toast(t('lz.notOutToast'), 6000);
      this.playing = { servers, i: 0, info: { ...info, id }, episodes: info.episodes || pp.episodes || [], epIndex: info.epIndex ?? -1 };
      await this.tryServer(0, startAt);
    } catch (e) {
      console.warn('Laroza play', e);
      toast(t('lz.playFail'), 6000);
    }
  },
  async tryServer(fromIdx, startAt = 0) {
    const p = this.playing;
    if (!p) return;
    for (let i = fromIdx; i < p.servers.length; i++) {
      const s = p.servers[i];
      p.i = i;
      try {
        const m = await this.resolve(s);
        if (!m) continue;
        await window.sahra.mediaPrepare({ url: m.url, referer: m.referer, domain: true });
        const source = {
          kind: 'media', url: m.url, title: p.info.title || 'Laroza', image: p.info.poster || '',
          platform: 'laroza', site: t('lz.title'), page: p.info.page || LarozaCore.videoAddress(p.info.id),
          live: false,
        };
        const onDead = (pos) => {
          if (this.playing !== p || Player.source !== source) return;
          if (i + 1 < p.servers.length) {
            toast(t('lz.nextServer'), 4000);
            this.tryServer(i + 1, pos || 0);
          } else toast(t('lz.allFailed'), 7000);
        };
        App.startPlayback('media', source, { url: m.url, hls: m.kind === 'hls', live: false, onDead }, startAt > 5 ? startAt : 0);
        if (Player.source === source) this.controls(p, source);
        this.watchStart(p, i, source, startAt);
        return;
      } catch {}
    }
    toast(t('lz.allFailed'), 7000);
  },
  controls(p, source) {
    const c = Player.adapter?.controls;
    if (!c) return;
    if (p.servers.length > 1) {
      c.addButton('list', `${t('lz.server')} · ${p.servers[p.i].name}`, () => {
        if (Player.source !== source) return;
        const at = Player.adapter?.video?.currentTime || 0;
        const next = (p.i + 1) % p.servers.length;
        toast(t('lz.switching', { name: p.servers[next].name }), 3000);
        this.tryServer(next, at);
      });
    }
    if (p.episodes?.length && p.epIndex >= 0 && p.epIndex + 1 < p.episodes.length) {
      const ni = p.epIndex + 1;
      const ne = p.episodes[ni];
      c.addButton('next', `${t('ep.next')} · ${ne.title}`, () => {
        if (Player.source === source) this.playEpisodeList(p.episodes, ni, { title: p.info.seriesTitle, poster: p.info.poster, seriesUrl: p.info.seriesUrl });
      });
    }
  },
  watchStart(p, idx, source, at = 0) {
    clearTimeout(this.startTimer);
    const v = Player.adapter?.video;
    if (!v) return;
    let moved = false, from = null;
    const tick = () => { if (from == null) from = v.currentTime; else if (v.currentTime > from + 0.3) { moved = true; v.removeEventListener('timeupdate', tick); } };
    v.addEventListener('timeupdate', tick);
    this.startTimer = setTimeout(() => {
      if (!moved && this.playing === p && p.i === idx && Player.source === source) {
        if (idx + 1 < p.servers.length) { toast(t('lz.nextServer'), 4000); this.tryServer(idx + 1, at); }
        else toast(t('lz.allFailed'), 7000);
      }
    }, this.START_WAIT);
  },
  nextServer() {
    const p = this.playing;
    if (!p || p.servers.length < 2) return;
    const at = Player.adapter?.video?.currentTime || 0;
    const next = (p.i + 1) % p.servers.length;
    toast(t('lz.switching', { name: p.servers[next].name }), 3000);
    this.tryServer(next, at);
  },

  // ---------- Downloads (reuses Videos\Sahra engine) ----------
  async saveVideoId(id, title, image, page) {
    if (!this.canSave()) return toast(t('lz.dlNotHere'));
    toast(t('lz.saveStarting'), 4000);
    try {
      const pp = LarozaCore.playPage(await this.text(LarozaCore.playAddress(id), { fresh: true }));
      const servers = LarozaCore.orderServers(pp.servers);
      for (const s of servers) {
        const m = await this.resolve(s).catch(() => null);
        if (!m) continue;
        await window.sahra.mediaPrepare({ url: m.url, referer: m.referer, domain: true });
        const j = await window.sahra.stardimaDownloads.start({ url: m.url, hls: m.kind === 'hls', referer: m.referer, name: title, image: image || '', page: page || LarozaCore.videoAddress(id) });
        this.dlUpdate(j);
        toast(t('lz.saveStarted', { name: title }), 5000);
        return j;
      }
      toast(t('lz.saveNoServer'), 7000);
    } catch { toast(t('lz.saveFail'), 7000); }
  },
  dlUpdate(j) {
    if (!j?.id) return;
    this.saving.set(j.id, j);
    const row = document.querySelector(`#lzBody .sd-dl[data-id="${CSS.escape(j.id)}"]`);
    if (row) row.replaceWith(this.dlRow(j));
    else if (this.page?.view === 'downloads' && App.screen === 'laroza') this.render();
  },
  dlRow(j) {
    const D = window.sahra.stardimaDownloads;
    const pct = j.total ? Math.min(100, Math.round((j.got / j.total) * 100)) : 0;
    const size = (b) => (b > 1e9 ? (b / 1e9).toFixed(1) + ' GB' : Math.max(1, Math.round(b / 1e6)) + ' MB');
    const line = j.state === 'run' ? (j.total ? (j.unit === 'bytes' ? `${size(j.got)} / ${size(j.total)}` : `${pct}%`) : t('lz.dlStarting'))
      : j.state === 'done' ? (j.size ? t('lz.dlDone') + ' · ' + size(j.size) : t('lz.dlDone'))
        : j.state === 'stopped' ? t('lz.dlStopped') : t('lz.dlFailed');
    const acts = el('div', { class: 'sd-dl-acts' });
    if (j.state === 'run') acts.append(el('button', { class: 'btn btn-glass btn-sm', type: 'button', onclick: () => D.stop(j.id) }, icon('i-x'), t('lz.dlStop')));
    if (j.state === 'done' && j.file) {
      acts.append(el('button', { class: 'btn btn-white btn-sm', type: 'button', onclick: () => D.open(j.file) }, icon('i-play'), t('lz.dlOpen')),
        el('button', { class: 'btn btn-glass btn-sm', type: 'button', onclick: () => D.show(j.file) }, icon('i-folder'), t('lz.dlShow')),
        el('button', { class: 'icon-btn', type: 'button', title: t('lz.dlDelete'), onclick: async () => { await D.remove(j.file); this.saving.delete(j.id); this.render(); } }, icon('i-trash')));
    }
    return el('div', { class: 'sd-dl sd-dl-' + j.state, 'data-id': j.id },
      j.image ? el('img', { class: 'sd-dl-pic', src: j.image, alt: '', onerror: (e) => e.target.remove() }) : el('span', { class: 'sd-dl-pic sd-dl-nopic' }, icon('i-download')),
      el('div', { class: 'sd-dl-text' }, el('b', {}, j.name), el('small', {}, line),
        j.state === 'run' ? el('i', { class: 'sd-dl-bar' }, el('i', { style: `width:${pct}%` })) : null),
      acts);
  },
  async downloadsView() {
    const head = el('div', { class: 'browse-head' }, el('h2', {}, t('lz.tab.downloads')));
    if (!this.canSave()) return [head, el('div', { class: 'empty' }, t('lz.dlNotHere'))];
    const list = await window.sahra.stardimaDownloads.list();
    const note = el('p', { class: 'muted sd-dl-note' }, t('lz.dlWhere'),
      el('button', { class: 'btn btn-glass btn-sm', type: 'button', onclick: () => window.sahra.stardimaDownloads.show('') }, icon('i-folder'), t('lz.dlFolder')));
    if (!list.length) return [head, note, el('div', { class: 'empty' }, el('b', {}, t('lz.dlNoneT')), el('span', {}, t('lz.dlNoneS')))];
    return [head, note, el('div', { class: 'sd-dls' }, list.map((j) => this.dlRow(j)))];
  },

  // ---------- Opening any Laroza URL ----------
  async openUrl(url, resume) {
    const r = LarozaCore.route(url);
    App.go('laroza');
    this.bind();
    if (!this.available()) return this.notHere();
    if (!this.page) this.show({ view: 'home' }, { root: true });
    if (!r) return;
    if (r.kind === 'home') return this.tab('home');
    if (r.kind === 'cat') return this.show({ view: 'cat', slug: r.cat || 'all_movies_13' });
    if (r.kind === 'search') return this.searchFor(r.q);
    if (r.kind === 'series' || r.kind === 'video') return this.show({ view: 'title', url: LarozaCore.abs(url) });
    if (r.kind === 'play') return this.playById(r.id, { page: url }, resume?.resumeAt || 0);
    if (r.kind === 'list') {
      if (r.path.includes('moslslat')) return this.tab('series');
      if (r.path.includes('topvideos')) return this.tab('top');
      return this.tab('new');
    }
  },
};

Object.assign(I18N.ar, {
  'rs.laroza': 'أفلام ومسلسلات عربية وأجنبية وتركية وهندية ومسرحيات',
  'lz.title': 'لاروزا', 'lz.tab.home': 'الرئيسية', 'lz.tab.movies': 'الأفلام', 'lz.tab.series': 'المسلسلات',
  'lz.tab.new': 'الأحدث', 'lz.tab.top': 'الأكثر مشاهدة', 'lz.tab.downloads': 'التحميلات',
  'lz.search': 'دوّر في لاروزا', 'lz.movie': 'فيلم', 'lz.show': 'مسلسل', 'lz.episode': 'حلقة',
  'lz.watch': 'شاهد', 'lz.more': 'التفاصيل', 'lz.seeAll': 'عرض الكل', 'lz.loadMore': 'اعرض أكتر',
  'lz.results': 'نتايج "{q}"', 'lz.noResults': 'مفيش نتايج. جرّب كلمة تانية.', 'lz.suggestAll': 'كل النتايج لـ «{q}»',
  'lz.categories': 'الأقسام', 'lz.sortBy': 'الترتيب',
  'lz.sort.date': 'الأحدث', 'lz.sort.views': 'الأكثر مشاهدة', 'lz.sort.rating': 'الأعلى تقييمًا', 'lz.sort.title': 'بالاسم',
  'lz.firstEp': 'شغّل الحلقة الأولى', 'lz.episodes': 'الحلقات', 'lz.allEpisodes': 'كل حلقات المسلسل',
  'lz.notOutShowT': 'الحلقات مش ظاهرة دلوقتي.', 'lz.notOutToast': 'مفيش سيرفرات شغالة للعمل ده دلوقتي.',
  'lz.preparing': 'بجهّز الفيديو…', 'lz.playFail': 'الفيديو مفتحش. جرّب تاني بعد شوية.',
  'lz.allFailed': 'ولا سيرفر اشتغل دلوقتي. جرّب تاني بعد شوية.', 'lz.nextServer': 'السيرفر مش بيرد، بجرّب اللي بعده…',
  'lz.switching': 'بغيّر لـ {name}…', 'lz.server': 'السيرفر', 'lz.prev': 'السابق', 'lz.next': 'التالي',
  'lz.save': 'تحميل', 'lz.saveEp': 'حمّل الحلقة', 'lz.saveStarting': 'بجهّز التحميل…',
  'lz.saveStarted': 'بيتحمّل “{name}”. تابعه من التحميلات.', 'lz.saveFail': 'التحميل وقف.', 'lz.saveNoServer': 'ولا سيرفر شغال للتحميل دلوقتي.',
  'lz.dlStarting': 'بيبدأ…', 'lz.dlDone': 'اتحمّل', 'lz.dlStopped': 'اتوقف', 'lz.dlFailed': 'مكملش',
  'lz.dlStop': 'وقّف', 'lz.dlOpen': 'شغّل', 'lz.dlShow': 'وريني مكانه', 'lz.dlDelete': 'امسح', 'lz.dlFolder': 'افتح الفولدر',
  'lz.dlWhere': 'التحميلات بتتحفظ في Videos > Sahra.', 'lz.dlNoneT': 'مفيش تحميلات لسه', 'lz.dlNoneS': 'دوس تحميل في صفحة أي فيلم أو حلقة.',
  'lz.dlNotHere': 'التحميل شغال على الكمبيوتر بس دلوقتي.',
  'lz.failT': 'لاروزا مش بترد دلوقتي', 'lz.failS': 'اتأكد إن النت شغال وجرّب تاني.', 'lz.checkS': 'الموقع طلب تأكيد بشري.',
  'lz.retry': 'جرّب تاني', 'lz.copyDetail': 'انسخ التفاصيل', 'lz.copied': 'اتنسخت',
  'lz.notHereT': 'لاروزا مش جاهزة على الجهاز ده لسه', 'lz.notHereS': 'حدّث سهرة لآخر نسخة.',
});
Object.assign(I18N.en, {
  'rs.laroza': 'Arabic, foreign, Turkish & Indian films, series and plays',
  'lz.title': 'Laroza', 'lz.tab.home': 'Home', 'lz.tab.movies': 'Films', 'lz.tab.series': 'Series',
  'lz.tab.new': 'Latest', 'lz.tab.top': 'Most viewed', 'lz.tab.downloads': 'Downloads',
  'lz.search': 'Search Laroza', 'lz.movie': 'Film', 'lz.show': 'Series', 'lz.episode': 'Episode',
  'lz.watch': 'Watch', 'lz.more': 'Details', 'lz.seeAll': 'See all', 'lz.loadMore': 'Show more',
  'lz.results': 'Results for "{q}"', 'lz.noResults': 'Nothing found. Try another word.', 'lz.suggestAll': 'All results for “{q}”',
  'lz.categories': 'Categories', 'lz.sortBy': 'Sort by',
  'lz.sort.date': 'Newest', 'lz.sort.views': 'Most viewed', 'lz.sort.rating': 'Top rated', 'lz.sort.title': 'By name',
  'lz.firstEp': 'Play episode 1', 'lz.episodes': 'Episodes', 'lz.allEpisodes': 'All episodes',
  'lz.notOutShowT': 'Episodes aren\'t showing right now.', 'lz.notOutToast': 'No working servers for this title right now.',
  'lz.preparing': 'Getting the video ready…', 'lz.playFail': 'The video didn\'t open. Try again in a bit.',
  'lz.allFailed': 'None of the servers is working right now. Try again in a bit.', 'lz.nextServer': 'This server isn\'t answering, trying the next one…',
  'lz.switching': 'Switching to {name}…', 'lz.server': 'Server', 'lz.prev': 'Previous', 'lz.next': 'Next',
  'lz.save': 'Download', 'lz.saveEp': 'Download episode', 'lz.saveStarting': 'Getting download ready…',
  'lz.saveStarted': 'Downloading “{name}”. Follow it in Downloads.', 'lz.saveFail': 'Download stopped.', 'lz.saveNoServer': 'No working server for download right now.',
  'lz.dlStarting': 'Starting…', 'lz.dlDone': 'Downloaded', 'lz.dlStopped': 'Stopped', 'lz.dlFailed': 'Didn\'t finish',
  'lz.dlStop': 'Stop', 'lz.dlOpen': 'Play', 'lz.dlShow': 'Show in folder', 'lz.dlDelete': 'Delete', 'lz.dlFolder': 'Open folder',
  'lz.dlWhere': 'Downloads are saved in Videos > Sahra.', 'lz.dlNoneT': 'No downloads yet', 'lz.dlNoneS': 'Press Download on any film or episode.',
  'lz.dlNotHere': 'Downloading works on desktop for now.',
  'lz.failT': 'Laroza isn\'t answering right now', 'lz.failS': 'Check your connection and try again.', 'lz.checkS': 'The site asked for a human check.',
  'lz.retry': 'Try again', 'lz.copyDetail': 'Copy details', 'lz.copied': 'Copied',
  'lz.notHereT': 'Laroza isn\'t ready on this device yet', 'lz.notHereS': 'Update Sahra to the newest version.',
});
