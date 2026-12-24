/* The "Streaming" section: a Stremio-style library of its own, apart from IPTV and the platforms. Home,
 * Discover, search, a title's page with seasons and episodes, My library, Continue watching, the episode
 * calendar and addons (added by address, or from Stremio's directory without its stream addons). Titles and
 * posters come from Cinemeta and the added addons (addon-core.js), Arabic names and stories from TMDB.
 * Playing is only from streams the person's own addons give, in Sahra's player, so rooms sync as usual. */
Object.assign(I18N.en, {
  'lib.title': 'Streaming', 'lib.home': 'Home', 'lib.discover': 'Discover', 'lib.mine': 'My library', 'lib.calendar': 'Calendar', 'lib.addons': 'Addons',
  'lib.search': 'Search films and series', 'lib.continue': 'Continue watching', 'lib.top10': 'Top 10 films', 'lib.series': 'Popular series', 'lib.best': 'Top rated',
  'lib.orderNote': 'Home shows these in this order. Switch a list off to keep the addon for streams and drop its rows.', 'lib.moveUp': 'Move up', 'lib.moveDown': 'Move down', 'lib.listsOn': 'Lists: on', 'lib.listsOff': 'Lists: off',
  'lib.more': 'More', 'lib.loading': 'Loading…', 'lib.sort': 'Order sources by', 'lib.sort.quality': 'Best picture', 'lib.sort.seeders': 'Most seeders', 'lib.sort.addon': 'Addon order', 'lib.bestSource': 'Play the best source',
  'lib.movies': 'Films', 'lib.shows': 'Series', 'lib.movie': 'Film', 'lib.show': 'Series', 'lib.allGenres': 'All genres', 'lib.sources': 'See sources', 'lib.sourcesHead': 'Sources', 'lib.add': 'Add to library', 'lib.added': 'In your library',
  'lib.together': 'Watch together', 'lib.roomReady': 'The room is ready. Pick a source and it plays for everyone.', 'lib.trailer': 'Trailer', 'lib.cast': 'Cast', 'lib.genre': 'Genre', 'lib.season': 'Season {n}', 'lib.special': 'Specials', 'lib.episodes': 'Back to episodes',
  'lib.noAddons': 'No addon plays this yet. Add one that does, from the directory below or by its address.', 'lib.manage': 'Manage addons', 'lib.skipped': '{n} left out (torrents or outside links)', 'lib.addonFail': 'Did not answer', 'lib.copy': 'Copy link', 'lib.copied': 'Link copied',
  'lib.watched': 'Watched', 'lib.next': 'Next episode', 'lib.playFail': "That source didn't play. Pick another one.", 'lib.empty': 'Your library is empty. Open a film or a series and add it.',
  'lib.srcRefused': 'The source refused Sahra ({n}). Try another one.', 'lib.srcGone': 'That source is gone ({n}).', 'lib.srcTimeout': 'The source did not answer in time ({n}).', 'lib.srcBusy': 'The source is busy ({n}). Try again in a moment.', 'lib.srcUpstream': 'The source answered with an error ({n}).', 'lib.srcUnreachable': 'Sahra could not reach the source.', 'lib.srcFailed': 'That source did not answer ({n}).',
  'lib.torBuffering': 'Buffering', 'lib.torPeers': '{n} peers', 'lib.torNoPeers': 'No peers are sharing this yet.', 'lib.torDead': 'Nothing came back for this torrent.', 'lib.torNoEngine': 'The torrent engine is not available.',
  'lib.fmtNo': 'This one is {v}, which Sahra cannot play yet.',
  'lib.noResults': 'No results. Try the name in English or part of it.', 'lib.failed': "The lists didn't arrive. Check your connection.", 'lib.retry': 'Try again',
  'lib.calEmpty': 'Add series to your library and their new episodes show here.', 'lib.upcoming': 'Coming soon', 'lib.recent': 'Out lately',
  'lib.paste': 'Add an addon', 'lib.addBtn': 'Add', 'lib.badUrl': 'The address must start with https or stremio and end with manifest.json.', 'lib.badAddon': "That address isn't an addon, or it didn't answer.",
  'lib.rights': 'Add only sources you have the right to watch from.', 'lib.installed': 'Your addons', 'lib.remove': 'Remove', 'lib.configure': 'Configure', 'lib.directory': 'Addon directory',
  'lib.directoryNote': "Every addon in Stremio's directory: lists, info, subtitles, and the ones that play video.", 'lib.plays': 'Plays video', 'lib.install': 'Install', 'lib.isInstalled': 'Installed', 'lib.builtin': 'Built in', 'lib.findAddon': 'Search addons', 'lib.ara': 'Arabic', 'lib.eng': 'English',
});
Object.assign(I18N.ar, {
  'lib.title': 'Streaming', 'lib.home': 'الرئيسية', 'lib.discover': 'اكتشف', 'lib.mine': 'مكتبتي', 'lib.calendar': 'المواعيد', 'lib.addons': 'الإضافات',
  'lib.search': 'دوّر على فيلم أو مسلسل', 'lib.continue': 'كمّل فرجة', 'lib.top10': 'أعلى ١٠ أفلام', 'lib.series': 'مسلسلات رائجة', 'lib.best': 'أعلى تقييم',
  'lib.orderNote': 'الرئيسية بتعرض دول بالترتيب ده. اقفل قوائم إضافة تفضل شغالة للمصادر وتشيل صفوفها.', 'lib.moveUp': 'طلّع', 'lib.moveDown': 'نزّل', 'lib.listsOn': 'القوائم: شغالة', 'lib.listsOff': 'القوائم: مقفولة',
  'lib.more': 'المزيد', 'lib.loading': 'بيحمّل…', 'lib.sort': 'رتّب المصادر', 'lib.sort.quality': 'أحسن صورة', 'lib.sort.seeders': 'أكتر سيدرز', 'lib.sort.addon': 'ترتيب الإضافات', 'lib.bestSource': 'شغّل أحسن مصدر',
  'lib.movies': 'أفلام', 'lib.shows': 'مسلسلات', 'lib.movie': 'فيلم', 'lib.show': 'مسلسل', 'lib.allGenres': 'كل الأنواع', 'lib.sources': 'شوف المصادر', 'lib.sourcesHead': 'المصادر', 'lib.add': 'ضيف لمكتبتي', 'lib.added': 'في مكتبتك',
  'lib.together': 'اتفرجوا سوا', 'lib.roomReady': 'الأوضة جاهزة. اختار مصدر وهيشتغل عند الكل.', 'lib.trailer': 'الإعلان', 'lib.cast': 'الأبطال', 'lib.genre': 'النوع', 'lib.season': 'الموسم {n}', 'lib.special': 'حلقات خاصة', 'lib.episodes': 'رجوع للحلقات',
  'lib.noAddons': 'مفيش إضافة بتشغّل ده لسه. ضيف واحدة من الدليل تحت أو بلينكها.', 'lib.manage': 'إدارة الإضافات', 'lib.skipped': '{n} مش ظاهرين (تورنت أو لينكات خارجية)', 'lib.addonFail': 'مردّتش', 'lib.copy': 'انسخ اللينك', 'lib.copied': 'اللينك اتنسخ',
  'lib.watched': 'اتشافت', 'lib.next': 'الحلقة اللي بعدها', 'lib.playFail': 'المصدر ده ما اشتغلش. اختار غيره.', 'lib.empty': 'مكتبتك فاضية. افتح فيلم أو مسلسل وضيفه.',
  'lib.srcRefused': 'المصدر رفض سهرة ({n}). جرّب غيره.', 'lib.srcGone': 'المصدر ده مش موجود ({n}).', 'lib.srcTimeout': 'المصدر مردّش في الوقت ({n}).', 'lib.srcBusy': 'المصدر مشغول ({n}). جرّب بعد شوية.', 'lib.srcUpstream': 'المصدر رجّع خطأ ({n}).', 'lib.srcUnreachable': 'مش قادر أوصل للمصدر.', 'lib.srcFailed': 'المصدر مردّش ({n}).',
  'lib.torBuffering': 'بيجهّز', 'lib.torPeers': '{n} مصدر', 'lib.torNoPeers': 'مفيش حد بيشارك التورنت ده لسه.', 'lib.torDead': 'التورنت ده مردّش بحاجة.', 'lib.torNoEngine': 'محرك التورنت مش متاح.',
  'lib.fmtNo': 'ده {v} وسهرة مش بيشغّله لسه.',
  'lib.noResults': 'مفيش نتيجة. جرّب الاسم بالإنجليزي أو جزء منه.', 'lib.failed': 'القوايم مجتش. اتأكد من النت.', 'lib.retry': 'حاول تاني',
  'lib.calEmpty': 'ضيف مسلسلات لمكتبتك وحلقاتها الجديدة هتظهر هنا.', 'lib.upcoming': 'قريب', 'lib.recent': 'نزلت قريب',
  'lib.paste': 'ضيف إضافة', 'lib.addBtn': 'ضيف', 'lib.badUrl': 'اللينك لازم يبدأ بـ https أو stremio وينتهي بـ manifest.json.', 'lib.badAddon': 'اللينك ده مش إضافة، أو مردّش.',
  'lib.rights': 'ضيف بس مصادر ليك حق تشوف منها.', 'lib.installed': 'إضافاتك', 'lib.remove': 'امسح', 'lib.configure': 'إعدادات', 'lib.directory': 'دليل الإضافات',
  'lib.directoryNote': 'كل الإضافات اللي في دليل ستريميو: قوايم ومعلومات وترجمة والإضافات اللي بتشغّل فيديو.', 'lib.plays': 'بتشغّل فيديو', 'lib.install': 'ثبّت', 'lib.isInstalled': 'متثبتة', 'lib.builtin': 'أساسية', 'lib.findAddon': 'دوّر في الإضافات', 'lib.ara': 'عربي', 'lib.eng': 'إنجليزي',
});

const Library = {
  ID: 'lib', // the platform id in history and in My library (ReadySite)
  BASE: 'https://library.sahra/', // history rows are named by this; nothing is loaded from it
  view: 'home', item: null, stack: [], q: '', filter: { type: 'movie', cat: '', genre: '' },
  core: null, cache: new Map(), playing: null, run: 0, shown: '', layer: 0,

  // ---------- Data ----------
  ar() { return settings.get().lang === 'ar'; },
  GENRES_AR: { Action: 'أكشن', Adventure: 'مغامرة', Animation: 'رسوم متحركة', Biography: 'سيرة ذاتية', Comedy: 'كوميدي', Crime: 'جريمة', Documentary: 'وثائقي', Drama: 'دراما', Family: 'عائلي', Fantasy: 'فانتازيا', History: 'تاريخي', Horror: 'رعب', Mystery: 'غموض', Romance: 'رومانسي', 'Sci-Fi': 'خيال علمي', Sport: 'رياضي', Thriller: 'إثارة', War: 'حرب', Western: 'ويسترن', Music: 'موسيقى', Musical: 'استعراضي', 'Reality-TV': 'واقعي', 'Talk-Show': 'حواري', 'Game-Show': 'مسابقات' },
  genre(g) { return (this.ar() && this.GENRES_AR[g]) || g; },
  saved() { return this.store().addons(); },
  keep(list) { this.store().set(list); this.cache.clear(); },
  /** The addon whose lists are on, in the order the person put them: the order decides what Home shows first. */
  browsing() { return this.saved().filter((a) => !a.off); },
  /** Moves an addon up or down in the order (and with it, the order of Home's rows). */
  moveAddon(url, dir) {
    const list = this.saved();
    const i = list.findIndex((a) => a.url === url);
    const j = i + (dir < 0 ? -1 : 1);
    if (i < 0 || j < 0 || j >= list.length) return false;
    [list[i], list[j]] = [list[j], list[i]];
    this.keep(list);
    return true;
  },
  /** Keeps an addon installed but takes its lists off Home and Discover, or puts them back. */
  toggleAddon(url) {
    const list = this.saved();
    const a = list.find((x) => x.url === url);
    if (!a) return false;
    a.off = !a.off;
    this.keep(list);
    return !!a.off;
  },
  store() { return (this._store ||= AddonStore.createStore(undefined, () => this.sync()?.schedule())); },
  /** The same addons on every device of the account (table user_docs, kind 'addons'). */
  sync() {
    if (this._sync) return this._sync;
    if (typeof Account === 'undefined' || typeof AddonStore === 'undefined') return null;
    return (this._sync = AddonStore.createSync({ store: this.store(), remote: Account.docRemote('user_docs', 'addons'), userId: () => Account.user?.id || null }));
  },
  /** Addons follow the account: pulled when signing in, sent on a change, dropped on signing out. */
  bindAccount() {
    if (this._accountBound || typeof Account === 'undefined' || typeof AddonStore === 'undefined') return;
    this._accountBound = true;
    const pull = () => this.sync()?.poll().then((changed) => {
      this.cache.clear();
      if (changed && App.screen === 'library') this.render();
    }).catch(() => {});
    let who = Account.user?.id || null;
    Account.on(() => {
      const id = Account.user?.id || null;
      if (id === who) return;
      who = id;
      if (id) pull();
    });
    const before = Account.beforeSignOut, after = Account.onSignedOut;
    Account.beforeSignOut = async () => { await Promise.all([before?.(), this.sync()?.flush()]); };
    Account.onSignedOut = (id) => { after?.(id); this.sync()?.signedOut(id); this.cache.clear(); };
    if (typeof SyncCore !== 'undefined') SyncCore.every('addons', () => { if (Account.user?.id) pull(); });
    if (Account.user?.id) pull();
  },
  async addons() {
    this.core ||= AddonCore.parseManifest(await AddonCore.getJson(fetch.bind(window), AddonCore.CINEMETA, 25000), AddonCore.CINEMETA);
    return [this.core, ...this.saved()];
  },
  json(url) {
    if (!this.cache.has(url)) {
      const p = AddonCore.getJson(fetch.bind(window), url, 25000);
      p.catch(() => this.cache.delete(url));
      this.cache.set(url, p);
    }
    return this.cache.get(url);
  },
  catalog(addon, type, id, extra) { return this.json(AddonCore.resourceUrl(addon, 'catalog', type, id, extra)).then(AddonCore.parseCatalog); },
  cine(type, id, extra) { return this.addons().then(([core]) => this.catalog(core, type, id, extra)); },
  /** A title's page from the first addon that knows it, with TMDB's Arabic name and story when Arabic. */
  async meta(m) {
    const able = (await this.addons()).filter((a) => AddonCore.serves(a, 'meta', m.type, m.id));
    let full = null;
    for (const a of able) {
      full = await this.json(AddonCore.resourceUrl(a, 'meta', m.type, m.id)).then(AddonCore.parseMeta).catch(() => null);
      if (full) break;
    }
    if (!full) throw new Error('no info');
    const ar = await this.arabic(full);
    return ar ? { ...full, name: ar.name || full.name, description: ar.description || full.description } : full;
  },
  async arabic(m) {
    if (!this.ar() || typeof Ratings === 'undefined' || !Ratings.tmdbReady() || !/^tt\d+$/.test(m.id)) return null;
    const key = 'ar:' + m.id;
    if (!this.cache.has(key)) {
      this.cache.set(key, Ratings.tmdbJson(`find/${m.id}`, 'external_source=imdb_id&language=ar').then((j) => {
        const r = j?.movie_results?.[0] || j?.tv_results?.[0];
        return r ? { name: r.title || r.name, description: r.overview } : null;
      }).catch(() => { this.cache.delete(key); return null; }));
    }
    // The room server may be asleep: the English page shows rather than waiting on it.
    return Promise.race([this.cache.get(key), new Promise((ok) => setTimeout(ok, 5000, null))]);
  },
  async search(q, skip) {
    const found = await AddonCore.search(fetch.bind(window), await this.addons(), q, skip);
    // Cinemeta knows no Arabic names: TMDB finds them, and its ids are turned into IMDb ids.
    if (/[\u0600-\u06ff]/.test(q) && typeof Ratings !== 'undefined' && Ratings.tmdbReady()) {
      const j = await Ratings.tmdbJson('search/multi', `query=${encodeURIComponent(q)}&language=ar`).catch(() => null);
      const hits = (j?.results || []).filter((r) => r.media_type === 'movie' || r.media_type === 'tv').slice(0, 12);
      const arabic = await Promise.all(hits.map(async (r) => {
        const x = await Ratings.tmdbJson(`${r.media_type}/${r.id}/external_ids`).catch(() => null);
        return /^tt\d+$/.test(x?.imdb_id || '')
          ? { id: x.imdb_id, type: r.media_type === 'tv' ? 'series' : 'movie', name: r.title || r.name, poster: r.poster_path ? `https://image.tmdb.org/t/p/w342${r.poster_path}` : '', year: String(r.release_date || r.first_air_date || '').slice(0, 4), rating: '' }
          : null;
      }));
      const have = new Set(found.map((m) => m.id));
      return [...arabic.filter((m) => m && !have.has(m.id)), ...found];
    }
    return found;
  },

  // ---------- My library and Continue watching ----------
  pageUrl(m, videoId) { return `${this.BASE}${m.type}/${encodeURIComponent(m.id)}${videoId && videoId !== m.id ? '/' + encodeURIComponent(videoId) : ''}`; },
  listItem(m) { return { kind: m.type, id: m.id, url: this.pageUrl(m), title: m.name, poster: m.poster, backdrop: this.art('background', m.id), year: m.year }; },
  inList(m) { return ReadySite.has(this.ID, this.listItem(m)); },
  mylist() { return ReadySite.mylist(this.ID).map((x) => ({ id: x.id, type: x.kind, name: x.title, poster: x.poster, year: x.year })); },
  /** A history row's address -> { type, id, videoId }, or null. */
  parseUrl(url) {
    const m = String(url || '').startsWith(this.BASE) && String(url).slice(this.BASE.length).split('/');
    return m && m.length >= 2 ? { type: m[0], id: decodeURIComponent(m[1]), videoId: decodeURIComponent(m[2] || m[1]) } : null;
  },
  continueRows() { return ReadySite.continueRows(this.ID, (h) => !!this.parseUrl(h.source?.url), 20); },
  openFromHistory(h) {
    const p = this.parseUrl(h.source?.url);
    if (!p) return;
    if (App.screen !== 'library') App.go('library');
    this.open({ id: p.id, type: p.type, name: h.title, poster: h.source.image || '' }, { videoId: p.videoId, at: h.position });
  },
  /** How far each episode of a series got (from the series' one history row). */
  marks(m) {
    const row = (typeof Account !== 'undefined' && Account.history || []).find((h) => h.source?.platform === this.ID && this.parseUrl(h.source.url)?.id === m.id);
    return new Map((row?.source?.eps || []).map(([id, pos, dur]) => [id, { pos, watched: dur > 0 && pos / dur > 0.9 }]));
  },

  // ---------- Screen and pages ----------
  enter() { this.bind(); this.render(); },
  bind() {
    if (this.bound) return;
    this.bound = true;
    for (const b of $$('#libTabs button')) b.addEventListener('click', () => this.go(b.dataset.lib));
    let typing;
    $('#libSearch').addEventListener('input', (e) => {
      clearTimeout(typing);
      typing = setTimeout(() => {
        this.q = e.target.value.trim();
        if (this.q) { if (this.view !== 'search') this.push('search'); else this.render(); } else if (this.view === 'search') this.back();
      }, 400);
    });
    $('#libBack').addEventListener('click', () => { if (!this.back()) App.back(); });
    ReadySite.onRemoteChange(this.ID, () => { if (App.screen === 'library' && this.view === 'mine') this.render(); });
    document.addEventListener('readysite-history', () => { if (App.screen === 'library') this.render(); });
  },
  go(view) { this.stack = []; this.view = view; this.q = ''; $('#libSearch').value = ''; this.render(); },
  push(view, item) {
    this.stack.push({ view: this.view, item: this.item });
    this.view = view; this.item = item || null;
    this.render();
  },
  back() {
    const p = this.stack.pop();
    if (p) { this.view = p.view; this.item = p.item; } else if (this.view !== 'home') this.view = 'home'; else return false;
    if (this.view !== 'search') $('#libSearch').value = '';
    this.render();
    return true;
  },
  open(m, resume) {
    if (this.view === 'title') { this.item = { ...m, resume }; return this.render(); }
    this.push('title', { ...m, resume });
  },
  async render() {
    const run = ++this.run;
    const body = $('#libBody');
    for (const b of $$('#libTabs button')) b.classList.toggle('active', b.dataset.lib === this.view);
    $('#s-library').classList.toggle('lib-dim', !['home', 'title', 'discover'].includes(this.view));
    clearTimeout(this.previewTimer);
    if (!body.firstChild) body.append(el('div', { class: 'lib-page' }, el('div', { class: 'skel lib-skel' })));
    body.setAttribute('aria-busy', 'true');
    try {
      const [node, after] = await this.views[this.view].call(this);
      if (run !== this.run) return;
      body.replaceChildren(node);
      after?.();
      $$('.lib-strip', body).forEach((r) => RowArrows.wire(r));
    } catch (e) {
      console.warn('library:', e.message || e);
      if (run === this.run) body.replaceChildren(el('div', { class: 'lib-page' }, el('p', {}, t('lib.failed')), el('button', { class: 'btn', type: 'button', onclick: () => { this.cache.clear(); this.render(); } }, t('lib.retry'))));
    } finally { if (run === this.run) body.removeAttribute('aria-busy'); }
  },

  // ---------- Pieces ----------
  art(kind, id, size = 'medium') { return /^tt\d+$/.test(id) ? `https://images.metahub.space/${kind}/${size}/${id}/img` : ''; },
  img(src, cls) {
    const i = el('img', { src: src || undefined, alt: '', decoding: 'async', class: cls });
    if (!src) i.style.visibility = 'hidden';
    i.addEventListener('error', () => { i.style.visibility = 'hidden'; });
    return i;
  },
  /** The picture behind the page crossfades to the title looked at. */
  backdrop(src) {
    if (!src || src === this.shown) return;
    this.shown = src;
    const imgs = $('#libBg').children, next = imgs[this.layer ^= 1];
    next.onload = () => { if (this.shown !== src) return; next.classList.add('on'); imgs[this.layer ^ 1].classList.remove('on'); };
    next.src = src;
  },
  titleArt(m) {
    const box = el('div', { class: 'lib-logo-box' });
    const name = () => box.replaceChildren(el('h2', { class: 'lib-name' }, m.name));
    const src = this.art('logo', m.id);
    // Title art is the English lettering: Arabic shows the name it got from TMDB.
    if (!src || (this.ar() && /[\u0600-\u06ff]/.test(m.name))) name();
    else { const l = el('img', { src, alt: m.name, class: 'lib-logo' }); l.addEventListener('error', name); box.append(l); }
    return box;
  },
  facts(m) {
    return el('div', { class: 'lib-facts' }, m.rating ? el('span', { class: 'lib-rate' }, 'IMDb ' + m.rating) : null,
      el('span', {}, m.year), m.runtime ? el('span', {}, this.ar() ? m.runtime.replace(/\s*min$/, ' دقيقة') : m.runtime) : null,
      m.genres?.length ? el('span', {}, m.genres.slice(0, 3).map((g) => this.genre(g)).join(' · ')) : null, el('span', {}, t(m.type === 'series' ? 'lib.show' : 'lib.movie')));
  },
  listButton(m) {
    const b = el('button', { class: 'btn lib-glass', type: 'button', onclick: () => { ReadySite.toggle(this.ID, this.listItem(m)); paint(); } });
    const paint = () => b.replaceChildren(this.inList(m) ? '✓ ' + t('lib.added') : '+ ' + t('lib.add'));
    paint();
    return b;
  },
  poster(m, { wide, rank, done, onRemove } = {}) {
    const b = el('button', { class: 'lib-poster' + (wide ? ' wide' : '') + (rank ? ' ranked' : ''), type: 'button', 'aria-label': m.name,
      onclick: () => this.open(m, m.resume), onfocus: () => this.preview(m), onmouseenter: () => this.preview(m) },
      rank ? el('b', { 'aria-hidden': 'true' }, String(rank)) : null,
      this.img(wide ? this.art('background', m.id, 'small') || m.poster : m.poster),
      done != null ? el('span', { class: 'lib-bar' }, el('i', { style: `width:${done}%` })) : null,
      rank ? null : el('span', { class: 'lib-cap' }, m.name));
    if (!onRemove) return b;
    return el('span', { class: 'lib-removable' }, b, el('button', { class: 'lib-x', type: 'button', 'aria-label': t('lib.remove') + ' ' + m.name, onclick: onRemove }, icon('i-x')));
  },
  /** A row of posters, ROW at a time. onMore(skip) -> the next page from the catalog. "More" first shows what
   *  the page already holds, then asks for the page after it, so nothing repeats and nothing stops at 24. */
  row(name, items, opts, onMore) {
    if (!items.length) return null;
    if (typeof opts !== 'function') opts = () => ({});
    const all = [...items];
    let shown = Math.min(all.length, LibraryBrowse.ROW);
    let asked = all.length;
    const strip = el('div', { class: 'lib-strip' }, all.slice(0, shown).map((m) => this.poster(m, opts(m, all.indexOf(m)))));
    const section = el('section', { class: 'lib-row' }, el('h3', {}, name), strip);
    if (!onMore) return section;
    let busy = false, end = false, pageSize = 0;
    const btn = el('button', { class: 'btn btn-sm lib-more', type: 'button' }, t('lib.more'));
    const settle = () => { if (shown < all.length || !end) btn.textContent = t('lib.more'); else btn.remove(); };
    btn.addEventListener('click', async () => {
      if (busy) return;
      busy = true;
      btn.textContent = t('lib.loading');
      if (shown >= all.length && !end) {
        const next = (await onMore(asked).catch(() => [])) || [];
        pageSize ||= next.length;
        end = !LibraryBrowse.hasMore(next, pageSize);
        asked += next.length;
        all.push(...next);
      }
      const from = shown;
      shown = Math.min(all.length, shown + LibraryBrowse.ROW);
      strip.append(...all.slice(from, shown).map((m) => this.poster(m, opts(m, all.indexOf(m)))));
      busy = false;
      settle();
    });
    settle();
    section.append(btn);
    return section;
  },
  /** Home and Discover: what is under the mouse or the remote fills the top (or the side panel). */
  preview(m) {
    const box = this.stage;
    if (!box?.isConnected) return;
    clearTimeout(this.previewTimer);
    // The card's own name at once; story and facts follow when they arrive (a weak network takes a while).
    const paint = (full) => {
      this.backdrop(this.art('background', m.id));
      box.replaceChildren(this.titleArt(full), this.facts(full), el('p', { class: 'lib-plot' }, full.description || ''),
        el('div', { class: 'lib-btns' }, el('button', { class: 'btn lib-white', type: 'button', onclick: () => this.open(m, m.resume) }, icon('i-play'), t('lib.sources')), this.listButton(full)));
    };
    this.wanted = m.id;
    this.previewTimer = setTimeout(async () => {
      if (box !== this.stage || !box.isConnected) return;
      paint(m);
      const full = await this.meta(m).catch(() => null);
      if (full && this.wanted === m.id && box === this.stage && box.isConnected && !box.contains(document.activeElement)) paint(full);
    }, 180);
  },
  continueCards() {
    return this.continueRows().map((h) => {
      const p = this.parseUrl(h.source.url);
      return { id: p.id, type: p.type, name: h.title, poster: h.source.image || '', resume: { videoId: p.videoId, at: h.position }, h, done: h.duration ? Math.min(100, (h.position / h.duration) * 100) : 0 };
    });
  },
  continueRow() {
    return this.row(t('lib.continue'), this.continueCards(), (m) => ({ wide: true, done: m.done, onRemove: () => ReadySite.removeContinue(m.h).then(() => this.render()) }));
  },

  // ---------- Views ----------
  views: {
    async home() {
      // Only the addons whose lists are on, in the order the person put them: that order is Home's order.
      const extras = this.browsing().flatMap((a) => a.catalogs.filter((c) => c.browse).slice(0, 4).map((c) => ({ a, c }))).slice(0, 10);
      const [movies, series, best, ...more] = await Promise.all([this.cine('movie', 'top'), this.cine('series', 'top'), this.cine('movie', 'imdbRating'),
        ...extras.map(({ a, c }) => this.catalog(a, c.type, c.id, c.needsGenre && c.genres.length ? { genre: c.genres[0] } : null))].map((p) => p.catch(() => [])));
      if (!movies.length && !series.length && !best.length) throw new Error('no lists');
      const stage = this.stage = el('div', { class: 'lib-stage' });
      const view = el('div', { class: 'lib-home' }, stage, el('div', { class: 'lib-rows' },
        this.continueRow(),
        this.row(t('lib.top10'), movies.slice(0, 10), (_, i) => ({ rank: i + 1 })),
        this.row(t('lib.series'), series, null, (skip) => this.cine('series', 'top', { skip })),
        this.row(t('lib.best'), best, null, (skip) => this.cine('movie', 'imdbRating', { skip })),
        more.map((l, i) => this.row(`${extras[i].c.name} · ${extras[i].a.name}`, l, null,
          (skip) => this.catalog(extras[i].a, extras[i].c.type, extras[i].c.id,
            { ...(extras[i].c.needsGenre && extras[i].c.genres.length ? { genre: extras[i].c.genres[0] } : {}), skip })))));
      const first = this.continueCards()[0] || movies[0] || series[0] || best[0];
      return [view, () => first && this.preview(first)];
    },
    async discover() {
      const all = (await this.addons()).filter((a) => !a.off).flatMap((a) => a.catalogs.filter((c) => c.browse).map((c) => ({ a, c, key: `${a.url}|${c.type}|${c.id}` })));
      const f = this.filter;
      const types = [...new Set(all.map((x) => x.c.type))];
      if (!types.includes(f.type)) f.type = types[0];
      const cats = all.filter((x) => x.c.type === f.type);
      const cur = cats.find((x) => x.key === f.cat) || cats[0];
      // A catalog whose genre is required (Cinemeta's "New") cannot answer without one, so it opens on its first genre.
      if (!cur.c.genres.includes(f.genre)) f.genre = cur.c.needsGenre && cur.c.genres.length ? cur.c.genres[0] : '';
      const items = await this.catalog(cur.a, cur.c.type, cur.c.id, LibraryBrowse.extra({ genre: f.genre }));
      const pick = (key, value, options) => el('select', { class: 'input input-sm', 'aria-label': key, onchange: (e) => { f[key] = e.target.value; this.render(); } },
        options.map(([v, n]) => el('option', { value: v, selected: v === value }, n)));
      const typeName = (v) => ({ movie: t('lib.movies'), series: t('lib.shows') }[v] || v);
      const stage = this.stage = el('aside', { class: 'lib-panel lib-preview' });
      const grid = el('div', { class: 'lib-grid' }, items.map((m) => this.poster(m)));
      const more = el('button', { class: 'btn lib-more', type: 'button' }, t('lib.more'));
      const pageSize = items.length; // what this catalog gives at a time, whatever it is
      let skip = items.length, busy = false;
      more.addEventListener('click', async () => {
        if (busy) return;
        busy = true;
        more.textContent = t('lib.loading');
        const next = await this.catalog(cur.a, cur.c.type, cur.c.id, LibraryBrowse.extra({ genre: f.genre, skip })).catch(() => []);
        busy = false;
        skip += next.length;
        grid.append(...next.map((m) => this.poster(m)));
        if (LibraryBrowse.hasMore(next, pageSize)) more.textContent = t('lib.more');
        else more.remove();
      });
      if (!LibraryBrowse.hasMore(items, pageSize)) more.remove();
      const view = el('div', { class: 'lib-discover' },
        el('div', { class: 'lib-scroll' }, el('div', { class: 'lib-filters' },
          pick('type', f.type, types.map((v) => [v, typeName(v)])),
          pick('cat', cur.key, cats.map((x) => [x.key, `${x.c.name} · ${x.a.name}`])),
          cur.c.genres.length ? pick('genre', f.genre, [['', t('lib.allGenres')], ...cur.c.genres.map((g) => [g, this.genre(g)])]) : null),
          grid, more),
        stage);
      return [view, () => items[0] && this.preview(items[0])];
    },
    async search() {
      this.stage = null;
      const found = await this.search(this.q);
      const box = el('div', { class: 'lib-page wide' });
      if (!found.length) return [el('div', { class: 'lib-page wide' }, el('p', {}, t('lib.noResults')))];
      const grids = {};
      const draw = (list) => {
        for (const [type, name] of [['movie', t('lib.movies')], ['series', t('lib.shows')]]) {
          const l = list.filter((m) => m.type === type);
          if (!l.length) continue;
          if (!grids[type]) box.append(el('h3', {}, name), (grids[type] = el('div', { class: 'lib-grid' })));
          grids[type].append(...l.map((m) => this.poster(m)));
        }
      };
      draw(found);
      // Search pages too: the next page starts where this one ended.
      const pageSize = found.length;
      let skip = found.length, busy = false;
      const more = el('button', { class: 'btn lib-more', type: 'button' }, t('lib.more'));
      more.addEventListener('click', async () => {
        if (busy) return;
        busy = true;
        more.textContent = t('lib.loading');
        const next = (await this.search(this.q, skip).catch(() => [])) || [];
        busy = false;
        if (!next.length) return more.remove();
        skip += next.length;
        draw(next);
        if (LibraryBrowse.hasMore(next, pageSize)) more.textContent = t('lib.more');
        else more.remove();
      });
      if (LibraryBrowse.hasMore(found, pageSize)) box.append(more);
      return [box];
    },
    async mine() {
      this.stage = null;
      const list = this.mylist();
      return [el('div', { class: 'lib-page wide' }, this.continueRow(),
        list.length ? [el('h3', {}, t('lib.mine')), el('div', { class: 'lib-grid' }, list.map((m) => this.poster(m, { onRemove: () => { ReadySite.toggle(this.ID, this.listItem(m)); this.render(); } })))] : el('p', {}, t('lib.empty')))];
    },
    async calendar() {
      this.stage = null;
      const shows = this.mylist().filter((m) => m.type === 'series').slice(0, 30);
      const metas = await Promise.all(shows.map((m) => this.meta(m).catch(() => null)));
      const now = Date.now(), DAY = 86400000;
      const eps = metas.filter(Boolean).flatMap((s) => s.episodes.map((e) => ({ s, e, at: Date.parse(e.released) })))
        .filter((x) => x.at > now - 30 * DAY && x.at < now + 60 * DAY);
      const day = new Intl.DateTimeFormat(this.ar() ? 'ar-EG' : 'en', { weekday: 'long', day: 'numeric', month: 'long' });
      const group = (name, l) => (l.length ? [el('h3', {}, name), el('div', { class: 'lib-cal' }, l.map(({ s, e, at }) => el('button', { class: 'lib-ep', type: 'button', onclick: () => this.open(s, { videoId: e.id }) },
        this.img(e.thumb || s.poster), el('span', {}, el('b', {}, s.name), el('small', {}, `S${e.season} E${e.episode} · ${e.title}`), el('small', {}, day.format(at))))))] : null);
      const soon = eps.filter((x) => x.at > now).sort((a, b) => a.at - b.at), out = eps.filter((x) => x.at <= now).sort((a, b) => b.at - a.at);
      return [el('div', { class: 'lib-page' }, eps.length ? [...(group(t('lib.upcoming'), soon) || []), ...(group(t('lib.recent'), out) || [])] : el('p', {}, t('lib.calEmpty')))];
    },
    async title() {
      this.stage = null;
      const want = this.item, m = await this.meta(want);
      this.backdrop(this.art('background', m.id));
      const panel = el('aside', { class: 'lib-panel' });
      const resume = want.resume;
      const eps = m.episodes;
      const episodes = (season) => {
        const marks = this.marks(m);
        const seasons = [...new Set(eps.map((e) => e.season))].sort((a, b) => (a || 999) - (b || 999));
        const select = el('select', { class: 'input input-sm', 'aria-label': t('lib.season', { n: '' }), onchange: (e) => episodes(Number(e.target.value)) },
          seasons.map((n) => el('option', { value: n, selected: n === season }, n ? t('lib.season', { n }) : t('lib.special'))));
        panel.replaceChildren(select, ...eps.filter((e) => e.season === season).map((e) => {
          const mk = marks.get(e.id);
          return el('button', { class: 'lib-ep', type: 'button', onclick: () => sources(e) }, this.img(e.thumb),
            el('span', {}, el('b', {}, `${e.episode}. ${e.title}`), mk?.watched ? el('small', { class: 'lib-seen' }, '✓ ' + t('lib.watched')) : el('small', {}, e.released.slice(0, 10)),
              e.overview ? el('small', { class: 'lib-ep-story' }, e.overview) : null));
        }));
      };
      const sources = async (episode) => {
        const videoId = episode ? episode.id : m.id;
        const at = resume?.videoId === videoId ? resume.at : this.marks(m).get(videoId)?.watched ? 0 : this.marks(m).get(videoId)?.pos || 0;
        const head = episode
          ? el('div', { class: 'lib-ep-head' },
            el('button', { class: 'btn btn-sm', type: 'button', onclick: () => episodes(episode.season) }, `${t('lib.episodes')} · S${episode.season} E${episode.episode}`),
            episode.overview ? el('p', { class: 'lib-ep-story' }, episode.overview) : null)
          : el('h3', {}, t('lib.sourcesHead'));
        panel.replaceChildren(head, el('div', { class: 'skel lib-skel' }));
        const answers = await AddonCore.streams(fetch.bind(window), await this.addons(), m.type, videoId);
        if (!panel.isConnected) return;
        const manage = el('button', { class: 'btn btn-block', type: 'button', onclick: () => this.go('addons') }, t('lib.manage'));
        // Every source in one list, in the order the person chose, with the best one offered first.
        const flat = answers.flatMap((a) => a.streams.map((s) => ({ ...s, addon: a.addon })));
        const mode = LibraryBrowse.read();
        const ordered = LibraryBrowse.sortStreams(flat, mode);
        const top = LibraryBrowse.best(flat);
        const sort = flat.length ? el('div', { class: 'lib-sort' },
          el('select', { class: 'input input-sm', 'aria-label': t('lib.sort'), onchange: (e) => { LibraryBrowse.write(e.target.value); sources(episode); } },
            LibraryBrowse.MODES.map((v) => el('option', { value: v, selected: v === mode }, t(`lib.sort.${v}`)))),
          top ? el('button', { class: 'btn btn-sm', type: 'button', onclick: () => this.play(m, episode, top, at, top.addon) }, t('lib.bestSource')) : null) : null;
        const line = (s) => [s.detail || (s.kind === 'youtube' ? 'YouTube' : s.hls ? 'HLS' : ''), mode === 'addon' ? '' : s.addon].filter(Boolean).join(' · ');
        panel.replaceChildren(head, ...(flat.length ? [] : [el('p', {}, t('lib.noAddons'))]), sort, ...ordered.map((s) => el('span', { class: 'lib-stream' },
          el('button', { type: 'button', class: 'lib-stream-play', onclick: () => this.play(m, episode, s, at, s.addon) },
            el('span', {}, el('b', {}, s.label || s.addon), el('small', {}, line(s))), icon('i-play')),
          el('button', { type: 'button', class: 'lib-copy', 'aria-label': t('lib.copy'), title: t('lib.copy'), onclick: () => navigator.clipboard.writeText(s.url || `https://youtu.be/${s.ytId}`).then(() => toast(t('lib.copied'))) }, icon('i-copy')))),
        ...answers.filter((a) => a.error || a.skipped).flatMap((a) => [
          a.error ? el('small', {}, t('lib.addonFail')) : null,
          a.skipped ? el('small', {}, t('lib.skipped', { n: a.skipped })) : null,
        ].filter(Boolean)), manage);
      };
      if (m.type === 'series' && eps.length) {
        const current = eps.find((e) => e.id === resume?.videoId);
        if (current) sources(current); else episodes(eps.find((e) => e.season)?.season ?? eps[0].season);
      } else setTimeout(() => sources(null));
      const tags = (name, l) => (l.length ? el('div', { class: 'lib-tags' }, el('small', {}, name), l.map((x) => el('span', {}, x))) : null);
      const view = el('div', { class: 'lib-detail' }, el('div', { class: 'lib-about' },
        this.titleArt(m), this.facts(m), el('p', { class: 'lib-story' }, m.description), tags(t('lib.genre'), m.genres.map((g) => this.genre(g))), tags(t('lib.cast'), m.cast.slice(0, 5)),
        el('div', { class: 'lib-btns' },
          el('button', { class: 'btn btn-primary btn-lg', type: 'button', onclick: async () => { if (await App.ensureRoom()) toast(t('lib.roomReady'), 6000); } }, icon('i-users'), t('lib.together')),
          m.trailer ? el('button', { class: 'btn lib-glass', type: 'button', onclick: () => YouTube.play({ videoId: m.trailer, title: m.name, thumb: m.poster }) }, t('lib.trailer')) : null,
          this.listButton(m))), panel);
      return [view];
    },
    async addons() {
      this.stage = null;
      const all = await this.addons();
      const card = (a, ...buttons) => el('div', { class: 'lib-addon' }, a.logo ? this.img(a.logo) : el('span', { class: 'lib-initial' }, a.name.slice(0, 1)),
        el('div', {}, el('b', {}, a.name), el('small', {}, a.description),
          AddonCore.givesStreams(a) ? el('small', { class: 'lib-tag' }, t('lib.plays')) : null), el('div', { class: 'lib-btns' }, buttons));
      const configure = (a) => (a.configurable ? el('button', { class: 'btn btn-sm', type: 'button', onclick: () => window.sahra.openExternal(AddonCore.configureUrl(a)) }, t('lib.configure')) : null);
      const error = el('p', { class: 'err', role: 'alert' });
      const input = el('input', { class: 'input', placeholder: 'https://…/manifest.json', dir: 'ltr', 'aria-label': t('lib.paste') });
      const form = el('form', { class: 'lib-form', onsubmit: async (e) => {
        e.preventDefault();
        const url = AddonCore.manifestUrl(input.value);
        if (!url) { error.textContent = t('lib.badUrl'); return; }
        const addon = await AddonCore.getJson(fetch.bind(window), url).then((j) => AddonCore.parseManifest(j, url)).catch(() => null);
        if (!addon) { error.textContent = t('lib.badAddon'); return; }
        this.keep([...this.saved().filter((x) => x.id !== addon.id), addon]);
        this.render();
      } }, input, el('button', { class: 'btn btn-primary', type: 'submit' }, t('lib.addBtn')));
      const dir = el('div', { class: 'lib-dir' }, el('div', { class: 'skel lib-skel' }));
      const find = el('input', { class: 'input', type: 'search', placeholder: t('lib.findAddon'), 'aria-label': t('lib.findAddon') });
      this.json('https://api.strem.io/addonscollection.json').then((j) => {
        const list = AddonCore.parseDirectory(j);
        const paint = () => {
          const q = find.value.trim().toLowerCase();
          const have = new Set([this.core, ...this.saved()].map((a) => a.id));
          dir.replaceChildren(...list.filter((a) => !q || `${a.name} ${a.description}`.toLowerCase().includes(q)).map((a) => card(a, configure(a),
            have.has(a.id) ? el('small', {}, t('lib.isInstalled'))
              : el('button', { class: 'btn btn-sm', type: 'button', onclick: () => { this.keep([...this.saved(), a]); this.render(); } }, t('lib.install')))));
        };
        find.addEventListener('input', paint);
        paint();
      }).catch(() => dir.replaceChildren(el('p', {}, t('lib.failed'))));
      return [el('div', { class: 'lib-page' }, el('h3', {}, t('lib.paste')), form, error, el('p', { class: 'muted' }, t('lib.rights')),
        el('h3', {}, t('lib.installed')), el('p', { class: 'muted' }, t('lib.orderNote')),
        all.map((a, i) => card(a, configure(a),
          // The order here is the order of Home's rows: the ones at the top get the space.
          i > 1 ? el('button', { class: 'btn btn-sm', type: 'button', 'aria-label': t('lib.moveUp') + ' ' + a.name, title: t('lib.moveUp'), onclick: () => { this.moveAddon(a.url, -1); this.render(); } }, '\u25b2') : null,
          i > 0 && i < all.length - 1 ? el('button', { class: 'btn btn-sm', type: 'button', 'aria-label': t('lib.moveDown') + ' ' + a.name, title: t('lib.moveDown'), onclick: () => { this.moveAddon(a.url, 1); this.render(); } }, '\u25bc') : null,
          a.catalogs.some((c) => c.browse) ? el('button', { class: 'btn btn-sm', type: 'button', 'aria-pressed': String(!!a.off), onclick: () => { this.toggleAddon(a.url); this.render(); } }, a.off ? t('lib.listsOff') : t('lib.listsOn')) : null,
          i === 0 ? el('small', {}, t('lib.builtin')) : el('button', { class: 'btn btn-sm', type: 'button', onclick: () => { this.keep(this.saved().filter((x) => x.url !== a.url)); this.render(); } }, t('lib.remove')))),
        el('h3', {}, t('lib.directory')), el('p', { class: 'muted' }, t('lib.directoryNote')), find, dir)];
    },
  },

  // ---------- Playing ----------
  /** The address the player should ask for. A stream that names its own request headers (or that lives on a site
   *  which will not let Sahra's page read it) goes through the local server in main.js, which makes the request
   *  with those headers; anything else plays straight from the addon's own address. */
  async streamUrl(stream) {
    if (!stream.proxyHeaders) return stream.url;
    if (this._proxy === undefined) this._proxy = await Promise.resolve(window.sahra.streamServer?.()).catch(() => null);
    return (this._proxy && StreamProxy.proxyUrl(this._proxy.base, this._proxy.token, stream.url, stream.proxyHeaders)) || stream.url;
  },
  /** Ask for the first byte before playing, so a dead link and a source that refuses us stop looking the same.
   *  '' when the source answers, otherwise the sentence to show. */
  async streamProblem(url) {
    let status = 0;
    try {
      const r = await fetch(url, { method: 'GET', headers: { Range: 'bytes=0-0' }, cache: 'no-store' });
      if (r.ok) return '';
      status = r.status;
    } catch { return t('lib.srcUnreachable'); }
    const key = { refused: 'lib.srcRefused', gone: 'lib.srcGone', timeout: 'lib.srcTimeout', busy: 'lib.srcBusy', upstream: 'lib.srcUpstream' }[StreamProxy.failure(status)] || 'lib.srcFailed';
    return t(key, { n: status });
  },
  /** The address of a torrent, on the same local server: /torrent/<hash>[/<file>] with the token. The server
   *  runs the torrent and hands the player a byte range at a time (torrent-core.js, main.js). */
  async torrentUrl(stream) {
    if (this._proxy === undefined) this._proxy = await Promise.resolve(window.sahra.streamServer?.()).catch(() => null);
    if (!this._proxy || typeof TorrentCore === 'undefined') return '';
    const q = new URLSearchParams({ t: this._proxy.token });
    for (const tr of stream.sources || []) if (/^(udp|wss?|https?):\/\//i.test(tr)) q.append('tr', tr);
    return `${this._proxy.base}${TorrentCore.path(stream.infoHash, stream.fileIdx)}?${q.toString()}`;
  },
  /** What a torrent is doing while it buffers: peers, how far in, and a plain sentence when nothing comes.
   *  It goes away once the picture is actually playing. */
  torrentWatch(url) {
    const strip = this.torrentStrip();
    const statusUrl = url.replace(/^([^?]+)(\?.*)?$/, (_m, p, q) => `${p}/status${q || ''}`);
    const bar = el('span', { class: 'bar' }, el('i', {}));
    const text = el('span', {});
    strip.replaceChildren(el('span', { class: 'dot' }), text, bar);
    strip.classList.remove('hidden');
    clearInterval(this._torrentTimer);
    let tries = 0;
    const done = (say) => {
      clearInterval(this._torrentTimer);
      if (!say) return strip.classList.add('hidden');
      strip.replaceChildren(el('span', { class: 'dot' }), el('span', {}, say));
      setTimeout(() => strip.classList.add('hidden'), 8000);
    };
    const tick = async () => {
      if (++tries > 600) return done('');
      let st = null;
      try { st = await (await fetch(statusUrl, { cache: 'no-store' })).json(); } catch { return; }
      if (st.phase === 'dead') return done(t('lib.torDead'));
      if (st.phase === 'noPeers') {
        text.textContent = t('lib.torNoPeers');
        bar.style.display = 'none';
        return;
      }
      bar.style.display = '';
      const video = Player.adapter?.video;
      if ((video?.readyState || 0) >= 2 && st.percent > 0) return done('');
      text.textContent = `${t('lib.torBuffering')} · ${t('lib.torPeers', { n: st.peers })} · ${st.percent}%`;
      bar.firstChild.style.width = `${Math.max(2, st.percent)}%`;
    };
    this._torrentTimer = setInterval(tick, 1500);
    tick();
  },
  torrentStrip() {
    if (!this._strip || !this._strip.isConnected) {
      this._strip = el('div', { class: 'torrent-strip hidden', role: 'status', 'aria-live': 'polite' });
      // Inside the player, so it sits above the picture whatever the player's own layers are.
      ($('#s-player') || document.body).append(this._strip);
    }
    return this._strip;
  },
  /** The address that makes a stream playable when Chromium cannot open it as it is: the same picture in an MP4,
   *  with the audio re-encoded only when the audio is the blocker. Returns { url } or { unsupported: codec }.
   *  What to do is decided in media-plan-core.js; ffmpeg runs in main.js. */
  async remuxUrl(stream) {
    if (this._proxy === undefined) this._proxy = await Promise.resolve(window.sahra.streamServer?.()).catch(() => null);
    if (!this._proxy || typeof MediaPlan === 'undefined') return { url: '' };
    const q = new URLSearchParams({ t: this._proxy.token, url: stream.url });
    if (stream.proxyHeaders && stream.proxyHeaders.request) q.set('h', JSON.stringify({ request: stream.proxyHeaders.request }));
    const base = `${this._proxy.base}/remux?${q.toString()}`;
    let plan = null;
    try { plan = await (await fetch(`${base}&plan=1`, { cache: 'no-store' })).json(); } catch { return { url: base }; }
    if (plan && plan.plan && plan.plan.action === 'unsupported') return { unsupported: (plan.probe && plan.probe.video) || 'HEVC' };
    return { url: base };
  },
  async play(m, episode, stream, at, addonName) {
    const title = episode ? `${m.name} · S${episode.season} E${episode.episode}` : m.name;
    if (stream.kind === 'youtube') return YouTube.play({ videoId: stream.ytId, title, thumb: m.poster });
    let url = stream.url;
    if (stream.kind === 'torrent') {
      url = await this.torrentUrl(stream);
      if (!url) return toast(t('lib.torNoEngine'), 8000);
      this.torrentWatch(url);
    } else if (stream.forceRemux || (typeof MediaPlan !== 'undefined' && MediaPlan.byName(stream.url))) {
      const made = await this.remuxUrl(stream);
      if (made.unsupported) return toast(t('lib.fmtNo', { v: made.unsupported.toUpperCase() }), 8000);
      if (!made.url) return toast(t('lib.playFail'), 6000);
      url = made.url;
    } else {
      url = await this.streamUrl(stream);
      if (url === stream.url) await window.sahra.mediaPrepare?.({ url, referer: new URL(url).origin + '/' });
      else {
        const problem = await this.streamProblem(url);
        if (problem) return toast(problem, 8000);
      }
    }
    const videoId = episode ? episode.id : m.id;
    const source = { kind: 'media', url, title, image: m.poster || undefined,
      page: { url: this.pageUrl(m, videoId), title, image: m.poster || undefined, platform: this.ID, site: t('lib.title'), ...(episode ? { season: episode.season, number: episode.episode } : {}) } };
    // A stream that fails anyway gets one more try with the picture put into an MP4 - that is what fixes the
    // addons whose links do not say what is inside them.
    let triedRemux = !!stream.forceRemux;
    const onDead = () => {
      if (Player.source !== source) return;
      if (!triedRemux && stream.kind === 'url') { triedRemux = true; this.play(m, episode, { ...stream, forceRemux: true }, at, addonName); return; }
      toast(t('lib.playFail'), 6000);
    };
    App.startPlayback('media', source, { url, hls: stream.hls, onDead }, at > 5 ? at : 0);
    if (Player.source !== source) return;
    this.subtitles(m.type, videoId, source);
    this.nextEpisode(m, episode, source, addonName);
  },
  /** Subtitles from the addons that give them, added to the player's own subtitle menu. */
  async subtitles(type, videoId, source) {
    const able = (await this.addons()).filter((a) => AddonCore.serves(a, 'subtitles', type, videoId));
    const lists = await Promise.all(able.map((a) => AddonCore.getJson(fetch.bind(window), AddonCore.resourceUrl(a, 'subtitles', type, videoId)).then(AddonCore.parseSubtitles).catch(() => [])));
    let n = {};
    for (const s of lists.flat().slice(0, 8)) {
      try {
        const res = await fetch(s.url);
        if (!res.ok) continue;
        const vtt = AddonCore.toVtt(AddonCore.decodeSubtitle(await res.arrayBuffer()));
        const video = Player.source === source && Player.adapter?.video;
        if (!video) return;
        n[s.lang] = (n[s.lang] || 0) + 1;
        const track = el('track', { kind: 'subtitles', srclang: s.lang === 'ara' ? 'ar' : 'en', label: `${t(s.lang === 'ara' ? 'lib.ara' : 'lib.eng')} ${n[s.lang]}`, src: URL.createObjectURL(new Blob([vtt], { type: 'text/vtt' })) });
        video.append(track);
        track.track.mode = 'disabled';
        Player.adapter.controls?.render();
      } catch (e) { console.warn('library subtitles:', e.message || e); }
    }
  },
  /** A series: the next episode's button in the player, and on its own when this one ends. */
  nextEpisode(m, episode, source, addonName) {
    const i = episode ? m.episodes.findIndex((e) => e.id === episode.id) : -1;
    const next = i >= 0 ? m.episodes[i + 1] : null;
    if (!next || !next.season || (next.released && Date.parse(next.released) > Date.now())) return;
    const playNext = async () => {
      if (Player.source !== source) return;
      const answers = await AddonCore.streams(fetch.bind(window), await this.addons(), m.type, next.id);
      // The same addon and, when it has it, the same quality as this episode.
      const same = answers.find((a) => a.addon === addonName) || answers.find((a) => a.streams.length);
      if (Player.source !== source) return;
      if (!same?.streams.length) { App.go('library'); return this.open(m, { videoId: next.id }); }
      this.play(m, next, same.streams[0], 0, same.addon);
    };
    Player.adapter?.controls?.addButton('chevron', t('lib.next'), playNext);
    Player.adapter?.video?.addEventListener('ended', playNext, { once: true });
  },
};
