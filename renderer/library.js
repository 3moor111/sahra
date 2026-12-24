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
  // The tutorial: three cards the first time, and the panel behind the ? button.
  'tut.chip': 'How Streaming works', 'tut.help': 'How this works', 'tut.hide': 'Hide', 'tut.reopen': 'Reopen this any time from the ? button.',
  'tut.next': 'Next', 'tut.back': 'Back', 'tut.skip': 'Skip', 'tut.goAddons': 'Take me to Addons', 'tut.of': 'Streaming · {n} of {total}',
  'tut.intro1.t': "Sahra doesn't come with films.", 'tut.intro1.b': 'Streaming is a shelf, not a channel. <b>Addons</b> fill it, and you choose which ones are on it.',
  'tut.intro2.t': 'An addon is one address.', 'tut.intro2.b': 'Paste a link that ends in {c}, or install one from Stremio\'s directory. Each addon does one job, and you decide which ones are here.',
  'tut.jobs.lists': 'Lists', 'tut.jobs.lists.d': 'Rows on Home and Discover', 'tut.jobs.titles': 'Titles', 'tut.jobs.titles.d': 'Pages, seasons, episodes', 'tut.jobs.video': 'Video', 'tut.jobs.video.d': 'The sources that play',
  'tut.intro3.t': 'One of them has to play video.', 'tut.intro3.b': 'The addons that give sources carry a <b>Plays video</b> tag. Open a title, pick a source, and it plays here, in Sahra, with the room in sync.', 'tut.tagNote': 'the tag on an addon that can start a film',
  'tut.help1.t': 'An addon is one address.', 'tut.help1.b': 'Paste a link that ends in {c}, or install one from the Addon directory tab. It appears under Your addons.',
  'tut.help2.t': 'Its lists are what Home shows.', 'tut.help2.b': 'Turn On Home off to keep an addon without its rows. The order of your addons is the order of Home.',
  'tut.help3.t': 'Something has to play video.', 'tut.help3.b': 'The Video tag marks the addons that give sources. Open a title, see its sources, pick one, and it plays here.',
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
  'tut.chip': 'إزاي Streaming بيشتغل', 'tut.help': 'إيه اللي بيحصل هنا', 'tut.hide': 'اقفله', 'tut.reopen': 'افتحه تاني في أي وقت من زرار ?.',
  'tut.next': 'اللي بعده', 'tut.back': 'رجوع', 'tut.skip': 'تخطي', 'tut.goAddons': 'خدني للإضافات', 'tut.of': 'Streaming · {n} من {total}',
  'tut.intro1.t': 'سهرة مش بتيجي بأفلام.', 'tut.intro1.b': 'الـStreaming رفّ فاضي، مش قناة. <b>الإضافات</b> هي اللي بتملاه، وانت اللي بتختار إيه اللي يبقى فيه.',
  'tut.intro2.t': 'الإضافة عبارة عن لينك واحد.', 'tut.intro2.b': 'الصق لينك بينتهي بـ{c}، أو ثبّت واحدة من دليل ستريميو. كل إضافة بتعمل حاجة واحدة، وانت اللي بتقرر إيه اللي يبقى هنا.',
  'tut.jobs.lists': 'القوايم', 'tut.jobs.lists.d': 'صفوف في الرئيسية واكتشف', 'tut.jobs.titles': 'الصفحات', 'tut.jobs.titles.d': 'صفحة العنوان والمواسم والحلقات', 'tut.jobs.video': 'الفيديو', 'tut.jobs.video.d': 'المصادر اللي بتشغّل',
  'tut.intro3.t': 'لازم واحدة منهم تشغّل فيديو.', 'tut.intro3.b': 'الإضافات اللي بتدي مصادر عليها علامة <b>بتشغّل فيديو</b>. افتح عنوان، اختار مصدر، وهيشتغل هنا في سهرة، والأوضة متزامنة.', 'tut.tagNote': 'العلامة اللي بتقول إن الإضافة دي تشغّل أفلام',
  'tut.help1.t': 'الإضافة عبارة عن لينك واحد.', 'tut.help1.b': 'الصق لينك بينتهي بـ{c}، أو ثبّت واحدة من تبويب دليل الإضافات. هتظهر في إضافاتك.',
  'tut.help2.t': 'قوايمها هي اللي الرئيسية بتعرضها.', 'tut.help2.b': 'اقفل «في الرئيسية» لو عايز الإضافة من غير صفوفها. ترتيب إضافاتك هو ترتيب الرئيسية.',
  'tut.help3.t': 'لازم حاجة تشغّل الفيديو.', 'tut.help3.b': 'علامة «فيديو» بتحدد الإضافات اللي بتدي مصادر. افتح عنوان، شوف مصادره، اختار واحد، وهيشتغل هنا.',
});

Object.assign(I18N.en, { 'lib.resume': 'Resume', 'lib.playEp': 'Play', 'lib.markSeen': 'Mark as watched', 'lib.unmarkSeen': 'Mark as not watched', 'lib.markSeason': 'Mark season watched', 'lib.unmarkSeason': 'Mark season not watched', 'lib.upNext': 'Next episode', 'lib.startsIn': 'Starts in {n}', 'lib.playNow': 'Play now', 'lib.cancel': 'Cancel' });
Object.assign(I18N.ar, { 'lib.resume': 'كمّل', 'lib.playEp': 'شغّل', 'lib.markSeen': 'علّم إنها اتشافت', 'lib.unmarkSeen': 'شيل علامة اتشافت', 'lib.markSeason': 'الموسم كله اتشاف', 'lib.unmarkSeason': 'الموسم ما اتشافش', 'lib.upNext': 'الحلقة اللي بعدها', 'lib.startsIn': 'هتبدأ بعد {n}', 'lib.playNow': 'شغّل دلوقتي', 'lib.cancel': 'إلغاء' });

Object.assign(I18N.en, { 'lib.director': 'Director', 'lib.similar': 'More like this', 'lib.worksOf': 'Films and series: {name}', 'lib.noWorks': 'Nothing found for this name.', 'lib.all': 'All', 'lib.seenOnly': 'Watched', 'lib.unseenOnly': 'Not watched', 'lib.byAdded': 'Recently added', 'lib.byName': 'Name', 'lib.byYear': 'Newest year', 'lib.noMatch': 'Nothing here matches.', 'lib.recentQ': 'Recent searches', 'lib.clear': 'Clear', 'lib.month': 'Month', 'lib.list': 'List', 'lib.prevMonth': 'Previous month', 'lib.nextMonth': 'Next month', 'lib.today': 'Today', 'lib.noDay': 'No episodes on this day.' });
Object.assign(I18N.ar, { 'lib.director': 'المخرج', 'lib.similar': 'زي ده', 'lib.worksOf': 'أعمال {name}', 'lib.noWorks': 'مفيش أعمال بالاسم ده.', 'lib.all': 'الكل', 'lib.seenOnly': 'اتشافت', 'lib.unseenOnly': 'ما اتشافتش', 'lib.byAdded': 'المضافة أخيراً', 'lib.byName': 'الاسم', 'lib.byYear': 'الأحدث', 'lib.noMatch': 'مفيش حاجة بالفلتر ده.', 'lib.recentQ': 'بحثت عن', 'lib.clear': 'امسح', 'lib.month': 'الشهر', 'lib.list': 'قايمة', 'lib.prevMonth': 'الشهر اللي فات', 'lib.nextMonth': 'الشهر الجاي', 'lib.today': 'النهارده', 'lib.noDay': 'مفيش حلقات اليوم ده.' });

Object.assign(I18N.en, { 'ad.lead': 'An addon is a link that adds something to Streaming: lists, information, subtitles or video.', 'ad.add': 'Add an addon', 'ad.addHint': 'Paste its link. It ends in manifest.json.', 'ad.adding': 'Adding…', 'ad.added': '{name} was added', 'ad.removed': '{name} was removed', 'ad.undo': 'Undo', 'ad.mine': 'Your addons', 'ad.cover': 'What you have now', 'ad.lists': 'Lists', 'ad.info': 'Information', 'ad.subs': 'Subtitles', 'ad.video': 'Video', 'ad.noVideo': 'Nothing plays video yet. Add an addon that does by its link.', 'ad.onHome': 'On Home', 'ad.order': 'The one higher up comes first on Home.' });
Object.assign(I18N.ar, { 'ad.lead': 'الإضافة لينك بيزوّد حاجة على Streaming: قوايم أو معلومات أو ترجمة أو فيديو.', 'ad.add': 'ضيف إضافة', 'ad.addHint': 'الصق اللينك بتاعها. آخره manifest.json.', 'ad.adding': 'بتتضاف…', 'ad.added': '{name} اتضافت', 'ad.removed': '{name} اتمسحت', 'ad.undo': 'رجّعها', 'ad.mine': 'إضافاتك', 'ad.cover': 'اللي عندك دلوقتي', 'ad.lists': 'قوايم', 'ad.info': 'معلومات', 'ad.subs': 'ترجمة', 'ad.video': 'فيديو', 'ad.noVideo': 'مفيش حاجة بتشغّل فيديو لسه. ضيف إضافة بتشغّل باللينك بتاعها.', 'ad.onHome': 'في الرئيسية', 'ad.order': 'اللي فوق بتظهر الأول في الرئيسية.' });

const Library = {
  ID: 'lib', // the platform id in history and in My library (ReadySite)
  BASE: 'https://library.sahra/', // history rows are named by this; nothing is loaded from it
  view: 'home', item: null, stack: [], q: '', filter: { type: 'movie', cat: '', genre: '' },
  core: null, cache: new Map(), playing: null, pick: 0,
  addonTab: 'mine',
  mineFilter: { type: '', seen: '', sort: 'added' }, cal: { mode: 'month', month: 0, day: '' }, run: 0, shown: '', layer: 0,

  // ---------- Data ----------
  ar() { return settings.get().lang === 'ar'; },
  GENRES_AR: { Action: 'أكشن', Adventure: 'مغامرة', Animation: 'رسوم متحركة', Biography: 'سيرة ذاتية', Comedy: 'كوميدي', Crime: 'جريمة', Documentary: 'وثائقي', Drama: 'دراما', Family: 'عائلي', Fantasy: 'فانتازيا', History: 'تاريخي', Horror: 'رعب', Mystery: 'غموض', Romance: 'رومانسي', 'Sci-Fi': 'خيال علمي', Sport: 'رياضي', Thriller: 'إثارة', War: 'حرب', Western: 'ويسترن', Music: 'موسيقى', Musical: 'استعراضي', 'Reality-TV': 'واقعي', 'Talk-Show': 'حواري', 'Game-Show': 'مسابقات' },
  genre(g) { return (this.ar() && this.GENRES_AR[g]) || g; },
  saved() { return this.store().addons(); },
  keep(list) { this.store().set(list); this.cache.clear(); },
  /** The addon whose lists are on, in the order the person put them: the order decides what Home shows first. */
  browsing() { return this.saved().filter((a) => !a.off); },
  /** What an addon does, in words a person knows. */
  does(a) {
    const has = (name) => a.resources.some((r) => r.name === name);
    return [a.catalogs.some((c) => c.browse) && 'lists', has('meta') && 'info', has('subtitles') && 'subs', AddonCore.givesStreams(a) && 'video'].filter(Boolean);
  },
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
    this.seenList();
    this.searches();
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
      const arabic = await this.fromTmdb(hits);
      const have = new Set(found.map((m) => m.id));
      return [...arabic.filter((m) => !have.has(m.id)), ...found];
    }
    return found;
  },
  /** TMDB rows (with media_type) as Sahra's cards, under their IMDb ids; rows without one are dropped. */
  async fromTmdb(rows) {
    const cards = await Promise.all(rows.map(async (r) => {
      const key = `ext:${r.media_type}:${r.id}`;
      if (!this.cache.has(key)) this.cache.set(key, Ratings.tmdbJson(`${r.media_type}/${r.id}/external_ids`).catch(() => { this.cache.delete(key); return null; }));
      const x = await this.cache.get(key);
      return /^tt\d+$/.test(x?.imdb_id || '')
        ? { id: x.imdb_id, type: r.media_type === 'tv' ? 'series' : 'movie', name: r.title || r.name, poster: r.poster_path ? `https://image.tmdb.org/t/p/w342${r.poster_path}` : '', year: String(r.release_date || r.first_air_date || '').slice(0, 4), rating: '' }
        : null;
    }));
    return cards.filter(Boolean);
  },
  tmdb() { return typeof Ratings !== 'undefined' && Ratings.tmdbReady(); },
  lang() { return `language=${this.ar() ? 'ar' : 'en-US'}`; },
  /** A person's films and series, the best known first. The full list needs a room server that allows
   *  person lookups; an older one still gives the few titles a name search carries. */
  async works(name) {
    if (!this.tmdb()) return [];
    const q = `query=${encodeURIComponent(name)}&${this.lang()}`;
    let rows = [];
    const person = (await Ratings.tmdbJson('search/person', q).catch(() => null))?.results?.[0];
    if (person) {
      const c = await Ratings.tmdbJson(`person/${person.id}/combined_credits`, this.lang()).catch(() => null);
      rows = [...(c?.crew || []).filter((r) => r.job === 'Director'), ...(c?.cast || [])];
    }
    if (!rows.length) {
      const j = await Ratings.tmdbJson('search/multi', q).catch(() => null);
      rows = (j?.results || []).find((r) => r.media_type === 'person')?.known_for || [];
    }
    const seen = new Set();
    // Talk shows and appearances as themselves are not "their work".
    const own = rows.filter((r) => (r.media_type === 'movie' || r.media_type === 'tv') && !(r.genre_ids || []).some((g) => [10763, 10764, 10767].includes(g))
      && !/^(self|himself|herself)\b/i.test(r.character || '') && !seen.has(r.media_type + r.id) && seen.add(r.media_type + r.id))
      .sort((a, b) => (b.vote_count || 0) - (a.vote_count || 0)).slice(0, 30);
    return this.fromTmdb(own);
  },
  /** Titles like this one: TMDB's suggestions, or the popular ones of its first genre without TMDB. */
  async similar(m) {
    if (this.tmdb() && /^tt\d+$/.test(m.id)) {
      const f = await Ratings.tmdbJson(`find/${m.id}`, 'external_source=imdb_id').catch(() => null);
      const hit = m.type === 'series' ? f?.tv_results?.[0] : f?.movie_results?.[0];
      if (hit) {
        const kind = m.type === 'series' ? 'tv' : 'movie';
        const j = await Ratings.tmdbJson(`${kind}/${hit.id}/recommendations`, this.lang()).catch(() => null);
        const cards = await this.fromTmdb((j?.results || []).slice(0, 12).map((r) => ({ ...r, media_type: kind })));
        if (cards.length) return cards;
      }
    }
    if (!m.genres?.length) return [];
    return (await this.cine(m.type, 'top', { genre: m.genres[0] }).catch(() => [])).filter((x) => x.id !== m.id).slice(0, 12);
  },

  // ---------- Recent searches (follow the account) ----------
  searches() {
    if (this._searches !== undefined || typeof UserDocs === 'undefined') return this._searches || null;
    return (this._searches = UserDocs.register({
      kind: 'rs_libsearch', key: 'sahra.lib.searches', max: 12, id: (x) => x.q.toLowerCase(),
      clean: (x) => { const q = String(x?.q || '').trim().slice(0, 120); return q.length >= 2 ? { q } : null; },
    }));
  },
  remember(q) { this.searches()?.add({ q }); },
  showRecent() {
    this.hideRecent();
    const input = $('#libSearch'), items = this.searches()?.items() || [];
    if (input.value.trim() || !items.length) return;
    const r = input.closest('.tv-search').getBoundingClientRect(), box = $('#s-library').getBoundingClientRect();
    // mousedown is held back so the search box keeps the focus while the list is used.
    this.recentEl = el('div', { class: 'lib-recent', onmousedown: (e) => e.preventDefault(), style: `top:${r.bottom - box.top + 6}px;left:${Math.max(8, Math.min(r.left - box.left, box.width - 268))}px` },
      el('div', { class: 'lib-recent-top' }, el('small', {}, t('lib.recentQ')), el('button', { type: 'button', onclick: () => { this.searches().empty(); this.hideRecent(); } }, t('lib.clear'))),
      items.map((x) => el('button', { type: 'button', class: 'lib-recent-q', onclick: () => { input.value = x.q; input.dispatchEvent(new Event('input')); this.remember(x.q); this.hideRecent(); input.blur(); } }, x.q)));
    $('#s-library').append(this.recentEl);
  },
  hideRecent() { this.recentEl?.remove(); this.recentEl = null; },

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
  /** The wide, sharp scene for a history row saved with a film's small upright poster (a Streaming title or
   *  its trailer), which is a blur once stretched across a card or the start screen. '' for any other row. */
  cover(h, size = 'medium') {
    const id = String(h?.source?.image || '').match(/^https:\/\/images\.metahub\.space\/poster\/\w+\/(tt\d+)\//)?.[1];
    return id ? this.art('background', id, size) : '';
  },
  continueRows() {
    return ReadySite.continueRows(this.ID, (h) => { const p = this.parseUrl(h.source?.url); return !!p && !(p.type === 'movie' && this.override(p.id)); }, 20);
  },
  openFromHistory(h) {
    const p = this.parseUrl(h.source?.url);
    if (!p) return;
    if (App.screen !== 'library') App.go('library');
    this.open({ id: p.id, type: p.type, name: h.title, poster: h.source.image || '' }, { videoId: p.videoId, at: h.position });
  },
  /** Watched to the end, the same way an episode is: from the title's own row in the history, with the same
   *  rule (history-core.js), so a film and an episode are marked by the same thing. */
  /** A series counts once every released episode does (syncSeries keeps that flag under its own id). */
  seen(m) { return m.type === 'series' ? this.override(m.id) === true : this.watched(m, m.id); },
  historyRow(m) { return (typeof Account !== 'undefined' && Account.history || []).find((h) => h.source?.platform === this.ID && this.parseUrl(h.source.url)?.id === m.id) || null; },
  /** How far each episode of a series got (from the series' one history row). */
  marks(m) {
    return new Map((this.historyRow(m)?.source?.eps || []).map(([id, pos, dur]) => [id, { pos, watched: HistoryCore.watchedTo(pos, dur) }]));
  },

  // ---------- Marked by hand (follows the account, like My list) ----------
  seenList() {
    if (this._seen !== undefined || typeof UserDocs === 'undefined') return this._seen || null;
    this._seen = UserDocs.register({
      kind: 'rs_libseen', key: 'sahra.lib.seen', max: 3000, id: (x) => x.id,
      clean: (x) => (x && x.id ? { id: String(x.id).slice(0, 160), on: !!x.on } : null),
    });
    UserDocs.on('rs_libseen', () => { if (typeof App !== 'undefined' && App.screen === 'library') this.render(); });
    return this._seen;
  },
  /** true or false when the person said so, null when only the history knows. */
  override(id) { const x = this.seenList()?.items().find((i) => i.id === id); return x ? x.on : null; },
  setSeen(id, on) { this.seenList()?.add({ id, on }); },
  watched(m, videoId) {
    const said = this.override(videoId);
    if (said !== null) return said;
    if (m.type === 'series') return !!this.marks(m).get(videoId)?.watched;
    const row = this.historyRow(m);
    return !!row && HistoryCore.watchedTo(row.position, row.duration);
  },
  released(e) { return !e.released || Date.parse(e.released) <= Date.now(); },
  syncSeries(m) {
    const eps = m.episodes.filter((e) => e.season && this.released(e));
    if (eps.length && eps.every((e) => this.watched(m, e.id))) { if (this.override(m.id) !== true) this.setSeen(m.id, true); }
    else if (this.override(m.id)) this.seenList()?.remove({ id: m.id });
  },
  /** Where to pick this film or episode up; 0 when new or watched. */
  position(m, videoId) {
    if (this.watched(m, videoId)) return 0;
    return (m.type === 'series' ? this.marks(m).get(videoId)?.pos : this.historyRow(m)?.position) || 0;
  },
  /** What the title page's main button plays: where it stopped, or the episode after the last one finished. */
  resumeTarget(m) {
    const row = this.historyRow(m);
    if (!row) return null;
    if (m.type !== 'series') { const at = this.position(m, m.id); return at > 5 ? { episode: null, at } : null; }
    const i = m.episodes.findIndex((e) => e.id === this.parseUrl(row.source.url)?.videoId);
    if (i < 0) return null;
    const last = m.episodes[i];
    if (!this.watched(m, last.id)) { const at = this.position(m, last.id); return at > 5 ? { episode: last, at } : null; }
    const next = m.episodes.slice(i + 1).find((e) => e.season && this.released(e) && !this.watched(m, e.id));
    return next ? { episode: next, at: 0 } : null;
  },

  // ---------- The tutorial: the three cards, and the panel behind the ? ----------
  /** What this account has already been shown. The ids are kept in UserDocs, so the cards read once per
   *  account and not once on every device signed in to it. */
  tut() { return TutorialCore.state(typeof UserDocs !== 'undefined' ? UserDocs.list('tutorial').items() : []); },
  tutKeep(id) { if (typeof UserDocs !== 'undefined') UserDocs.list('tutorial').add({ id }); },
  tutDrop(id) { if (typeof UserDocs !== 'undefined') UserDocs.list('tutorial').remove({ id }); },
  /** A line of the copy; {c} stands for the address example, which reads as code. */
  tutText(key, tag = 'p', cls = 'lib-intro-p') {
    const n = el(tag, { class: cls });
    n.innerHTML = t(key).replace('{c}', '<code>manifest.json</code>');
    return n;
  },
  tutJobs() {
    return el('div', { class: 'lib-intro-jobs' },
      [['i-list', 'tut.jobs.lists'], ['i-bookmark', 'tut.jobs.titles'], ['i-play', 'tut.jobs.video']]
        .map(([ic, key]) => el('div', { class: 'lib-intro-job' }, icon(ic), el('b', {}, t(key)), el('small', {}, t(key + '.d')))));
  },
  /** The cards wait their turn: for the release notes on a first launch (a minute at most), and for the
   *  app to finish opening the section, which can still be handing over the screen it came from. */
  introWhenFree(noteTries = 120, screenTries = 20) {
    clearTimeout(this.introTimer);
    if (document.querySelector('#whatsNew') && noteTries > 0) {
      this.introTimer = setTimeout(() => this.introWhenFree(noteTries - 1, screenTries), 500);
      return;
    }
    if (App.screen !== 'library' && screenTries > 0) {
      this.introTimer = setTimeout(() => this.introWhenFree(noteTries, screenTries - 1), 500);
      return;
    }
    if (App.screen === 'library' && this.tut().intro) this.showIntro();
  },
  /** The three cards, over the section, the first time this account opens Streaming. */
  showIntro() {
    if (this.introEl) return;
    let i = 0;
    const kicker = el('span', { class: 'lib-intro-kicker' });
    const skip = el('button', { class: 'lib-intro-skip', type: 'button', onclick: () => this.closeIntro(false) }, t('tut.skip'));
    const title = el('h2', { class: 'lib-intro-h' });
    const body = el('div', { class: 'lib-intro-body' });
    const dots = el('span', { class: 'lib-intro-dots' }, ...Array.from({ length: TutorialCore.CARDS }, () => el('i')));
    const back = el('button', { class: 'lib-intro-back', type: 'button' }, t('tut.back'));
    const go = el('button', { class: 'btn btn-white', type: 'button' });
    const paint = () => {
      kicker.replaceChildren(icon('o-stream'), t('tut.of', { n: i + 1, total: TutorialCore.CARDS }));
      title.textContent = t(['tut.intro1.t', 'tut.intro2.t', 'tut.intro3.t'][i]);
      body.replaceChildren(...(i === 1 ? [this.tutText('tut.intro2.b'), this.tutJobs()]
        : i === 2 ? [this.tutText('tut.intro3.b'), el('div', { class: 'lib-intro-look' }, el('span', { class: 'lib-tag' }, t('lib.plays')), el('small', {}, t('tut.tagNote')))]
          : [this.tutText('tut.intro1.b')]));
      $$('i', dots).forEach((d, n) => d.classList.toggle('on', n === i));
      back.hidden = i === 0;
      go.textContent = TutorialCore.last(i) ? t('tut.goAddons') : t('tut.next');
      go.classList.toggle('btn-primary', TutorialCore.last(i));
      go.classList.toggle('btn-white', !TutorialCore.last(i));
    };
    back.addEventListener('click', () => { i = TutorialCore.back(i); paint(); });
    // The last card is the one that leaves for Addons, where the addresses are pasted.
    go.addEventListener('click', () => { if (TutorialCore.last(i)) this.closeIntro(true); else { i = TutorialCore.next(i); paint(); } });
    const card = el('div', { class: 'lib-intro-card', role: 'dialog', 'aria-modal': 'true', 'aria-label': t('lib.title') },
      el('div', { class: 'lib-intro-top' }, kicker, skip), title, body, el('div', { class: 'lib-intro-foot' }, dots, back, go));
    // Escape closes the cards; it must not also go back a screen, which is what Escape does in the app.
    this.introKey = (e) => {
      if (!['Escape', 'ArrowRight', 'ArrowLeft'].includes(e.key)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.key === 'Escape') { this.closeIntro(false); return; }
      i = e.key === 'ArrowRight' ? TutorialCore.next(i) : TutorialCore.back(i);
      paint();
    };
    this.introEl = el('div', { class: 'lib-intro' }, card);
    document.body.append(this.introEl);
    document.addEventListener('keydown', this.introKey, true);
    paint();
  },
  /** Read, skipped or finished: the account keeps the id, so the cards do not come back on any device. */
  closeIntro(toAddons) {
    clearTimeout(this.introTimer);
    this.tutKeep(TutorialCore.INTRO);
    if (this.introKey) document.removeEventListener('keydown', this.introKey, true);
    this.introKey = null;
    this.introEl?.remove();
    this.introEl = null;
    if (toAddons) this.go('addons');
  },
  /** The panel: the same three things as the cards, for whoever arrives later. */
  helpPanel() {
    const line = (n, key) => el('div', { class: 'lib-howto-step' }, el('span', { class: 'lib-howto-num' }, String(n)),
      el('div', {}, el('b', {}, t(key + '.t')), this.tutText(key + '.b', 'small')));
    return el('section', { class: 'lib-howto' },
      el('div', { class: 'lib-howto-top' }, el('h3', {}, t('tut.help')),
        el('button', { class: 'lib-howto-close', type: 'button', onclick: () => { this.tutKeep(TutorialCore.HELP); this.render(); } }, t('tut.hide'))),
      el('div', { class: 'lib-howto-steps' }, line(1, 'tut.help1'), line(2, 'tut.help2'), line(3, 'tut.help3')),
      el('p', { class: 'lib-howto-note' }, t('tut.reopen')));
  },
  /** The ? brings the panel back, from any view of the section. */
  openHelp() {
    this.tutDrop(TutorialCore.HELP);
    const toPanel = () => setTimeout(() => $('.lib-howto')?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 90);
    if (this.view !== 'addons') { this.go('addons'); toPanel(); } else { this.render(); toPanel(); }
  },

  // ---------- Screen and pages ----------
  enter() { this.bind(); this.render(); if (this.tut().intro) this.introWhenFree(); },
  bind() {
    if (this.bound) return;
    this.bound = true;
    for (const b of $$('#libTabs button')) b.addEventListener('click', () => this.go(b.dataset.lib));
    let typing;
    const box = $('#libSearch');
    box.addEventListener('focus', () => this.showRecent());
    box.addEventListener('blur', () => this.hideRecent());
    box.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && box.value.trim()) this.remember(box.value);
      if (e.key === 'Escape') this.hideRecent();
    });
    box.addEventListener('input', (e) => {
      if (e.target.value.trim()) this.hideRecent(); else if (document.activeElement === box) this.showRecent();
      clearTimeout(typing);
      typing = setTimeout(() => {
        this.q = e.target.value.trim();
        if (this.q) { if (this.view !== 'search') this.push('search'); else this.render(); } else if (this.view === 'search') this.back();
      }, 400);
    });
    $('#libBack').addEventListener('click', () => { if (!this.back()) App.back(); });
    // The ? is the way back to the steps, from any view of the section.
    $('#libHelp')?.addEventListener('click', () => this.openHelp());
    ReadySite.onRemoteChange(this.ID, () => { if (App.screen === 'library' && this.view === 'mine') this.render(); });
    document.addEventListener('readysite-history', () => { if (App.screen === 'library') this.render(); });
  },
  go(view) { this.stack = []; this.view = view; this.q = ''; $('#libSearch').value = ''; this.render(); },
  /** Every scrolled box of the page (the body, rows, strips), to put back later. */
  scrolled() {
    const body = $('#libBody');
    return [body, ...$$('*', body)].filter((e) => e.scrollTop || e.scrollLeft).map((e) => [e, e.scrollTop, e.scrollLeft]);
  },
  push(view, item) {
    const body = $('#libBody');
    // Home, Discover and search are kept as they are, so Back returns to the same spot without loading again.
    const node = !body.hasAttribute('aria-busy') && ['home', 'discover', 'search', 'person'].includes(this.view) ? body.firstElementChild : null;
    this.stack.push({ view: this.view, item: this.item, node, scroll: node ? this.scrolled() : [], stage: this.stage, looked: this.looked, key: this.drawn });
    this.view = view; this.item = item || null;
    this.render();
  },
  back() {
    const p = this.stack.pop();
    if (p) { this.view = p.view; this.item = p.item; } else if (this.view !== 'home') this.view = 'home'; else return false;
    if (this.view !== 'search') $('#libSearch').value = '';
    if (p?.node) this.restore(p); else this.render();
    return true;
  },
  restore(p) {
    this.run++;
    clearTimeout(this.previewTimer);
    const body = $('#libBody');
    body.removeAttribute('aria-busy');
    this.chrome();
    body.replaceChildren(p.node);
    this.stage = p.stage;
    this.drawn = p.key;
    if (this.view === 'home') {
      // What was watched meanwhile shows in Continue watching.
      const rows = $('.lib-rows', p.node), old = $('[data-row="continue"]', p.node), fresh = this.continueRow();
      if (old && fresh) old.replaceWith(fresh); else if (old) old.remove(); else if (fresh) rows.prepend(fresh);
      if (fresh) RowArrows.wire($('.lib-strip', fresh));
    }
    for (const [e, top, left] of p.scroll) { e.scrollTop = top; e.scrollLeft = left; }
    if (p.looked) this.preview(p.looked);
  },
  chrome() {
    for (const b of $$('#libTabs button')) b.classList.toggle('active', b.dataset.lib === this.view);
    $('#s-library').classList.toggle('lib-dim', !['home', 'title', 'discover'].includes(this.view));
  },
  open(m, resume) {
    // A search that led somewhere is worth keeping.
    if (this.view === 'search' && this.q) this.remember(this.q);
    if (this.view === 'title' && this.item.id === m.id) { this.item = { ...m, resume }; return this.render(); }
    this.push('title', { ...m, resume });
  },
  async render() {
    const run = ++this.run;
    const body = $('#libBody');
    this.chrome();
    clearTimeout(this.previewTimer);
    // Drawing the same page again (an addon installed, a title removed) keeps the scroll and doesn't animate.
    const key = [this.view, this.view === 'title' || this.view === 'person' ? this.item.id || this.item.name : '', this.view === 'search' ? this.q : ''].join('|');
    const same = key === this.drawn;
    if (!body.firstChild) body.append(el('div', { class: 'lib-page' }, el('div', { class: 'skel lib-skel' })));
    // A title's page answers the click at once: its name, then the rest when it arrives.
    else if (!same && this.view === 'title') {
      this.drawn = '';
      this.backdrop(this.art('background', this.item.id));
      body.replaceChildren(el('div', { class: 'lib-detail lib-enter' }, el('div', { class: 'lib-about' }, this.titleArt(this.item), el('div', { class: 'skel lib-skel-text' })), el('aside', { class: 'lib-panel' }, el('div', { class: 'skel lib-skel' }))));
    }
    body.setAttribute('aria-busy', 'true');
    try {
      const [node, after] = await this.views[this.view].call(this);
      if (run !== this.run) return;
      const keep = ['', '.lib-rows', '.lib-scroll', '.lib-about'].map((q) => [q, (q ? $(q, body) : body)?.scrollTop || 0]);
      if (!same) node.classList.add('lib-enter');
      body.replaceChildren(node);
      this.drawn = key;
      if (same) for (const [q, top] of keep) { const e = q ? $(q, body) : body; if (e) e.scrollTop = top; }
      else body.scrollTop = 0;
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
    // A missing picture leaves its empty box; one that arrives fades in.
    i.addEventListener('error', () => i.removeAttribute('src'));
    i.addEventListener('load', () => i.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: 'ease-out' }), { once: true });
    return i;
  },
  /** The picture behind the page crossfades to the title looked at. */
  backdrop(src) {
    if (src === this.shown) return;
    this.shown = src;
    const imgs = $('#libBg').children;
    // A title without a picture must not keep the previous title's.
    const clear = () => { for (const i of imgs) i.classList.remove('on'); };
    if (!src) return clear();
    const next = imgs[this.layer ^= 1];
    next.onerror = () => { if (this.shown === src) clear(); };
    next.onload = () => { if (this.shown !== src) return; next.classList.add('on'); imgs[this.layer ^ 1].classList.remove('on'); };
    next.src = src;
  },
  titleArt(m) {
    const box = el('div', { class: 'lib-logo-box' });
    const name = () => box.replaceChildren(el('h2', { class: 'lib-name' }, m.name));
    const src = this.art('logo', m.id);
    // Title art is the English lettering: Arabic shows the name it got from TMDB.
    // The name stands there until the lettering has arrived (some titles have none, or it is slow).
    name();
    if (src && !(this.ar() && /[\u0600-\u06ff]/.test(m.name))) {
      const l = el('img', { src, alt: m.name, class: 'lib-logo' });
      l.addEventListener('load', () => box.replaceChildren(l));
    }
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
  poster(m, { wide, rank, done, seen, onRemove } = {}) {
    const b = el('button', { class: 'lib-poster' + (wide ? ' wide' : '') + (rank ? ' ranked' : ''), type: 'button', 'aria-label': m.name,
      onclick: () => this.open(m, m.resume), onfocus: () => this.preview(m), onmouseenter: () => this.preview(m), onmouseleave: () => clearTimeout(this.previewTimer) },
      rank ? el('b', { 'aria-hidden': 'true' }, String(rank)) : null,
      this.img(wide ? this.art('background', m.id, done != null ? 'medium' : 'small') || m.poster : m.poster),
      done != null ? el('span', { class: 'lib-bar' }, el('i', { style: `width:${done}%` })) : null,
      seen ? el('span', { class: 'lib-seen-mark', title: t('lib.watched'), 'aria-label': t('lib.watched') }, '\u2713') : null,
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
    this.looked = m;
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
    const row = this.row(t('lib.continue'), this.continueCards(), (m) => ({ wide: true, done: m.done, onRemove: () => ReadySite.removeContinue(m.h).then(() => this.render()) }));
    if (row) row.dataset.row = 'continue';
    return row;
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
      const all = this.mylist(), f = this.mineFilter;
      let list = all.filter((m) => (!f.type || m.type === f.type) && (!f.seen || this.seen(m) === (f.seen === 'yes')));
      if (f.sort === 'name') list = [...list].sort((a, b) => a.name.localeCompare(b.name));
      if (f.sort === 'year') list = [...list].sort((a, b) => (parseInt(b.year, 10) || 0) - (parseInt(a.year, 10) || 0));
      const pick = (key, label, options) => el('select', { class: 'input input-sm', 'aria-label': label, onchange: (e) => { f[key] = e.target.value; this.render(); } },
        options.map(([v, n]) => el('option', { value: v, selected: v === f[key] }, n)));
      return [el('div', { class: 'lib-page wide' }, this.continueRow(),
        all.length ? [el('h3', {}, t('lib.mine')),
          el('div', { class: 'lib-filters' },
            pick('type', t('lib.mine'), [['', t('lib.all')], ['movie', t('lib.movies')], ['series', t('lib.shows')]]),
            pick('seen', t('lib.watched'), [['', t('lib.all')], ['yes', t('lib.seenOnly')], ['no', t('lib.unseenOnly')]]),
            pick('sort', t('lib.byAdded'), [['added', t('lib.byAdded')], ['name', t('lib.byName')], ['year', t('lib.byYear')]])),
          list.length ? el('div', { class: 'lib-grid' }, list.map((m) => this.poster(m, { seen: this.seen(m), onRemove: () => { ReadySite.toggle(this.ID, this.listItem(m)); this.render(); } }))) : el('p', {}, t('lib.noMatch'))]
          : el('p', {}, t('lib.empty')))];
    },
    async person() {
      this.stage = null;
      const { name } = this.item;
      const found = await this.works(name);
      return [el('div', { class: 'lib-page wide' }, el('h3', {}, t('lib.worksOf', { name })),
        found.length ? el('div', { class: 'lib-grid' }, found.map((m) => this.poster(m))) : el('p', {}, t('lib.noWorks')))];
    },
    async calendar() {
      this.stage = null;
      const shows = this.mylist().filter((m) => m.type === 'series').slice(0, 30);
      const metas = await Promise.all(shows.map((m) => this.meta(m).catch(() => null)));
      const now = Date.now(), DAY = 86400000;
      const every = metas.filter(Boolean).flatMap((s) => s.episodes.map((e) => ({ s, e, at: Date.parse(e.released) }))).filter((x) => x.at);
      const eps = every.filter((x) => x.at > now - 30 * DAY && x.at < now + 60 * DAY);
      const day = new Intl.DateTimeFormat(this.ar() ? 'ar-EG' : 'en', { weekday: 'long', day: 'numeric', month: 'long' });
      const group = (name, l) => (l.length ? [el('h3', {}, name), el('div', { class: 'lib-cal' }, l.map(({ s, e, at }) => el('button', { class: 'lib-ep', type: 'button', onclick: () => this.open(s, { videoId: e.id }) },
        this.img(e.thumb || s.poster), el('span', {}, el('b', {}, s.name), el('small', {}, `S${e.season} E${e.episode} · ${e.title}`), el('small', {}, day.format(at))))))] : null);
      const soon = eps.filter((x) => x.at > now).sort((a, b) => a.at - b.at), out = eps.filter((x) => x.at <= now).sort((a, b) => b.at - a.at);
      if (!shows.length) return [el('div', { class: 'lib-page' }, el('p', {}, t('lib.calEmpty')))];
      const cal = this.cal;
      const mode = el('div', { class: 'lib-btns' }, ['month', 'list'].map((v) => el('button', { class: 'btn btn-sm' + (cal.mode === v ? ' lib-white' : ' lib-glass'), type: 'button', 'aria-pressed': String(cal.mode === v), onclick: () => { cal.mode = v; this.render(); } }, t('lib.' + v))));
      if (cal.mode === 'list') return [el('div', { class: 'lib-page' }, mode, eps.length ? [...(group(t('lib.upcoming'), soon) || []), ...(group(t('lib.recent'), out) || [])] : el('p', {}, t('lib.calEmpty')))];
      const locale = this.ar() ? 'ar-EG' : 'en';
      const today = new Date();
      const first = new Date(today.getFullYear(), today.getMonth() + cal.month, 1);
      // Days are compared by the calendar date the episode is listed under, as the list above does.
      const keyOf = (d) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
      const byDay = new Map();
      for (const x of every) { const k = keyOf(new Date(x.at)); byDay.set(k, [...(byDay.get(k) || []), x]); }
      const startsOn = this.ar() ? 6 : 0; // Saturday first in Arabic
      const lead = (first.getDay() - startsOn + 7) % 7;
      const count = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
      const weekday = new Intl.DateTimeFormat(locale, { weekday: 'short' });
      const dayBox = el('div', { class: 'lib-day' });
      const cells = [];
      const show = (k) => {
        cal.day = k;
        for (const c of cells) c.classList.toggle('on', c.dataset.day === k);
        const l = byDay.get(k);
        dayBox.replaceChildren(...(l ? group(day.format(l[0].at), l) : [el('p', { class: 'muted' }, t('lib.noDay'))]));
      };
      for (let n = 1; n <= count; n++) {
        const d = new Date(first.getFullYear(), first.getMonth(), n), k = keyOf(d), l = byDay.get(k) || [];
        cells.push(el('button', { type: 'button', class: 'lib-date' + (k === keyOf(today) ? ' today' : '') + (l.length ? ' has' : ''), 'data-day': k, 'aria-label': `${day.format(d)} (${l.length})`, onclick: () => show(k) },
          el('b', {}, new Intl.NumberFormat(locale).format(n)),
          l.slice(0, 2).map((x) => el('span', {}, `${x.s.name} ${x.e.season}×${x.e.episode}`)),
          l.length > 2 ? el('span', {}, `+${l.length - 2}`) : null));
      }
      const move = (by, label, turn) => el('button', { type: 'button', class: 'btn btn-sm lib-glass' + (turn ? ' lib-prev' : ''), 'aria-label': label, title: label, onclick: () => { cal.month += by; cal.day = ''; this.render(); } }, icon('i-back'));
      const head = el('div', { class: 'lib-cal-head' }, move(-1, t('lib.prevMonth'), true), el('h3', {}, new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' }).format(first)), move(1, t('lib.nextMonth'), false),
        cal.month ? el('button', { type: 'button', class: 'btn btn-sm lib-glass', onclick: () => { cal.month = 0; cal.day = ''; this.render(); } }, t('lib.today')) : null, mode);
      const grid = el('div', { class: 'lib-month' },
        // 2023-01-01 was a Sunday: a fixed week to read the day names from.
        Array.from({ length: 7 }, (_, i) => el('small', {}, weekday.format(new Date(2023, 0, 1 + ((i + startsOn) % 7))))),
        Array.from({ length: lead }, () => el('i')), cells);
      // Open on the day picked before, else today, else the month's first day with something.
      const has = cells.find((c) => c.classList.contains('has'));
      const open = cells.find((c) => c.dataset.day === cal.day) || cells.find((c) => c.dataset.day === keyOf(today) && c.classList.contains('has')) || has || cells[0];
      show(open.dataset.day);
      return [el('div', { class: 'lib-page' }, head, grid, dayBox)];
    },
    async title() {
      this.stage = null;
      const want = this.item, m = await this.meta(want);
      this.backdrop(this.art('background', m.id));
      const panel = el('aside', { class: 'lib-panel' });
      const eps = m.episodes;
      const episodes = (season) => {
        want.season = season;
        delete want.resume;
        const marks = this.marks(m);
        const seasons = [...new Set(eps.map((e) => e.season))].sort((a, b) => (a || 999) - (b || 999));
        this.pick++;
        const select = el('select', { class: 'input input-sm', 'aria-label': t('lib.season', { n: '' }), onchange: (e) => episodes(Number(e.target.value)) },
          seasons.map((n) => el('option', { value: n, selected: n === season }, n ? t('lib.season', { n }) : t('lib.special'))));
        const list = eps.filter((e) => e.season === season);
        const out = list.filter((e) => this.released(e));
        const whole = out.length > 0 && out.every((e) => this.watched(m, e.id));
        // Marking redraws the list where it is.
        const mark = (items, on) => {
          for (const e of items) this.setSeen(e.id, on);
          this.syncSeries(m);
          const top = panel.scrollTop;
          episodes(season);
          panel.scrollTop = top;
          paintMain();
        };
        panel.replaceChildren(select, out.length ? el('button', { class: 'btn btn-sm lib-season-seen', type: 'button', onclick: () => mark(out, !whole) }, t(whole ? 'lib.unmarkSeason' : 'lib.markSeason')) : '', ...list.map((e) => {
          const done = this.watched(m, e.id);
          const mk = marks.get(e.id);
          const label = t(done ? 'lib.unmarkSeen' : 'lib.markSeen');
          return el('span', { class: 'lib-stream' },
            el('button', { class: 'lib-ep', type: 'button', onclick: () => sources(e) }, this.img(e.thumb),
              el('span', {}, el('b', {}, `${e.episode}. ${e.title}`), done ? el('small', { class: 'lib-seen' }, '✓ ' + t('lib.watched')) : el('small', {}, e.released.slice(0, 10) + (mk?.pos > 5 ? ' · ' + fmtTime(mk.pos) : '')),
                e.overview ? el('small', { class: 'lib-ep-story' }, e.overview) : null)),
            el('button', { type: 'button', class: 'lib-copy lib-mark' + (done ? ' on' : ''), 'aria-pressed': String(done), 'aria-label': label, title: label, onclick: () => mark([e], !done) }, '✓'));
        }));
      };
      const sources = async (episode) => {
        const videoId = episode ? episode.id : m.id;
        const at = this.position(m, videoId) || (want.resume?.videoId === videoId && want.resume.at) || 0;
        // Back from the player lands on this episode's sources, not on the first season.
        if (episode) want.resume = { videoId, at };
        const head = episode
          ? el('div', { class: 'lib-ep-head' },
            el('button', { class: 'btn btn-sm', type: 'button', onclick: () => episodes(episode.season) }, `${t('lib.episodes')} · S${episode.season} E${episode.episode}`),
            episode.overview ? el('p', { class: 'lib-ep-story' }, episode.overview) : null)
          : el('h3', {}, t('lib.sourcesHead'));
        panel.replaceChildren(head, el('div', { class: 'skel lib-skel' }));
        const mine = ++this.pick;
        const answers = await AddonCore.streams(fetch.bind(window), await this.addons(), m.type, videoId);
        if (!panel.isConnected || mine !== this.pick) return;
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
        panel.replaceChildren(head, ...(flat.length ? [sort] : [el('p', {}, t('lib.noAddons'))]), ...ordered.map((s) => el('span', { class: 'lib-stream' },
          el('button', { type: 'button', class: 'lib-stream-play', onclick: () => this.play(m, episode, s, at, s.addon) },
            el('span', {}, el('b', {}, s.label || s.addon), el('small', {}, line(s))), icon('i-play')),
          el('button', { type: 'button', class: 'lib-copy', 'aria-label': t('lib.copy'), title: t('lib.copy'), onclick: () => navigator.clipboard.writeText(s.url || `https://youtu.be/${s.ytId}`).then(() => toast(t('lib.copied'))) }, icon('i-copy')))),
        ...answers.filter((a) => a.error || a.skipped).flatMap((a) => [
          a.error ? el('small', {}, t('lib.addonFail')) : null,
          a.skipped ? el('small', {}, t('lib.skipped', { n: a.skipped })) : null,
        ].filter(Boolean)), manage);
        return ordered;
      };
      // The main button (resume) and the film's watched mark follow what was just marked.
      const main = el('span', { class: 'lib-main' });
      const paintMain = () => {
        const to = this.resumeTarget(m);
        const e = to?.episode;
        const resumeBtn = to ? el('button', { class: 'btn btn-primary btn-lg', type: 'button', onclick: async () => {
          const list = await sources(e);
          if (list?.length) this.play(m, e, list[0], to.at, list[0].addon);
        } }, icon('i-play'), [t(to.at ? 'lib.resume' : 'lib.playEp'), e ? `S${e.season} E${e.episode}` : '', to.at ? fmtTime(to.at) : ''].filter(Boolean).join(' · ')) : null;
        const done = m.type !== 'series' && this.watched(m, m.id);
        main.replaceChildren(...[resumeBtn,
          el('button', { class: 'btn btn-lg ' + (to ? 'lib-glass' : 'btn-primary'), type: 'button', onclick: async () => { if (await App.ensureRoom()) toast(t('lib.roomReady'), 6000); } }, icon('i-users'), t('lib.together')),
          m.type === 'series' ? null : el('button', { class: 'btn lib-glass', type: 'button', 'aria-pressed': String(done), onclick: () => { this.setSeen(m.id, !done); paintMain(); } }, done ? '✓ ' + t('lib.watched') : t('lib.markSeen'))].filter(Boolean));
      };
      if (m.type === 'series') this.syncSeries(m);
      paintMain();
      if (m.type === 'series' && eps.length) {
        const current = eps.find((e) => e.id === want.resume?.videoId);
        if (current) sources(current); else episodes(want.season ?? this.resumeTarget(m)?.episode?.season ?? eps.find((e) => e.season)?.season ?? eps[0].season);
      } else setTimeout(() => sources(null));
      const tags = (name, l, onPick) => (l.length ? el('div', { class: 'lib-tags' }, el('small', {}, name), l.map((x) => (onPick ? el('button', { type: 'button', class: 'lib-tag-btn', onclick: () => onPick(x) }, x) : el('span', {}, x)))) : null);
      const person = (name) => this.push('person', { name });
      // Arrives after the page: nothing waits on it.
      const like = el('section', { class: 'lib-similar' });
      this.similar(m).then((list) => {
        if (!list.length || !like.isConnected) return;
        like.replaceChildren(el('h3', {}, t('lib.similar')), el('div', { class: 'lib-strip' }, list.map((x) => this.poster(x))));
        RowArrows.wire($('.lib-strip', like));
      }).catch((e) => console.warn('library similar:', e.message || e));
      const view = el('div', { class: 'lib-detail' }, el('div', { class: 'lib-about' },
        this.titleArt(m), this.facts(m), el('p', { class: 'lib-story' }, m.description), tags(t('lib.genre'), m.genres.map((g) => this.genre(g))), tags(t('lib.director'), m.director || [], person), tags(t('lib.cast'), m.cast.slice(0, 5), person),
        el('div', { class: 'lib-btns' },
          main,
          m.trailer ? el('button', { class: 'btn lib-glass', type: 'button', onclick: () => YouTube.play({ videoId: m.trailer, title: m.name, thumb: m.poster }) }, t('lib.trailer')) : null,
          this.listButton(m)), like), panel);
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
      const input = el('input', { class: 'input', placeholder: 'https://…/manifest.json', dir: 'ltr', 'aria-label': t('lib.paste'), oninput: () => { error.textContent = ''; } });
      const submit = el('button', { class: 'btn btn-primary', type: 'submit' }, t('lib.addBtn'));
      const form = el('form', { class: 'lib-form', onsubmit: async (e) => {
        e.preventDefault();
        const url = AddonCore.manifestUrl(input.value);
        if (!url) { error.textContent = t('lib.badUrl'); return; }
        submit.disabled = true;
        submit.textContent = t('ad.adding');
        const addon = await AddonCore.getJson(fetch.bind(window), url).then((j) => AddonCore.parseManifest(j, url)).catch(() => null);
        submit.disabled = false;
        submit.textContent = t('lib.addBtn');
        if (!addon) { error.textContent = t('lib.badAddon'); return; }
        this.keep([...this.saved().filter((x) => x.id !== addon.id), addon]);
        toast(t('ad.added', { name: addon.name }));
        this.render();
      } }, input, submit);
      const iconBtn = (label, glyph, onclick, cls = '') => el('button', { class: 'lib-ad-btn ' + cls, type: 'button', 'aria-label': label, title: label, onclick }, glyph);
      const remove = (a) => {
        const before = this.saved();
        this.keep(before.filter((x) => x.url !== a.url));
        this.render();
        toast(t('ad.removed', { name: a.name }), 6000, { label: t('ad.undo'), onclick: () => { this.keep(before); this.render(); } });
      };
      const installed = (a, i) => el('div', { class: 'lib-ad' + (a.off ? ' off' : '') },
        a.logo ? this.img(a.logo) : el('span', { class: 'lib-initial' }, a.name.slice(0, 1)),
        el('div', { class: 'lib-ad-text' },
          el('b', {}, a.name, i === 0 ? el('span', { class: 'lib-ad-own' }, t('lib.builtin')) : null),
          el('small', {}, a.description),
          el('span', { class: 'lib-ad-does' }, this.does(a).map((k) => el('span', {}, t('ad.' + k))))),
        el('div', { class: 'lib-ad-acts' },
          i > 0 && a.catalogs.some((c) => c.browse) ? el('button', { class: 'lib-switch', type: 'button', role: 'switch', 'aria-checked': String(!a.off), onclick: () => { this.toggleAddon(a.url); this.render(); } }, el('i', {}), t('ad.onHome')) : null,
          // The order here is the order of Home's rows: the ones at the top get the space.
          i > 1 ? iconBtn(t('lib.moveUp') + ' ' + a.name, '\u2191', () => { this.moveAddon(a.url, -1); this.render(); }) : null,
          i > 0 && i < all.length - 1 ? iconBtn(t('lib.moveDown') + ' ' + a.name, '\u2193', () => { this.moveAddon(a.url, 1); this.render(); }) : null,
          a.configurable ? iconBtn(t('lib.configure') + ' ' + a.name, icon('i-settings'), () => window.sahra.openExternal(AddonCore.configureUrl(a))) : null,
          i > 0 ? iconBtn(t('lib.remove') + ' ' + a.name, icon('i-trash'), () => remove(a), 'danger') : null));
      const covered = new Set(all.flatMap((a) => this.does(a)));
      const cover = el('div', { class: 'lib-cover' }, el('small', {}, t('ad.cover')),
        ['lists', 'info', 'subs', 'video'].map((k) => el('span', { class: covered.has(k) ? 'on' : '' }, covered.has(k) ? icon('i-check') : icon('i-x'), t('ad.' + k))),
        covered.has('video') ? null : el('p', {}, t('ad.noVideo')));
      const tab = this.addonTab;
      const tabs = el('div', { class: 'lib-ad-tabs' }, [['mine', `${t('ad.mine')} (${all.length})`], ['directory', t('lib.directory')]].map(([v, label]) =>
        el('button', { type: 'button', class: tab === v ? 'on' : '', 'aria-pressed': String(tab === v), onclick: () => { this.addonTab = v; this.render(); } }, label)));
      const dir = el('div', { class: 'lib-dir' }, el('div', { class: 'skel lib-skel' }));
      const find = el('input', { class: 'input', type: 'search', placeholder: t('lib.findAddon'), 'aria-label': t('lib.findAddon') });
      const show = (list) => {
        const paint = () => {
          const q = find.value.trim().toLowerCase();
          const have = new Set([this.core, ...this.saved()].map((a) => a.id));
          dir.replaceChildren(...list.filter((a) => !q || `${a.name} ${a.description}`.toLowerCase().includes(q)).map((a) => card(a, configure(a),
            have.has(a.id) ? el('small', {}, t('lib.isInstalled'))
              : el('button', { class: 'btn btn-sm', type: 'button', onclick: () => { this.keep([...this.saved(), a]); this.render(); } }, t('lib.install')))));
        };
        find.addEventListener('input', paint);
        paint();
      };
      // Kept apart from the cache an install clears, so the list stays put under the person's finger.
      if (tab === 'directory') {
        if (this.directory) show(this.directory);
        else this.json('https://api.strem.io/addonscollection.json').then((j) => show((this.directory = AddonCore.parseDirectory(j))))
          .catch(() => dir.replaceChildren(el('p', {}, t('lib.failed'))));
      }
      const page = el('div', { class: 'lib-page lib-ads' },
        el('div', {}, el('h2', {}, t('lib.addons')), el('p', { class: 'muted' }, t('ad.lead'))),
        el('section', { class: 'lib-ad-add' }, el('h3', {}, t('ad.add')), el('p', { class: 'muted' }, t('ad.addHint')), form, error, el('small', { class: 'muted' }, t('lib.rights'))),
        tabs,
        ...(tab === 'mine'
          ? [cover, el('div', { class: 'lib-dir' }, all.map(installed)), all.length > 2 ? el('small', { class: 'muted' }, t('ad.order')) : '']
          : [el('p', { class: 'muted' }, t('lib.directoryNote')), find, dir]));
      // The steps sit above the paste field, so they are read in the order the page is used.
      if (this.tut().help) page.prepend(this.helpPanel());
      return [page];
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
    // The length the file will have: a remux is written while it plays, so the player is told up front.
    return { url: base, duration: (plan && plan.duration) || 0 };
  },
  async play(m, episode, stream, at, addonName) {
    const title = episode ? `${m.name} · S${episode.season} E${episode.episode}` : m.name;
    if (stream.kind === 'youtube') return YouTube.play({ videoId: stream.ytId, title, thumb: m.poster });
    let url = stream.url, remuxDur = 0;
    if (stream.kind === 'torrent') {
      url = await this.torrentUrl(stream);
      if (!url) return toast(t('lib.torNoEngine'), 8000);
      this.torrentWatch(url);
    } else if (stream.forceRemux || (typeof MediaPlan !== 'undefined' && MediaPlan.byName(stream.url))) {
      const made = await this.remuxUrl(stream);
      if (made.unsupported) return toast(t('lib.fmtNo', { v: made.unsupported.toUpperCase() }), 8000);
      if (!made.url) return toast(t('lib.playFail'), 6000);
      url = made.url;
      remuxDur = made.duration || 0;
    } else {
      url = await this.streamUrl(stream);
      if (url === stream.url) await window.sahra.mediaPrepare?.({ url, referer: new URL(url).origin + '/' });
      else {
        const problem = await this.streamProblem(url);
        if (problem) return toast(problem, 8000);
      }
    }
    const videoId = episode ? episode.id : m.id;
    if (this.override(videoId) === false) this.seenList()?.remove({ id: videoId });
    const source = { kind: 'media', url, title, image: m.poster || undefined,
      page: { url: this.pageUrl(m, videoId), title, image: m.poster || undefined, platform: this.ID, site: t('lib.title'), ...(episode ? { season: episode.season, number: episode.episode } : {}) } };
    // A stream that fails anyway gets one more try with the picture put into an MP4 - that is what fixes the
    // addons whose links do not say what is inside them.
    let triedRemux = !!stream.forceRemux;
    const onDead = (played) => {
      if (Player.source !== source) return;
      if (!triedRemux && stream.kind === 'url') { triedRemux = true; this.play(m, episode, { ...stream, forceRemux: true }, at, addonName); return; }
      toast(t('lib.playFail'), 6000);
      // Nothing ever played: back to the sources instead of a spinner that never ends.
      if (!played && App.screen === 'player') App.back();
    };
    App.startPlayback('media', source, { url, hls: stream.hls, onDead, duration: remuxDur }, at > 5 ? at : 0);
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
    const controls = Player.adapter?.controls, video = Player.adapter?.video;
    if (!controls || !video) return;
    controls.addButton('chevron', t('lib.next'), playNext);
    // A card in the last half minute; when the episode ends it counts down, unless it was cancelled.
    let card = null, timer = null, cancelled = false, count = null;
    const close = () => { clearInterval(timer); timer = null; card?.remove(); card = null; };
    const show = () => {
      if (card || cancelled || Player.source !== source) return;
      count = el('small', {}, `S${next.season} E${next.episode} · ${next.title}`);
      card = el('div', { class: 'lib-upnext' }, el('b', {}, t('lib.upNext')), count,
        el('div', { class: 'lib-btns' },
          el('button', { class: 'btn btn-sm lib-white', type: 'button', onclick: () => { close(); playNext(); } }, t('lib.playNow')),
          el('button', { class: 'btn btn-sm lib-glass', type: 'button', onclick: () => { cancelled = true; close(); } }, t('lib.cancel'))));
      controls.ui.append(card);
    };
    video.addEventListener('timeupdate', () => {
      const left = controls.dur - video.currentTime;
      if (left <= 30 && left > 0) show();
      else if (left > 30 && card) close();
    });
    video.addEventListener('ended', () => {
      show();
      if (!card || timer) return;
      let n = 10;
      const tick = () => {
        if (Player.source !== source || !card?.isConnected) return close();
        if (n <= 0) { close(); return playNext(); }
        count.textContent = `S${next.season} E${next.episode} · ${t('lib.startsIn', { n: n-- })}`;
      };
      timer = setInterval(tick, 1000);
      tick();
    });
    // Watching again or jumping back stops the count.
    video.addEventListener('play', () => { if (timer) close(); });
  },
};
