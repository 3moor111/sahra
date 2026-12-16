/* "سهرتك": the yearly recap, like Spotify Wrapped, YouTube Recap and Apple Music Replay, for everything in
 * Sahra: films, series, live channels, streaming platforms, YouTube, music and rooms with friends.
 * Full-screen pages that turn by themselves (tap the far side or press an arrow for the next one, the near
 * side for the one before, hold to pause), counting numbers, posters from TMDB, and a last page that sums
 * it up as a picture to share or save. Open any time from Settings (the year so far, like Apple Music
 * Replay); the home screen offers it from December 1 to January 31. The numbers come from activity.js. */

Object.assign(I18N.ar, {
  'wr.kicker': 'سهرتك {y}', 'wr.introTitle': 'سنة كاملة من السهر', 'wr.introSub': 'تعالى نشوف عملت إيه في سهرة السنة دي.', 'wr.introSoFar': 'لحد النهارده، {d}.',
  'wr.start': 'يلا بينا', 'wr.loading': 'بنجهز سهرتك...',
  'wr.totalKicker': 'السنة دي قضيت مع سهرة', 'wr.hours': 'ساعة', 'wr.mins': 'دقيقة',
  'wr.totalDays': 'يعني حوالي {d} يوم كامل من غير ما تقوم.', 'wr.totalSmall': 'ودي لسه البداية.',
  'wr.activeDays': 'شغلت حاجة في {n} يوم مختلف.',
  'wr.mixTitle': 'وقتك راح فين',
  'cat.movie': 'أفلام', 'cat.series': 'مسلسلات', 'cat.live': 'قنوات مباشرة', 'cat.platform': 'منصات', 'cat.youtube': 'يوتيوب', 'cat.music': 'أغاني', 'cat.video': 'فيديوهات تانية',
  'wr.seriesTitle': 'المسلسل اللي مسبتهوش', 'wr.seriesN': 'اتفرجت على {n} مسلسل السنة دي.',
  'wr.moviesTitle': 'أكتر فيلم شدّك', 'wr.moviesN': '{n} فيلم السنة دي.',
  'wr.liveTitle': 'قناتك المفضلة', 'wr.liveN': 'من {n} قناة اتفرجت عليها.',
  'wr.pfTitle': 'منصتك الأولى', 'wr.pfTop': 'وأكتر حاجة اتفرجت عليها فيها: {t}',
  'wr.ytTitle': 'يوتيوب بتاعك', 'wr.ytCh': 'أكتر قناة اتفرجت عليها', 'wr.ytN': '{n} فيديو السنة دي.',
  'wr.musicTitle': 'دقايق الأغاني', 'wr.topSong': 'أغنيتك رقم 1', 'wr.playsN': 'اتشغلت {n} مرة', 'wr.topArtists': 'أكتر فنانين سمعتهم',
  'wr.genresTitle': 'الأنواع اللي بتحبها',
  'wr.togetherTitle': 'السهرة أحلى مع الناس', 'wr.togetherSub': 'في غرف مع صحابك', 'wr.roomsN': 'في {n} غرفة', 'wr.with': 'أكتر ناس سهرت معاهم',
  'wr.rhythmTitle': 'إيقاع سنتك', 'wr.busiestMonth': 'أكتر شهر', 'wr.streak': 'أطول سلسلة', 'wr.streakN': '{n} يوم ورا بعض', 'wr.peak': 'ساعتك المفضلة', 'wr.bigDay': 'أكبر يوم',
  'wr.personaKicker': 'شخصيتك في سهرة',
  'wr.p.social': 'روح السهرة', 'wr.pd.social': 'أغلب وقتك كان مع صحابك في الغرف. السهرة من غيرك ناقصة.',
  'wr.p.owl': 'سهران الليل', 'wr.pd.owl': 'أغلب فرجتك كانت بعد نص الليل. النوم ممكن يستنى.',
  'wr.p.binger': 'ملك المسلسلات', 'wr.pd.binger': 'حلقة كمان وبس... وبعدين الموسم كله.',
  'wr.p.cinephile': 'عاشق السينما', 'wr.pd.cinephile': 'الأفلام اختيارك الأول، وذوقك واضح.',
  'wr.p.dj': 'دي جي السهرة', 'wr.pd.dj': 'الأغاني شغالة على طول، والطابور عمره ما فضي.',
  'wr.p.tuber': 'ابن يوتيوب', 'wr.pd.tuber': 'من فيديو لفيديو، وعارف كل قناة.',
  'wr.p.live': 'ابن القنوات', 'wr.pd.live': 'القنوات المباشرة بيتك، ماتش كان ولا برنامج.',
  'wr.p.explorer': 'المستكشف', 'wr.pd.explorer': 'جربت كل حاجة في سهرة: أفلام وأغاني ويوتيوب وقنوات.',
  'wr.p.starter': 'لسه بادئ', 'wr.pd.starter': 'سنتك في سهرة لسه في أولها. السنة الجاية هتبقى أكبر.',
  'wr.sumTitle': 'سهرتك {y}', 'wr.sumTime': 'الوقت كله', 'wr.sumSeries': 'أكتر مسلسل', 'wr.sumMovie': 'أكتر فيلم', 'wr.sumSong': 'أغنيتك', 'wr.sumYt': 'قناة يوتيوب', 'wr.sumLive': 'قناتك', 'wr.sumPersona': 'شخصيتك',
  'wr.share': 'شارك الصورة', 'wr.save': 'احفظ الصورة', 'wr.saved': 'اتحفظت الصورة', 'wr.again': 'من الأول', 'wr.close': 'قفل', 'wr.pause': 'إيقاف مؤقت', 'wr.next': 'اللي بعده', 'wr.prev': 'اللي قبله',
  'wr.fromDevice': 'الأرقام دي من الجهاز ده بس.', 'wr.estNote': 'جزء من وقت الأغاني اتحسب من إحصائيات الجهاز من قبل ما الملخص يبدأ.',
  'wr.empty': 'لسه مفيش حاجة كفاية لملخص {y}. اتفرج واسمع شوية وارجع.',
  'wr.bannerT': 'سهرتك {y} جاهزة', 'wr.bannerS': 'سنتك كلها في أفلام ومسلسلات وأغاني ويوتيوب', 'wr.open': 'شوفها',
  'wr.panel': 'ملخص السنة', 'wr.row': 'سهرتك: ملخص السنة', 'wr.rowSub': 'كل اللي اتفرجت عليه وسمعته السنة دي، لحد النهارده.',
  'wr.record': 'سجّل اللي بتتفرج عليه وبتسمعه عشان ملخص السنة', 'wr.recordSub': 'بيتحفظ على حسابك (أو على الجهاز ده لو مش عامل تسجيل دخول)، ومحدش غيرك يقدر يشوفه.',
  'wr.forget': 'امسح سجل الملخص', 'wr.forgetQ': 'تمسح كل سجل الملخص من حسابك ومن الجهاز ده؟ مفيش رجوع.', 'wr.forgotten': 'اتمسح سجل الملخص', 'wr.forgetFail': 'معرفناش نمسحه دلوقتي. جرب تاني.',
  'wr.cardFoot': 'سهرة · اتفرجوا مع بعض',
});
Object.assign(I18N.en, {
  'wr.kicker': 'Your {y} Sahra', 'wr.introTitle': 'A whole year of movie nights', 'wr.introSub': 'Let\'s see what you got up to in Sahra this year.', 'wr.introSoFar': 'So far, up to {d}.',
  'wr.start': 'Let\'s go', 'wr.loading': 'Getting your year ready...',
  'wr.totalKicker': 'This year you spent with Sahra', 'wr.hours': 'hours', 'wr.mins': 'minutes',
  'wr.totalDays': 'That\'s about {d} full days without getting up.', 'wr.totalSmall': 'And this is only the start.',
  'wr.activeDays': 'You played something on {n} different days.',
  'wr.mixTitle': 'Where your time went',
  'cat.movie': 'Films', 'cat.series': 'Series', 'cat.live': 'Live channels', 'cat.platform': 'Platforms', 'cat.youtube': 'YouTube', 'cat.music': 'Music', 'cat.video': 'Other videos',
  'wr.seriesTitle': 'The series you couldn\'t leave', 'wr.seriesN': 'You watched {n} series this year.',
  'wr.moviesTitle': 'The film that got you', 'wr.moviesN': '{n} films this year.',
  'wr.liveTitle': 'Your channel', 'wr.liveN': 'Out of {n} channels you watched.',
  'wr.pfTitle': 'Your top platform', 'wr.pfTop': 'And what you watched most there: {t}',
  'wr.ytTitle': 'Your YouTube', 'wr.ytCh': 'The channel you watched most', 'wr.ytN': '{n} videos this year.',
  'wr.musicTitle': 'Minutes of music', 'wr.topSong': 'Your number one song', 'wr.playsN': 'Played {n} times', 'wr.topArtists': 'Your top artists',
  'wr.genresTitle': 'What you love to watch',
  'wr.togetherTitle': 'Better together', 'wr.togetherSub': 'in rooms with your friends', 'wr.roomsN': 'across {n} rooms', 'wr.with': 'Who you watched with most',
  'wr.rhythmTitle': 'Your year\'s rhythm', 'wr.busiestMonth': 'Busiest month', 'wr.streak': 'Longest streak', 'wr.streakN': '{n} days in a row', 'wr.peak': 'Your hour', 'wr.bigDay': 'Biggest day',
  'wr.personaKicker': 'Your Sahra personality',
  'wr.p.social': 'The life of the party', 'wr.pd.social': 'Most of your time was in rooms with friends. It isn\'t a night in without you.',
  'wr.p.owl': 'The night owl', 'wr.pd.owl': 'Most of your watching happened after midnight. Sleep can wait.',
  'wr.p.binger': 'The binge-watcher', 'wr.pd.binger': 'One more episode... and then the whole season.',
  'wr.p.cinephile': 'The film lover', 'wr.pd.cinephile': 'Films come first for you, and it shows.',
  'wr.p.dj': 'The DJ', 'wr.pd.dj': 'The music never stops, and the queue is never empty.',
  'wr.p.tuber': 'The YouTube regular', 'wr.pd.tuber': 'Video after video, and you know every channel.',
  'wr.p.live': 'The live-TV fan', 'wr.pd.live': 'Live channels are home, a match or a show.',
  'wr.p.explorer': 'The explorer', 'wr.pd.explorer': 'You tried everything in Sahra: films, music, YouTube and channels.',
  'wr.p.starter': 'Just getting started', 'wr.pd.starter': 'Your Sahra year has only just begun. Next year will be bigger.',
  'wr.sumTitle': 'Your {y} Sahra', 'wr.sumTime': 'Total time', 'wr.sumSeries': 'Top series', 'wr.sumMovie': 'Top film', 'wr.sumSong': 'Top song', 'wr.sumYt': 'YouTube channel', 'wr.sumLive': 'Top channel', 'wr.sumPersona': 'Personality',
  'wr.share': 'Share picture', 'wr.save': 'Save picture', 'wr.saved': 'Picture saved', 'wr.again': 'Watch again', 'wr.close': 'Close', 'wr.pause': 'Pause', 'wr.next': 'Next', 'wr.prev': 'Back',
  'wr.fromDevice': 'These numbers are from this device only.', 'wr.estNote': 'Some music time comes from this device\'s stats from before the recap began.',
  'wr.empty': 'Not enough yet for your {y} recap. Watch and listen a while and come back.',
  'wr.bannerT': 'Your {y} Sahra is ready', 'wr.bannerS': 'Your year in films, series, music and YouTube', 'wr.open': 'See it',
  'wr.panel': 'Year in review', 'wr.row': 'Your Sahra: year in review', 'wr.rowSub': 'Everything you watched and heard this year, up to today.',
  'wr.record': 'Record what I watch and hear for the yearly recap', 'wr.recordSub': 'Kept on your account (or on this device when signed out). Only you can see it.',
  'wr.forget': 'Delete the recap record', 'wr.forgetQ': 'Delete the whole recap record from your account and this device? This can\'t be undone.', 'wr.forgotten': 'Recap record deleted', 'wr.forgetFail': 'Couldn\'t delete it right now. Try again.',
  'wr.cardFoot': 'Sahra · watch together',
});

const Wrapped = {
  MONTHS_AR: ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'],
  MONTHS_EN: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  GENRES_AR: { Action: 'أكشن', Adventure: 'مغامرة', Animation: 'أنيميشن', Comedy: 'كوميدي', Crime: 'جريمة', Documentary: 'وثائقي', Drama: 'دراما', Family: 'عائلي', Fantasy: 'فانتازيا', History: 'تاريخي', Horror: 'رعب', Music: 'موسيقى', Mystery: 'غموض', Romance: 'رومانسي', 'Science Fiction': 'خيال علمي', 'TV Movie': 'فيلم تلفزيوني', Thriller: 'إثارة', War: 'حرب', Western: 'ويسترن', 'Action & Adventure': 'أكشن ومغامرة', Kids: 'أطفال', News: 'أخبار', Reality: 'واقعي', 'Sci-Fi & Fantasy': 'خيال علمي وفانتازيا', Soap: 'دراما طويلة', Talk: 'برامج حوارية', 'War & Politics': 'حرب وسياسة' },
  SLIDE_MS: 7000,
  ov: null, slides: [], i: 0, timer: null, startAt: 0, elapsed: 0, paused: false, stats: null, from: 'account',

  get ar() { return settings.get().lang === 'ar'; },
  num(n) { return Math.round(n).toLocaleString('en-US'); },
  hoursOf(sec) { return sec / 3600; },
  monthName(m) { return (this.ar ? this.MONTHS_AR : this.MONTHS_EN)[m] || ''; },
  hourName(h) {
    if (this.ar) {
      const h12 = h % 12 || 12;
      const part = h < 5 ? 'بعد نص الليل' : h < 12 ? 'الصبح' : h < 15 ? 'الضهر' : h < 18 ? 'العصر' : 'بالليل';
      return `${h12} ${part}`;
    }
    return `${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}`;
  },
  dayName(d) {
    const dt = new Date(d + 'T12:00:00');
    return dt.toLocaleDateString(this.ar ? 'ar-EG-u-nu-latn' : 'en-US', { day: 'numeric', month: 'long' });
  },
  /** "12.5" hours or "40" minutes, with its unit. */
  timeParts(sec) {
    const h = sec / 3600;
    if (h >= 1) return { n: h >= 10 ? Math.round(h) : Math.round(h * 10) / 10, unit: t('wr.hours') };
    return { n: Math.max(1, Math.round(sec / 60)), unit: t('wr.mins') };
  },
  timeText(sec) { const p = this.timeParts(sec); return `${p.n.toLocaleString('en-US')} ${p.unit}`; },

  /* ---------- Entry points ---------- */
  mount() {
    // Settings: the recap any time (the year so far), the switch, and delete.
    const panel = $('#wrapPanel');
    if (panel) {
      $('#wrapOpen').addEventListener('click', () => this.open());
      const sw = $('#setWrapRecord');
      sw.checked = Activity.on;
      sw.addEventListener('change', () => Activity.setOn(sw.checked));
      $('#wrapForget').addEventListener('click', async () => {
        if (!confirm(t('wr.forgetQ'))) return;
        const ok = await Activity.forget().catch(() => false);
        toast(t(ok ? 'wr.forgotten' : 'wr.forgetFail'));
      });
    }
    // Home: from December 1 to January 31, once there is an hour or more to show.
    this.homeBanner();
    if (typeof Account !== 'undefined') Account.on(() => this.homeBanner());
  },

  async homeBanner() {
    const slot = $('#wrapBanner');
    if (!slot) return;
    const y = WrappedCore.seasonYear();
    if (!y || !Activity.on) { slot.classList.add('hidden'); return; }
    let s;
    try { s = WrappedCore.summarize((await Activity.yearRows(y)).rows, y); } catch { s = null; }
    if (!s || s.total < 3600) { slot.classList.add('hidden'); return; }
    slot.replaceChildren(
      el('span', { class: 'wb-glow', 'aria-hidden': 'true' }),
      el('span', { class: 'wb-year' }, String(y)),
      el('span', { class: 'wb-text' }, el('b', {}, t('wr.bannerT', { y })), el('small', {}, t('wr.bannerS'))),
      el('span', { class: 'btn btn-sm wb-btn' }, t('wr.open')),
    );
    slot.onclick = () => this.open(y);
    slot.classList.remove('hidden');
  },

  /* ---------- The story ---------- */
  async open(year) {
    if (this.ov) this.close();
    this.paused = false; this.slides = []; this.i = -1;
    const y = year || new Date().getFullYear();
    this.ov = el('div', { class: 'wrap-ov', role: 'dialog', 'aria-modal': 'true', 'aria-label': t('wr.kicker', { y }), dir: this.ar ? 'rtl' : 'ltr', tabindex: '-1' },
      el('div', { class: 'wrap-stage' }, el('div', { class: 'wrap-loading' }, el('span', { class: 'wrap-spin' }), t('wr.loading'))));
    document.body.append(this.ov);
    this.ov.focus();
    this.keyFn = (e) => this.onKey(e);
    addEventListener('keydown', this.keyFn, true);
    let data;
    try { data = await Activity.yearRows(y); } catch { data = { rows: [], from: 'device' }; }
    if (!this.ov) return;
    this.from = data.from;
    this.estimated = data.rows.some((r) => r.c === 'music' && r.m?.est && String(r.d).startsWith(String(y)));
    this.stats = WrappedCore.summarize(data.rows, y);
    await this.enrich(this.stats);
    if (!this.ov) return;
    this.years = await Activity.years().catch(() => [y]);
    this.build();
  },

  /** Posters and genres for the top films and series, from TMDB (a few seconds at most; skipped without it). */
  async enrich(s) {
    if (typeof Ratings === 'undefined' || !Ratings.tmdbReady?.()) return;
    const genre = new Map();
    const jobs = [];
    for (const [kind, list] of [['series', s.series], ['movie', s.movies], ['movie', s.platformTitles]]) {
      list.forEach((it) => {
        jobs.push(Ratings.findTitle(kind, it.title).then((hit) => {
          if (!hit) return;
          if (hit.poster) it.poster = hit.poster;
          for (const g of Ratings.genreNames(kind, hit.genreIds)) {
            const o = genre.get(g) || { name: g, sec: 0 };
            o.sec += it.sec; genre.set(g, o);
          }
        }).catch(() => {}));
      });
    }
    await Promise.race([Promise.all(jobs), new Promise((r) => setTimeout(r, 6000))]);
    s.genres = [...genre.values()].sort((a, b) => b.sec - a.sec).slice(0, 4);
  },

  build() {
    const s = this.stats;
    const stage = this.ov.querySelector('.wrap-stage');
    stage.replaceChildren();
    this.slides = s.total >= 60 ? this.makeSlides(s) : [this.emptySlide(s)];
    const bars = el('div', { class: 'wrap-bars' }, this.slides.map(() => el('i', {}, el('b'))));
    const top = el('div', { class: 'wrap-top' },
      el('span', { class: 'wrap-brand' }, icon('logo', 'wrap-logo'), t('wr.kicker', { y: s.year })),
      el('button', { class: 'wrap-ic', type: 'button', 'aria-label': t('wr.pause'), title: t('wr.pause'), onclick: (e) => { e.stopPropagation(); this.togglePause(); } }, icon(this.paused ? 'i-play' : 'i-pause')),
      el('button', { class: 'wrap-ic', type: 'button', 'aria-label': t('wr.close'), title: t('wr.close'), onclick: (e) => { e.stopPropagation(); this.close(); } }, icon('i-x')));
    const body = el('div', { class: 'wrap-body' });
    const near = el('button', { class: 'wrap-tap near', type: 'button', 'aria-label': t('wr.prev'), onclick: () => this.go(this.i - 1) });
    const far = el('button', { class: 'wrap-tap far', type: 'button', 'aria-label': t('wr.next'), onclick: () => this.go(this.i + 1) });
    stage.append(bars, top, body, near, far);
    // Hold anywhere to pause, as in stories.
    let holdT = null;
    stage.addEventListener('pointerdown', (e) => { if (e.target.closest('button:not(.wrap-tap), a, .wrap-actions')) return; holdT = setTimeout(() => { holdT = 'held'; this.setPaused(true); }, 350); });
    const up = (e) => { if (holdT === 'held') { e.preventDefault(); e.stopPropagation(); this.setPaused(false); this.suppressTap = true; setTimeout(() => { this.suppressTap = false; }, 50); } else clearTimeout(holdT); holdT = null; };
    stage.addEventListener('pointerup', up, true);
    stage.addEventListener('pointercancel', up, true);
    stage.addEventListener('click', (e) => { if (this.suppressTap && e.target.closest('.wrap-tap')) { e.stopPropagation(); e.preventDefault(); } }, true);
    this.body = body; this.bars = bars;
    this.i = -1;
    this.go(0);
  },

  go(n) {
    if (!this.ov) return;
    if (n < 0) n = 0;
    if (n >= this.slides.length) return; // the last page stays
    const prev = this.i;
    this.i = n;
    const sl = this.slides[n];
    const page = sl.build();
    page.classList.add('wrap-slide', `theme-${sl.theme}`);
    if (prev >= 0) page.classList.add(n > prev ? 'in-next' : 'in-prev');
    this.body.replaceChildren(page);
    this.ov.querySelector('.wrap-stage').dataset.theme = sl.theme;
    [...this.bars.children].forEach((b, k) => { b.classList.toggle('done', k < n); b.classList.toggle('now', k === n); b.style.setProperty('--p', k < n ? 1 : 0); });
    this.count(page);
    this.elapsed = 0; this.startAt = performance.now();
    this.last = n === this.slides.length - 1;
    this.ov.querySelector('.wrap-tap.far').classList.toggle('hidden', this.last);
    this.loop();
    // The remote or keyboard lands on the page's first button (the last page's actions).
    const firstBtn = page.querySelector('.wrap-actions button, .wrap-years button');
    if (firstBtn && document.documentElement.classList.contains('tv')) firstBtn.focus();
  },

  loop() {
    cancelAnimationFrame(this.raf);
    const bar = this.bars.children[this.i];
    const step = () => {
      if (!this.ov) return;
      if (!this.paused && !this.last) {
        const p = Math.min(1, (this.elapsed + performance.now() - this.startAt) / this.SLIDE_MS);
        bar.style.setProperty('--p', p);
        if (p >= 1) return this.go(this.i + 1);
      }
      if (this.last) bar.style.setProperty('--p', 1);
      this.raf = requestAnimationFrame(step);
    };
    this.raf = requestAnimationFrame(step);
  },
  setPaused(on) {
    if (on === this.paused) return;
    if (on) this.elapsed += performance.now() - this.startAt;
    else this.startAt = performance.now();
    this.paused = on;
    this.ov?.classList.toggle('paused', on);
    const b = this.ov?.querySelector('.wrap-top .wrap-ic');
    if (b) b.replaceChildren(icon(on ? 'i-play' : 'i-pause'));
  },
  togglePause() { this.setPaused(!this.paused); },

  onKey(e) {
    if (!this.ov) return;
    const rtl = this.ar;
    const fwd = rtl ? 'ArrowLeft' : 'ArrowRight', back = rtl ? 'ArrowRight' : 'ArrowLeft';
    const inActions = document.activeElement && document.activeElement.closest?.('.wrap-actions, .wrap-years');
    if (e.key === 'Escape' || e.key === 'GoBack' || e.key === 'BrowserBack') { e.preventDefault(); e.stopImmediatePropagation(); return this.close(); }
    if (inActions && (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowUp' || e.key === 'ArrowDown')) return; // pressing a button on the page
    if (inActions && (e.key === fwd || e.key === back)) {
      const btns = [...document.activeElement.closest('.wrap-actions, .wrap-years').querySelectorAll('button')];
      const k = btns.indexOf(document.activeElement);
      const nb = btns[k + (e.key === fwd ? 1 : -1)];
      e.preventDefault(); e.stopImmediatePropagation();
      if (nb) nb.focus(); else if (e.key === back) this.go(this.i - 1);
      return;
    }
    if (e.key === fwd || e.key === 'PageDown') { e.preventDefault(); e.stopImmediatePropagation(); this.go(this.i + 1); }
    else if (e.key === back || e.key === 'PageUp') { e.preventDefault(); e.stopImmediatePropagation(); this.go(this.i - 1); }
    else if (e.key === ' ' || e.key === 'Enter' || e.key === 'MediaPlayPause') { e.preventDefault(); e.stopImmediatePropagation(); this.togglePause(); }
    else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); e.stopImmediatePropagation(); }
  },

  close() {
    cancelAnimationFrame(this.raf);
    if (this.keyFn) removeEventListener('keydown', this.keyFn, true);
    this.ov?.remove();
    this.ov = null; this.paused = false;
  },

  /** Numbers count up as their page comes in. */
  count(page) {
    for (const n of page.querySelectorAll('[data-count]')) {
      const end = Number(n.dataset.count), dec = Number(n.dataset.dec || 0);
      const t0 = performance.now(), dur = 1400;
      const f = (now) => {
        const p = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - p, 3);
        n.textContent = (end * e).toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec });
        if (p < 1 && n.isConnected) requestAnimationFrame(f);
      };
      requestAnimationFrame(f);
    }
  },
  big(sec, cls = '') {
    const p = this.timeParts(sec);
    const dec = p.n % 1 ? 1 : 0;
    return el('div', { class: `wrap-big ${cls}` }, el('b', { 'data-count': p.n, 'data-dec': dec }, '0'), el('span', {}, p.unit));
  },
  page(...kids) { return el('div', {}, ...kids); },
  kicker(text) { return el('p', { class: 'wrap-kicker' }, text); },
  title(text) { return el('h2', { class: 'wrap-title' }, text); },
  sub(text) { return el('p', { class: 'wrap-sub' }, text); },
  poster(it, cls = '') {
    const art = it.poster || it.art;
    return el('span', { class: `wrap-poster ${cls}`, style: art ? { backgroundImage: `url("${String(art).replace(/"/g, '%22')}")` } : {} }, art ? null : el('i', {}, (it.title || '?').trim().slice(0, 1)));
  },
  list(items, { art = false, sub, start = 1 } = {}) {
    return el('ol', { class: 'wrap-list' }, items.map((it, k) => el('li', { style: { '--d': `${0.35 + k * 0.12}s` } },
      el('span', { class: 'wl-n' }, String(k + start)),
      art ? this.poster(it, 'sm') : null,
      el('span', { class: 'wl-t' }, el('b', {}, it.title), el('small', {}, sub ? sub(it) : this.timeText(it.sec))))));
  },

  makeSlides(s) {
    const S = [];
    const y = s.year;
    const now = new Date();
    const soFar = y === now.getFullYear();
    S.push({ theme: 'intro', build: () => this.page(
      el('div', { class: 'wrap-year-big' }, String(y)),
      this.title(t('wr.introTitle')),
      this.sub(t('wr.introSub')),
      soFar ? el('p', { class: 'wrap-note' }, t('wr.introSoFar', { d: this.dayName(WrappedCore.dayOf(Date.now())) })) : null,
      this.years && this.years.length > 1 ? el('div', { class: 'wrap-years' }, this.years.map((yy) => el('button', { type: 'button', class: `chip${yy === y ? ' on' : ''}`, onclick: (e) => { e.stopPropagation(); if (yy !== y) this.open(yy); } }, String(yy)))) : null,
    ) });
    S.push({ theme: 'total', build: () => {
      const days = s.total / 86400;
      return this.page(this.kicker(t('wr.totalKicker')), this.big(s.total, 'huge'),
        this.sub(days >= 1 ? t('wr.totalDays', { d: days >= 10 ? Math.round(days) : Math.round(days * 10) / 10 }) : t('wr.totalSmall')),
        s.activeDays ? el('p', { class: 'wrap-note' }, t('wr.activeDays', { n: s.activeDays })) : null);
    } });
    const cats = WrappedCore.CONTENT.filter((c) => s.byCat[c] >= 60).sort((a, b) => s.byCat[b] - s.byCat[a]);
    if (cats.length > 1) S.push({ theme: 'mix', build: () => {
      const max = s.byCat[cats[0]];
      return this.page(this.title(t('wr.mixTitle')), el('div', { class: 'wrap-mix' }, cats.map((c, k) => el('div', { class: `wm-row c-${c}`, style: { '--w': `${Math.max(6, Math.round((s.byCat[c] / max) * 100))}%`, '--d': `${0.2 + k * 0.12}s` } },
        el('span', { class: 'wm-name' }, t(`cat.${c}`)), el('span', { class: 'wm-bar' }, el('i')), el('span', { class: 'wm-val' }, `${Math.round((s.byCat[c] / s.total) * 100)}%`, el('small', {}, this.timeText(s.byCat[c])))))));
    } });
    if (s.series.length && s.series[0].sec >= 300) S.push({ theme: 'series', build: () => this.page(
      this.kicker(t('wr.seriesTitle')),
      el('div', { class: 'wrap-hero' }, this.poster(s.series[0], 'lg'), el('div', {}, el('h2', { class: 'wrap-name' }, s.series[0].title), el('p', { class: 'wrap-stat' }, this.timeText(s.series[0].sec)))),
      s.series.length > 1 ? this.list(s.series.slice(1), { art: true, start: 2 }) : null,
      el('p', { class: 'wrap-note' }, t('wr.seriesN', { n: s.counts.series })),
    ) });
    if (s.movies.length && s.movies[0].sec >= 300) S.push({ theme: 'movies', build: () => this.page(
      this.kicker(t('wr.moviesTitle')),
      el('div', { class: 'wrap-hero' }, this.poster(s.movies[0], 'lg'), el('div', {}, el('h2', { class: 'wrap-name' }, s.movies[0].title), el('p', { class: 'wrap-stat' }, this.timeText(s.movies[0].sec)))),
      s.movies.length > 1 ? this.list(s.movies.slice(1), { art: true, start: 2 }) : null,
      el('p', { class: 'wrap-note' }, t('wr.moviesN', { n: s.counts.movie })),
    ) });
    if (s.live.length && s.live[0].sec >= 300) S.push({ theme: 'live', build: () => this.page(
      this.kicker(t('wr.liveTitle')),
      el('h2', { class: 'wrap-name xl' }, s.live[0].title), this.big(s.live[0].sec),
      s.live.length > 1 ? this.list(s.live.slice(1), { start: 2 }) : null,
      el('p', { class: 'wrap-note' }, t('wr.liveN', { n: s.counts.live })),
    ) });
    if (s.platforms.length && s.platforms[0].sec >= 300) S.push({ theme: 'platform', build: () => this.page(
      this.kicker(t('wr.pfTitle')),
      el('h2', { class: 'wrap-name xl' }, s.platforms[0].title), this.big(s.platforms[0].sec),
      s.platformTitles[0] ? this.sub(t('wr.pfTop', { t: s.platformTitles[0].title })) : null,
    ) });
    if (s.byCat.youtube >= 300) S.push({ theme: 'youtube', build: () => this.page(
      this.kicker(t('wr.ytTitle')), this.big(s.byCat.youtube),
      s.ytChannels[0] ? el('div', { class: 'wrap-card' }, el('small', {}, t('wr.ytCh')), el('b', {}, s.ytChannels[0].title), el('span', {}, this.timeText(s.ytChannels[0].sec))) : null,
      s.videos.length ? this.list(s.videos.slice(0, 3)) : null,
      el('p', { class: 'wrap-note' }, t('wr.ytN', { n: s.counts.youtube })),
    ) });
    if (s.byCat.music >= 300) S.push({ theme: 'music', build: () => {
      const song = s.songs[0];
      return this.page(this.kicker(t('wr.musicTitle')),
        el('div', { class: 'wrap-big huge' }, el('b', { 'data-count': Math.round(s.byCat.music / 60) }, '0'), el('span', {}, t('wr.mins'))),
        song ? el('div', { class: 'wrap-song' }, this.poster(song, 'sq'), el('div', {}, el('small', {}, t('wr.topSong')), el('b', {}, song.title), el('span', {}, [song.artist, song.plays ? t('wr.playsN', { n: song.plays }) : ''].filter(Boolean).join(' · ')))) : null,
        s.artists.length ? el('div', { class: 'wrap-artists' }, el('small', {}, t('wr.topArtists')), el('div', {}, s.artists.map((a, k) => el('span', { class: 'chip', style: { '--d': `${0.5 + k * 0.1}s` } }, `${k + 1}. ${a.title}`)))) : null);
    } });
    if (s.genres && s.genres.length) S.push({ theme: 'genres', build: () => this.page(
      this.title(t('wr.genresTitle')),
      el('div', { class: 'wrap-genres' }, s.genres.map((g, k) => el('span', { class: `wg wg-${k}`, style: { '--d': `${0.2 + k * 0.15}s` } }, this.ar ? (this.GENRES_AR[g.name] || g.name) : g.name))),
    ) });
    if (s.roomSec >= 300) S.push({ theme: 'together', build: () => this.page(
      this.kicker(t('wr.togetherTitle')), this.big(s.roomSec, 'huge'), this.sub(t('wr.togetherSub')),
      s.rooms ? el('p', { class: 'wrap-note' }, t('wr.roomsN', { n: s.rooms })) : null,
      s.people.length ? el('div', { class: 'wrap-people' }, el('small', {}, t('wr.with')), el('div', {}, s.people.slice(0, 3).map((p, k) => el('span', { class: 'wp', style: { '--d': `${0.5 + k * 0.12}s` } }, el('i', {}, (p.title || '?').slice(0, 1)), el('b', {}, p.title), el('small', {}, this.timeText(p.sec)))))) : null,
    ) });
    if (s.activeDays >= 3 || s.busiestMonth >= 0) S.push({ theme: 'rhythm', build: () => {
      const max = Math.max(...s.months, 1);
      return this.page(this.title(t('wr.rhythmTitle')),
        el('div', { class: 'wrap-months', dir: 'ltr' }, s.months.map((m, k) => el('span', { class: k === s.busiestMonth ? 'top' : '', style: { '--h': `${Math.max(3, Math.round((m / max) * 100))}%`, '--d': `${0.1 + k * 0.05}s` }, title: this.monthName(k) }, el('i'), el('small', {}, this.monthName(k).slice(0, this.ar ? 3 : 1))))),
        el('div', { class: 'wrap-facts' },
          s.busiestMonth >= 0 ? el('div', {}, el('small', {}, t('wr.busiestMonth')), el('b', {}, this.monthName(s.busiestMonth))) : null,
          s.streak >= 2 ? el('div', {}, el('small', {}, t('wr.streak')), el('b', {}, t('wr.streakN', { n: s.streak }))) : null,
          s.peakHour >= 0 ? el('div', {}, el('small', {}, t('wr.peak')), el('b', {}, this.hourName(s.peakHour))) : null,
          s.busiestDay ? el('div', {}, el('small', {}, t('wr.bigDay')), el('b', {}, `${this.dayName(s.busiestDay.day)} · ${this.timeText(s.busiestDay.sec)}`)) : null));
    } });
    S.push({ theme: 'persona', build: () => this.page(
      this.kicker(t('wr.personaKicker')),
      el('div', { class: `wrap-persona p-${s.persona}` }, el('span', { class: 'wrap-badge' }, this.personaIcon(s.persona))),
      el('h2', { class: 'wrap-name xl' }, t(`wr.p.${s.persona}`)),
      this.sub(t(`wr.pd.${s.persona}`)),
    ) });
    S.push({ theme: 'summary', build: () => this.summaryPage(s) });
    return S;
  },

  personaIcon(p) {
    return icon({ social: 'i-users', owl: 'i-moon', binger: 'i-tv', cinephile: 'i-star', dj: 'i-music', tuber: 'i-play', live: 'i-radio', explorer: 'i-sync', starter: 'i-plus' }[p] || 'i-star', 'ic');
  },

  /** The summary rows, for the last page and the picture. */
  summaryRows(s) {
    const rows = [[t('wr.sumTime'), this.timeText(s.total)]];
    if (s.series[0]) rows.push([t('wr.sumSeries'), s.series[0].title]);
    if (s.movies[0]) rows.push([t('wr.sumMovie'), s.movies[0].title]);
    if (s.songs[0]) rows.push([t('wr.sumSong'), s.songs[0].title]);
    if (rows.length < 5 && s.ytChannels[0]) rows.push([t('wr.sumYt'), s.ytChannels[0].title]);
    if (rows.length < 5 && s.live[0]) rows.push([t('wr.sumLive'), s.live[0].title]);
    rows.push([t('wr.sumPersona'), t(`wr.p.${s.persona}`)]);
    return rows.slice(0, 6);
  },

  summaryPage(s) {
    const busy = (b) => { b.disabled = true; setTimeout(() => { b.disabled = false; }, 1500); };
    return this.page(
      el('div', { class: 'wrap-sum' },
        el('div', { class: 'ws-head' }, el('span', { class: 'ws-year' }, String(s.year)), el('b', {}, t('wr.sumTitle', { y: s.year }))),
        el('dl', {}, this.summaryRows(s).map(([k, v], i) => el('div', { style: { '--d': `${0.15 + i * 0.1}s` } }, el('dt', {}, k), el('dd', {}, v))))),
      this.from === 'device' ? el('p', { class: 'wrap-note' }, t('wr.fromDevice')) : null,
      this.estimated ? el('p', { class: 'wrap-note' }, t('wr.estNote')) : null,
      el('div', { class: 'wrap-actions' },
        el('button', { class: 'btn btn-primary', type: 'button', onclick: (e) => { e.stopPropagation(); busy(e.currentTarget); this.sharePicture(s); } }, icon('i-share'), el('span', {}, t(document.documentElement.classList.contains('android') ? 'wr.share' : 'wr.save'))),
        el('button', { class: 'btn', type: 'button', onclick: (e) => { e.stopPropagation(); this.go(0); } }, icon('i-repeat'), el('span', {}, t('wr.again'))),
        el('button', { class: 'btn btn-ghost', type: 'button', onclick: (e) => { e.stopPropagation(); this.close(); } }, t('wr.close'))),
    );
  },

  emptySlide(s) {
    return { theme: 'intro', build: () => this.page(el('div', { class: 'wrap-year-big' }, String(s.year)), this.sub(t('wr.empty', { y: s.year })),
      el('div', { class: 'wrap-actions' }, el('button', { class: 'btn', type: 'button', onclick: (e) => { e.stopPropagation(); this.close(); } }, t('wr.close')))) };
  },

  /* ---------- The picture to share ---------- */
  async picture(s) {
    const W = 1080, H = 1920;
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d');
    try { await document.fonts.load('700 64px "Readex Pro"'); await document.fonts.load('400 40px "Readex Pro"'); } catch {}
    const bg = g.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#1b0b3a'); bg.addColorStop(0.55, '#5b1660'); bg.addColorStop(1, '#e0322a');
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    // Soft circles, like the pages.
    for (const [x, y, r, a] of [[880, 260, 360, 0.22], [160, 1500, 420, 0.18], [700, 1100, 240, 0.12]]) {
      const rg = g.createRadialGradient(x, y, 0, x, y, r);
      rg.addColorStop(0, `rgba(255,190,120,${a})`); rg.addColorStop(1, 'rgba(255,190,120,0)');
      g.fillStyle = rg; g.fillRect(0, 0, W, H);
    }
    const rtl = this.ar;
    g.direction = rtl ? 'rtl' : 'ltr';
    g.textAlign = rtl ? 'right' : 'left';
    const X = rtl ? W - 96 : 96;
    const font = (w, px) => `${w} ${px}px "Readex Pro", "Segoe UI", Tahoma, sans-serif`;
    const fit = (text, w, px, max) => { let p = px; g.font = font(w, p); while (g.measureText(text).width > max && p > 26) { p -= 2; g.font = font(w, p); } return text; };
    g.fillStyle = 'rgba(255,255,255,.85)'; g.font = font(600, 46); g.fillText(rtl ? 'سهرة' : 'Sahra', X, 170);
    g.fillStyle = '#fff'; g.font = font(800, 220); g.fillText(String(s.year), X, 420);
    g.font = font(700, 70); fit(t('wr.sumTitle', { y: s.year }), 700, 70, W - 192); g.fillText(t('wr.sumTitle', { y: s.year }), X, 530);
    let yy = 700;
    for (const [k, v] of this.summaryRows(s)) {
      g.fillStyle = 'rgba(255,255,255,.62)'; g.font = font(500, 38); g.fillText(k, X, yy);
      g.fillStyle = '#fff'; fit(v, 700, 62, W - 192); g.fillText(v, X, yy + 74);
      yy += 182;
    }
    g.fillStyle = 'rgba(255,255,255,.7)'; g.font = font(500, 36); g.fillText(t('wr.cardFoot'), X, H - 110);
    return c.toDataURL('image/png');
  },

  async sharePicture(s) {
    let data;
    try { data = await this.picture(s); } catch { return toast(t('wr.forgetFail')); }
    const name = `Sahra-${s.year}.png`;
    try {
      if (window.sahra?.saveImage) {
        const r = await window.sahra.saveImage(data, name);
        if (r?.ok && !r.shared) toast(t('wr.saved'));
        return;
      }
    } catch { /* fall through to a download */ }
    const a = el('a', { href: data, download: name });
    document.body.append(a); a.click(); a.remove();
  },
};
