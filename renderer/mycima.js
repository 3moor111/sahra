/* MyCima inside Sahra: the site rebuilt as Sahra's own screens, in Stardima's look (stardima.js). Home (the
 * latest episodes, films and the site's categories), Films, Series, Latest episodes, search, a title's page
 * with its seasons and episodes, and playback in Sahra's own player. Nothing of the site's pages is ever
 * shown, so none of its ads, pop-ups or "download" buttons can open: Sahra reads the site's pages
 * (mycima-core.js turns them into plain lists), finds the video file inside the video server's page, and
 * plays that file alone.
 * Playing: the title's player page (embed.php) → its first server, plus the others listed on its downloads
 * page → the first server whose video file answers → Sahra's player. When a server's video stops, the next
 * server takes over from the same minute. Continue watching keeps the title's page (an episode's address
 * carries its series), so it opens again here. Every ready site's shared parts are in ready-site.js. */
const Mycima = {
  page: null, // the page showing: { view: 'home'|'list'|'search'|'title'|'mylist'|'continue', ... }
  pages: [], // the pages before it, for Back
  cache: new Map(), // address -> { at, res }
  CACHE_MS: 10 * 60 * 1000,
  playing: null, // { servers, i, info, nav } of the video playing
  START_WAIT: 20000, // a server's video that hasn't started by then gives way to the next server
  SITE: 'mycima',

  ar() { return settings.get().lang === 'ar'; },
  body() { return $('#mcBody'); },
  available() { return !!window.sahra?.mycimaGet; },

  // ---------- Reading the site ----------
  async get(url, { referer, fresh } = {}) {
    const key = url + '|' + (referer || '');
    const c = !fresh && this.cache.get(key);
    if (c && Date.now() - c.at < this.CACHE_MS) return c.res;
    const res = await window.sahra.mycimaGet(url, { referer });
    if (res?.checked) throw new Error('site check');
    if (!res || res.status >= 400) throw new Error(`HTTP ${res?.status || 0}`);
    // A server's page and its video list carry one-time addresses: never kept.
    if (!/(embed|downloads)\.php|embed-|\/e\/|\.m3u8|\.mp4/.test(url)) this.cache.set(key, { at: Date.now(), res });
    return res;
  },
  async text(url, opts) { return (await this.get(url, opts)).text; },

  // ---------- Header and moving between pages ----------
  bind() {
    if (this.bound) return;
    this.bound = true;
    for (const b of $$('#mcTabs button')) b.addEventListener('click', () => this.tab(b.dataset.mc));
    const box = $('#mcSearch');
    this.suggestWire(box);
    box.addEventListener('search', () => { if (!box.value.trim() && this.page?.view === 'search') this.back(); });
    ReadySite.onRemoteChange(this.SITE, () => { if (App.screen === 'mycima' && this.page?.view === 'mylist') this.render(); });
    document.addEventListener('readysite-history', () => { if (App.screen === 'mycima' && this.page?.view === 'continue') this.render(); });
    $('#mcBack').addEventListener('click', () => { if (!this.back()) App.back(); });
  },
  /** Suggestions under the search box while typing, from the site's own search. */
  suggestWire(box) {
    const list = el('div', { class: 'sd-suggest hidden', role: 'listbox', id: 'mcSuggest' });
    box.closest('.tv-search').append(list);
    box.setAttribute('aria-controls', 'mcSuggest');
    let timer = 0, seq = 0, items = [], at = -1;
    const close = () => { list.classList.add('hidden'); list.replaceChildren(); items = []; at = -1; };
    const mark = () => $$('.sd-sug', list).forEach((b, n) => b.classList.toggle('on', n === at));
    const pick = (it) => { close(); box.blur(); if (App.screen !== 'mycima') App.go('mycima'); this.openTitle(it); };
    const paint = (q, found) => {
      items = found.slice(0, 8);
      at = -1;
      if (!items.length) return close();
      list.replaceChildren(
        ...items.map((it) => el('button', { class: 'sd-sug', type: 'button', role: 'option', onmousedown: (e) => { e.preventDefault(); pick(it); } },
          it.poster ? el('img', { class: 'sd-sug-pic', src: it.poster, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' }) : el('span', { class: 'sd-sug-pic' }),
          el('span', { class: 'sd-sug-text' }, el('b', {}, it.title), el('small', {}, [this.kindName(it.kind), it.year].filter(Boolean).join(' · '))))),
        el('button', { class: 'sd-sug sd-sug-all', type: 'button', onmousedown: (e) => { e.preventDefault(); close(); this.searchFor(q); } }, icon('i-search'), t('sd.suggestAll', { q })));
      list.classList.remove('hidden');
    };
    const ask = async () => {
      const q = box.value.trim(), mine = ++seq;
      if (q.length < 2) return close();
      try {
        const r = MycimaCore.list((await this.get(MycimaCore.searchAddress(q, 1))).text);
        if (mine === seq && document.activeElement === box) paint(q, MycimaCore.works(r.items));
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
  kindName(kind) { return kind === 'movie' ? t('sd.movie') : kind === 'show' || kind === 'episode' ? t('sd.show') : ''; },
  tabName(which) { return t(which === 'episodes' ? 'mc.tab.episodes' : which === 'series' ? 'sd.tab.series' : 'sd.tab.movies'); },
  enter() {
    this.bind();
    if (!this.available()) return this.notHere();
    if (!this.page) this.show({ view: 'home' }, { root: true });
  },
  /** Back inside MyCima: true when it moved back a page. */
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
    $('#mcSearch').value = '';
    if (which === 'home' || which === 'mylist' || which === 'continue') this.show({ view: which }, { root: true });
    else this.show({ view: 'list', which, cat: '' }, { root: true });
  },
  searchFor(q) {
    q = String(q || '').trim();
    if (!q) return;
    $('#mcSearch').value = q;
    $('#mcSearch').blur();
    if (App.screen !== 'mycima') App.go('mycima');
    this.show({ view: 'search', q }, { root: this.page?.view === 'search' && !this.pages.length });
  },
  markTab() {
    const v = this.page?.view, which = v === 'home' || v === 'mylist' || v === 'continue' ? v : v === 'list' ? this.page.which : '';
    $$('#mcTabs button').forEach((b) => b.classList.toggle('active', b.dataset.mc === which));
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
    console.warn('MyCima', e);
    const why = String(e?.message || e || '').replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
    return el('div', { class: 'empty' }, el('b', {}, t('mc.failT')), el('span', {}, t(why === 'site check' ? 'mc.checkS' : 'sd.failS')),
      why && why !== 'site check' ? el('small', { class: 'muted sd-why' }, why) : null,
      el('button', { class: 'btn btn-white btn-sm', type: 'button', onclick: () => { this.cache.clear(); this.render(); } }, t('sd.retry')));
  },
  notHere() {
    this.body()?.replaceChildren(el('div', { class: 'empty' }, el('b', {}, t('mc.notHereT')), el('span', {}, t('sd.notHereS'))));
  },

  // ---------- Pages ----------
  async homeView() {
    const h = MycimaCore.home((await this.get(MycimaCore.BASE + '/index.php')).text);
    if (!h.rows.length) throw new Error('empty home');
    const rows = el('div', { class: 'rows sd-rows no-hero' });
    const cont = this.continueRow();
    if (cont) rows.append(cont);
    for (const r of h.rows) rows.append(this.row(r.title || t(r.episodes ? 'mc.tab.episodes' : 'sd.tab.new'), r.items));
    return [rows];
  },
  row(title, items) {
    return el('section', { class: 'row' }, el('div', { class: 'row-head' }, el('h3', {}, title)),
      el('div', { class: 'strip' }, items.map((it, i) => this.card(it, i))));
  },
  card(item, i) {
    const name = item.number != null && item.kind === 'episode' ? `${item.title} · ${t('ep.episode', { n: item.number })}` : item.title;
    const img = item.poster
      ? el('img', { class: 'sd-pic', src: item.poster, alt: '', loading: 'lazy', decoding: 'async', referrerpolicy: 'no-referrer', onerror: (e) => e.target.replaceWith(el('span', { class: 'sd-noimg' }, item.title)) })
      : el('span', { class: 'sd-noimg' }, item.title);
    return el('button', { class: 'poster-card sd-card mc-card', type: 'button', title: name, style: `--i:${i}`, onclick: () => this.openTitle(item) },
      el('div', { class: 'poster-img' },
        img,
        item.lang ? el('span', { class: 'mc-lang' }, item.lang) : null,
        item.rating ? el('span', { class: 'badge badge-gold poster-rating', title: t('mc.rating') }, icon('i-star'), item.rating) : null,
        item.duration ? el('span', { class: 'mc-dur num' }, item.duration) : null,
        el('span', { class: 'poster-play' }, el('span', {}, icon('i-play')))),
      el('span', { class: 'poster-name' }, name),
      item.year || item.facts?.[1] ? el('small', { class: 'sd-fact' }, [item.year, item.facts?.[1]].filter(Boolean).join(' · ')) : null);
  },
  grid(items, more) {
    const g = el('div', { class: 'grid sd-grid mc-grid' }, items.map((it, i) => this.card(it, i)));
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
    const ask = async (page) => MycimaCore.list((await this.get(MycimaCore.listAddress(p.which, page, p.cat))).text);
    const r = await ask(1);
    if (!r.items.length) throw new Error('empty list');
    const out = [el('div', { class: 'browse-head' }, el('h2', {}, this.tabName(p.which)))];
    const cats = MycimaCore.CATS[p.which];
    if (cats) {
      const chip = (value, label) => el('button', { class: 'chip' + ((p.cat || '') === value ? ' active' : ''), type: 'button', 'aria-pressed': String((p.cat || '') === value),
        onclick: () => { this.page = { ...this.page, cat: value }; this.render(); } }, label);
      out.push(el('div', { class: 'mc-cats' }, el('div', { class: 'strip chip-row sd-cat-strip', role: 'group' }, chip('', t('sd.all')), ...cats.map(([v, l]) => chip(v, l)))));
    }
    out.push(...this.grid(r.items, r.last > 1 ? () => ask(++n) : null));
    return out;
  },
  async searchView(p) {
    let n = 1;
    const shown = new Set();
    const ask = async (page) => {
      const l = MycimaCore.list((await this.get(MycimaCore.searchAddress(p.q, page))).text);
      return { ...l, items: MycimaCore.works(l.items).filter((it) => { if (shown.has(it.id)) return false; shown.add(it.id); return true; }) };
    };
    const r = await ask(1);
    const head = el('div', { class: 'browse-head' }, el('h2', {}, t('sd.results', { q: p.q })));
    if (!r.items.length) return [head, el('div', { class: 'empty' }, t('sd.noResults'))];
    return [head, ...this.grid(r.items, r.last > 1 ? () => ask(++n) : null)];
  },

  // ---------- A title's page: its picture, story, seasons and episodes ----------
  openTitle(item, { autoplay } = {}) {
    if (App.screen !== 'mycima') App.go('mycima');
    this.show({ view: 'title', url: item.url, item, autoplay });
  },
  async titleView(p) {
    const C = MycimaCore;
    const d = C.details(await this.text(p.url), p.url);
    const item = p.item || {};
    const title = d.title || item.title || '';
    const poster = d.poster || '';
    const backdrop = d.thumb || item.poster || '';
    const vid = (C.route(p.url) || {}).id || d.id || item.id || '';
    const key = d.kind === 'movie' ? vid : d.show;
    const info = { kind: d.kind, id: key, vid, title, poster: poster || backdrop, backdrop, url: p.url };
    const actions = el('div', { class: 'hero-actions sd-actions' });
    const head = el('section', { class: 'hero sd-title mc-title-wide' },
      el('div', { class: 'hero-bg', style: backdrop ? `background-image:url("${backdrop.replace(/"/g, '%22')}")` : '' }),
      poster ? el('div', { class: 'hero-poster', style: `background-image:url("${poster.replace(/"/g, '%22')}")` }) : null,
      el('div', { class: 'hero-text' },
        el('h1', { class: 'hero-title' }, title),
        el('div', { class: 'meta' },
          el('span', { class: 'badge' }, this.kindName(d.kind)),
          d.year ? el('span', {}, d.year) : null, d.lang ? el('span', {}, d.lang) : null,
          ...d.cats.filter((c) => c.length < 24).slice(1, 4).map((c) => el('span', {}, c))),
        d.story ? el('p', { class: 'hero-plot sd-plot' }, d.story) : null,
        d.cast ? el('p', { class: 'hero-plot sd-plot' }, `${t('mc.cast')}: ${d.cast}`) : null,
        actions));
    const out = [head];
    const listBtn = () => this.listButton({ kind: d.kind === 'movie' ? 'movie' : 'show', id: key, url: p.url, title, poster: info.poster, backdrop, year: d.year, facts: d.lang ? [d.lang] : [] });
    if (d.kind === 'movie') {
      const saved = this.savedFor(key, 'movie');
      if (saved) {
        actions.append(el('button', { class: 'btn btn-white', type: 'button', onclick: () => this.playMovie(info, saved.position) }, icon('i-play'), t('sd.resume', { t: fmtTime(saved.position) })),
          el('button', { class: 'btn btn-glass', type: 'button', onclick: () => this.playMovie(info, 0) }, t('sd.fromStart')));
      } else actions.append(el('button', { class: 'btn btn-white', type: 'button', onclick: () => this.playMovie(info, 0) }, icon('i-play'), t('sd.watch')));
      actions.append(listBtn());
      if (p.autoplay) { p.autoplay = false; setTimeout(() => this.playMovie(info, saved ? saved.position : 0), 0); }
      return out;
    }
    // A series: its seasons and episodes are on the page itself.
    const seasons = d.seasons.filter((s) => s.episodes.length).map((s, i) => ({ ...s, name: s.name || t('ep.season', { n: s.n || i + 1 }) }));
    if (!seasons.length || !key) { actions.replaceChildren(this.notOut('show')); return out; }
    const show = { info, seasons };
    const saved = this.savedFor(key, 'show');
    const savedEp = saved ? C.route(saved.source?.url || '')?.ep : '';
    const nowEp = savedEp || d.episode || '';
    const seasonOf = (id) => seasons.find((s) => s.episodes.some((e) => e.id === id));
    const eps = el('div', { class: 'sd-eps' });
    const chips = el('div', { class: 'chip-row sd-seasons' });
    const pick = (sid) => {
      $$('button', chips).forEach((c) => c.classList.toggle('active', c.dataset.id === sid));
      const s = seasons.find((x) => x.id === sid) || seasons[0];
      eps.replaceChildren(...s.episodes.map((e, i) => this.episodeCard(show, s.id, s.episodes, i, nowEp)));
      eps.querySelector('.sd-ep.now')?.scrollIntoView({ block: 'nearest', inline: 'center' });
    };
    for (const s of seasons) chips.append(el('button', { class: 'chip', type: 'button', 'data-id': s.id, onclick: () => pick(s.id) }, s.name));
    out.push(el('section', { class: 'sd-episodes' },
      el('div', { class: 'row-head' }, el('h3', {}, t('ep.list')), seasons.length > 1 ? null : el('span', { class: 'muted' }, seasons[0].name)),
      seasons.length > 1 ? chips : null, eps));
    const play = (id, at) => {
      const s = seasonOf(id) || seasons[0];
      const i = Math.max(0, s.episodes.findIndex((e) => e.id === id));
      this.playEpisode(show, s.id, s.episodes, i, at);
    };
    if (saved && savedEp && seasonOf(savedEp)) {
      const e = seasonOf(savedEp).episodes.find((x) => x.id === savedEp);
      const done = saved.duration && saved.position > saved.duration - 120;
      const all = seasons.flatMap((s) => s.episodes.map((x) => [s.id, x]));
      const at = all.findIndex(([, x]) => x.id === savedEp);
      const nxt = done && all[at + 1];
      actions.append(el('button', { class: 'btn btn-white', type: 'button', onclick: () => (nxt ? play(nxt[1].id, 0) : play(savedEp, done ? 0 : saved.position)) },
        icon('i-play'), t('sd.continueEp', { n: nxt ? nxt[1].number : e?.number || '' })));
    } else if (d.episode && seasonOf(d.episode)) {
      const e = seasonOf(d.episode).episodes.find((x) => x.id === d.episode);
      actions.append(el('button', { class: 'btn btn-white', type: 'button', onclick: () => play(d.episode, 0) }, icon('i-play'), t('mc.playEp', { n: e?.number || '' })));
    } else {
      actions.append(el('button', { class: 'btn btn-white', type: 'button', onclick: () => play(seasons[0].episodes[0].id, 0) }, icon('i-play'), t('sd.firstEp')));
    }
    actions.append(listBtn());
    pick((seasonOf(nowEp) || seasons[0]).id);
    if (p.autoplay) { p.autoplay = false; setTimeout(() => actions.querySelector('.btn-white')?.click(), 0); }
    return out;
  },
  /** A title MyCima lists but hasn't put episodes up for yet. */
  notOut(kind) {
    return el('div', { class: 'sd-notout', role: 'status' }, icon('i-history'),
      el('div', {}, el('b', {}, t(kind === 'show' ? 'mc.notOutShowT' : 'mc.notOutT')), el('span', {}, t('mc.notOutS'))));
  },
  episodeCard(show, sid, list, i, nowId) {
    const e = list[i];
    const now = String(nowId || '') === e.id;
    const mark = this.epMarks(show.info.id).get(e.id);
    // An episode left half-way carries on from there; a finished one starts again.
    const play = () => this.playEpisode(show, sid, list, i, mark && !mark.watched ? mark.pos : 0);
    return el('div', { class: 'sd-ep' + (now ? ' now' : ''), role: 'button', tabindex: '0', onclick: play,
      onkeydown: (ev) => { if (ev.key === 'Enter' && ev.target === ev.currentTarget) play(); } },
      el('span', { class: 'sd-ep-num' }, String(e.number || i + 1)),
      el('span', { class: 'sd-ep-text' }, el('b', {}, t('ep.episode', { n: e.number || i + 1 }))),
      now ? el('span', { class: 'badge' }, t('sd.lastWatched')) : mark?.watched ? el('span', { class: 'sd-ep-check', title: t('ep.watched'), 'aria-label': t('ep.watched') }, icon('i-check')) : icon('i-play'),
      mark && !mark.watched && mark.pct > 0.5 ? el('i', { class: 'sd-prog' }, el('i', { style: `width:${mark.pct}%` })) : null);
  },

  // ---------- My list and Continue watching (the tabs every ready site has: see ready-site.js) ----------
  /** Continue watching's MyCima rows, newest first (one per title). */
  continueRows() {
    return ReadySite.continueRows(this.SITE, (h) => !!MycimaCore.route(h.source.url || ''), 20);
  },
  /** How far each episode of a series was watched: Map episode id -> { pos, dur, pct, watched }. */
  epMarks(showKey) {
    const out = new Map();
    const h = this.continueRows().find((x) => { const r = MycimaCore.route(x.source.url); return r && r.kind === 'episode' && r.id === showKey; });
    if (!h) return out;
    const add = (id, pos, dur) => out.set(String(id), { pos, dur, pct: dur > 0 ? Math.min(100, (pos / dur) * 100) : 0, watched: HistoryCore.watchedTo(pos, dur) });
    for (const e of h.source.eps || []) if (Array.isArray(e)) add(e[0], e[1], e[2]);
    const cur = MycimaCore.route(h.source.url)?.ep;
    if (cur && !out.has(String(cur))) add(cur, h.position, h.duration || 0);
    return out;
  },
  myListView() {
    const items = ReadySite.mylist(this.SITE);
    const head = el('div', { class: 'browse-head' }, el('h2', {}, t('rs.myList')));
    if (!items.length) return [head, el('div', { class: 'empty' }, el('b', {}, t('rs.myListEmptyT')), el('span', {}, t('rs.myListEmptyS')))];
    const g = el('div', { class: 'grid sd-grid mc-grid' }, items.map((it, i) => {
      const card = this.card({ ...it, lang: it.facts?.[0] || '' }, i);
      card.append(el('span', { class: 'sd-card-x', role: 'button', tabindex: '0', title: t('rs.remove'), 'aria-label': t('rs.remove') + ': ' + it.title,
        onclick: (e) => { e.stopPropagation(); ReadySite.toggle(this.SITE, it); this.render(); toast(t('rs.removedList'), 5000, { label: t('cw.undo'), onclick: () => { ReadySite.toggle(this.SITE, it); if (this.page?.view === 'mylist') this.render(); } }); },
        onkeydown: (e) => { if (e.key === 'Enter') e.currentTarget.click(); } }, icon('i-x')));
      return card;
    }));
    return [head, g];
  },
  continueView() {
    const rows = this.continueRows();
    const head = el('div', { class: 'browse-head' }, el('h2', {}, t('rs.continue')));
    if (!rows.length) return [head, el('div', { class: 'empty' }, el('b', {}, t('rs.contEmptyT')), el('span', {}, t('rs.contEmptyS')))];
    const g = el('div', { class: 'grid sd-grid mc-grid' }, rows.map((h, i) => {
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
    const on = () => ReadySite.has(this.SITE, info);
    const b = el('button', { class: 'btn btn-glass sd-listbtn', type: 'button' });
    const paint = () => { b.classList.toggle('on', on()); b.setAttribute('aria-pressed', String(on())); b.replaceChildren(icon(on() ? 'i-check' : 'i-plus'), t(on() ? 'rs.inList' : 'rs.addList')); };
    b.addEventListener('click', () => { const now = ReadySite.toggle(this.SITE, info); paint(); toast(t(now ? 'rs.added' : 'rs.removedList'), 3000); });
    paint();
    return b;
  },
  /** The "Continue watching" row on MyCima's home: what was started here, with how far each one got. */
  continueRow() {
    const rows = this.continueRows();
    if (!rows.length) return null;
    return el('section', { class: 'row sd-cont-row' }, el('div', { class: 'row-head' }, el('h3', {}, t('browse.continue'))),
      el('div', { class: 'strip' }, rows.map((h, i) => this.continueCard(h, i))));
  },
  /** A Continue watching card opens the title's page (its Continue button is there). */
  openFromHistory(h) {
    const r = MycimaCore.route(h.source?.url || '');
    if (!r) return App.resume(h);
    this.bind();
    this.openTitle({ url: MycimaCore.titleUrl(r.kind === 'episode' ? r.ep : r.id), title: String(h.title || '').split(' · ')[0], poster: h.source.image || '' });
  },
  continueCard(h, i) {
    const s = h.source, pct = h.duration ? Math.min(100, (h.position / h.duration) * 100) : 0;
    const done = HistoryCore.watchedTo(h.position, h.duration);
    const img = s.image || '';
    const sub = s.number ? t('ep.episode', { n: s.number }) : fmtTime(h.position);
    return el('button', { class: 'poster-card sd-card mc-card sd-cont', type: 'button', title: h.title, style: `--i:${i}`, onclick: () => this.openFromHistory(h) },
      el('div', { class: 'poster-img' },
        img ? el('img', { class: 'sd-pic', src: img, alt: '', loading: 'lazy', decoding: 'async', referrerpolicy: 'no-referrer', onerror: (e) => e.target.remove() }) : el('span', { class: 'sd-noimg' }, h.title),
        el('span', { class: 'poster-play' }, el('span', {}, icon('i-play'))),
        pct && !done ? el('i', { class: 'sd-prog sd-prog-card' }, el('i', { style: `width:${pct}%` })) : null),
      el('span', { class: 'poster-name' }, String(h.title).split(' · ')[0]),
      el('small', { class: 'sd-fact' }, done ? t('ep.watched') : sub));
  },
  /** What Continue watching saved for this title (the newest), or null. */
  savedFor(id, kind) {
    const list = (typeof Account !== 'undefined' && Account.history) || [];
    const h = list.find((x) => {
      if (x.source?.platform !== this.SITE) return false;
      const r = MycimaCore.route(x.source?.url || '');
      return !!r && r.id === id && (kind === 'movie' ? r.kind === 'title' : r.kind === 'episode');
    });
    if (!h || !(h.position > 5)) return null;
    if (kind === 'movie' && h.duration && h.position > h.duration - 120) return null; // finished
    return h;
  },

  // ---------- Playing ----------
  async playMovie(info, at) {
    this.busy(true);
    try { await this.playPage({ id: info.vid, title: info.title, image: info.poster, page: MycimaCore.titleUrl(info.vid) }, at); } catch (e) { this.failed(e); }
    this.busy(false);
  },
  async playEpisode(show, sid, list, i, at) {
    const e = list[i];
    if (!e) return;
    const page = MycimaCore.episodeUrl(show.info.id, e.id);
    const title = `${show.info.title} · ${t('ep.episode', { n: e.number || i + 1 })}`;
    this.busy(true);
    try { await this.playPage({ id: e.id, title, image: show.info.poster, page, season: sid, number: e.number || i + 1 }, at, { show, sid, list, i }); } catch (err) { this.failed(err); }
    this.busy(false);
  },
  serverName(page) {
    try { const h = new URL(page).hostname.split('.'); const n = h[h.length - 2] || h[0]; return n.charAt(0).toUpperCase() + n.slice(1); } catch { return 'Server'; }
  },
  /** A title's player page → its servers (the first one's page, then the others on its downloads page) →
   *  the first server whose video file answers → Sahra's player. */
  async playPage(info, at, nav) {
    const C = MycimaCore, ref = C.BASE + '/';
    const [embed, dl] = await Promise.all([
      this.text(C.embedAddress(info.id), { referer: ref }).catch(() => ''),
      this.text(C.downloadsAddress(info.id), { referer: ref }).catch(() => ''),
    ]);
    const frame = C.embedFrame(embed);
    const servers = [];
    if (frame) servers.push({ name: this.serverName(frame), page: frame });
    for (const s of C.downloadServers(dl)) if (!servers.some((x) => x.page === s.page)) servers.push(s);
    if (!servers.length) throw new Error('no servers: not out');
    const run = { servers, info, nav, i: 0 };
    this.playing = run;
    return this.tryServers(run, 0, at);
  },
  /** expect: the video playing when a server change was asked (onDead, the Server button). If the viewer has
   *  left it meanwhile, no other server starts. */
  async tryServers(run, from, at, expect) {
    for (let i = from; i < run.servers.length; i++) {
      if (this.playing !== run) return;
      const m = await this.resolve(run.servers[i]).catch((e) => { console.warn('MyCima server', run.servers[i].name, e.message || e); return null; });
      if (this.playing !== run || (expect && Player.source !== expect)) return;
      if (!m) continue;
      run.i = i;
      return this.start(run, m, at);
    }
    throw new Error('no server played');
  },
  /** One server: its page → the video file inside it, checked that it answers. { url, kind, referer } or null.
   *  The page is asked with the site as referer, and with none if the server turns that away. */
  async resolve(server) {
    for (const ref of [MycimaCore.BASE + '/', '']) {
      const pg = await this.get(server.page, { referer: ref }).catch(() => null);
      const m = pg && MycimaCore.mediaIn(pg.text);
      if (!m) continue;
      const referer = new URL(pg.url || server.page).origin + '/';
      if (m.kind === 'hls') {
        const list = await this.get(m.url, { referer }).catch(() => null);
        if (!list || !/#EXTM3U/.test(list.text)) continue;
      }
      return { ...m, referer, server: server.name };
    }
    return null;
  },
  async start(run, m, at) {
    await window.sahra.mediaPrepare({ url: m.url, referer: m.referer, domain: true });
    const { info } = run;
    const site = this.ar() ? 'سيما وبس' : 'MyCima';
    const source = { kind: 'media', url: m.url, title: info.title, image: info.image || undefined, referer: m.referer,
      page: { url: info.page, title: info.title, image: info.image || undefined, platform: this.SITE, site, season: info.season, number: info.number } };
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
  /** The player's own buttons for MyCima: the episodes, change server, and the next episode. */
  controls(run, source) {
    const c = Player.adapter?.controls;
    if (!c) return;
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
        const paint = () => {
          const eps = nav.show.seasons.find((x) => x.id === sel.value)?.episodes || [];
          list.replaceChildren(...eps.map((e, i) => {
            const on = sel.value === nav.sid && e.id === nowEp.id, m = marks.get(e.id);
            return el('button', { class: 'vp-ep' + (on ? ' on' : ''), type: 'button', 'aria-current': on ? 'true' : 'false',
              onclick: (ev) => { ev.stopPropagation(); if (on) return; close(); this.playEpisode(nav.show, sel.value, eps, i, m && !m.watched ? m.pos : 0); } },
              el('span', { class: 'vp-ep-n num' }, String(e.number || i + 1)),
              el('span', { class: 'vp-ep-t' }, t('ep.episode', { n: e.number || i + 1 })),
              on ? el('span', { class: 'vp-ep-now' }, t('ep.now')) : null,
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
    // The next episode: the next one of the season, or the first of the next season.
    const flat = nav.show.seasons.flatMap((s) => s.episodes.map((e) => ({ sid: s.id, list: s.episodes, e })));
    const at = flat.findIndex((x) => x.e.id === nav.list[nav.i].id);
    const nx = flat[at + 1];
    if (!nx) return;
    const ni = nx.list.indexOf(nx.e);
    const go = () => { if (Player.source === source) this.playEpisode(nav.show, nx.sid, nx.list, ni, 0); };
    c.addButton('next', `${t('ep.next')} · ${t('ep.episode', { n: nx.e.number })}`, go);
    // When this one ends the next starts by itself.
    const v = Player.adapter.video;
    v?.addEventListener('ended', () => { if (Player.source === source) { toast(`${t('ep.next')} · ${t('ep.episode', { n: nx.e.number })}`, 3000); setTimeout(go, 2500); } }, { once: true });
  },
  busy(on) {
    clearTimeout(this.busyTimer);
    if (on) this.busyTimer = setTimeout(() => toast(t('sd.preparing'), 8000), 250);
  },
  failed(e) {
    console.warn('MyCima play', e);
    const m = String(e?.message || '');
    toast(t(/not out/.test(m) ? 'mc.notOutToast' : /no server played/.test(m) ? 'sd.allFailed' : 'sd.playFail'), 7000);
  },

  // ---------- A mycima.cc address opened from anywhere (a pasted link, the Ready sites tile) ----------
  async openUrl(url) {
    const r = MycimaCore.route(url);
    App.go('mycima');
    this.bind();
    if (!this.available()) return this.notHere();
    if (!this.page) this.show({ view: 'home' }, { root: true });
    if (!r) return;
    this.show({ view: 'title', url: MycimaCore.titleUrl(r.kind === 'episode' ? r.ep : r.id) });
  },
};

Object.assign(I18N.ar, {
  'rs.mycima': 'أفلام ومسلسلات مترجمة',
  'mc.title': 'سيما وبس', 'mc.search': 'دوّر في سيما وبس', 'mc.tab.episodes': 'أحدث الحلقات', 'mc.cast': 'فريق التمثيل', 'mc.rating': 'التقييم',
  'mc.playEp': 'شغّل الحلقة {n}',
  'mc.notOutT': 'الفيلم ده لسه مانزلش على سيما وبس', 'mc.notOutShowT': 'المسلسل ده لسه حلقاته مانزلتش على سيما وبس',
  'mc.notOutS': 'هو موجود في القايمة بس الفيديو نفسه لسه مش مرفوع. ارجعله بعدين.', 'mc.notOutToast': 'ده لسه مانزلش على سيما وبس. ارجعله بعدين.',
  'mc.failT': 'سيما وبس مش بترد دلوقتي', 'mc.checkS': 'سيما وبس طلبت تتأكد إنك مش روبوت، والتأكيد مكملش. دوس "جرّب تاني"، ولو فتح شباك صغير كمّل التأكيد فيه.',
  'mc.notHereT': 'سيما وبس مش جاهزة على الجهاز ده لسه',
});
Object.assign(I18N.en, {
  'rs.mycima': 'Subtitled films and series',
  'mc.title': 'MyCima', 'mc.search': 'Search MyCima', 'mc.tab.episodes': 'Latest episodes', 'mc.cast': 'Cast', 'mc.rating': 'Rating',
  'mc.playEp': 'Play episode {n}',
  'mc.notOutT': 'This film isn\'t out on MyCima yet', 'mc.notOutShowT': 'This show\'s episodes aren\'t out on MyCima yet',
  'mc.notOutS': 'It\'s listed, but the video itself isn\'t up yet. Check back later.', 'mc.notOutToast': 'This isn\'t out on MyCima yet. Check back later.',
  'mc.failT': 'MyCima isn\'t answering right now', 'mc.checkS': 'MyCima asked to check you\'re not a robot, and the check didn\'t finish. Press Try again: if a small window opens, finish the check in it.',
  'mc.notHereT': 'MyCima isn\'t ready on this device yet',
});
