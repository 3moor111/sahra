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
  'wr.activeDays': 'شغلت حاجة في {n} يوم من السنة.',
  'wr.mixTitle': 'وقتك راح فين',
  'cat.movie': 'أفلام', 'cat.series': 'مسلسلات', 'cat.live': 'قنوات مباشرة', 'cat.platform': 'منصات', 'cat.youtube': 'يوتيوب', 'cat.music': 'أغاني', 'cat.video': 'فيديوهات تانية',
  'wr.seriesTitle': 'المسلسل اللي مسبتهوش', 'wr.seriesN': 'اتفرجت على {n} مسلسل السنة دي.',
  'wr.moviesTitle': 'أكتر فيلم شدّك', 'wr.moviesN': '{n} فيلم السنة دي.',
  'wr.liveTitle': 'قناتك المفضلة', 'wr.live': 'مباشر', 'wr.pfTopK': 'أكتر حاجة اتفرجت عليها هناك', 'wr.onDays': 'على مدار {n} يوم', 'wr.liveN': 'من {n} قناة اتفرجت عليها.',
  'wr.pfTitle': 'منصتك الأولى', 'wr.pfTop': 'وأكتر حاجة اتفرجت عليها فيها: {t}',
  'wr.ytTitle': 'يوتيوب بتاعك', 'wr.ytCh': 'أكتر قناة اتفرجت عليها', 'wr.ytN': '{n} فيديو السنة دي.',
  'wr.musicTitle': 'دقايق الأغاني', 'wr.topSong': 'أغنيتك رقم 1', 'wr.playsN': 'اتشغلت {n} مرة', 'wr.topArtists': 'أكتر فنانين سمعتهم',
  'wr.genresTitle': 'الأنواع اللي بتحبها',
  'wr.seriesCount': 'عدد المسلسلات', 'wr.episodes': 'حلقات اتفرجت عليها', 'wr.binge': 'أطول قعدة على أول مسلسل',
  'wr.filmCount': 'عدد الأفلام', 'wr.filmHours': 'وقت الأفلام كله', 'wr.rewatched': 'أفلام اتفرجت عليها تاني', 'wr.rewatchedN': '{n} فيلم', 'wr.longNight': 'أطول سهرة أفلام',
  'wr.channelsCount': 'عدد القنوات', 'wr.liveDays': 'أيام فتحت فيها قنوات', 'wr.daysN': '{n} يوم', 'wr.when': 'أكتر وقت بتتفرج فيه',
  'wr.pfTitlesN': 'اتفرجت هناك على {n} حاجة.', 'wr.pfOthers': 'ومنصات تانية',
  'wr.ytVideos': 'فيديوهات', 'wr.ytChannels': 'قنوات', 'wr.ytChTitle': 'أكتر قنوات اتفرجت عليها', 'wr.videosN': '{n} فيديو', 'wr.ytChN': 'من {n} قناة اتفرجت منها السنة دي.', 'wr.ytVidTitle': 'أكتر فيديوهات اتفرجت عليها',
  'wr.songsCount': 'أغاني مختلفة', 'wr.artistsCount': 'فنانين', 'wr.musicMonth': 'أكتر شهر سمعت فيه', 'wr.musicDays': 'أيام شغلت فيها أغاني',
  'wr.onRepeat': 'على الريبيت', 'wr.repeatN': 'سمعتها {n} مرات في يوم واحد ({d})',
  'wr.topSongs': 'أغانيك الأكتر سماعًا', 'wr.artist1': 'فنانك رقم 1', 'wr.songsN': '{n} أغنية ليه سمعتها', 'wr.mostTheirs': 'أكتر واحدة: {t}',
  'wr.clockTitle': 'إمتى بتسمع أغاني', 'wr.musicPeak': 'ساعتك للأغاني: {h}', 'wr.found': 'اكتشفت {n} أغنية جديدة السنة دي', 'wr.foundTop': 'أكتر شهر اكتشفت فيه: {m} ({n} أغنية)',
  'wr.part.morning': 'الصبح', 'wr.part.afternoon': 'الضهر والعصر', 'wr.part.evening': 'بالليل', 'wr.part.night': 'بعد نص الليل',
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
  'wr.bannerT': 'سهرتك {y} جاهزة', 'wr.bannerS': 'سنتك كلها في أفلام ومسلسلات وأغاني ويوتيوب', 'wr.open': 'شوفها', 'wr.hideBanner': 'إخفاء', 'wr.bannerHidden': 'اتخفت. تقدر تفتح سهرتك من الإعدادات.', 'wr.undo': 'تراجع',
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
  'wr.liveTitle': 'Your channel', 'wr.live': 'LIVE', 'wr.pfTopK': 'What you watched most there', 'wr.onDays': 'on {n} different days', 'wr.liveN': 'Out of {n} channels you watched.',
  'wr.pfTitle': 'Your top platform', 'wr.pfTop': 'And what you watched most there: {t}',
  'wr.ytTitle': 'Your YouTube', 'wr.ytCh': 'The channel you watched most', 'wr.ytN': '{n} videos this year.',
  'wr.musicTitle': 'Minutes of music', 'wr.topSong': 'Your number one song', 'wr.playsN': 'Played {n} times', 'wr.topArtists': 'Your top artists',
  'wr.genresTitle': 'What you love to watch',
  'wr.seriesCount': 'Series', 'wr.episodes': 'Episodes watched', 'wr.binge': 'Longest sitting with your top series',
  'wr.filmCount': 'Films', 'wr.filmHours': 'All your film time', 'wr.rewatched': 'Watched again', 'wr.rewatchedN': '{n} films', 'wr.longNight': 'Longest film night',
  'wr.channelsCount': 'Channels', 'wr.liveDays': 'Days with live TV', 'wr.daysN': '{n} days', 'wr.when': 'When you watch most',
  'wr.pfTitlesN': 'You watched {n} different things there.', 'wr.pfOthers': 'And other platforms',
  'wr.ytVideos': 'Videos', 'wr.ytChannels': 'Channels', 'wr.ytChTitle': 'The channels you watched most', 'wr.videosN': '{n} videos', 'wr.ytChN': 'Out of {n} channels you watched this year.', 'wr.ytVidTitle': 'The videos you watched most',
  'wr.songsCount': 'Different songs', 'wr.artistsCount': 'Artists', 'wr.musicMonth': 'Top month for music', 'wr.musicDays': 'Days with music',
  'wr.onRepeat': 'On repeat', 'wr.repeatN': 'Played {n} times in one day ({d})',
  'wr.topSongs': 'Your top songs', 'wr.artist1': 'Your number one artist', 'wr.songsN': '{n} of their songs', 'wr.mostTheirs': 'Most played: {t}',
  'wr.clockTitle': 'When you listen', 'wr.musicPeak': 'Your music hour: {h}', 'wr.found': 'You found {n} new songs this year', 'wr.foundTop': 'Your top month for new music: {m} ({n} songs)',
  'wr.part.morning': 'Morning', 'wr.part.afternoon': 'Afternoon', 'wr.part.evening': 'Evening', 'wr.part.night': 'Late night',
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
  'wr.bannerT': 'Your {y} Sahra is ready', 'wr.bannerS': 'Your year in films, series, music and YouTube', 'wr.open': 'See it', 'wr.hideBanner': 'Hide', 'wr.bannerHidden': 'Hidden. You can still open your recap from Settings.', 'wr.undo': 'Undo',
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
  /** t() with counted nouns said the way people say them: "أغنيتين", "6 أغاني", "1 video". */
  tt(key, params) { return this.plur(t(key, params)); },
  AR_N: {
    'ساعة': ['ساعة واحدة', 'ساعتين', 'ساعات', 'ساعة'], 'دقيقة': ['دقيقة واحدة', 'دقيقتين', 'دقايق', 'دقيقة'],
    'يوم': ['يوم واحد', 'يومين', 'أيام', 'يوم'], 'مرة': ['مرة واحدة', 'مرتين', 'مرات', 'مرة'], 'مرات': ['مرة واحدة', 'مرتين', 'مرات', 'مرة'],
    'أغنية': ['أغنية واحدة', 'أغنيتين', 'أغاني', 'أغنية'], 'فيديو': ['فيديو واحد', 'فيديوهين', 'فيديوهات', 'فيديو'],
    'قناة': ['قناة واحدة', 'قناتين', 'قنوات', 'قناة'], 'فيلم': ['فيلم واحد', 'فيلمين', 'أفلام', 'فيلم'], 'مسلسل': ['مسلسل واحد', 'مسلسلين', 'مسلسلات', 'مسلسل'],
    'غرفة': ['غرفة واحدة', 'غرفتين', 'غرف', 'غرفة'], 'حاجة': ['حاجة واحدة', 'حاجتين', 'حاجات', 'حاجة'], 'فنان': ['فنان واحد', 'فنانين', 'فنانين', 'فنان'],
  },
  EN_ONE: { hours: 'hour', minutes: 'minute', days: 'day', videos: 'video', songs: 'song', films: 'film', channels: 'channel', times: 'time', rooms: 'room', things: 'thing', 'different days': 'different day', 'different things': 'different thing' },
  plur(text) {
    const s = String(text);
    if (this.ar) {
      return s.replace(/(^|[^\d.,])(\d[\d,]*) (ساعة|دقيقة|يوم|مرة|مرات|أغنية|فيديو|قناة|فيلم|مسلسل|غرفة|حاجة|فنان)(?=$|[\s.,·)،])/g, (m, pre, num, w) => {
        const n = Number(num.replace(/,/g, '')), f = this.AR_N[w];
        if (n === 1) return pre + f[0];
        if (n === 2) return pre + f[1];
        return `${pre}${num} ${n >= 3 && n <= 10 ? f[2] : f[3]}`;
      });
    }
    return s.replace(/(^|[^\d.,])1 (different days|different things|hours|minutes|days|videos|songs|films|channels|times|rooms|things)\b/g, (m, pre, w) => `${pre}1 ${this.EN_ONE[w]}`);
  },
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
    if (h >= 1) return { n: h >= 10 ? Math.round(h) : Math.round(h * 10) / 10, unit: this.tt('wr.hours') };
    return { n: Math.max(1, Math.round(sec / 60)), unit: this.tt('wr.mins') };
  },
  timeText(sec) { const p = this.timeParts(sec); return this.plur(`${p.n.toLocaleString('en-US')} ${p.unit}`); },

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
        if (!confirm(this.tt('wr.forgetQ'))) return;
        const ok = await Activity.forget().catch(() => false);
        toast(t(ok ? 'wr.forgotten' : 'wr.forgetFail'));
      });
    }
    // Home: from December 1 to January 31, once there is an hour or more to show.
    this.homeBanner();
    if (typeof Account !== 'undefined') Account.on(() => this.homeBanner());
    // Closed on another device: gone here too.
    if (typeof UserDocs !== 'undefined') UserDocs.on('dismissed', () => this.homeBanner());
  },

  /** The X on the home banner: this year's banner stays hidden, on every device of the account. */
  bannerKey: (y) => 'wrap-banner-' + y,
  bannerClosed(y) {
    try { if (typeof UserDocs !== 'undefined' && UserDocs.list('dismissed').has({ id: this.bannerKey(y) })) return true; } catch {}
    try { return localStorage.getItem('sahra.wrapBannerClosed') === String(y); } catch { return false; }
  },
  closeBanner(y) {
    const key = { id: this.bannerKey(y) };
    try { localStorage.setItem('sahra.wrapBannerClosed', String(y)); } catch {}
    try { if (typeof UserDocs !== 'undefined') UserDocs.list('dismissed').add(key); } catch {}
    $('#wrapBanner')?.classList.add('hidden');
    toast(this.tt('wr.bannerHidden'), 7000, { label: this.tt('wr.undo'), onclick: () => {
      try { localStorage.removeItem('sahra.wrapBannerClosed'); } catch {}
      try { if (typeof UserDocs !== 'undefined') UserDocs.list('dismissed').remove(key); } catch {}
      this.homeBanner();
    } });
  },

  async homeBanner() {
    const slot = $('#wrapBanner');
    if (!slot) return;
    const y = WrappedCore.seasonYear();
    if (!y || !Activity.on || this.bannerClosed(y)) { slot.classList.add('hidden'); return; }
    let s;
    try { s = WrappedCore.summarize((await Activity.yearRows(y)).rows, y); } catch { s = null; }
    if (!s || s.total < 3600) { slot.classList.add('hidden'); return; }
    slot.replaceChildren(
      el('span', { class: 'wb-glow', 'aria-hidden': 'true' }),
      el('span', { class: 'wb-year' }, String(y)),
      el('span', { class: 'wb-text' }, el('b', {}, this.tt('wr.bannerT', { y })), el('small', {}, this.tt('wr.bannerS'))),
      el('span', { class: 'btn btn-sm wb-btn' }, this.tt('wr.open')),
      el('span', { class: 'wb-close', role: 'button', tabindex: '0', title: this.tt('wr.hideBanner'), 'aria-label': this.tt('wr.hideBanner'),
        onclick: (e) => { e.stopPropagation(); this.closeBanner(y); },
        onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); this.closeBanner(y); } } },
        icon('i-x', 'ic')),
    );
    slot.onclick = () => this.open(y);
    slot.classList.remove('hidden');
  },

  /* ---------- The story ---------- */
  async open(year) {
    if (this.ov) this.close();
    this.paused = false; this.slides = []; this.i = -1;
    const y = year || new Date().getFullYear();
    this.ov = el('div', { class: 'wrap-ov', role: 'dialog', 'aria-modal': 'true', 'aria-label': this.tt('wr.kicker', { y }), dir: this.ar ? 'rtl' : 'ltr', tabindex: '-1' },
      el('div', { class: 'wrap-stage' }, el('div', { class: 'wrap-loading' }, el('span', { class: 'wrap-spin' }), this.tt('wr.loading'))));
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
    for (const [cat, list] of [['youtube', s.videos], ['music', s.songs], ['series', s.series], ['movie', s.movies], ['platform', s.platformTitles], ['live', s.live]]) list.forEach((it) => { it.cat = cat; });
    // An artist's picture: the cover of their most played song.
    s.artists.forEach((a) => { const song = s.songs.find((x) => x.artist && x.artist.toLowerCase() === a.title.toLowerCase()); a.pic = this.img(a.top ? { ...a.top, cat: 'music' } : null) || (song ? this.img(song) : ''); });
    const genre = new Map();
    if (typeof Ratings !== 'undefined' && Ratings.tmdbReady?.()) {
      const jobs = [];
      for (const [kind, list] of [['series', s.series], ['movie', s.movies], ['movie', s.platformTitles]]) {
        list.forEach((it) => {
          jobs.push(Ratings.findTitle(kind, it.title).then((hit) => {
            if (!hit) return;
            if (hit.poster) it.poster = hit.poster;
            if (hit.backdrop) it.backdrop = hit.backdrop;
            for (const g of Ratings.genreNames(kind, hit.genreIds)) {
              const o = genre.get(g) || { name: g, sec: 0, pics: [] };
              o.sec += it.sec; if (hit.poster && o.pics.length < 6) o.pics.push(hit.poster); genre.set(g, o);
            }
          }).catch(() => {}));
        });
      }
      await Promise.race([Promise.all(jobs), new Promise((r) => setTimeout(r, 6000))]);
    }
    s.genres = [...genre.values()].sort((a, b) => b.sec - a.sec).slice(0, 4);
    // Every picture of the year, for the walls behind the first and last pages.
    const seen = new Set();
    s.wall = [];
    for (const list of [s.series, s.movies, s.songs, s.videos, s.platformTitles, s.live]) {
      for (const it of list) { const u = this.img(it); if (u && !seen.has(u)) { seen.add(u); s.wall.push(u); } }
    }
    this.preload([...s.wall, ...[s.series[0], s.movies[0]].map((it) => it?.backdrop).filter(Boolean)]);
  },

  /** A thing's picture: its poster, cover, channel logo, or the YouTube thumbnail of a video or song. */
  img(it) {
    if (!it) return '';
    const u = it.poster || it.img || it.art || it.pic;
    if (u) return this.noBars(u);
    if ((it.cat === 'youtube' || it.cat === 'music') && /^[\w-]{11}$/.test(it.key || '')) return `https://i.ytimg.com/vi/${it.key}/mqdefault.jpg`;
    return '';
  },
  /** YouTube's 4:3 thumbnails carry black bars above and below the picture; its 16:9 one has none. */
  noBars(u) {
    return String(u).replace(/^(https?:\/\/i\d?\.ytimg\.com\/vi(?:_webp)?\/[\w-]{11}\/)(?:hq|sd)?(?:default|0)\.(?:jpg|webp)(\?.*)?$/, '$1mqdefault.jpg');
  },
  /** Warm the pictures up so each page opens with them already there. */
  preload(urls) { this._pre = urls.slice(0, 40).map((u) => { const i = new Image(); i.decoding = 'async'; i.src = u; return i; }); },
  bgUrl(u) { return `url("${String(u).replace(/["\\\n]/g, '')}")`; },

  build() {
    const s = this.stats;
    const stage = this.ov.querySelector('.wrap-stage');
    stage.replaceChildren();
    this.slides = s.total >= 60 ? this.makeSlides(s) : [this.emptySlide(s)];
    const bars = el('div', { class: 'wrap-bars' }, this.slides.map(() => el('i', {}, el('b'))));
    const top = el('div', { class: 'wrap-top' },
      el('span', { class: 'wrap-brand' }, icon('logo', 'wrap-logo'), this.tt('wr.kicker', { y: s.year })),
      el('button', { class: 'wrap-ic', type: 'button', 'aria-label': this.tt('wr.pause'), title: this.tt('wr.pause'), onclick: (e) => { e.stopPropagation(); this.togglePause(); } }, icon(this.paused ? 'i-play' : 'i-pause')),
      el('button', { class: 'wrap-ic', type: 'button', 'aria-label': this.tt('wr.close'), title: this.tt('wr.close'), onclick: (e) => { e.stopPropagation(); this.close(); } }, icon('i-x')));
    const scene = el('div', { class: 'wrap-scenes', 'aria-hidden': 'true' });
    const body = el('div', { class: 'wrap-body' });
    const near = el('button', { class: 'wrap-tap near', type: 'button', 'aria-label': this.tt('wr.prev'), onclick: () => this.go(this.i - 1) });
    const far = el('button', { class: 'wrap-tap far', type: 'button', 'aria-label': this.tt('wr.next'), onclick: () => this.go(this.i + 1) });
    stage.append(scene, bars, top, body, near, far);
    this.scenes = scene;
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
    // The picture behind the page fades in over the last one.
    const sc = el('div', { class: `wrap-scene sc-${sl.theme}` });
    try { const kids = sl.scene ? sl.scene() : null; if (kids) sc.append(...[].concat(kids).filter(Boolean)); } catch (e) { console.warn(e); }
    for (const old of [...this.scenes.children]) { old.classList.add('out'); setTimeout(() => old.remove(), 700); }
    this.scenes.append(sc);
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
    const art = this.img(it);
    return el('span', { class: `wrap-poster ${cls}${art ? '' : ' none'}`, style: art ? { backgroundImage: this.bgUrl(art) } : {} }, art ? null : this.glyph(this.CAT_GLYPH[it.cat] || 'film'));
  },
  list(items, { art = false, sub, start = 1, wide = false, dense = false, round = false, sq = false, pic = null } = {}) {
    return el('ol', { class: `wrap-list${dense ? ' dense' : ''}` }, items.map((it, k) => el('li', { style: { '--d': `${0.35 + k * 0.12}s` } },
      el('span', { class: 'wl-n' }, String(k + start)),
      art ? this.poster(pic ? { title: it.title, poster: pic(it) } : it, `sm${wide ? ' wide' : ''}${round ? ' round' : ''}${sq ? ' sq' : ''}`) : null,
      el('span', { class: 'wl-t' }, el('b', { dir: 'auto' }, it.title), el('small', {}, sub ? sub(it) : this.timeText(it.sec))))));
  },

  /** Two to four small facts in a grid; rows that are null are left out. */
  facts(rows) {
    const list = (rows || []).filter(Boolean);
    return list.length ? el('div', { class: 'wrap-facts' }, list.map(([k, v, more], i) => el('div', { style: { '--d': `${0.5 + i * 0.1}s` } }, el('small', {}, k), el('b', {}, v), more ? el('small', { class: 'fs' }, more) : null))) : null;
  },
  /** The part of the day with the most time: morning, afternoon, evening or late night. */
  partName(parts) {
    if (!parts) return '';
    const best = Object.entries(parts).sort((a, b) => b[1] - a[1])[0];
    return best && best[1] > 0 ? t(`wr.part.${best[0]}`) : '';
  },

  /* ---------- What stands behind each page: pictures of what was watched, and a pattern that fits ---------- */
  GLYPHS: {
    film: '<rect x="3" y="9" width="18" height="11" rx="2"/><path d="M3 9l1.6-4.2 16.2-1.6L21 7.5 3 9zM8.2 4.4l1.9 4M13.6 3.8l1.9 4.1"/>',
    tv: '<rect x="2.5" y="6" width="19" height="13" rx="2.5"/><path d="M8.5 22h7M8.5 2.5L12 6l3.5-3.5"/>',
    live: '<circle cx="12" cy="12" r="2.2"/><path d="M7.8 16.2a6 6 0 0 1 0-8.4M16.2 7.8a6 6 0 0 1 0 8.4M4.9 19.1a10 10 0 0 1 0-14.2M19.1 4.9a10 10 0 0 1 0 14.2"/>',
    screen: '<rect x="2" y="4" width="20" height="13" rx="2"/><path d="M8 21h8M10.2 7.8l4.6 2.7-4.6 2.7z"/>',
    play: '<rect x="2" y="5" width="20" height="14" rx="4.5"/><path d="M10 9l5.2 3-5.2 3z" fill="currentColor"/>',
    note: '<path d="M9 18V5.5l11-2.2v12.4"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="15.7" r="3"/>',
    video: '<rect x="2" y="6" width="13" height="12" rx="2"/><path d="M15 10.2l5.5-3.2v10l-5.5-3.2z"/>',
    popcorn: '<path d="M5.5 9.5L7.2 21h9.6l1.7-11.5z"/><path d="M5.5 9.5a2.6 2.6 0 0 1 2.8-4.3 3.4 3.4 0 0 1 6.6-.6 2.6 2.6 0 0 1 3.6 4.9M10 9.5l.5 11.5M14 9.5l-.5 11.5"/>',
    spark: '<path d="M12 2.5l1.9 6.2 6.6 1.3-6.6 1.9L12 21.5l-1.9-9.6-6.6-1.9 6.6-1.3z" fill="currentColor" stroke="none"/>',
    heart: '<path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.3 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z"/>',
  },
  CAT_GLYPH: { movie: 'film', series: 'tv', live: 'live', platform: 'screen', youtube: 'play', music: 'note', video: 'video' },
  glyph(name, cls = '') {
    const n = document.createElement('span');
    n.className = `wg-ic ${cls}`;
    n.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${this.GLYPHS[name] || this.GLYPHS.spark}</svg>`;
    return n;
  },
  rnd(i) { const x = Math.sin(i * 12.9898 + 78.233) * 43758.5453; return x - Math.floor(x); },
  shade(kind = '') { return el('div', { class: `sc-shade ${kind}` }); },
  /** A tilted wall of pictures, its columns drifting up and down. */
  wall(urls, { cols = 4, wide = false, faint = false } = {}) {
    if (!urls || !urls.length) return null;
    const per = wide ? 7 : 5;
    const list = []; while (list.length < cols * per) list.push(...urls);
    return el('div', { class: `sc-wall${wide ? ' wide' : ''}${faint ? ' faint' : ''}`, style: { '--cols': cols } },
      Array.from({ length: cols }, (_, c) => el('div', { class: 'col', style: { '--i': c } },
        // twice, so the drift loops without a seam
        [...list.slice(c * per, c * per + per), ...list.slice(c * per, c * per + per)].map((u) => el('span', { style: { backgroundImage: this.bgUrl(u) } })))));
  },
  /** One big picture filling the page (a backdrop or a cover), slowly zooming. */
  backdrop(url, { blur = false } = {}) {
    if (!url) return null;
    return el('div', { class: `sc-bd${blur ? ' blur' : ''}`, style: { backgroundImage: this.bgUrl(url) } });
  },
  floaters(names, n = 12) {
    return el('div', { class: 'sc-float' }, Array.from({ length: n }, (_, i) => {
      const g = this.glyph(names[i % names.length]);
      g.style.setProperty('--x', `${Math.round(this.rnd(i + 1) * 92)}%`);
      g.style.setProperty('--y', `${Math.round(this.rnd(i + 31) * 92)}%`);
      g.style.setProperty('--r', `${Math.round(this.rnd(i + 61) * 70 - 35)}deg`);
      g.style.setProperty('--s', (0.7 + this.rnd(i + 91) * 1.1).toFixed(2));
      g.style.setProperty('--d', `${(-this.rnd(i + 7) * 9).toFixed(1)}s`);
      return g;
    }));
  },
  stars(n = 26) {
    return el('div', { class: 'sc-stars' }, Array.from({ length: n }, (_, i) => el('i', { style: { left: `${(this.rnd(i + 3) * 100).toFixed(1)}%`, top: `${(this.rnd(i + 43) * 100).toFixed(1)}%`, '--s': `${(1 + this.rnd(i + 83) * 2.4).toFixed(1)}px`, '--d': `${(-this.rnd(i + 5) * 4).toFixed(1)}s` } })));
  },
  filmStrip() { return [el('div', { class: 'sc-film top' }), el('div', { class: 'sc-film bottom' })]; },
  clock() {
    const n = document.createElement('div');
    n.className = 'sc-clock';
    let ticks = '';
    for (let k = 0; k < 60; k++) ticks += `<line x1="100" y1="${k % 5 ? 12 : 6}" x2="100" y2="${k % 5 ? 18 : 24}" transform="rotate(${k * 6} 100 100)"/>`;
    n.innerHTML = `<svg viewBox="0 0 200 200"><circle cx="100" cy="100" r="96"/>${ticks}<line class="h" x1="100" y1="100" x2="100" y2="48"/><line class="m" x1="100" y1="100" x2="100" y2="22"/><circle cx="100" cy="100" r="5" fill="currentColor"/></svg>`;
    return n;
  },
  eq(n = 26) { return el('div', { class: 'sc-eq' }, Array.from({ length: n }, (_, i) => el('i', { style: { '--h': `${Math.round(25 + this.rnd(i + 11) * 75)}%`, '--d': `${(-this.rnd(i + 13) * 1.2).toFixed(2)}s` } }))); },
  platformOf(name) {
    const list = typeof PLATFORMS !== 'undefined' ? PLATFORMS : [];
    const k = String(name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    return list.find((p) => p.id === k || p.name.toLowerCase().replace(/[^a-z0-9]/g, '') === k) || null;
  },
  platformLogo(p) { return p && typeof platformIcon === 'function' ? platformIcon(p) : ''; },

  makeSlides(s) {
    const S = [];
    const y = s.year;
    const now = new Date();
    const soFar = y === now.getFullYear();
    const wall = s.wall || [];
    S.push({ theme: 'intro', scene: () => [wall.length >= 3 ? this.wall(wall, { cols: 4 }) : this.floaters(['film', 'tv', 'note', 'play', 'live', 'popcorn'], 16), this.stars(20), this.shade('strong')], build: () => this.page(
      el('div', { class: 'wrap-year-big' }, String(y)),
      this.title(this.tt('wr.introTitle')),
      this.sub(this.tt('wr.introSub')),
      soFar ? el('p', { class: 'wrap-note' }, this.tt('wr.introSoFar', { d: this.dayName(WrappedCore.dayOf(Date.now())) })) : null,
      this.years && this.years.length > 1 ? el('div', { class: 'wrap-years' }, this.years.map((yy) => el('button', { type: 'button', class: `chip${yy === y ? ' on' : ''}`, onclick: (e) => { e.stopPropagation(); if (yy !== y) this.open(yy); } }, String(yy)))) : null,
    ) });
    S.push({ theme: 'total', scene: () => [this.clock(), this.floaters(['film', 'tv', 'note', 'play', 'live'], 10)], build: () => {
      const days = s.total / 86400;
      return this.page(this.kicker(this.tt('wr.totalKicker')), this.big(s.total, 'huge'),
        this.sub(days >= 1 ? this.tt('wr.totalDays', { d: days >= 10 ? Math.round(days) : Math.round(days * 10) / 10 }) : this.tt('wr.totalSmall')),
        s.activeDays ? el('p', { class: 'wrap-note' }, this.tt('wr.activeDays', { n: s.activeDays })) : null);
    } });
    const cats = WrappedCore.CONTENT.filter((c) => s.byCat[c] >= 60).sort((a, b) => s.byCat[b] - s.byCat[a]);
    if (cats.length > 1) S.push({ theme: 'mix', scene: () => this.floaters(cats.map((c) => this.CAT_GLYPH[c]), 18), build: () => {
      const max = s.byCat[cats[0]];
      return this.page(this.title(this.tt('wr.mixTitle')), el('div', { class: 'wrap-mix' }, cats.map((c, k) => el('div', { class: `wm-row c-${c}`, style: { '--w': `${Math.max(6, Math.round((s.byCat[c] / max) * 100))}%`, '--d': `${0.2 + k * 0.12}s` } },
        el('span', { class: 'wm-name' }, this.glyph(this.CAT_GLYPH[c], 'wm-ic'), el('span', {}, t(`cat.${c}`))), el('span', { class: 'wm-bar' }, el('i')), el('span', { class: 'wm-val' }, `${Math.round((s.byCat[c] / s.total) * 100)}%`, el('small', {}, this.timeText(s.byCat[c])))))));
    } });
    const by = s.by || {};
    const heroPage = (theme, list, kicker, facts) => ({ theme,
      scene: () => [this.backdrop(list[0].backdrop || this.img(list[0]), { blur: !list[0].backdrop }), theme === 'movies' ? this.filmStrip() : null, this.shade('bottom')],
      build: () => this.page(
        this.kicker(kicker),
        el('div', { class: 'wrap-hero' }, this.poster(list[0], 'lg'), el('div', {}, el('h2', { class: 'wrap-name', dir: 'auto' }, list[0].title), el('p', { class: 'wrap-stat' }, this.timeText(list[0].sec)), list[0].days > 1 ? el('p', { class: 'wrap-note' }, this.tt('wr.onDays', { n: list[0].days })) : null)),
        list.length > 1 ? this.list(list.slice(1, 5), { art: true, start: 2, dense: true }) : null,
        this.facts(facts),
      ) });
    if (s.series.length && s.series[0].sec >= 300) {
      const b0 = s.series[0].best;
      S.push(heroPage('series', s.series, this.tt('wr.seriesTitle'), [
        [this.tt('wr.seriesCount'), this.num(s.counts.series)],
        by.series?.plays ? [this.tt('wr.episodes'), this.num(by.series.plays)] : null,
        b0 && b0.sec >= 1800 ? [this.tt('wr.binge'), this.timeText(b0.sec), this.dayName(b0.day)] : null,
      ]));
    }
    if (s.movies.length && s.movies[0].sec >= 300) {
      const long = s.movies.map((m) => m.best).filter(Boolean).sort((x, z) => z.sec - x.sec)[0];
      S.push(heroPage('movies', s.movies, this.tt('wr.moviesTitle'), [
        [this.tt('wr.filmCount'), this.num(s.counts.movie)],
        [this.tt('wr.filmHours'), this.timeText(s.byCat.movie)],
        long ? [this.tt('wr.longNight'), this.timeText(long.sec), this.dayName(long.day)] : null,
      ]));
    }
    if (s.live.length && s.live[0].sec >= 300) S.push({ theme: 'live',
      scene: () => [this.img(s.live[0]) ? this.backdrop(this.img(s.live[0]), { blur: true }) : null, el('div', { class: 'sc-rings' }, el('i'), el('i'), el('i')), el('div', { class: 'sc-scan' }), this.shade()],
      build: () => this.page(
        el('span', { class: 'wrap-live' }, el('i'), this.tt('wr.live')),
        this.kicker(this.tt('wr.liveTitle')),
        el('div', { class: 'wrap-pf' }, this.img(s.live[0]) ? el('span', { class: 'wrap-logo-tile', style: { backgroundImage: this.bgUrl(this.img(s.live[0])) } }) : el('span', { class: 'wrap-logo-tile glyph' }, this.glyph('tv')),
          el('div', {}, el('h2', { class: 'wrap-name', dir: 'auto' }, s.live[0].title), el('p', { class: 'wrap-stat' }, this.timeText(s.live[0].sec)))),
        s.live.length > 1 ? this.list(s.live.slice(1, 5), { start: 2, art: true, dense: true }) : null,
        this.facts([
          [this.tt('wr.channelsCount'), this.num(s.counts.live)],
          by.live?.days ? [this.tt('wr.liveDays'), this.tt('wr.daysN', { n: by.live.days })] : null,
          this.partName(by.live?.parts) ? [this.tt('wr.when'), this.partName(by.live.parts)] : null,
        ]),
      ) });
    if (s.platforms.length && s.platforms[0].sec >= 300) {
      const pf = this.platformOf(s.platforms[0].title);
      const logo = this.platformLogo(pf);
      const topT = s.platformTitles.find((x) => !x.platform || x.platform === s.platforms[0].title) || s.platformTitles[0];
      const others = s.platforms.slice(1).filter((x) => x.sec >= 60);
      S.push({ theme: 'platform',
        scene: () => [el('div', { class: 'sc-brand', style: pf ? { '--b1': pf.b1, '--b2': pf.b2 } : {} }),
          logo ? el('div', { class: 'sc-tiles', style: { backgroundImage: this.bgUrl(logo) } }) : this.floaters(['screen'], 12),
          topT && (topT.backdrop || this.img(topT)) ? this.backdrop(topT.backdrop || this.img(topT), { blur: !topT.backdrop }) : null, this.shade('bottom')],
        build: () => this.page(
          this.kicker(this.tt('wr.pfTitle')),
          el('div', { class: 'wrap-pf' }, logo ? el('span', { class: 'wrap-logo-tile', style: { backgroundImage: this.bgUrl(logo) } }) : el('span', { class: 'wrap-logo-tile glyph' }, this.glyph('screen')),
            el('div', {}, el('h2', { class: 'wrap-name' }, pf ? pf.name : s.platforms[0].title), el('p', { class: 'wrap-stat' }, this.timeText(s.platforms[0].sec)))),
          topT ? el('div', { class: 'wrap-card row' }, this.poster(topT, 'sm'), el('div', {}, el('small', {}, this.tt('wr.pfTopK')), el('b', { dir: 'auto' }, topT.title), el('span', {}, this.timeText(topT.sec)))) : null,
          s.platforms[0].n > 1 ? el('p', { class: 'wrap-note' }, this.tt('wr.pfTitlesN', { n: s.platforms[0].n })) : null,
          others.length ? el('div', { class: 'wrap-others' }, el('small', {}, this.tt('wr.pfOthers')), el('div', {}, others.map((o, k) => {
            const op = this.platformOf(o.title);
            return el('span', { class: 'wo', style: { '--d': `${0.5 + k * 0.1}s` } }, op ? el('i', { style: { backgroundImage: this.bgUrl(this.platformLogo(op)) } }) : el('i', {}, (o.title || '?').slice(0, 1)), el('b', {}, op ? op.name : o.title), el('small', {}, this.timeText(o.sec)));
          }))) : null,
        ) });
    }
    if (s.byCat.youtube >= 300) {
      const thumbs = s.videos.map((v) => this.img(v)).filter(Boolean);
      const ytScene = (faint = true) => [thumbs.length ? this.wall(thumbs, { cols: 3, wide: true, faint }) : null, this.floaters(['play'], 10), this.shade('strong')];
      const yb = by.youtube || {};
      const topMonth = yb.months && yb.months.some((x) => x > 0) ? yb.months.indexOf(Math.max(...yb.months)) : -1;
      S.push({ theme: 'youtube', id: 'yt', scene: () => ytScene(false),
        build: () => this.page(
          el('div', { class: 'wrap-yt-head' }, this.glyph('play', 'yt-mark'), this.kicker(this.tt('wr.ytTitle'))), this.big(s.byCat.youtube, 'huge'),
          this.facts([
            [this.tt('wr.ytVideos'), this.num(s.counts.youtube)],
            s.ytChannelsN ? [this.tt('wr.ytChannels'), this.num(s.ytChannelsN)] : null,
            topMonth >= 0 ? [this.tt('wr.busiestMonth'), this.monthName(topMonth)] : null,
            this.partName(yb.parts) ? [this.tt('wr.when'), this.partName(yb.parts)] : null,
          ]),
        ) });
      if (s.ytChannels.length) S.push({ theme: 'youtube', id: 'ytChannels', scene: () => ytScene(),
        build: () => this.page(
          el('div', { class: 'wrap-yt-head' }, this.glyph('play', 'yt-mark'), this.kicker(this.tt('wr.ytChTitle'))),
          this.list(s.ytChannels, { art: true, round: true, pic: (c) => this.img({ ...(c.top || {}), cat: 'youtube' }), sub: (c) => [this.timeText(c.sec), c.n ? this.tt('wr.videosN', { n: c.n }) : ''].filter(Boolean).join(' · ') }),
          s.ytChannelsN > s.ytChannels.length ? el('p', { class: 'wrap-note' }, this.tt('wr.ytChN', { n: s.ytChannelsN })) : null,
        ) });
      if (s.videos.length) S.push({ theme: 'youtube', id: 'ytVideos', scene: () => ytScene(),
        build: () => this.page(
          el('div', { class: 'wrap-yt-head' }, this.glyph('play', 'yt-mark'), this.kicker(this.tt('wr.ytVidTitle'))),
          this.list(s.videos, { art: true, wide: true, sub: (v) => [v.channel, this.timeText(v.sec)].filter(Boolean).join(' · ') }),
        ) });
    }
    if (s.byCat.music >= 300) {
      const song = s.songs[0];
      const mb = by.music || {};
      const musicScene = (it) => [it && this.img(it) ? this.backdrop(this.img(it), { blur: true }) : this.floaters(['note'], 14), this.eq(), this.shade()];
      const topMonth = mb.months && mb.months.some((x) => x > 0) ? mb.months.indexOf(Math.max(...mb.months)) : -1;
      const rep = s.songs.filter((x) => x.repeat && x.repeat.n >= 3).sort((x, z) => z.repeat.n - x.repeat.n)[0];
      S.push({ theme: 'music', id: 'music', scene: () => musicScene(song),
        build: () => this.page(this.kicker(this.tt('wr.musicTitle')),
          el('div', { class: 'wrap-big huge' }, el('b', { 'data-count': Math.round(s.byCat.music / 60) }, '0'), el('span', {}, this.tt('wr.mins'))),
          this.facts([
            [this.tt('wr.songsCount'), this.num(s.counts.music)],
            s.artistsN ? [this.tt('wr.artistsCount'), this.num(s.artistsN)] : null,
            topMonth >= 0 ? [this.tt('wr.musicMonth'), this.monthName(topMonth)] : null,
            mb.days ? [this.tt('wr.musicDays'), this.tt('wr.daysN', { n: mb.days })] : null,
          ]),
          rep ? el('div', { class: 'wrap-card row' }, this.poster(rep, 'sq sm'), el('div', {}, el('small', {}, this.tt('wr.onRepeat')), el('b', { dir: 'auto' }, rep.title), el('span', {}, this.tt('wr.repeatN', { n: rep.repeat.n, d: this.dayName(rep.repeat.day) })))) : null,
        ) });
      if (song) S.push({ theme: 'music', id: 'songs', scene: () => musicScene(song),
        build: () => this.page(this.kicker(this.tt('wr.topSongs')),
          el('div', { class: 'wrap-song' }, el('span', { class: 'wrap-vinyl' }, this.poster(song, 'sq')), el('div', {}, el('small', {}, this.tt('wr.topSong')), el('b', { dir: 'auto' }, song.title), el('span', {}, [song.artist, song.plays ? this.tt('wr.playsN', { n: song.plays }) : ''].filter(Boolean).join(' · ')))),
          s.songs.length > 1 ? this.list(s.songs.slice(1, 5), { art: true, start: 2, dense: true, sq: true, sub: (x) => [x.artist, x.plays ? this.tt('wr.playsN', { n: x.plays }) : this.timeText(x.sec)].filter(Boolean).join(' · ') }) : null,
        ) });
      if (s.artists.length) {
        const a0 = s.artists[0];
        // The background is all about artist #1: their songs' covers drifting, their picture, their name.
        const a0pics = [...new Set([a0.pic, ...(a0.items || []).map((x) => this.img({ ...x, cat: 'music' })),
          ...s.songs.filter((x) => x.artist && x.artist.toLowerCase() === a0.title.toLowerCase()).map((x) => this.img(x))].filter(Boolean))];
        S.push({ theme: 'music', id: 'artists', scene: () => [
          a0pics.length >= 2 ? this.wall(a0pics, { cols: 3, wide: true }) : a0.pic ? this.backdrop(a0.pic, { blur: true }) : this.floaters(['note'], 14),
          this.eq(), this.shade('strong'),
          el('div', { class: 'sc-name', dir: 'auto' }, Array.from({ length: 6 }, (_, k) => el('span', { style: { '--i': k } }, `${a0.title} · ${a0.title} · ${a0.title} · `)))],
          build: () => this.page(this.kicker(this.tt('wr.topArtists')),
            el('div', { class: 'wrap-artist1' }, a0.pic ? el('i', { style: { backgroundImage: this.bgUrl(a0.pic) } }) : el('i', {}, (a0.title || '?').slice(0, 1)),
              el('div', {}, el('small', {}, this.tt('wr.artist1')), el('h2', { class: 'wrap-name', dir: 'auto' }, a0.title),
                el('p', { class: 'wrap-stat' }, `${this.timeText(a0.sec)} · ${Math.round((a0.sec / Math.max(1, s.byCat.music)) * 100)}%`),
                el('p', { class: 'wrap-note' }, [a0.n ? this.tt('wr.songsN', { n: a0.n }) : '', a0.top ? this.tt('wr.mostTheirs', { t: a0.top.title }) : ''].filter(Boolean).join(' · ')))),
            s.artists.length > 1 ? el('div', { class: 'wrap-artists' }, el('div', {}, s.artists.slice(1, 5).map((a, k) => el('span', { class: 'wa', style: { '--d': `${0.5 + k * 0.1}s` } },
              a.pic ? el('i', { style: { backgroundImage: this.bgUrl(a.pic) } }) : el('i', {}, (a.title || '?').slice(0, 1)), el('b', { dir: 'auto' }, a.title), el('small', {}, `#${k + 2} · ${this.timeText(a.sec)}`))))) : null,
          ) });
      }
      const partsSum = mb.parts ? Object.values(mb.parts).reduce((x, z) => x + z, 0) : 0;
      const foundN = (s.found || []).reduce((x, z) => x + z, 0);
      if (partsSum >= 300 || foundN >= 3) {
        const peak = mb.hours && mb.hours.some((x) => x > 0) ? mb.hours.indexOf(Math.max(...mb.hours)) : -1;
        const night = peak >= 0 && (peak >= 19 || peak < 5);
        const fmax = Math.max(...(s.found || [0]), 1);
        const fTop = foundN ? s.found.indexOf(Math.max(...s.found)) : -1;
        S.push({ theme: 'music', id: 'clock', scene: () => [this.stars(night ? 30 : 12), el('div', { class: `sc-sky ${night ? 'moon' : 'sun'}` }), this.eq(), this.shade()],
          build: () => this.page(this.kicker(this.tt('wr.clockTitle')),
            partsSum >= 300 ? el('div', { class: 'wrap-mix' }, ['morning', 'afternoon', 'evening', 'night'].map((k, i) => el('div', { class: 'wm-row c-part', style: { '--w': `${Math.max(4, Math.round((mb.parts[k] / Math.max(...Object.values(mb.parts), 1)) * 100))}%`, '--d': `${0.2 + i * 0.12}s` } },
              el('span', { class: 'wm-name' }, el('span', {}, t(`wr.part.${k}`))), el('span', { class: 'wm-bar' }, el('i')), el('span', { class: 'wm-val' }, `${Math.round((mb.parts[k] / partsSum) * 100)}%`)))) : null,
            peak >= 0 ? el('p', { class: 'wrap-sub' }, this.tt('wr.musicPeak', { h: this.hourName(peak) })) : null,
            foundN >= 3 ? el('div', { class: 'wrap-found' }, el('small', {}, this.tt('wr.found', { n: foundN })),
              el('div', { class: 'wrap-months sm', dir: 'ltr' }, s.found.map((m, k) => el('span', { class: k === fTop ? 'top' : '', style: { '--h': `${Math.max(3, Math.round((m / fmax) * 100))}%`, '--d': `${0.3 + k * 0.05}s` } }, el('i'), el('small', {}, this.monthName(k).slice(0, this.ar ? 3 : 1))))),
              fTop >= 0 ? el('p', { class: 'wrap-note' }, this.tt('wr.foundTop', { m: this.monthName(fTop), n: s.found[fTop] })) : null) : null,
          ) });
      }
    }
    if (s.genres && s.genres.length) {
      const pics = [...new Set(s.genres.flatMap((g) => g.pics || []))];
      S.push({ theme: 'genres', scene: () => [pics.length ? this.wall(pics, { cols: 3 }) : this.floaters(['film', 'tv'], 12), this.shade('strong')], build: () => this.page(
        this.title(this.tt('wr.genresTitle')),
        el('div', { class: 'wrap-genres' }, s.genres.map((g, k) => el('span', { class: `wg wg-${k}`, style: { '--d': `${0.2 + k * 0.15}s` } }, this.ar ? (this.GENRES_AR[g.name] || g.name) : g.name))),
      ) });
    }
    if (s.roomSec >= 300) S.push({ theme: 'together',
      scene: () => [el('div', { class: 'sc-orbit' }, el('i'), el('i'), el('i')), this.floaters(['popcorn', 'heart', 'tv'], 14)],
      build: () => this.page(
        this.kicker(this.tt('wr.togetherTitle')), this.big(s.roomSec, 'huge'), this.sub(this.tt('wr.togetherSub')),
        s.rooms ? el('p', { class: 'wrap-note' }, this.tt('wr.roomsN', { n: s.rooms })) : null,
        s.people.length ? el('div', { class: 'wrap-people' }, el('small', {}, this.tt('wr.with')), el('div', {}, s.people.slice(0, 3).map((p, k) => el('span', { class: 'wp', style: { '--d': `${0.5 + k * 0.12}s`, '--hue': `${Math.round(this.rnd(k + 5) * 360)}` } }, el('i', {}, (p.title || '?').slice(0, 1)), el('b', {}, p.title), el('small', {}, this.timeText(p.sec)))))) : null,
      ) });
    if (s.activeDays >= 3 || s.busiestMonth >= 0) {
      const night = s.peakHour >= 0 && (s.peakHour >= 19 || s.peakHour < 5);
      S.push({ theme: 'rhythm', scene: () => [this.stars(night ? 34 : 14), el('div', { class: `sc-sky ${night ? 'moon' : 'sun'}` })], build: () => {
        const max = Math.max(...s.months, 1);
        return this.page(this.title(this.tt('wr.rhythmTitle')),
          el('div', { class: 'wrap-months', dir: 'ltr' }, s.months.map((m, k) => el('span', { class: k === s.busiestMonth ? 'top' : '', style: { '--h': `${Math.max(3, Math.round((m / max) * 100))}%`, '--d': `${0.1 + k * 0.05}s` }, title: this.monthName(k) }, el('i'), el('small', {}, this.monthName(k).slice(0, this.ar ? 3 : 1))))),
          el('div', { class: 'wrap-facts' },
            s.busiestMonth >= 0 ? el('div', {}, el('small', {}, this.tt('wr.busiestMonth')), el('b', {}, this.monthName(s.busiestMonth))) : null,
            s.streak >= 2 ? el('div', {}, el('small', {}, this.tt('wr.streak')), el('b', {}, this.tt('wr.streakN', { n: s.streak }))) : null,
            s.peakHour >= 0 ? el('div', {}, el('small', {}, this.tt('wr.peak')), el('b', {}, this.hourName(s.peakHour))) : null,
            s.busiestDay ? el('div', {}, el('small', {}, this.tt('wr.bigDay')), el('b', {}, this.dayName(s.busiestDay.day)), el('small', { class: 'fs' }, this.timeText(s.busiestDay.sec))) : null));
      } });
    }
    S.push({ theme: 'persona', scene: () => [el('div', { class: 'sc-rays' }), this.stars(s.persona === 'owl' ? 30 : 16), s.persona === 'owl' ? el('div', { class: 'sc-sky moon' }) : this.floaters(['spark'], 10)], build: () => this.page(
      this.kicker(this.tt('wr.personaKicker')),
      el('div', { class: `wrap-persona p-${s.persona}` }, el('span', { class: 'wrap-badge' }, this.personaIcon(s.persona))),
      el('h2', { class: 'wrap-name xl' }, t(`wr.p.${s.persona}`)),
      this.sub(t(`wr.pd.${s.persona}`)),
    ) });
    S.push({ theme: 'summary', scene: () => [wall.length ? this.wall(wall, { cols: 5, faint: true }) : this.stars(30), this.shade('strong')], build: () => this.summaryPage(s) });
    return S;
  },

  personaIcon(p) {
    return icon({ social: 'i-users', owl: 'i-moon', binger: 'i-tv', cinephile: 'i-star', dj: 'i-music', tuber: 'i-play', live: 'i-radio', explorer: 'i-sync', starter: 'i-plus' }[p] || 'i-star', 'ic');
  },

  /** The summary rows, for the last page and the picture. */
  summaryRows(s) {
    const rows = [[this.tt('wr.sumTime'), this.timeText(s.total)]];
    if (s.series[0]) rows.push([this.tt('wr.sumSeries'), s.series[0].title]);
    if (s.movies[0]) rows.push([this.tt('wr.sumMovie'), s.movies[0].title]);
    if (s.songs[0]) rows.push([this.tt('wr.sumSong'), s.songs[0].title]);
    if (rows.length < 5 && s.ytChannels[0]) rows.push([this.tt('wr.sumYt'), s.ytChannels[0].title]);
    if (rows.length < 5 && s.live[0]) rows.push([this.tt('wr.sumLive'), s.live[0].title]);
    rows.push([this.tt('wr.sumPersona'), t(`wr.p.${s.persona}`)]);
    return rows.slice(0, 6);
  },

  summaryPage(s) {
    const busy = (b) => { b.disabled = true; setTimeout(() => { b.disabled = false; }, 1500); };
    return this.page(
      el('div', { class: 'wrap-sum' },
        el('div', { class: 'ws-head' }, el('span', { class: 'ws-year' }, String(s.year)), el('b', {}, this.tt('wr.sumTitle', { y: s.year }))),
        (s.wall || []).length ? el('div', { class: 'ws-strip' }, s.wall.slice(0, 5).map((u, k) => el('span', { style: { backgroundImage: this.bgUrl(u), '--d': `${0.2 + k * 0.08}s` } }))) : null,
        el('dl', {}, this.summaryRows(s).map(([k, v], i) => el('div', { style: { '--d': `${0.15 + i * 0.1}s` } }, el('dt', {}, k), el('dd', { dir: 'auto' }, v))))),
      this.from === 'device' ? el('p', { class: 'wrap-note' }, this.tt('wr.fromDevice')) : null,
      this.estimated ? el('p', { class: 'wrap-note' }, this.tt('wr.estNote')) : null,
      el('div', { class: 'wrap-actions' },
        el('button', { class: 'btn btn-primary', type: 'button', onclick: (e) => { e.stopPropagation(); busy(e.currentTarget); this.sharePicture(s); } }, icon('i-share'), el('span', {}, t(document.documentElement.classList.contains('android') ? 'wr.share' : 'wr.save'))),
        el('button', { class: 'btn', type: 'button', onclick: (e) => { e.stopPropagation(); this.go(0); } }, icon('i-repeat'), el('span', {}, this.tt('wr.again'))),
        el('button', { class: 'btn btn-ghost', type: 'button', onclick: (e) => { e.stopPropagation(); this.close(); } }, this.tt('wr.close'))),
    );
  },

  emptySlide(s) {
    return { theme: 'intro', build: () => this.page(el('div', { class: 'wrap-year-big' }, String(s.year)), this.sub(this.tt('wr.empty', { y: s.year })),
      el('div', { class: 'wrap-actions' }, el('button', { class: 'btn', type: 'button', onclick: (e) => { e.stopPropagation(); this.close(); } }, this.tt('wr.close')))) };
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
    g.font = font(700, 70); fit(this.tt('wr.sumTitle', { y: s.year }), 700, 70, W - 192); g.fillText(this.tt('wr.sumTitle', { y: s.year }), X, 530);
    let yy = 700;
    for (const [k, v] of this.summaryRows(s)) {
      g.fillStyle = 'rgba(255,255,255,.62)'; g.font = font(500, 38); g.fillText(k, X, yy);
      g.fillStyle = '#fff'; fit(v, 700, 62, W - 192); g.fillText(v, X, yy + 74);
      yy += 182;
    }
    g.fillStyle = 'rgba(255,255,255,.7)'; g.font = font(500, 36); g.fillText(this.tt('wr.cardFoot'), X, H - 110);
    return c.toDataURL('image/png');
  },

  async sharePicture(s) {
    let data;
    try { data = await this.picture(s); } catch { return toast(this.tt('wr.forgetFail')); }
    const name = `Sahra-${s.year}.png`;
    try {
      if (window.sahra?.saveImage) {
        const r = await window.sahra.saveImage(data, name);
        if (r?.ok && !r.shared) toast(this.tt('wr.saved'));
        return;
      }
    } catch { /* fall through to a download */ }
    const a = el('a', { href: data, download: name });
    document.body.append(a); a.click(); a.remove();
  },
};
