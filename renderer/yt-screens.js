/* The YouTube screen's pages, as in YouTube itself: Home with category chips (All, Music, Gaming, News,
 * Sports, Live) and Continue watching, Shorts, Subscriptions, Library (liked videos, your playlists,
 * history in Sahra), search with suggestions and filters, channel pages with their tabs, and playlists.
 * What anyone can see comes from YouTube's web answers without an account (read by yt-parse.js); what is
 * yours (subscriptions, liked videos, playlists) from the signed-in account (youtube.js). */
Object.assign(YouTube, {
  page: null, // { view, ...args } of the page showing
  pages: [], // the pages before it, for Back
  chip: 'all',
  TOPICS: { music: 'UC-9-kyTW8ZkZNDHQJ6FgpwQ', news: 'UCYfdidRxbB8Qhf0Nx7ioOYw', sports: 'UCEgdi0XIXXZ-qJOFPf4JSKw', live: 'UC4R8DWoMoI7CAwX8_LjQHig', gaming: 'UCOpNcN46UbXVtpKMrmU4Abg' },

  // Every web answer asks as the person signed in to youtube.com inside Sahra, when someone is, the way
  // YouTube's own site asks: related videos, Shorts, search and channels are then theirs, as on youtube.com.
  /** Asked as the person when they are signed in. tv: more of a list that came with the Google sign-in. */
  web(endpoint, body, { tv } = {}) { return window.sahra.ytWeb(endpoint, body, this.lang(), this.gl(), { auth: true, tv, client: this.client() }); },
  webCached(key, ms, endpoint, body) { return this.cached('w:' + key, ms, () => this.web(endpoint, body)); },

  // ---------- Header and moving between pages ----------
  bind() {
    const box = $('#ytSearch');
    let timer, seq = 0;
    box.addEventListener('input', () => {
      clearTimeout(timer);
      const q = box.value;
      if (!q.trim()) return this.hideSuggest();
      timer = setTimeout(async () => {
        const my = ++seq;
        let list = [];
        try { list = YTParse.suggestions(await window.sahra.ytSuggest?.(q, this.lang(), this.gl())); } catch {}
        if (my === seq && box.value === q && document.activeElement === box) this.showSuggest(list);
      }, 140);
    });
    box.addEventListener('keydown', (e) => {
      const pop = $('#ytSuggest');
      const items = pop ? $$('button', pop) : [];
      const at = items.indexOf(document.activeElement);
      if (e.key === 'Enter') { e.preventDefault(); this.searchFor(box.value); }
      else if (e.key === 'ArrowDown' && items.length) { e.preventDefault(); items[0].focus(); }
      else if (e.key === 'Escape' && pop) { e.stopPropagation(); this.hideSuggest(); }
      void at;
    });
    box.addEventListener('blur', () => setTimeout(() => { if (!$('#ytSuggest')?.contains(document.activeElement)) this.hideSuggest(); }, 150));
    $('#ytAccount').addEventListener('click', () => this.accountClick());
    // Every card that appears gets YouTube's own title and view count (see originals).
    const body = this.body();
    if (body) new MutationObserver(() => this.originals()).observe(body, { childList: true, subtree: true });
  },
  showSuggest(list) {
    this.hideSuggest();
    if (!list.length) return;
    const box = $('#ytSearch');
    const pop = el('div', { id: 'ytSuggest', class: 'yt-suggest glass', role: 'listbox' }, list.map((s) => el('button', { type: 'button', role: 'option', onclick: () => { box.value = s; this.searchFor(s); },
      onkeydown: (e) => {
        const items = $$('#ytSuggest button'), i = items.indexOf(e.currentTarget);
        if (e.key === 'ArrowDown') { e.preventDefault(); (items[i + 1] || items[0]).focus(); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); i <= 0 ? box.focus() : items[i - 1].focus(); }
        else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); this.hideSuggest(); box.focus(); }
      } }, icon('i-search'), el('span', {}, s))));
    box.closest('.tv-search').append(pop);
  },
  hideSuggest() { $('#ytSuggest')?.remove(); },
  searchFor(q) {
    q = String(q || '').trim();
    if (!q) return;
    this.hideSuggest();
    $('#ytSearch').value = q;
    $('#ytSearch').blur();
    if (App.screen !== 'youtube') App.go('youtube');
    this.show({ view: 'search', q, f: {} });
  },
  async enter() {
    this.refreshSeen();
    await this.loadStatus();
    YtSync.refresh().then(() => this.refreshSeen()); // what was watched on YouTube since, once read
    if (!this.page) this.show({ view: 'home' }, { root: true });
    // Back on the Shorts: the one that was playing goes on, unless a video plays in the small player.
    else if (this.page.view === 'shorts' && !this.shorts && App.screen === 'youtube') {
      if (Player.kind === 'web' && Player.adapter?.page && !Player.adapter.page.paused) this.show({ view: 'home' }, { root: true });
      else this.show(this.page, { back: true });
    }
  },
  /** Back on a page drawn before a video was watched: Continue watching and the progress lines follow. */
  refreshSeen() {
    if (!this.page) return;
    for (const th of $$('[data-seen]', this.body())) {
      th.querySelector('.yt-progress')?.remove();
      const bar = this.progressBar(th.dataset.seen);
      if (bar) th.append(bar);
    }
    if (this.page.view !== 'home') return;
    const old = $('.yt-cw', this.body()), now = this.resume();
    if (old) now ? old.replaceWith(now) : old.remove();
    else if (now) this.body().prepend(now);
  },
  /** Leaving the YouTube screen: a Short stops playing. */
  leave() { if (this.page?.view === 'shorts') this.stopShorts(); },
  /** Back inside YouTube: true when it moved back a page, false when there is nowhere back to go. */
  back() {
    this.hideSuggest();
    if (!this.pages.length) {
      if (this.page && this.page.view !== 'home') { this.show({ view: 'home' }, { root: true }); return true; }
      return false;
    }
    const prev = this.pages.pop();
    this.show(prev, { back: true });
    return true;
  },
  /** Open a page: the one before it is kept for Back (tabs at the top start again from there). */
  show(page, { root, back } = {}) {
    if (this.page?.view === 'shorts' && page.view !== 'shorts') this.stopShorts();
    if (root) this.pages = [];
    else if (!back && this.page) this.pages.push({ ...this.page, scroll: this.body().scrollTop });
    if (this.pages.length > 30) this.pages.shift();
    this.page = page;
    this.rendered = true;
    if (page.view !== 'search') $('#ytSearch').value = '';
    const body = this.body();
    body.classList.toggle('yt-shorts-mode', page.view === 'shorts');
    if (!back) body.scrollTop = 0; // a new page opens at its top; Back returns to where it was
    this.seq = (this.seq || 0) + 1;
    const my = this.seq;
    const draw = {
      home: () => this.renderHome(), shorts: () => this.renderShorts(page), subs: () => this.renderSubs(), library: () => this.renderLibrary(), history: () => this.renderHistory(page), account: () => this.renderAccountPage(),
      search: () => this.renderSearch(page), channel: () => this.renderChannel(page), playlist: () => this.renderPlaylist(page),
    }[page.view];
    Promise.resolve(draw && draw()).then(() => { if (back && page.scroll && my === this.seq) body.scrollTop = page.scroll; });
  },
  mine(my) { return my === this.seq; },
  body() { return $('#ytBody'); },
  /** YouTube's places down the side (along the bottom on a phone); the one showing is marked. */
  tabs(active) {
    const tab = (id, label, ic) => el('button', { type: 'button', 'aria-current': active === id ? 'page' : undefined, onclick: () => this.show({ view: id }, { root: true }) }, icon(ic), el('span', {}, t(label)));
    $('#ytRail').replaceChildren(tab('home', 'ytw.home', 'o-youtube'), tab('shorts', 'ytw.shorts', 'i-play'), tab('subs', 'ytw.subs', 'i-users'), tab('history', 'ytw.history', 'i-history'), tab('library', 'ytw.library', 'i-folder'));
    return null;
  },
  skeleton(n = 8) { return el('div', { class: 'yt-grid yt-skel' }, Array.from({ length: n }, () => el('div', { class: 'yt-card' }, el('div', { class: 'yt-thumb skel' }), el('div', { class: 'skel', style: 'height:14px;width:80%;border-radius:6px' })))); },
  fill(...nodes) { const b = this.body(); b.replaceChildren(...nodes.flat().filter(Boolean)); return b; },
  errorBox(retry) { return el('div', { class: 'empty' }, t('yt.loadError'), ' ', retry ? el('button', { class: 'btn btn-glass btn-sm', type: 'button', onclick: retry }, t('ytw.retry')) : null); },

  // ---------- Home ----------
  async renderHome() {
    const chips = el('div', { class: 'yt-chips', role: 'tablist' });
    const rows = el('div', { class: 'rows yt-rows' });
    const paint = () => chips.replaceChildren(...[['all', 'ytw.all'], ['music', 'ytw.music'], ['gaming', 'ytw.gaming'], ['news', 'ytw.news'], ['sports', 'ytw.sports'], ['live', 'ytw.live']].map(([id, k]) =>
      el('button', { class: 'ytw-chip' + (this.chip === id ? ' on' : ''), type: 'button', role: 'tab', 'aria-selected': String(this.chip === id), onclick: () => { if (this.chip !== id) { this.chip = id; this.seq++; paint(); load(); } } }, t(k))));
    // Another chip changes what is under it; the video to carry on with stays where it is.
    const load = async () => {
      const my = this.seq, chip = this.chip;
      rows.replaceChildren(this.skeleton());
      const parts = chip === 'all' ? await this.homeAll() : await this.homeTopic(chip);
      if (!this.mine(my)) return;
      rows.replaceChildren(...parts.filter(Boolean));
      if (!rows.children.length) rows.append(this.errorBox(() => load()));
    };
    paint();
    this.fill(this.tabs('home'), this.resume(), chips, rows); // known already: no need to wait for YouTube
    await load();
  },
  /** How many cards fill n rows of the grid (its columns follow the window: .yt-grid in styles.css). */
  wholeRows(n) {
    const g = $('.yt-skel', this.body()), cols = g ? getComputedStyle(g).gridTemplateColumns.split(' ').length : 0;
    return cols > 1 ? cols * n : 6;
  },
  /** All: as YouTube's own home. What you were watching, then the suggestions in a grid (Shorts and your
   *  subscriptions between the first rows), more suggestions as you scroll. Without suggestions, the rows
   *  that were here before: more like your last video and what's popular now. */
  async homeAll() {
    const last = this.ytHistory()[0];
    // The rows under the suggestions take their places when they come: the suggestions do not wait for them.
    const later = (p) => {
      const spot = document.createComment('row');
      Promise.resolve(p).then((n) => { if (n && spot.parentNode) spot.replaceWith(n); }).catch(() => null);
      return spot;
    };
    const page = (parts) => { const f = document.createDocumentFragment(); f.append(...parts.filter(Boolean)); return [f]; };
    const subsRow = this.status.signedIn ? this.feed().then((v) => v.length && this.shelf(t('yt.subs'), v.slice(0, 20).map((x, i) => this.card(x, i)), () => this.show({ view: 'subs' }, { root: true }))).catch(() => null) : null;
    const shortsRow = this.shortsShelf();
    const fy = await this.forYou().catch(() => null);
    const subs = later(subsRow), shorts = later(fy?.shorts?.length ? this.shortsShelfFrom(t('ytw.shorts'), fy.shorts) : shortsRow);
    if (fy && fy.list.length >= 8) {
      const n = this.wholeRows(2);
      const top = el('section', { class: 'row' }, this.grid(fy.list.slice(0, n)));
      const rest = this.grid(fy.list.slice(n));
      const out = [top, shorts, subs, el('section', { class: 'row' }, rest)];
      if (!fy.personal) out.unshift(this.webSignInNote());
      else if (fy.more) setTimeout(() => this.infinite(rest, fy.more, async (tok) => {
        const r = await this.web('browse', { continuation: tok }, { tv: fy.tv });
        const seen = new Set([...this.body().querySelectorAll('.yt-grid [data-vid]')].map((n) => n.dataset.vid));
        const add = YTParse.items(r).filter((v) => v.kind === 'video' && !seen.has(v.videoId) && !(fy.tv && v.watched));
        const n = rest.children.length;
        rest.append(...add.map((v, i) => this.card(v, n + i)));
        return YTParse.more(r);
      }), 0);
      return page(out);
    }
    const more = await Promise.all([
      last ? this.webCached('next:' + last.source.yt, 30 * 60000, 'next', { videoId: last.source.yt }).then((j) => {
        const rel = YTParse.watch(j).related.filter((v) => v.kind === 'video').slice(0, 16);
        return rel.length ? this.shelf(t('ytw.becauseYou', { s: (last.title || '').slice(0, 48) }), rel.map((x, i) => this.card(x, i))) : null;
      }).catch(() => null) : null,
      this.topicShelves('live', 1).catch(() => null),
      this.topicShelves('music', 2).catch(() => null),
      this.topicShelves('news', 1).catch(() => null),
      this.topicShelves('sports', 1).catch(() => null),
    ]);
    const [because, live, music, news, sports] = more;
    const out = [subs, because, shorts, ...(live || []), ...(music || []), ...(news || []), ...(sports || [])];
    if (!this.status.signedIn && this.ready) out.unshift(this.signInNote());
    else out.unshift(this.webSignInNote());
    return page(out);
  },
  /** The suggestions on YouTube's home. Signed in to youtube.com inside Sahra, YouTube's own home for that
   *  account (the same videos as on youtube.com), with more as you scroll. Otherwise a mix made from what you
   *  watched in Sahra and liked: the videos YouTube suggests next to each, then YouTube's home for everyone. */
  async forYou() {
    const j = await this.homeFeed();
    // The TV home has rows of what was started already: those are in Continue watching.
    const home = j ? YTParse.items(j).filter((v) => v.kind === 'video' && !(j.sahraTv && v.watched)) : [];
    if (j?.sahraSignedIn && home.length >= 8) return { list: home, more: YTParse.more(j), tv: j.sahraTv, personal: true, shorts: this.shortsOf(j) };
    const hist = this.ytHistory();
    const watched = new Set(hist.map((h) => h.source.yt));
    const liked = this.status.signedIn ? await this.liked().catch(() => []) : [];
    const seeds = [...hist.slice(0, 4).map((h) => h.source.yt), ...liked.slice(0, 3).map((v) => v.videoId)].filter((id, i, a) => id && a.indexOf(id) === i).slice(0, 6);
    const rel = await Promise.all(seeds.map((id) => this.webCached('next:' + id, 30 * 60000, 'next', { videoId: id }).then((x) => YTParse.watch(x).related.filter((v) => v.kind === 'video')).catch(() => [])));
    const seen = new Set();
    const list = [];
    for (let k = 0; k < 20; k++) for (const r of rel) { const v = r[k]; if (v && !seen.has(v.videoId) && !watched.has(v.videoId)) { seen.add(v.videoId); list.push(v); } }
    for (const v of home) if (!seen.has(v.videoId)) { seen.add(v.videoId); list.push(v); }
    return { list: list.slice(0, 48), more: '', personal: false };
  },
  /** One history: what was watched in Sahra and on YouTube together, by day. YouTube gives no dates, so what
   *  Sahra did not see come in (YtSync.stamp) stands in a row of its own. page.f: all, yt, sahra or part. */
  async renderHistory(page) {
    const my = this.seq;
    const kinds = [['all', 'ytw.all'], ['yt', 'ytw.fromYt'], ['sahra', 'ytw.fromSahra'], ['part', 'ytw.unfinished']];
    const chips = el('div', { class: 'yt-chips', role: 'tablist' }), list = el('div', { class: 'yt-hlist' });
    let run = 0;
    const load = () => {
      const f = page.f || 'all', me = ++run;
      chips.replaceChildren(...kinds.map(([id, k]) => el('button', { class: 'ytw-chip' + (id === f ? ' on' : ''), type: 'button', role: 'tab', 'aria-selected': String(id === f), onclick: () => { if (id !== (page.f || 'all')) { page.f = id; load(); } } }, t(k))));
      $$('.yt-sentinel', this.body()).forEach((x) => x.remove());
      list.replaceChildren();
      const { dated, undated } = YtSync.merge(this.ytHistory(), YtSync.list, YtSync.days());
      if (f === 'yt') {
        list.append(...YtSync.list.map((v) => this.historyRow({ v, yt: true })));
        if (!list.children.length) list.append(YtSync.live ? this.emptyBox() : this.webSignInNote({ always: true }) || this.emptyBox());
        else this.infinite(list, YtSync.more, async (tok) => { const h = await YtSync.next(tok); if (me !== run) return ''; const have = new Set([...list.children].map((n) => n.dataset.vid)); list.append(...h.sections.flatMap((s) => s.items).filter((v) => v.kind === 'video' && !have.has(v.videoId) && have.add(v.videoId)).map((v) => this.historyRow({ v, yt: true }))); return h.more; });
        return;
      }
      if (f === 'part') {
        const part = YtSync.continuing(this.ytHistory(), Infinity);
        list.append(...part.map((x) => this.historyRow({ row: x.row, v: x.v, yt: !x.row })));
        if (!part.length) list.append(this.emptyBox());
        return;
      }
      const all = f === 'sahra' ? dated.filter((x) => !x.yt) : dated;
      if (f === 'all' && undated.length) list.append(this.shelf(t('ytw.onYt'), undated.slice(0, 20).map((v, i) => this.card(v, i)), () => { page.f = 'yt'; load(); }));
      let day = '', at = 0;
      const more = () => {
        for (const x of all.slice(at, at += 40)) {
          const d = this.dayName(x.at);
          if (d !== day) list.append(el('h3', { class: 'yt-day' }, day = d));
          list.append(this.historyRow(x));
        }
        return at < all.length ? 'more' : '';
      };
      const rest = more();
      if (!list.children.length) list.append(this.emptyBox());
      this.infinite(list, rest, async () => (me === run ? more() : ''));
    };
    this.fill(this.tabs('history'), el('div', { class: 'yt-head' }, el('h1', {}, t('ytw.historyT')), chips), list);
    load();
    const before = YtSync.readAt;
    await YtSync.refresh();
    if (this.mine(my) && YtSync.readAt !== before) load();
  },
  emptyBox() { return el('div', { class: 'empty' }, t('ytw.nothingHere')); },
  dayName(ms) {
    const d = new Date(ms), day = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime(), ago = Math.round((day(new Date()) - day(d)) / 86400000);
    if (ago <= 0) return t('ytw.today');
    if (ago === 1) return t('ytw.yesterday');
    return d.toLocaleDateString(this.lang(), ago < 7 ? { weekday: 'long' } : { weekday: 'long', day: 'numeric', month: 'long', ...(d.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}) });
  },
  /** x: { row?, v?, at?, yt } as YtSync.merge gives it. */
  historyRow(x) {
    const v = x.v ? { ...x.v } : this.fromHistory(x.row);
    const node = el('div', { class: 'yt-hrow', 'data-vid': v.videoId },
      el('button', { class: 'yt-card-hit', type: 'button', title: v.title, onclick: () => this.play(v) }, this.lazyPic(el('span', { class: 'yt-thumb', 'data-seen': v.videoId },
        v.duration || x.row?.duration ? el('span', { class: 'yt-dur num' }, v.duration || fmtTime(x.row.duration)) : null, this.progressBar(v.videoId, x.v)), v.thumb)),
      el('div', { class: 'yt-htxt' },
        el('button', { class: 'yt-title', type: 'button', onclick: () => this.play(v) }, v.title),
        el('button', { class: 'yt-meta yt-meta-link yt-ch-name', type: 'button', onclick: () => this.openChannelOf(v) }, v.channel || ''),
        el('small', { class: 'yt-src' + (x.yt ? ' yt' : '') }, t(x.yt ? 'ytw.srcYt' : 'ytw.srcSahra') + (x.at && !x.yt ? ' ' + new Date(x.at).toLocaleTimeString(this.lang(), { hour: 'numeric', minute: '2-digit' }) : ''))),
      el('button', { class: 'yt-more', type: 'button', title: t('ytw.forget'), 'aria-label': `${t('ytw.forget')}: ${v.title}`, onclick: (e) => this.forget(x, node, e.currentTarget) }, icon('i-x')));
    return node;
  },
  /** Off the history, wherever the video is in it. Sahra's part can come back with Undo; YouTube's cannot. */
  async forget(x, node, btn) {
    const id = x.row?.source.yt || x.v?.videoId;
    const token = (x.v || YtSync.list.find((v) => v.videoId === id))?.menu?.items?.[0]?.token;
    btn.disabled = true;
    try {
      if (token) { await this.feedback(token); YtSync.drop(id); }
      else if (x.yt && !x.row) throw new Error('no menu');
    } catch (e) { btn.disabled = false; return this.editError(e); }
    const removed = x.row ? await Account.removeHistory(Account.history.filter((h) => h.source?.yt === id).map((h) => h.key)) : [];
    node.remove();
    toast(t(token && removed.length ? 'ytw.forgotBoth' : 'ytw.forgot'), 6000, removed.length ? { label: t('cw.undo'), onclick: () => Account.restoreHistory(removed).then(() => { if (this.page?.view === 'history') this.show(this.page, { back: true }); }) } : undefined);
  },
  homeFeed() { return this.cached('w:home', 20 * 60000, () => this.web('browse', { browseId: 'FEwhat_to_watch' })).catch(() => null); },
  /** The Shorts row of YouTube's own home for this account (the Shorts YouTube picks for them). */
  shortsOf(j) {
    if (!j?.sahraSignedIn) return [];
    const row = YTParse.shelves(j).find((s) => s.shorts);
    return (row?.items || YTParse.items(j).filter((x) => x.kind === 'short')).filter((x) => x.kind === 'short');
  },
  /** Under the suggestions when they are not the person's own: the Google sign-in makes them the same as on
   *  YouTube, and brings what was watched there. */
  webSignInNote({ always } = {}) {
    if (!this.ready || this.status.signedIn || YtSync.live || (!always && localStorage.getItem('sahra.ytHomeNote2') === 'no')) return null;
    const box = el('div', { class: 'yt-note glass' }, icon('o-youtube'), el('span', {}, t('ytw.forYouSignIn')),
      el('button', { class: 'btn btn-white btn-sm', type: 'button', onclick: () => this.signIn() }, t('ytw.forYouSignInBtn')),
      always ? null : el('button', { class: 'btn btn-glass btn-sm', type: 'button', onclick: () => { localStorage.setItem('sahra.ytHomeNote2', 'no'); box.remove(); } }, t('ytw.notNow')));
    return box;
  },
  async homeTopic(chip) {
    const shelves = await this.topicShelves(chip, 12).catch(() => null);
    const out = [...(shelves || [])];
    // Gaming's own page lists only Shorts: add the most watched gaming videos this week.
    if (chip === 'gaming') {
      const j = await this.webCached('gaming-week', 30 * 60000, 'search', { query: this.lang() === 'ar' ? 'ألعاب فيديو' : 'gaming', params: YTParse.searchParams({ sort: 3, date: 3, type: 1 }) }).catch(() => null);
      const list = j ? YTParse.items(j).filter((v) => v.kind === 'video') : [];
      if (list.length) out.unshift(this.gridSection(t('ytw.popularWeek'), list));
    }
    if (chip === 'news') {
      const j = await this.webCached('news-today', 15 * 60000, 'search', { query: this.lang() === 'ar' ? 'أخبار' : 'news', params: YTParse.searchParams({ date: 2, type: 1 }) }).catch(() => null);
      const list = j ? YTParse.items(j).filter((v) => v.kind === 'video') : [];
      if (list.length) out.push(this.gridSection(t('ytw.today'), list));
    }
    return out;
  },
  /** A topic page of YouTube's (Music, News, Sports, Live, Gaming): its rows, as rows here. */
  async topicShelves(topic, max) {
    const j = await this.webCached('topic:' + topic, 30 * 60000, 'browse', { browseId: this.TOPICS[topic] });
    return YTParse.shelves(j).slice(0, max).map((s) => (s.shorts ? this.shortsShelfFrom(s.title, s.items) : this.shelf(s.title, s.items.map((x, i) => this.card(x, i)))));
  },
  async shortsShelf() {
    const list = await this.findShorts();
    return list.length ? this.shortsShelfFrom(t('ytw.shorts'), list) : null;
  },
  /** The Shorts in a Shorts search (YouTube sometimes lists them as plain videos). */
  shortsFrom(j) {
    return YTParse.items(j).filter((x) => x.kind === 'short' || (x.kind === 'video' && !x.live && (!x.duration || YTParse.seconds(x.duration) <= 180))).map((x) => (x.kind === 'short' ? x : { ...x, kind: 'short' }));
  },
  /** Shorts to start from: a Shorts search, then YouTube's own Shorts rows on the Gaming page. */
  async findShorts() {
    // Signed in to youtube.com in Sahra: the Shorts YouTube's home picks for them; the next ones then come
    // from YouTube's own sequence after each, as in YouTube's Shorts.
    const mine = this.shortsOf(await this.homeFeed());
    if (mine.length) return mine;
    for (const q of [this.shortsQuery(), this.lang() === 'ar' ? 'شورتس' : 'shorts', 'shorts']) {
      const j = await this.webCached('shorts:' + q, 30 * 60000, 'search', { query: q, params: YTParse.searchParams({ type: 9 }) }).catch(() => null);
      const list = j ? this.shortsFrom(j) : [];
      if (list.length) return list;
    }
    const j = await this.webCached('topic:gaming', 30 * 60000, 'browse', { browseId: this.TOPICS.gaming }).catch(() => null);
    return j ? YTParse.items(j).filter((x) => x.kind === 'short') : [];
  },
  shortsQuery() {
    const last = this.ytHistory()[0];
    return last?.source?.channel || (this.lang() === 'ar' ? 'مصر' : 'trending');
  },
  shortsShelfFrom(title, list) {
    return this.shelf(title, list.slice(0, 20).map((s, i) => this.shortCard(s, i, list)), null, 'yt-shorts-row');
  },
  signInNote() {
    return el('div', { class: 'yt-note glass' }, icon('o-youtube'), el('span', {}, t(this.android ? 'yt.welcomeSubCode' : 'yt.welcomeSub')),
      el('button', { class: 'btn btn-white btn-sm', type: 'button', onclick: () => this.signIn() }, t('yt.signinGoogle')));
  },

  // ---------- Continue watching (videos started in Sahra) ----------
  ytHistory() {
    const seen = new Set();
    return (Account.history || []).filter((h) => h.source?.yt && !seen.has(h.source.yt) && seen.add(h.source.yt));
  },
  /** The video to carry on with, big, and the three after it; the rest are in History. */
  resume() {
    const list = YtSync.continuing(this.ytHistory(), Infinity).map((x) => {
      const v = x.v || this.fromHistory(x.row), p = this.place(v.videoId) || YtSync.placeOf(x.v);
      return { ...v, at: p?.position || 0, len: p?.duration || 0 };
    });
    const [v, ...rest] = list;
    if (!v) return null;
    const left = (x) => (x.len > x.at ? t('ytw.left', { n: Math.max(1, Math.round((x.len - x.at) / 60)) }) : '');
    const art = el('span', { class: 'yt-hero-art' });
    // The big picture, or the usual one for a video that has none (YouTube then sends a small grey one).
    const big = new Image();
    const small = `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`, show = (u) => { art.style.backgroundImage = `url("${u}")`; };
    big.onload = () => show(big.naturalWidth > 320 ? big.src : small);
    big.onerror = () => show(small);
    big.src = `https://i.ytimg.com/vi/${v.videoId}/maxresdefault.jpg`;
    const hero = el('div', { class: 'yt-hero', 'data-vid': v.videoId }, art,
      el('div', { class: 'yt-hero-in' },
        el('h2', { class: 'yt-title' }, v.title),
        v.len ? el('div', { class: 'yt-hero-track num' }, el('span', {}, fmtTime(v.at)), el('span', { class: 'line' }, el('i', { style: `width:${Math.round(v.at / v.len * 100)}%` })), el('span', {}, fmtTime(v.len))) : null,
        el('div', { class: 'yt-hero-btns' },
          el('button', { class: 'btn btn-white', type: 'button', onclick: () => this.play(v) }, icon('i-play'), v.at > 10 ? t('ytw.resumeAt', { s: fmtTime(v.at) }) : t('ytw.playNow')),
          Room.inRoom ? null : el('button', { class: 'btn btn-glass', type: 'button', onclick: () => this.playInRoom(v) }, icon('i-users'), t('ytw.inRoom')))));
    const next = rest.slice(0, 3).map((x) => el('button', { class: 'yt-q', type: 'button', title: x.title, 'data-vid': x.videoId, onclick: () => this.play(x) },
      this.lazyPic(el('span', { class: 'yt-thumb', 'data-seen': x.videoId }, x.duration || x.len ? el('span', { class: 'yt-dur num' }, x.duration || fmtTime(x.len)) : null, this.progressBar(x.videoId)), x.thumb),
      el('span', {}, el('b', { class: 'yt-title' }, x.title), el('small', { class: 'yt-meta' }, left(x)))));
    return el('section', { class: 'yt-cw yt-resume' + (next.length ? '' : ' alone'), 'aria-label': t('browse.continue') }, hero,
      next.length ? el('div', { class: 'yt-queue' }, next, rest.length > 3 ? el('button', { class: 'yt-queue-all', type: 'button', onclick: () => this.show({ view: 'history', f: 'part' }) }, t('ytw.allUnfinished', { n: list.length })) : null) : null);
  },
  fromHistory(h) {
    const s = h.source;
    return { kind: 'video', videoId: s.yt, title: h.title || s.title || '', channel: s.channel || '', thumb: s.image || `https://i.ytimg.com/vi/${s.yt}/hqdefault.jpg`, when: '' };
  },

  // ---------- Search ----------
  async renderSearch(page) {
    const my = this.seq;
    const { q, f } = page;
    $('#ytSearch').value = q;
    const results = el('div', { class: 'yt-results' }, this.skeleton(6));
    this.fill(this.tabs(''), this.filterBar(page), results);
    let j;
    try { j = await this.web('search', { query: q, ...(YTParse.searchParams(f) ? { params: YTParse.searchParams(f) } : {}) }); } catch { j = null; }
    if (!this.mine(my)) return;
    if (!j) return results.replaceChildren(this.errorBox(() => this.show(page, { back: true })));
    results.replaceChildren();
    this.appendResults(results, j, true);
    if (!results.children.length) results.append(el('div', { class: 'empty' }, t('yt.noResults', { q })));
    this.infinite(results, YTParse.more(j), async (tok) => { const r = await this.web('search', { continuation: tok }); this.appendResults(results, r); return YTParse.more(r); });
  },
  /** Search answers as YouTube lists them: videos as rows, channels and playlists, and Shorts in a row. */
  appendResults(box, j) {
    const shelves = YTParse.shelves(j).filter((s) => s.shorts);
    const shortIds = new Set(shelves.flatMap((s) => s.items.map((x) => x.videoId)));
    const items = YTParse.items(j).filter((x) => !(x.kind === 'short' && shortIds.has(x.videoId)));
    if (this.page?.view === 'search' && this.page.f?.type === 9) { this.shortsFrom(j).forEach((x, i) => box.append(this.resultRow(x, i))); return; }
    let shelfAt = Math.min(3, items.length);
    items.forEach((x, i) => {
      if (i === shelfAt && shelves.length) { const s = shelves.shift(); box.append(this.shortsShelfFrom(s.title || t('ytw.shorts'), s.items)); shelfAt += 8; }
      if (x.kind === 'channel') box.append(this.channelRow(x));
      else if (x.kind === 'playlist') box.append(this.resultRow(x, i));
      else if (x.kind === 'short') box.append(this.resultRow({ ...x, kind: 'short' }, i));
      else box.append(this.resultRow(x, i));
    });
    for (const s of shelves) box.append(this.shortsShelfFrom(s.title || t('ytw.shorts'), s.items));
  },
  filterBar(page) {
    const f = page.f || {};
    const set = (patch) => this.show({ view: 'search', q: page.q, f: { ...f, ...patch } }, { back: true });
    const TYPES = [[0, 'ytw.all'], [1, 'ytw.videos'], [9, 'ytw.shorts'], [2, 'ytw.channels'], [3, 'ytw.playlists'], ['live', 'ytw.live']];
    const typeOn = f.live ? 'live' : (f.type || 0);
    const pick = (label, key, opts) => {
      const cur = opts.find(([v]) => v === (f[key] || 0));
      const b = el('button', { class: 'ytw-chip' + (f[key] ? ' on' : ''), type: 'button', onclick: () => {
        $$('.yt-filter-pop').forEach((m) => m.remove());
        const pop = el('div', { class: 'ytw-menu glass yt-filter-pop' }, el('div', { class: 'ytw-menu-h' }, t(label)), opts.map(([v, k]) => el('button', { class: 'vp-item' + ((f[key] || 0) === v ? ' on' : ''), type: 'button', onclick: () => { pop.remove(); set({ [key]: v }); } }, (f[key] || 0) === v ? icon('i-check') : el('span', { class: 'ic' }), el('span', {}, t(k)))));
        b.parentElement.append(pop);
        const r = b.getBoundingClientRect(), box = b.parentElement.getBoundingClientRect();
        pop.style.insetInlineStart = (document.dir === 'rtl' ? box.right - r.right : r.left - box.left) + 'px';
        setTimeout(() => document.addEventListener('click', function off(e) { if (!pop.contains(e.target)) { pop.remove(); document.removeEventListener('click', off); } }), 0);
      } }, icon('i-sliders'), el('span', {}, f[key] ? t(cur[1]) : t(label)), icon('i-chevron-down'));
      return b;
    };
    return el('div', { class: 'yt-filters' },
      TYPES.map(([v, k]) => el('button', { class: 'ytw-chip' + (typeOn === v ? ' on' : ''), type: 'button', onclick: () => set(v === 'live' ? { live: true, type: 1 } : { live: false, type: v }) }, t(k))),
      el('span', { class: 'yt-filters-sep' }),
      pick('ytw.uploadDate', 'date', [[0, 'ytw.anyTime'], [1, 'ytw.lastHour'], [2, 'ytw.today'], [3, 'ytw.thisWeek'], [4, 'ytw.thisMonth'], [5, 'ytw.thisYear']]),
      pick('ytw.duration', 'duration', [[0, 'ytw.anyLength'], [1, 'ytw.short4'], [3, 'ytw.mid420'], [2, 'ytw.long20']]),
      pick('ytw.sortBy', 'sort', [[0, 'ytw.relevance'], [2, 'ytw.uploadDate'], [3, 'ytw.viewCount'], [1, 'ytw.rating']]));
  },

  // ---------- Channel ----------
  openChannel(id, name) {
    if (!id) return;
    if (App.screen !== 'youtube') App.go('youtube');
    this.show({ view: 'channel', id, name: name || '', tab: 'featured' });
  },
  async renderChannel(page) {
    const my = this.seq;
    const content = el('div', { class: 'yt-ch-content' }, this.skeleton(8));
    const headBox = el('div', { class: 'yt-ch-head' }, el('div', { class: 'yt-ch-banner skel' }), el('div', { class: 'yt-ch-who' }, el('span', { class: 'yt-ch-avatar skel' }), el('h1', {}, page.name || '')));
    this.fill(this.tabs(''), headBox, content);
    const params = page.params || '';
    let j;
    try { j = await this.webCached('ch:' + page.id + ':' + params, 10 * 60000, 'browse', { browseId: page.id, ...(params ? { params } : {}) }); } catch { j = null; }
    if (!this.mine(my)) return;
    if (!j) return content.replaceChildren(this.errorBox(() => this.show(page, { back: true })));
    const c = YTParse.channel(j);
    page.name = c.title;
    headBox.replaceWith(this.channelHead(c, page));
    const keys = ['featured', 'videos', 'shorts', 'streams', 'playlists'];
    const tabs = c.tabs.filter((tb) => keys.includes(tb.key));
    const nav = el('div', { class: 'yt-ch-tabs', role: 'tablist' }, tabs.map((tb) => el('button', { class: 'yt-ch-tab' + (tb.key === page.tab ? ' on' : ''), type: 'button', role: 'tab', 'aria-selected': String(tb.key === page.tab), onclick: () => { if (tb.key !== page.tab) { page.tab = tb.key; page.params = tb.params; this.show(page, { back: true }); } } }, tb.title)));
    content.before(nav);
    content.replaceChildren();
    if (page.tab === 'featured') {
      const sh = c.shelves;
      if (sh.length) content.append(...sh.map((s) => (s.shorts ? this.shortsShelfFrom(s.title, s.items) : this.shelf(s.title, s.items.map((x, i) => (x.kind === 'playlist' ? this.playlistCard(x, i) : this.card(x, i)))))));
      else if (c.items.length) content.append(this.grid(c.items));
      if (c.about) content.prepend(el('p', { class: 'yt-ch-about muted' }, c.about));
    } else {
      const g = page.tab === 'shorts' ? el('div', { class: 'yt-shorts-grid' }) : el('div', { class: 'yt-grid' });
      const add = (list) => list.forEach((x, i) => g.append(x.kind === 'short' ? this.shortCard(x, i, list) : x.kind === 'playlist' ? this.playlistCard(x, i) : this.card(x, i)));
      add(c.items);
      content.append(g);
      if (!c.items.length) content.append(el('div', { class: 'empty' }, t('yt.nothing')));
      this.infinite(g, c.more, async (tok) => { const r = await this.web('browse', { continuation: tok }); add(YTParse.items(r)); return YTParse.more(r); });
    }
  },
  channelHead(c, page) {
    const sub = el('button', { class: 'btn btn-white btn-sm ytw-subscribe', type: 'button' }, t('ytw.subscribe'));
    const paint = (on) => { sub.classList.toggle('btn-white', !on); sub.classList.toggle('btn-glass', on); sub.replaceChildren(on ? icon('i-check') : '', t(on ? 'ytw.subscribed' : 'ytw.subscribe')); };
    let subId = null;
    if (this.status.signedIn) this.api('subscriptions', { part: 'id', mine: 'true', forChannelId: page.id, maxResults: 1 }).then((r) => { subId = r.items?.[0]?.id || ''; paint(!!subId); }).catch(() => {});
    sub.addEventListener('click', async () => {
      if (!YTWatch.needEdit()) return;
      sub.disabled = true;
      try {
        if (subId) { await this.edit('DELETE', 'subscriptions', { id: subId }); subId = ''; toast(t('ytw.unsubscribedFrom', { n: c.title })); }
        else { const r = await this.edit('POST', 'subscriptions', { part: 'snippet' }, { snippet: { resourceId: { kind: 'youtube#channel', channelId: page.id } } }); subId = r?.id || 'yes'; toast(t('ytw.subscribedTo', { n: c.title })); }
        this.dropFeeds();
      } catch (e) { this.editError(e); }
      sub.disabled = false;
      paint(!!subId);
    });
    return el('div', { class: 'yt-ch-head' },
      c.banner ? el('div', { class: 'yt-ch-banner', style: `background-image:url("${c.banner.replace(/"/g, '%22')}")` }) : null,
      el('div', { class: 'yt-ch-who' },
        c.avatar ? el('img', { class: 'yt-ch-avatar', src: c.avatar, alt: '', referrerpolicy: 'no-referrer' }) : el('span', { class: 'yt-ch-avatar yt-initial' }, (c.title || '?').slice(0, 1)),
        el('div', { class: 'yt-ch-txt' }, el('h1', {}, c.title), el('div', { class: 'muted' }, [c.handle, c.subs, c.videos].filter(Boolean).join(' · ')), sub)));
  },

  // ---------- Playlists ----------
  /** A playlist or a mix from YouTube (anyone's), or one of your own (p.mine). */
  openPlaylist(p) {
    if (App.screen !== 'youtube') App.go('youtube');
    this.show({ view: 'playlist', ...p });
  },
  async renderPlaylist(page) {
    const my = this.seq;
    const list = el('div', { class: 'yt-pl-list' }, this.skeleton(4));
    const head = el('div', { class: 'yt-pl-head' }, el('h1', {}, page.title || ''));
    this.fill(this.tabs(''), head, list);
    let items = [], title = page.title || '', more = '';
    try {
      if (page.mine) items = await this.playlistVideos(page.id);
      else if (page.mix || /^RD/.test(page.id)) { const r = YTParse.playlist(await this.web('next', { playlistId: page.id, ...(page.videoId ? { videoId: page.videoId } : {}) })); items = r.items; title = title || r.title; }
      else { const r = YTParse.playlist(await this.web('browse', { browseId: 'VL' + page.id })); items = r.items; title = r.title || title; more = r.more; }
    } catch { items = null; }
    if (!this.mine(my)) return;
    if (!items) return list.replaceChildren(this.errorBox(() => this.show(page, { back: true })));
    const queue = { title, items, id: page.id };
    head.replaceChildren(
      items[0] ? el('span', { class: 'yt-pl-art', style: `background-image:url("${(items[0].thumb || '').replace(/"/g, '%22')}")` }) : null,
      el('div', { class: 'yt-pl-txt' }, el('h1', {}, title), el('div', { class: 'muted' }, t('yt.videos', { n: items.length + (more ? '+' : '') })),
        el('div', { class: 'yt-pl-btns' },
          el('button', { class: 'btn btn-white', type: 'button', disabled: items.length ? undefined : '', onclick: () => this.play(items[0], { queue }) }, icon('i-play'), t('music.playAll')),
          el('button', { class: 'btn btn-glass', type: 'button', disabled: items.length ? undefined : '', onclick: () => { const sh = [...items].sort(() => Math.random() - 0.5); this.play(sh[0], { queue: { ...queue, items: sh } }); } }, icon('i-shuffle'), t('ytw.shuffle')))));
    list.replaceChildren(...items.map((v, i) => this.resultRow(v, i, { queue, n: i + 1 })));
    if (!items.length) list.append(el('div', { class: 'empty' }, t('yt.nothing')));
    this.infinite(list, more, async (tok) => {
      const r = await this.web('browse', { continuation: tok });
      const add = YTParse.items(r).filter((x) => x.kind === 'video');
      const n = items.length;
      items.push(...add);
      list.append(...add.map((v, i) => this.resultRow(v, n + i, { queue, n: n + i + 1 })));
      return YTParse.more(r);
    });
  },

  // ---------- Subscriptions ----------
  subsList() {
    return this.cached('subsList', 20 * 60000, async () => {
      const out = [];
      let page = '';
      for (let i = 0; i < 6; i++) {
        const r = await this.api('subscriptions', { part: 'snippet', mine: 'true', maxResults: 50, order: 'alphabetical', ...(page ? { pageToken: page } : {}) });
        out.push(...(r.items || []).map((s) => ({ subId: s.id, channelId: s.snippet?.resourceId?.channelId, title: s.snippet?.title || '', thumb: this.thumb(s.snippet) })));
        page = r.nextPageToken;
        if (!page) break;
      }
      return out;
    });
  },
  async renderSubs() {
    const my = this.seq;
    if (!this.status.signedIn) return this.fill(this.tabs('subs'), this.welcome());
    const box = el('div', { class: 'rows yt-rows' }, this.skeleton());
    this.fill(this.tabs('subs'), box);
    const [subs, feed] = await Promise.all([this.subsList().catch(() => null), this.feed().catch(() => null)]);
    if (!this.mine(my)) return;
    box.replaceChildren();
    // The channels with something new first (ringed), as YouTube marks them; then the rest by name.
    const marks = new Map(((await this.feedPager().catch(() => null))?.channels || []).map((c, i) => [c.channelId, { ...c, i }]));
    if (!this.mine(my)) return;
    this.keepFaces([...marks.values(), ...(subs || [])]);
    const people = (subs || [...marks.values()]).map((s) => ({ ...s, fresh: !!marks.get(s.channelId)?.fresh, i: marks.get(s.channelId)?.i ?? 999 })).sort((a, b) => b.fresh - a.fresh || a.i - b.i);
    if (people.length) box.append(el('div', { class: 'yt-people', 'aria-label': t('ytw.yourSubs') }, people.map((s) => el('button', { class: s.fresh ? 'fresh' : '', type: 'button', title: s.title, onclick: () => this.openChannel(s.channelId, s.title) },
      s.thumb ? el('img', { class: 'yt-face', src: s.thumb, alt: '', referrerpolicy: 'no-referrer', loading: 'lazy' }) : el('span', { class: 'yt-face yt-initial' }, s.title.slice(0, 1)), el('span', {}, s.title), s.fresh ? el('span', { class: 'sr-only' }, t('ytw.hasNew')) : null))));
    if (!subs?.length && !feed?.length) return box.append(subs || feed ? el('div', { class: 'empty' }, t('ytw.noSubs')) : this.errorBox(() => this.show({ view: 'subs' }, { root: true })));
    const kinds = [['all', t('ytw.all')], ['videos', t('ytw.videos')], ['shorts', t('ytw.shorts')]];
    let kind = kinds.some(([k]) => k === localStorage.getItem('sahra.ytSubsKind')) ? localStorage.getItem('sahra.ytSubsKind') : 'all';
    const body = el('div');
    const chips = el('div', { class: 'yt-chips yt-subs-kind', role: 'tablist' });
    const paint = () => chips.replaceChildren(...kinds.map(([k, label]) => el('button', { class: 'ytw-chip' + (k === kind ? ' on' : ''), type: 'button', role: 'tab', 'aria-selected': String(k === kind),
      onclick: () => { if (k === kind) return; kind = k; localStorage.setItem('sahra.ytSubsKind', k); paint(); load(); } }, label)));
    const load = async () => {
      const want = kind;
      body.replaceChildren(this.skeleton());
      const list = want === 'all' ? feed : await this.feed(want).catch(() => null);
      if (!this.mine(my) || want !== kind) return;
      if (!list) return body.replaceChildren(this.errorBox(() => load()));
      if (!list.length) return body.replaceChildren(el('div', { class: 'empty' }, want === 'shorts' ? t('ytw.noSubShorts') : t('ytw.noSubs')));
      // Everything: the last 24 hours, the new Shorts in a row, then on with the videos.
      const first = this.wholeRows(2), old = list.findIndex((v) => !this.isNew(v));
      const fresh = want !== 'all' ? 0 : old < 0 ? list.length : old >= first / 2 ? old : 0; // less than a row of them: no part of their own
      const grid = want === 'shorts'
        ? el('div', { class: 'yt-shorts-grid' }, list.map((x, i) => this.shortCard(x, i, list)))
        : this.grid(want === 'all' ? list.slice(fresh || first) : list);
      const shorts = want === 'all' ? (await this.feedPager(want).catch(() => null))?.shorts : null;
      if (!this.mine(my) || want !== kind) return;
      const head = (k) => el('div', { class: 'row-head' }, el('h3', {}, t(k)));
      body.replaceChildren(...(want !== 'all' ? [grid] : [
        fresh > 0 ? head('ytw.last24') : null, this.grid(list.slice(0, fresh > 0 ? fresh : first)),
        shorts?.length ? this.shortsShelfFrom(t('ytw.subShorts'), shorts) : null, fresh > 0 ? head('ytw.before') : null, grid]).filter(Boolean));
      // On and on as you scroll, to the oldest video of your channels.
      if (!(await this.feedDone(want).catch(() => true))) this.infinite(grid, 'more', async () => {
        if (want !== kind) return '';
        const add = await this.feedMore(want);
        const n = grid.children.length;
        if (want === 'shorts') { list.push(...add); grid.append(...add.map((x, i) => this.shortCard(x, n + i, list))); }
        else grid.append(...add.map((x, i) => (x.kind === 'short' ? this.shortCard(x, n + i, add) : this.card(x, n + i))));
        this.originals?.(grid);
        return add.length && !(await this.feedDone(want)) ? 'more' : '';
      });
    };
    paint();
    box.append(el('section', { class: 'row' }, el('div', { class: 'row-head yt-subs-head' }, el('h3', {}, t('ytw.latest')), chips), body));
    load();
  },
  /** Out in the last 24 hours (YouTube says so many minutes or hours ago), or live now. */
  isNew(v) { return !!v.live || (v.published ? Date.now() - Date.parse(v.published) < 86400000 : /دقيق|دقائق|ساع|ثاني|ثوان|minute|hour|second/i.test(v.when || '')); },
  // ---------- Account ----------
  /** What of YouTube is joined to Sahra, one line each, and what is not. */
  renderAccountPage() {
    const p = this.status.profile, on = this.status.signedIn;
    const line = (ic, title, sub, state, ok) => el('div', { class: 'yt-perm' }, icon(ic), el('div', {}, el('b', {}, t(title)), el('small', {}, t(sub))), el('span', { class: 'state' + (ok ? ' ok' : '') }, t(state)));
    const draw = () => el('div', { class: 'yt-connect' },
      on ? el('div', { class: 'yt-who' }, p?.avatar ? el('img', { class: 'yt-face', src: p.avatar, alt: '', referrerpolicy: 'no-referrer' }) : el('span', { class: 'yt-face yt-initial' }, (p?.name || 'Y').slice(0, 1)), el('h1', {}, p?.name || t('yt.account'))) : el('h1', {}, t('ytw.accT')),
      el('p', {}, t(!this.ready ? 'yt.notSetUp' : on ? 'yt.staysSignedIn' : this.android ? 'yt.welcomeSubCode' : 'ytw.accSub')),
      line('i-person', 'ytw.accLists', 'ytw.accListsSub', !on ? 'ytw.off' : this.canEdit ? 'ytw.onState' : 'ytw.needsAllow', on && this.canEdit),
      line('i-history', 'ytw.accHist', 'ytw.accHistSub', YtSync.live ? 'ytw.onState' : 'ytw.off', YtSync.live),
      line('i-upload', 'ytw.accSend', 'ytw.accSendSub', YtSync.live && !YtSync.tv ? 'ytw.onState' : 'ytw.off', YtSync.live && !YtSync.tv),
      el('div', { class: 'yt-hero-btns' },
        this.ready && (!on || !this.canEdit) ? el('button', { class: 'btn btn-white', type: 'button', onclick: () => this.signIn() }, on ? t('ytw.allow') : t('yt.signinGoogle')) : null,
        on ? el('button', { class: 'btn btn-glass', type: 'button', onclick: () => this.switchAccount() }, icon('i-users'), t('yt.switch')) : null,
        on ? el('button', { class: 'btn btn-glass', type: 'button', onclick: () => this.signOut() }, icon('i-logout'), t('yt.signOut')) : null,
        el('button', { class: 'btn btn-ghost', type: 'button', onclick: () => App.openLink('https://www.youtube.com') }, t('yt.website'))));
    this.fill(this.tabs('account'), draw());
    const my = this.seq;
    return YtSync.refresh().then(() => { if (this.mine(my)) this.fill(draw()); });
  },

  // ---------- Library: liked videos, your playlists, history in Sahra ----------
  async renderLibrary() {
    const my = this.seq;
    const box = el('div', { class: 'rows yt-rows' });
    this.fill(this.tabs('library'), box);
    if (!this.status.signedIn) { box.append(this.welcome()); return; }
    const sk = this.skeleton(4);
    box.append(sk);
    const [liked, lists, later] = await Promise.all([this.liked().catch(() => null), this.playlists().catch(() => null), this.laterList().catch(() => null)]);
    if (!this.mine(my)) return;
    sk.remove();
    if (later?.length) box.append(this.shelf(t('ytw.later'), later.map((v, i) => this.card(v, i))));
    if (liked?.length) box.append(this.shelf(t('yt.liked'), liked.map((v, i) => this.card(v, i)), () => this.openPlaylist({ id: 'LL', title: t('yt.liked'), mine: true })));
    const newBtn = el('button', { class: 'yt-card yt-new-pl', type: 'button', onclick: () => this.newPlaylist() }, el('span', { class: 'yt-thumb' }, icon('i-plus', 'ic ic-xl')), el('span', { class: 'yt-title' }, t('ytw.newPlaylist')));
    box.append(this.shelf(t('yt.playlists'), [newBtn, ...(lists || []).map((p, i) => this.playlistCard({ ...p, playlistId: p.id, mine: true }, i))]));
  },
  async newPlaylist(videoId) {
    if (!YTWatch.needEdit()) return null;
    const name = await this.promptName(t('ytw.newPlaylist'));
    if (!name) return null;
    try {
      const api = this.libraryApi();
      const id = await api.createPlaylist(name);
      if (videoId) await api.insert(id, videoId);
      toast(videoId ? t('ytw.savedTo', { n: name }) : t('ytw.created', { n: name }));
      this.cache.delete('playlists');
      if (this.page?.view === 'library') this.show({ view: 'library' }, { root: true });
      return id;
    } catch (e) { this.editError(e); return null; }
  },
  promptName(title) {
    return new Promise((resolve) => {
      const input = el('input', { class: 'input', maxlength: '150', placeholder: t('ytw.playlistName') });
      const done = (v) => { box.remove(); resolve(v); };
      const box = el('div', { class: 'yt-modal' }, el('form', { class: 'yt-modal-card glass', onsubmit: (e) => { e.preventDefault(); done(input.value.trim()); } },
        el('h3', {}, title), input, el('small', { class: 'muted' }, t('ytw.privateNote')),
        el('div', { class: 'yt-modal-actions' }, el('button', { class: 'btn btn-ghost', type: 'button', onclick: () => done('') }, t('common.cancel')), el('button', { class: 'btn btn-primary', type: 'submit' }, t('ytw.create')))));
      document.body.append(box);
      input.focus();
    });
  },
  /** Save a video to one of your playlists, or to a new one. */
  async saveTo(v, anchor) {
    $$('.yt-save-pop').forEach((m) => m.remove());
    const pop = el('div', { class: 'ytw-menu glass yt-save-pop' }, el('div', { class: 'ytw-menu-h' }, t('ytw.saveTo')), App.spinner());
    const box = this.popAt(anchor, pop);
    let lists;
    try { lists = (await this.libraryApi().playlists()).lists; } catch (e) { pop.remove(); return this.editError(e); }
    pop.querySelector('.spinner')?.remove();
    pop.append(
      ...lists.map((p) => el('button', { class: 'vp-item', type: 'button', onclick: async (e) => {
        const b = e.currentTarget;
        b.disabled = true;
        try { await this.libraryApi().insert(p.id, v.videoId); toast(t('ytw.savedTo', { n: p.title })); this.cache.delete('pl:' + p.id); pop.remove(); }
        catch (err) { b.disabled = false; this.editError(err); }
      } }, icon('i-list'), el('span', {}, p.title))),
      el('button', { class: 'vp-item', type: 'button', onclick: () => { pop.remove(); this.newPlaylist(v.videoId); } }, icon('i-plus'), el('span', {}, t('ytw.newPlaylist'))));
    box.place();
  },
  /** A change on the account did not go through: say why in plain words. */
  editError(e) {
    const m = /\[(scope|quota|gone)\]/.exec(String(e?.message || e || ''));
    const k = m ? m[1] : '';
    if (k === 'scope') return toast(t('ytw.allowNeeded'), 6000, { label: t('ytw.allow'), onclick: () => this.signIn() });
    if (k === 'quota') return toast(t('ytw.quota'), 6000);
    if (k === 'gone') return toast(t('ytw.gone'), 5000);
    if (/signed-out/.test(String(e?.message || ''))) return toast(t('ytw.signinNeeded'), 6000, { label: t('yt.signin'), onclick: () => this.signIn() });
    toast(t('ytw.editFailed'), 5000);
  },
  welcome() {
    return el('div', { class: 'yt-welcome' },
      el('span', { class: 'stage-art', style: '--c1:#FF5A36;--c2:#D81F3C' }, icon('o-youtube', '')),
      el('h2', {}, t('yt.welcomeTitle')),
      el('p', { class: 'muted' }, this.ready ? t(this.android ? 'yt.welcomeSubCode' : 'yt.welcomeSub') : t('yt.notSetUp')),
      el('div', { class: 'yt-welcome-actions' },
        this.ready ? el('button', { class: 'btn btn-white btn-lg', type: 'button', onclick: () => this.signIn() }, $('#authGoogle .g-mark')?.cloneNode(true), t('yt.signinGoogle')) : null));
  },

  // ---------- Shorts: one at a time, swipe up for the next ----------
  async renderShorts(page) {
    const my = this.seq;
    // Something else playing (a video, a song) waits while Shorts play.
    if (Player.kind === 'web' && Player.adapter?.page && !Player.adapter.page.paused) Player.adapter.page.pause();
    if (Player.kind === 'music' && Player.adapter && !Player.adapter.last?.paused) Player.adapter.toggle?.();
    this.shorts = { list: page.list ? [...page.list] : [], at: page.at || 0, more: '', loading: false };
    const stage = el('div', { class: 'yt-short-stage' });
    this.fill(this.tabs('shorts'), el('div', { class: 'yt-short-wrap' }, stage, this.shortSide()), this.shortInfoBox());
    if (!this.shorts.list.length) {
      stage.append(App.spinner());
      try { this.shorts.list = await this.findShorts(); } catch {}
      if (!this.mine(my)) return;
      if (!this.shorts.list.length) return stage.replaceChildren(this.errorBox(() => this.show({ view: 'shorts' }, { root: true })));
    }
    this.playShort(this.shorts.at);
    this.shortKeys = (e) => {
      if (this.page?.view !== 'shorts' || App.screen !== 'youtube' || e.target.closest('input, textarea')) return;
      if (e.key === 'ArrowDown' || e.key === 'PageDown') { e.preventDefault(); this.stepShort(1); }
      if (e.key === 'ArrowUp' || e.key === 'PageUp') { e.preventDefault(); this.stepShort(-1); }
    };
    document.addEventListener('keydown', this.shortKeys);
    // A wheel turn or a swipe on Sahra's side of the screen too (over the video, the page itself reports it).
    let wheelAt = 0;
    stage.parentElement.addEventListener('wheel', (e) => { if (Date.now() - wheelAt > 700 && Math.abs(e.deltaY) > 30) { wheelAt = Date.now(); this.stepShort(e.deltaY > 0 ? 1 : -1); } }, { passive: true });
    let y0 = null;
    stage.parentElement.addEventListener('touchstart', (e) => { y0 = e.touches[0]?.clientY; }, { passive: true });
    stage.parentElement.addEventListener('touchend', (e) => { const dy = (e.changedTouches[0]?.clientY ?? y0) - y0; if (y0 != null && Math.abs(dy) > 60) this.stepShort(dy < 0 ? 1 : -1); y0 = null; }, { passive: true });
  },
  shortSide() {
    const b = (cls, ic, label, fn) => el('button', { class: 'yt-short-btn ' + cls, type: 'button', title: t(label), 'aria-label': t(label), onclick: fn }, icon(ic), el('span', {}, ''));
    return el('div', { class: 'yt-short-side' },
      b('up', 'i-chevron-down', 'ytw.prevShort', () => this.stepShort(-1)),
      b('like', 'i-like', 'ytw.like', () => this.likeShort()),
      b('comments', 'i-chat', 'ytw.comments', () => this.openShortComments()),
      b('share', 'i-share', 'ytw.share', () => { const s = this.shorts.list[this.shorts.at]; if (s) navigator.clipboard?.writeText('https://www.youtube.com/shorts/' + s.videoId).then(() => toast(t('ytw.linkCopied'))); }),
      b('down', 'i-chevron-down', 'ytw.nextShort', () => this.stepShort(1)));
  },
  shortInfoBox() { return el('div', { class: 'yt-short-info' }); },
  embedUrl(id, extra = '') { return `https://www.youtube.com/embed/${encodeURIComponent(id)}?autoplay=1&playsinline=1&loop=1&playlist=${encodeURIComponent(id)}&rel=0&modestbranding=1&enablejsapi=1${extra}&origin=${encodeURIComponent(EMBED_REFERRER.replace(/\/$/, ''))}`; },
  playShort(i) {
    const S = this.shorts;
    if (!S || !S.list[i]) return;
    S.at = i;
    if (this.page) this.page.at = i;
    const s = S.list[i];
    const stage = $('.yt-short-stage');
    if (!stage) return;
    let w = stage.querySelector('webview, sahra-webview');
    if (!w) {
      w = el('webview', { src: ytHl(this.embedUrl(s.videoId)), partition: 'persist:web', httpreferrer: EMBED_REFERRER, useragent: navigator.userAgent, allowpopups: true }); // YouTube's player with Electron's real user agent (main.js YT_EMBED_PAGE)
      w.addEventListener('ipc-message', (e) => { 
        if (e.channel === 'wt-swipe') this.stepShort((e.args[0] || {}).dir > 0 ? 1 : -1);
        if (e.channel === 'wt-state' && this.shorts) YtHistory.short(this.shorts.list[this.shorts.at]?.videoId, e.args[0] || {});
      });
      stage.replaceChildren(w, ytLoad(this.embedUrl(s.videoId), w));
    } else {
      try { w.loadURL(ytHl(this.embedUrl(s.videoId)), { httpReferrer: EMBED_REFERRER }); } catch {}
    }
    $('.yt-short-side .up').disabled = i === 0;
    this.shortInfo(s);
    // The next Shorts come from YouTube's own row after this one; fetch more before the end.
    if (S.list.length - i < 4 && !S.loading) this.moreShorts();
  },
  stepShort(d) {
    const S = this.shorts;
    if (!S) return;
    const now = Date.now();
    if (now - (S.stepAt || 0) < 350) return;
    S.stepAt = now;
    const n = S.at + d;
    if (n < 0) return;
    if (n >= S.list.length) { if (!S.loading) this.moreShorts().then(() => this.playShort(Math.min(n, S.list.length - 1))); return; }
    const stage = $('.yt-short-stage');
    stage?.classList.remove('next', 'prev'); void stage?.offsetWidth; stage?.classList.add(d > 0 ? 'next' : 'prev');
    this.playShort(n);
  },
  async moreShorts() {
    const S = this.shorts;
    if (!S || S.loading) return;
    S.loading = true;
    try {
      const last = S.list[S.list.length - 1];
      const body = S.more ? { continuation: S.more } : last?.seq ? { sequenceParams: last.seq } : null;
      if (body) {
        const r = YTParse.shortsSequence(await this.web('reel/reel_watch_sequence', body));
        const have = new Set(S.list.map((x) => x.videoId));
        S.list.push(...r.items.filter((x) => !have.has(x.videoId)));
        S.more = r.more;
      }
    } catch {}
    S.loading = false;
  },
  async shortInfo(s) {
    const box = $('.yt-short-info');
    if (!box) return;
    box.replaceChildren(el('b', { class: 'yt-short-title' }, s.title || ''));
    const side = $('.yt-short-side');
    side.querySelector('.like span').textContent = '';
    side.querySelector('.comments span').textContent = '';
    side.querySelector('.like').setAttribute('aria-pressed', 'false');
    let d;
    try { d = YTParse.watch(await this.webCached('next:' + s.videoId, 30 * 60000, 'next', { videoId: s.videoId })); } catch { return; }
    if (this.shorts?.list[this.shorts.at] !== s) return;
    s.watch = d;
    const c = d.channel || {};
    box.replaceChildren(
      el('button', { class: 'ytw-ch', type: 'button', onclick: () => this.openChannel(c.id, c.name) }, c.thumb ? el('img', { class: 'ytw-avatar sm', src: c.thumb, alt: '', referrerpolicy: 'no-referrer' }) : null, el('b', {}, c.name || '')),
      el('span', { class: 'yt-short-title' }, d.title || s.title || ''),
      el('small', { class: 'muted' }, [d.views, d.ago].filter(Boolean).join(' · ')));
    side.querySelector('.like span').textContent = d.likes || '';
    side.querySelector('.comments span').textContent = d.commentsCount || '';
    if (this.status.signedIn) this.api('videos/getRating', { id: s.videoId }).then((r) => { if (this.shorts?.list[this.shorts.at] === s) { s.rating = r.items?.[0]?.rating; this.paintShortLike(s); } }).catch(() => {});
  },
  paintShortLike(s) {
    const b = $('.yt-short-side .like');
    if (!b) return;
    b.setAttribute('aria-pressed', String(s.rating === 'like'));
    b.querySelector('use').setAttribute('href', s.rating === 'like' ? '#i-like-fill' : '#i-like');
  },
  async likeShort() {
    const s = this.shorts?.list[this.shorts.at];
    if (!s || !YTWatch.needEdit()) return;
    const was = s.rating;
    s.rating = was === 'like' ? 'none' : 'like';
    this.paintShortLike(s);
    try { await this.edit('POST', 'videos/rate', { id: s.videoId, rating: s.rating }); } catch (e) { s.rating = was; this.paintShortLike(s); this.editError(e); }
  },
  /** A Short's comments, in a panel beside it (below it on a phone). */
  async openShortComments() {
    const s = this.shorts?.list[this.shorts.at];
    if (!s) return;
    let panel = $('.yt-short-comments');
    if (panel) { panel.remove(); return; }
    panel = el('div', { class: 'yt-short-comments glass' }, el('div', { class: 'ytw-c-head' }, el('h3', {}, t('ytw.comments')), el('button', { class: 'back', type: 'button', 'aria-label': t('common.cancel'), onclick: () => panel.remove() }, icon('i-x'))), el('div', { class: 'ytw-c-list' }, App.spinner()));
    $('.yt-short-wrap').append(panel);
    if (!s.watch) { try { s.watch = YTParse.watch(await this.web('next', { videoId: s.videoId })); } catch {} }
    const tok = s.watch?.commentsToken;
    const list = panel.querySelector('.ytw-c-list');
    if (!tok) return list.replaceChildren(el('p', { class: 'muted' }, t('ytw.commentsOff')));
    let c;
    try { c = YTParse.comments(await this.web('next', { continuation: tok })); } catch { c = null; }
    list.replaceChildren(...(c?.items || []).map((x) => YTWatch.comment(x)));
    if (!c?.items.length) list.append(el('p', { class: 'muted' }, c ? t('ytw.noComments') : t('yt.loadError')));
  },
  stopShorts() {
    document.removeEventListener('keydown', this.shortKeys || (() => {}));
    $$('.yt-short-stage webview, .yt-short-stage sahra-webview').forEach((w) => w.remove());
    if (this.page?.view === 'shorts' && this.shorts?.list.length) this.page.list = this.shorts.list; // coming back shows the same one
    this.shorts = null;
  },
  openShort(s, list) {
    const all = list && list.length ? list.filter((x) => x.kind === 'short') : [s];
    const at = Math.max(0, all.findIndex((x) => x.videoId === s.videoId));
    if (App.screen !== 'youtube') App.go('youtube');
    this.show({ view: 'shorts', list: all, at });
  },

  // ---------- Building blocks ----------
  shelf(title, cards, onAll, cls = '') {
    if (!cards.length) return null;
    const strip = el('div', { class: 'strip' }, cards);
    const scroll = (d) => strip.scrollBy({ left: (document.dir === 'rtl' ? -d : d) * strip.clientWidth * 0.85, behavior: 'smooth' });
    return el('section', { class: 'row ' + cls },
      el('div', { class: 'row-head' }, el('h3', {}, title),
        onAll ? el('button', { class: 'btn btn-ghost btn-sm', type: 'button', onclick: onAll }, t('iptv.seeAll')) : null,
        el('div', { class: 'row-nav' },
          el('button', { type: 'button', 'aria-label': 'Scroll back', onclick: () => scroll(-1) }, icon('i-back')),
          el('button', { type: 'button', 'aria-label': 'Scroll forward', onclick: () => scroll(1) }, icon('i-chevron')))),
      strip);
  },
  grid(list) { return el('div', { class: 'yt-grid' }, list.map((x, i) => (x.kind === 'playlist' ? this.playlistCard(x, i) : x.kind === 'short' ? this.shortCard(x, i, list) : this.card(x, i)))); },
  gridSection(title, list) { return el('section', { class: 'row' }, el('div', { class: 'row-head' }, el('h3', {}, title)), this.grid(list)); },
  /** YouTube's own titles and view counts on the cards showing. Signed in, YouTube's web answers can come
   *  with titles machine-translated into the app's language (an Arabic video with an English title), and some
   *  rows leave the views out; the account's Data API gives the title as its maker wrote it and the count
   *  (1 quota unit for 50 videos, each video asked once). */
  origSeen: new Map(),
  originals() {
    if (!this.status.signedIn) return;
    clearTimeout(this.origTimer);
    this.origTimer = setTimeout(() => this.fixCards().catch(() => null), 200);
  },
  async fixCards() {
    const root = this.body();
    if (!root) return;
    const cards = [...root.querySelectorAll('.yt-card[data-vid], .yt-short-card[data-vid], .yt-hrow[data-vid]')].filter((c) => c.dataset.vid && !c.dataset.orig);
    const need = new Set();
    this.paintFaces();
    for (const c of cards) {
      c.dataset.orig = '1';
      const hit = this.origSeen.get(c.dataset.vid);
      if (hit) { this.paintOriginal(c, hit); continue; }
      const title = c.querySelector('.yt-title')?.textContent || '';
      const row = c.classList.contains('yt-hrow');
      if (!/[\u0600-\u06FF]/.test(title) || c.querySelector('[data-face]') || (row ? !c.querySelector('.yt-ch-name').textContent : c.dataset.noviews || !c.querySelector('.yt-stats')?.textContent)) need.add(c.dataset.vid);
    }
    const ids = [...need].filter((id) => !this.origSeen.has(id));
    const fmt = new Intl.NumberFormat(this.lang(), { notation: 'compact', maximumFractionDigits: 1 });
    for (let i = 0; i < ids.length; i += 50) {
      const part = ids.slice(i, i + 50);
      const r = await this.api('videos', { part: 'snippet,statistics', id: part.join(','), maxResults: 50 }).catch(() => null);
      if (!r) return;
      for (const id of part) this.origSeen.set(id, {});
      for (const x of r.items || []) {
        const n = Number(x.statistics?.viewCount);
        this.origSeen.set(x.id, { title: x.snippet?.title || '', channel: x.snippet?.channelTitle || '', channelId: x.snippet?.channelId || '', views: Number.isFinite(n) && x.statistics?.viewCount != null ? t('ytw.nViews', { n: fmt.format(n) }) : '' });
      }
    }
    const want = new Map(); // channel id → the names it goes by on the cards
    for (const c of root.querySelectorAll('.yt-card[data-vid], .yt-short-card[data-vid], .yt-hrow[data-vid]')) {
      const o = this.origSeen.get(c.dataset.vid);
      if (!o) continue;
      this.paintOriginal(c, o);
      const n = c.querySelector('[data-face]')?.dataset.face;
      if (n && o.channelId && !this.faces.has(n)) want.set(o.channelId, (want.get(o.channelId) || new Set()).add(n));
    }
    const chans = [...want.keys()];
    for (let i = 0; i < chans.length; i += 50) {
      const r = await this.api('channels', { part: 'snippet', id: chans.slice(i, i + 50).join(','), maxResults: 50 }).catch(() => null);
      this.keepFaces((r?.items || []).flatMap((x) => [...(want.get(x.id) || [])].map((title) => ({ title, channelId: x.id, thumb: x.snippet?.thumbnails?.default?.url || '' }))));
    }
    this.paintFaces();
  },
  paintOriginal(c, o) {
    const tt = c.querySelector('.yt-title');
    if (o.title && tt && tt.textContent !== o.title) {
      tt.textContent = o.title;
      for (const n of [c, c.querySelector('.yt-card-hit')]) if (n?.title) n.title = o.title;
    }
    const ch = c.querySelector('.yt-ch-name');
    if (ch && o.channel && !ch.textContent) ch.textContent = o.channel;
    const st = c.querySelector('.yt-stats');
    if (st && o.views && (c.dataset.noviews || !st.textContent)) {
      st.textContent = [o.views, c.classList.contains('yt-short-card') ? '' : st.textContent].filter(Boolean).join(' · ');
      delete c.dataset.noviews;
    }
  },
  /** Load the next part of a list when its end comes into view. */
  infinite(box, token, fetchMore) {
    if (!token) return;
    const my = this.seq;
    const sentinel = el('div', { class: 'yt-sentinel' }, App.spinner());
    box.after(sentinel);
    let tok = token, busy = false;
    const io = new IntersectionObserver(async (es) => {
      if (!es.some((e) => e.isIntersecting) || busy) return;
      if (!this.mine(my) || !sentinel.isConnected) return io.disconnect();
      busy = true;
      try { tok = await fetchMore(tok); } catch { tok = ''; }
      busy = false;
      if (!tok || !this.mine(my)) { io.disconnect(); sentinel.remove(); }
    }, { root: this.body(), rootMargin: '600px' });
    io.observe(sentinel);
  },
  /** A picture no bigger than a card shows it: YouTube's biggest is about eight times the bytes. */
  cardPic(url) {
    const px = 380 * (window.devicePixelRatio || 1);
    return px > 660 ? url || '' : (url || '').replace(/^(https:\/\/i\.ytimg\.com\/vi\/[\w-]{11}\/)(maxresdefault|hq720|sddefault)\.jpg$/, `$1${px > 500 ? 'sddefault' : 'hqdefault'}.jpg`);
  },
  /** Its picture loads when the card comes near the screen. */
  lazyPic(node, url) {
    if (!url) return node;
    const show = (n) => { n.style.backgroundImage = `url("${n.dataset.pic}")`; delete n.dataset.pic; };
    node.dataset.pic = this.cardPic(url).replace(/"/g, '%22');
    if (typeof IntersectionObserver === 'undefined') { show(node); return node; }
    this.picIO ||= new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) { this.picIO.unobserve(e.target); if (e.target.dataset.pic) show(e.target); } }, { rootMargin: '500px', scrollMargin: '500px' });
    this.picIO.observe(node);
    return node;
  },
  card(v, i) {
    // Two lines as on YouTube: the channel, then views · when.
    const stats = [v.views, v.when || (v.published ? this.ago(v.published) : '')].filter(Boolean).join(' · ');
    const c = el('div', { class: 'yt-card', style: `--i:${Math.min(i, 12)}`, 'data-vid': v.videoId || '', ...(v.views || v.live ? {} : { 'data-noviews': '1' }) },
      el('button', { class: 'yt-card-hit', type: 'button', title: v.title, 'aria-label': v.title, onclick: () => this.play(v) },
        this.lazyPic(el('span', { class: 'yt-thumb', 'data-seen': v.videoId || undefined },
          v.duration ? el('span', { class: 'yt-dur num' }, v.duration) : v.live ? el('span', { class: 'badge badge-live' }, t('ytw.live')) : null,
          el('span', { class: 'poster-play' }, el('span', {}, icon('i-play'))),
          this.progressBar(v.videoId, v)), v.thumb)),
      el('div', { class: 'yt-card-meta' },
        v.channel ? el('button', { class: 'yt-face-btn', type: 'button', tabindex: '-1', 'aria-hidden': 'true', onclick: () => this.openChannelOf(v) }, this.face(v)) : null,
        el('div', { class: 'yt-meta-lines' },
          el('button', { class: 'yt-title', type: 'button', tabindex: '-1', onclick: () => this.play(v) }, v.title),
          v.channel ? el('button', { class: 'yt-meta yt-meta-link', type: 'button', onclick: () => this.openChannelOf(v) }, v.channel) : null,
          el('span', { class: 'yt-meta yt-stats' }, stats)),
        this.moreButton(v, () => c)));
    return c;
  },
  playlistCard(p, i) {
    const img = (p.thumb || '').replace(/"/g, '%22');
    const id = p.playlistId || p.id;
    return el('button', { class: 'yt-card yt-pl', type: 'button', title: p.title, style: `--i:${Math.min(i, 12)}`, onclick: () => this.openPlaylist({ id, title: p.title, videoId: p.videoId, mix: p.mix, mine: p.mine }) },
      el('span', { class: 'yt-thumb', style: img ? `background-image:url("${img}")` : '' },
        el('span', { class: 'yt-count' }, icon(p.mix ? 'i-radio' : 'i-list'), String(p.count || (p.mine ? t('yt.videos', { n: p.count }) : '')))),
      el('span', { class: 'yt-title' }, p.title),
      el('span', { class: 'yt-meta' }, p.channel || (p.mine ? t('ytw.private') : '')));
  },
  shortCard(s, i, list) {
    return el('button', { class: 'yt-short-card', type: 'button', 'data-vid': s.videoId || '', title: s.title, style: `--i:${Math.min(i, 12)}`, onclick: () => this.openShort(s, list) },
      this.lazyPic(el('span', { class: 'yt-short-th' }), s.thumb),
      el('span', { class: 'yt-title' }, s.title),
      el('span', { class: 'yt-meta yt-stats' }, s.views || ''));
  },
  /** A row as in YouTube's search: the picture on one side, the title, channel, views and a line of the
   *  description on the other. queue: the playlist it is part of. */
  resultRow(v, i, { queue, n } = {}) {
    const img = (v.thumb || '').replace(/"/g, '%22');
    const isList = v.kind === 'playlist', isShort = v.kind === 'short';
    const open = () => (isList ? this.openPlaylist({ id: v.playlistId, title: v.title, videoId: v.videoId, mix: v.mix }) : isShort ? this.openShort(v, [v]) : this.play(v, { queue }));
    return el('div', { class: 'yt-res' + (isShort ? ' short' : ''), style: `--i:${Math.min(i, 12)}` },
      n ? el('span', { class: 'yt-res-n muted num' }, String(n)) : null,
      el('button', { class: 'yt-res-th', type: 'button', 'data-seen': !isList && !isShort ? v.videoId : undefined, onclick: open, style: img ? `background-image:url("${img}")` : '', 'aria-label': v.title },
        isList ? el('span', { class: 'yt-count' }, icon(v.mix ? 'i-radio' : 'i-list'), v.count || '') : v.duration ? el('span', { class: 'yt-dur num' }, v.duration) : v.live ? el('span', { class: 'badge badge-live' }, t('ytw.live')) : isShort ? el('span', { class: 'yt-dur' }, t('ytw.short')) : null,
        !isList && !isShort ? this.progressBar(v.videoId, v) : null),
      el('div', { class: 'yt-res-txt' },
        el('button', { class: 'yt-res-t', type: 'button', onclick: open }, v.title),
        el('small', { class: 'muted' }, [v.views, v.when].filter(Boolean).join(' · ')),
        v.channel ? el('button', { class: 'yt-res-ch muted', type: 'button', onclick: () => v.channelId && this.openChannel(v.channelId, v.channel) }, v.channelThumb ? el('img', { class: 'ytw-avatar xs', src: v.channelThumb, alt: '', referrerpolicy: 'no-referrer', loading: 'lazy' }) : null, el('span', {}, v.channel)) : null),
      !isList && !isShort ? el('button', { class: 'yt-res-more', type: 'button', title: t('ytw.options'), 'aria-label': t('ytw.options'), 'aria-haspopup': 'menu', onclick: (e) => this.videoMenu(v, e.currentTarget) }, icon('i-more')) : null);
  },
  channelRow(c) {
    return el('div', { class: 'yt-res yt-res-channel' },
      el('button', { class: 'yt-res-th round', type: 'button', onclick: () => this.openChannel(c.channelId, c.title) }, c.thumb ? el('img', { src: c.thumb, alt: '', referrerpolicy: 'no-referrer', loading: 'lazy' }) : el('span', { class: 'yt-initial' }, (c.title || '?').slice(0, 1))),
      el('div', { class: 'yt-res-txt' },
        el('button', { class: 'yt-res-t', type: 'button', onclick: () => this.openChannel(c.channelId, c.title) }, c.title),
        el('small', { class: 'muted' }, [c.handle, c.subs].filter(Boolean).join(' · ')),
        c.about ? el('small', { class: 'muted yt-res-about' }, c.about) : null),
      el('button', { class: 'btn btn-glass btn-sm', type: 'button', onclick: () => this.openChannel(c.channelId, c.title) }, t('ytw.viewChannel')));
  },
  /** The account changed (sign-in, switch, sign-out): a page that shows the account's things is drawn again. */
  redraw() { if (this.page && ['home', 'subs', 'library', 'history', 'account'].includes(this.page.view)) this.show({ view: this.page.view }, { root: !this.pages.length, back: !!this.pages.length }); },
});
