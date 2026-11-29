/* Small helpers shared by all renderer scripts. */
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

function el(tag, attrs = {}, ...children) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') n.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(n.style, v);
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (v !== undefined && v !== null && v !== false) n.setAttribute(k, v);
  }
  for (const c of children.flat()) if (c !== null && c !== undefined) n.append(c instanceof Node ? c : document.createTextNode(String(c)));
  return n;
}

function icon(id, cls = 'ic') {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('class', cls);
  const u = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  u.setAttribute('href', '#' + id);
  s.append(u);
  return s;
}

let toastTimer;
function toast(msg, ms = 2600) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.remove('hidden');
  t.style.animation = 'none'; void t.offsetWidth; t.style.animation = '';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.add('hidden'), ms);
}

const DEFAULT_SERVER = 'wss://sahra-rooms.onrender.com';
const USER_COLORS = ['#E0322A', '#E8B931', '#3CCF7A', '#5B8DEF', '#A66CFF', '#FF7A45', '#EC4899'];

const settings = {
  get() {
    let s = {};
    try { s = JSON.parse(localStorage.getItem('sahra.settings') || '{}'); } catch {}
    return { name: 'Guest', server: DEFAULT_SERVER, turn: '', liveFmt: 'm3u8', lang: 'en', color: USER_COLORS[0], ...s };
  },
  set(patch) {
    const s = { ...this.get(), ...patch };
    try { localStorage.setItem('sahra.settings', JSON.stringify(s)); } catch {}
    return s;
  },
};

function hostOf(url) {
  try { return new URL(url).host.toLowerCase(); } catch { return ''; }
}

function fmtDate(unix) {
  if (!unix || unix === 'null') return t('acc.unlimited');
  return new Date(Number(unix) * 1000).toLocaleDateString(settings.get().lang === 'ar' ? 'ar' : undefined);
}

function fmtTime(sec) {
  sec = Math.max(0, Math.floor(sec || 0));
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s).padStart(2, '0');
}

/** Runtime like "1h 52m" from "01:52:00" or minutes. */
function fmtRuntime(v) {
  const p = String(v).split(':').map(Number);
  const mins = p.length >= 2 ? (p.length === 3 ? p[0] * 60 + p[1] : p[0]) : Number(v) || 0;
  if (!mins) return '';
  return mins >= 60 ? `${Math.floor(mins / 60)}h ${String(mins % 60).padStart(2, '0')}m` : `${mins}m`;
}

/** Placeholder label for a channel without a logo: initials for Latin names, the first word for Arabic. */
function shortLabel(name) {
  const s = String(name || '').replace(/^[^\p{L}\p{N}]+/u, '');
  if (/[\u0600-\u06FF]/.test(s)) return s.split(/[\s|\-]+/)[0].slice(0, 8);
  return initials(s);
}

function initials(name) {
  const parts = String(name || '?').trim().split(/\s+/);
  if (/[\u0600-\u06FF]/.test(parts[0])) return parts[0][0]; // Arabic: one letter, never a joined pair
  return (parts.length > 1 ? parts[0][0] + parts[1][0] : parts[0].slice(0, 2)).toUpperCase();
}

/** A person's round avatar in their colour. */
function avatar(person, size = '') {
  const a = el('span', { class: 'avatar ' + size, title: person.name || '' }, initials(person.name));
  const c = person.color || USER_COLORS[0];
  a.style.setProperty('--u', c);
  if (['#E8B931', '#3CCF7A', '#C9A227', '#EFE7DA'].includes(c.toUpperCase())) a.classList.add('dark-ink');
  return a;
}

function greetingKey() {
  const h = new Date().getHours();
  return h < 5 ? 'greet.night' : h < 12 ? 'greet.morning' : h < 18 ? 'greet.afternoon' : 'greet.evening';
}

/* ---------- English / Arabic ---------- */
const I18N = {
  ar: {
    'common.menu': 'القائمة', 'common.or': 'أو ادخل برمز الغرفة', 'common.cancel': 'إلغاء',
    'greet.morning': 'صباح الخير', 'greet.afternoon': 'مساء الخير', 'greet.evening': 'سهرة سعيدة', 'greet.night': 'سهرة سعيدة',
    'auth.lede': 'شاهدوا معاً مع العائلة والأصدقاء أينما كانوا.', 'auth.signin': 'تسجيل الدخول', 'auth.signup': 'إنشاء حساب',
    'auth.username': 'اسم المستخدم', 'auth.display': 'الاسم الظاهر للآخرين', 'auth.password': 'كلمة المرور',
    'auth.offline': 'المتابعة بدون حساب', 'auth.google': 'المتابعة باستخدام Google', 'auth.or': 'أو باسم مستخدم', 'auth.googleWait': 'أكمل تسجيل الدخول في المتصفح…', 'trend.title': 'الأكثر رواجاً', 'trend.global': 'عالمياً', 'trend.egypt': 'في مصر', 'trend.source': 'من عمليات البحث على جوجل، مطابقة لقائمتك', 'trend.searched': 'تم البحث عنه', 'trend.noneMovies': 'لا توجد أفلام من قائمتك ضمن الأكثر بحثاً اليوم. عد لاحقاً.', 'trend.noneSeries': 'لا توجد مسلسلات من قائمتك ضمن الأكثر بحثاً اليوم. عد لاحقاً.', 'trend.error': 'القائمة غير متاحة الآن.', 'music.unavailable': 'لا يمكن تشغيل هذه الأغنية هنا. ننتقل إلى التالية.', 'auth.signout': 'تسجيل الخروج',
    'opt.iptv': 'IPTV', 'opt.iptvSub': 'قنوات مباشرة وأفلام ومسلسلات من قائمتك',
    'opt.link': 'يوتيوب ونتفليكس والروابط', 'opt.linkSub': 'كل شخص يفتحه بحسابه',
    'opt.screen': 'شارك شاشتك', 'opt.screenSub': 'نافذة أو الشاشة كاملة مع الصوت',
    'opt.file': 'شغّل ملف فيديو', 'opt.fileSub': 'يُبث من جهازك إلى الغرفة',
    'opt.together': 'شاهدوا معاً', 'opt.togetherSub': 'ابدأ غرفة أو ادخل برمز',
    'friends.title': 'الأصدقاء', 'friends.addPh': 'أضف باسم المستخدم', 'history.title': 'تابع المشاهدة',
    'nav.live': 'البث المباشر', 'nav.movies': 'أفلام', 'nav.series': 'مسلسلات',
    'browse.searchItems': 'ابحث في هذه الفئة', 'browse.filterCats': 'تصفية الفئات',
    'link.title': 'ماذا سنشاهد؟', 'link.sub': 'الصق رابط يوتيوب أو نتفليكس أو شاهد، أو أي صفحة فيها فيديو. كل شخص في الغرفة يفتحه في تطبيقه.', 'link.open': 'افتح',
    'svc.free': 'مجاني', 'svc.own': 'بحسابك',
    'screen.title': 'اختر ما تريد مشاركته',
    'file.drop': 'أسقط فيديو هنا', 'file.or': 'أو اضغط لاختيار ملف. يعمل MP4 و WebM ومعظم ملفات MKV.', 'file.note': 'الملف عندك فقط، والباقون يشاهدونه مبثوثاً من جهازك.',
    'room.lobbyTitle': 'ابدأ سهرة', 'room.lobby': 'ابدأ غرفة وأرسل الرمز، أو ادعُ أصدقاءك المتصلين.', 'room.create': 'ابدأ غرفة', 'room.join': 'دخول',
    'room.code': 'رمز الغرفة', 'room.guestCtl': 'يمكن للضيوف الإيقاف والتقديم', 'room.link': 'رابط', 'room.screen': 'الشاشة', 'room.file': 'ملف',
    'room.leave': 'غادر الغرفة', 'room.msgPh': 'رسالة', 'room.watchTogether': 'شاهدوا معاً', 'room.inRoom': 'غرفة {code} · {n}',
    'player.nothing': 'لا شيء قيد التشغيل', 'player.resync': 'مزامنة', 'player.stop': 'إيقاف', 'player.empty': 'لم يبدأ التشغيل بعد.',
    'acc.lede': 'بيانات IPTV محفوظة مشفّرة على هذا الجهاز ولا تُرسل إلى أي غرفة.', 'acc.xtream': 'خادم + اسم مستخدم', 'acc.m3u': 'رابط M3U',
    'acc.name': 'اسم القائمة', 'acc.server': 'عنوان الخادم', 'acc.user': 'اسم المستخدم', 'acc.pass': 'كلمة المرور', 'acc.m3uUrl': 'رابط M3U', 'acc.add': 'أضف القائمة', 'acc.unlimited': 'غير محدود',
    'set.lang': 'اللغة', 'set.liveFmt': 'صيغة البث المباشر', 'set.color': 'لونك في الغرف', 'set.advanced': 'متقدم', 'set.server': 'خادم الغرف', 'set.turn': 'خادم TURN (للشبكات المقيدة)', 'set.save': 'حفظ',
    'status.online': 'متصل', 'status.offline': 'غير متصل', 'status.inRoom': 'في غرفة {code}', 'status.localOnly': 'بدون حساب',
    'friend.invite': 'دعوة', 'friend.join': 'انضم', 'friend.accept': 'قبول', 'friend.pending': 'بانتظار الموافقة',
    'friends.none': 'لا أصدقاء بعد. أضف العائلة باسم المستخدم في الأعلى.', 'friends.signin': 'سجّل الدخول لترى أصدقاءك المتصلين.',
    'history.none': 'ما تشاهده سيظهر هنا لتكمله لاحقاً.',
    'tg.sub': 'كل ما تشغّله يُفتح لكل من في غرفتك', 'tg.newRoom': 'تبدأ غرفة جديدة عند اختيارك', 'friends.online': 'متصلون الآن:',
    'card.iptv': 'بث مباشر وأفلام ومسلسلات', 'card.youtube': 'فيديوهات وبث مباشر', 'card.netflix': 'بحسابك الخاص', 'card.fileT': 'ملف فيديو', 'card.file': 'من جهازك', 'card.screenT': 'مشاركة الشاشة', 'card.screen': 'أي نافذة مع الصوت', 'card.linkT': 'أي رابط', 'card.link': 'شاهد، برايم، أي موقع',
    'browse.channels': '{n} قناة', 'browse.titles': '{n} عنوان', 'browse.showing': 'يُعرض {n}',
    'tv.home': 'الرئيسية', 'tv.search': 'بحث', 'party.title': 'سهرة جماعية', 'party.codeLabel': 'رمز الغرفة', 'party.people': 'الحضور', 'party.chat': 'الدردشة', 'common.copy': 'نسخ', 'nav.playlists': 'قوائم IPTV',
    'card.music': 'أغانٍ وكلمات واستماع جماعي', 'ytmrs.install': 'تثبيت ytm-rs', 'ytmrs.open': 'فتح ytm-rs', 'ytmrs.lede': 'يشغّل سهرة يوتيوب ميوزك في ytm-rs، تطبيق سريع ومجاني: صفحتك، البحث، كلمات متزامنة، وجلسات استماع جماعية.', 'ytmrs.f1': 'مجاني ومفتوح المصدر', 'ytmrs.f2': 'حوالي 11 ميغابايت، بدون إعداد', 'ytmrs.f3': 'سجّل الدخول بحساب Google الخاص بك', 'ytmrs.jam': 'للاستماع معاً: ابدأ Jam في ytm-rs والصق رابطه في دردشة الغرفة.', 'card.musicT': 'موسيقى', 'screen.music': 'موسيقى', 'music.search': 'ابحث عن أغنية أو فنان', 'music.signin': 'تسجيل الدخول',
    'screen.iptv': 'IPTV', 'screen.link': 'الروابط', 'screen.screen': 'مشاركة الشاشة', 'screen.file': 'ملف فيديو', 'screen.together': 'شاهدوا معاً', 'screen.player': 'قيد التشغيل', 'screen.playlists': 'قوائم التشغيل', 'screen.settings': 'الإعدادات',
  },
  en: {
    'greet.morning': 'Good morning', 'greet.afternoon': 'Good afternoon', 'greet.evening': 'Good evening', 'greet.night': 'Good evening',
    'acc.unlimited': 'Unlimited', 'room.inRoom': 'Room {code} · {n}',
    'auth.googleWait': 'Finish signing in in your browser…',
    'trend.title': 'Trending', 'trend.global': 'Globally', 'trend.egypt': 'In Egypt', 'trend.source': 'From Google searches, matched to your playlist', 'trend.searched': 'searched as', 'trend.noneMovies': 'None of today’s trending searches are films in your playlist. Check back later.', 'trend.noneSeries': 'None of today’s trending searches are series in your playlist. Check back later.', 'trend.error': 'Trending is not available right now.',
    'music.unavailable': "This song can't play here. Skipping to the next one.",
    'browse.channels': '{n} channels', 'browse.titles': '{n} titles', 'browse.showing': 'showing {n}',
    'tg.newRoom': 'A new room starts when you pick something', 'friends.online': 'Online now:',
    'nav.live': 'Live TV', 'nav.movies': 'Movies', 'nav.series': 'Series', 'history.title': 'Continue watching',
    'status.online': 'Online', 'status.offline': 'Offline', 'status.inRoom': 'In room {code}', 'status.localOnly': 'No account',
    'friend.invite': 'Invite', 'friend.join': 'Join', 'friend.accept': 'Accept', 'friend.pending': 'Waiting for them',
    'friends.none': 'No friends yet. Add family by their Sahra username above.', 'friends.signin': 'Sign in to see which friends are online.',
    'history.none': 'What you watch shows up here so you can pick it up later.',
    'screen.iptv': 'IPTV', 'screen.music': 'Music', 'card.musicT': 'Music', 'screen.link': 'Links', 'screen.screen': 'Share screen', 'screen.file': 'Video file', 'screen.together': 'Watch together', 'screen.player': 'Now playing', 'screen.playlists': 'Playlists', 'screen.settings': 'Settings',
  },
};

function t(key, vars = {}) {
  const lang = settings.get().lang;
  let s = (I18N[lang] && I18N[lang][key]) || I18N.en[key] || EN_FROM_HTML[key] || key;
  for (const [k, v] of Object.entries(vars)) s = s.replace('{' + k + '}', v);
  return s;
}

const EN_FROM_HTML = {};
function applyI18n() {
  const lang = settings.get().lang;
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  for (const n of $$('[data-i18n]')) {
    const k = n.dataset.i18n;
    if (!(k in EN_FROM_HTML)) EN_FROM_HTML[k] = n.textContent;
    n.textContent = lang === 'ar' && I18N.ar[k] ? I18N.ar[k] : EN_FROM_HTML[k];
  }
  for (const n of $$('[data-i18n-ph]')) {
    const k = n.dataset.i18nPh;
    if (!(('ph:' + k) in EN_FROM_HTML)) EN_FROM_HTML['ph:' + k] = n.placeholder;
    n.placeholder = lang === 'ar' && I18N.ar[k] ? I18N.ar[k] : EN_FROM_HTML['ph:' + k];
  }
}

/** Loose title key: drops provider tags, years, quality marks and punctuation. */
function normTitle(name) {
  return String(name || '').toLowerCase()
    .replace(/^\s*(\[[^\]]*\]|\|[^|]*\||[a-z]{2,3}\s*[-:|]\s+)/, '')
    .replace(/\((19|20)\d\d\)|\b(19|20)\d\d\b/g, ' ')
    .replace(/\b(4k|uhd|fhd|hd|sd|1080p|720p|multi|sub|dub|vip|netflix)\b/g, ' ')
    .replace(/:\s*(season|limited series|part)\b.*$/, '')
    .replace(/&/g, ' and ').replace(/[^\p{L}\p{N}]+/gu, ' ').replace(/^the /, '').trim();
}

/** A search like "مشاهدة مسلسل عنبر الموت الحلقة 1" or "watch dune 2 trailer" → the title part. */
function searchKey(q) {
  return normTitle(String(q || '')
    .replace(/(^|\s)(مشاهدة|مشاهده|تحميل|مسلسل|فيلم|فلم|افلام|أفلام|برنامج|اعلان|إعلان|قصة|ابطال|أبطال|ايجي بست|ماي سيما|شاهد|كامل|كاملة|بجودة|عالية|اون لاين|اونلاين|مترجم|مدبلج|نتفليكس|الحلقة|الحلقه|حلقة|الموسم|الجزء|الاولى|الأولى|الثانية|الأخيرة|الاخيرة|موعد|عرض)(?=\s|$)/g, ' ')
    .replace(/\b(watch|movie|film|series|show|season|episode|ep|trailer|cast|full|online|free|release date|ending explained|netflix|imdb|review|part)\b/gi, ' ')
    .replace(/\b(s\d+|e\d+|\d+)\b/gi, ' '));
}
