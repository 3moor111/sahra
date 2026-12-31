/* Small helpers shared by all renderer scripts. */
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

function el(tag, attrs = {}, ...children) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') n.className = v;
    else if (k === 'style' && typeof v === 'object') { for (const [p, x] of Object.entries(v)) { if (p.startsWith('--')) n.style.setProperty(p, x); else n.style[p] = x; } }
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
function toast(msg, ms = 2600, action) {
  const t = $('#toast');
  t.textContent = msg;
  if (action) t.append(el('button', { class: 'toast-action', type: 'button', onclick: () => { t.classList.add('hidden'); action.onclick(); } }, action.label));
  t.classList.remove('hidden');
  t.style.animation = 'none'; void t.offsetWidth; t.style.animation = '';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.add('hidden'), ms);
}

const DEFAULT_SERVER = 'wss://sahra-rooms.omarworks83.workers.dev';
// The address up to 1.6: some networks cannot reach it, so a saved copy of it moves to the new one.
const OLD_SERVER = 'wss://sahra-rooms.onrender.com';
const USER_COLORS = ['#E0322A', '#E8B931', '#3CCF7A', '#5B8DEF', '#A66CFF', '#FF7A45', '#EC4899'];

const settings = {
  get() {
    let s = {};
    try { s = JSON.parse(localStorage.getItem('sahra.settings') || '{}'); } catch {}
    return { name: 'Guest', server: DEFAULT_SERVER, turn: '', liveFmt: 'm3u8', lang: 'en', color: USER_COLORS[0], ratingsEnabled: true, ratingsCard: 'imdb', tmdbApiKey: '', omdbApiKey: '', ...s, ...(s.server === OLD_SERVER ? { server: DEFAULT_SERVER } : {}) };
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

/** Ready sites ("Any link" > Ready sites): free sites Sahra opens in its page view with their ads, pop-ups and
 *  app nags cleaned away. Only the site's own pages are shown; nothing is copied from them into Sahra's screens.
 *  cinema: Sahra's full screen puts the site's video alone on the screen, under Sahra's own controls. */
const READY_SITES = [
  { id: 'stardima', name: 'Stardima', nameAr: 'ستارديما', url: 'https://www.stardima.com', b1: '#2AA7B8', b2: '#0B3A44', cinema: true, sub: 'rs.stardima' },
];
const readySite = (id) => READY_SITES.find((r) => r.id === id) || null;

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
    'rs.tabLink': 'رابط', 'rs.tab': 'مواقع جاهزة', 'rs.new': 'جديد', 'rs.title': 'مواقع جاهزة', 'rs.sub': 'مواقع تفتحها سهرة بلا إعلانات ولا نوافذ منبثقة، بشكل مرتّب داخلها.', 'rs.stardima': 'كرتون مدبلج ومترجم', 'rs.open': 'افتح', 'rs.cinema': 'ملء الشاشة', 'rs.cinemaOff': 'العودة إلى الصفحة', 'rs.cinemaTitle': 'الفيديو وحده على الشاشة، بعناصر تحكم سهرة', 'rs.more': 'مواقع أخرى قريباً',
    "vote.start": "ابدأ تصويت", "vote.idle": "نتفرج على إيه الليلة؟", "vote.title": "نتفرج على إيه؟", "vote.opened": "{n} بدأ تصويت: نتفرج على إيه؟", "vote.suggest": "اقترح", "vote.close": "إنهاء التصويت", "vote.cancel": "إلغاء التصويت", "vote.cancelled": "تم إلغاء التصويت.", "vote.by": "من {n}", "vote.tie": "تعادل. اختر واحداً:", "vote.won": "فاز {s}. جارٍ التشغيل…", "vote.failed": "تعذّر تشغيل {s}.", "vote.dup": "مقترح بالفعل", "vote.limitMe": "يمكنك اقتراح 3 عناوين فقط", "vote.limitRound": "التصويت ممتلئ (12 عنواناً)", "vote.bad": "لا يمكن اقتراح هذا", "vote.mine": "IPTV الخاص بي", "vote.theirs": "IPTV الخاص بـ{n}", "vote.yt": "يوتيوب", "vote.netflix": "ابحث في نتفليكس", "vote.ask": "اسأل الغرفة", "vote.asked": "تم سؤال الغرفة. نتائجهم ستظهر بالأسفل.", "vote.nothing": "لا نتائج", "vote.searching": "جارٍ البحث…", "vote.link": "اقترح هذا الرابط", "vote.page": "اقترح هذه الصفحة", "vote.sent": "تم الاقتراح", "vote.series": "مسلسل · يبدأ من الحلقة 1", "vote.letSearch": "اسمح للغرفة بالبحث في IPTV الخاص بي", "vote.q": "اسم فيلم أو مسلسل، أو الصق رابطاً", "vote.netflixHint": "ابحث عنه في نتفليكس، انسخ رابط العنوان والصقه هنا.", "vote.empty": "لا توجد اقتراحات بعد.", "vote.remove": "إزالة", "vote.playNow": "شغّل هذا الآن", "vote.k.iptv": "IPTV", "vote.k.youtube": "يوتيوب", "vote.k.netflix": "نتفليكس", "vote.k.link": "رابط",
    'np.stop': 'إيقاف التشغيل', 'vp.siteMenu': 'قائمة {name} للترجمة والصوت', 'clean.on': 'عرض نظيف', 'clean.title': 'عناصر تحكم سهرة فوق الفيديو، مع الترجمة والدبلجة من قائمتها', 'clean.off': 'عناصر تحكم {name}', 'clean.prompt': '{name} يسأل سؤالاً: أجب عليه في الصفحة',
    'vp.play': 'تشغيل', 'vp.playKey': 'تشغيل (مسافة)', 'vp.pauseKey': 'إيقاف مؤقت (مسافة)', 'vp.seek': 'تقديم وتأخير', 'vp.back10': 'رجوع ١٠ ثوانٍ', 'vp.fwd10': 'تقديم ١٠ ثوانٍ', 'vp.mute': 'كتم الصوت (M)', 'vp.volume': 'مستوى الصوت', 'vp.live': 'مباشر', 'vp.subsKey': 'الترجمة (C)', 'vp.subs': 'الترجمة', 'vp.settings': 'الإعدادات', 'vp.pip': 'صورة داخل صورة', 'vp.pipNo': 'صورة داخل صورة غير متاحة لهذا الفيديو.', 'vp.fullKey': 'ملء الشاشة (F)', 'vp.exitFullKey': 'إنهاء ملء الشاشة (F)', 'vp.backMenu': 'رجوع', 'vp.noSubs': 'لا توجد ترجمة لهذا الفيديو.', 'vp.subsOff': 'الترجمة متوقفة', 'vp.subsOn': 'الترجمة: {l}', 'vp.off': 'إيقاف', 'vp.speed': 'السرعة', 'vp.quality': 'الجودة', 'vp.audio': 'الصوت', 'vp.normal': 'عادية', 'vp.auto': 'تلقائي', 'vp.autoQ': 'تلقائي ({q})', 'vp.nothing': 'لا يوجد ما يمكن تغييره في هذا البث.', 'vp.track': 'مسار {n}', 'vp.audioN': 'صوت {n}',
    'room.ready': 'الغرفة {code} جاهزة. أرسل الرمز إلى عائلتك.', 'room.notReady': 'خادم الغرف لم يرد. ربما ما زال يبدأ؛ حاول بعد لحظات.', 'room.created': 'تم إنشاء الغرفة. شارك الرمز!', 'room.youJoined': 'انضممت إلى الغرفة.', 'room.joinedN': 'انضم {n}.', 'room.leftN': 'غادر {n}.', 'room.nowHost': 'أصبحت أنت المضيف.', 'room.sharerLeft': 'غادر من كان يشارك، فانتهى البث.', 'room.stoppedN': 'أوقف {n} التشغيل.', 'room.playingN': '{n} يشغّل: {s}', 'room.pausedN': 'أوقف {n} مؤقتاً.', 'room.playedN': 'شغّل {n}.', 'room.noGuestCtl': 'أوقف المضيف تحكم الضيوف.', 'room.onlyHost': 'المضيف فقط يمكنه تغيير ما يُعرض.', 'room.disconnected': 'انقطع الاتصال بالخادم.', 'room.someone': 'شخص ما', 'room.enterCode': 'اكتب رمز الغرفة المكوّن من 6 أحرف.', 'room.starting': 'جارٍ تجهيز غرفتك…', 'iptv.seeAll': 'عرض الكل', 'iptv.all': 'الكل', 'room.blockedSrc': 'تم حظر مصدر بعنوان غير مدعوم.', 'room.connectingTo': 'جارٍ الاتصال ببث {n}…', 'room.ownLogin': 'يعمل بحساب IPTV الخاص بك.', 'room.streamingFrom': 'البث من {n}…', 'room.codeCopied': 'تم نسخ رمز الغرفة', 'party.copyLink': 'رابط الدعوة', 'party.linkHint': 'يفتحه أصحابك في أي متصفح، بدون تثبيت', 'party.linkCopied': 'تم نسخ رابط الدعوة. ابعته على واتساب، ويدخلوا من المتصفح بدون تثبيت.', 'party.inviteMsg': 'تعالى نتفرج سوا على سهرة: {url}', 'room.inBrowser': 'من المتصفح', 'pl.m3u': 'قائمة M3U', 'pl.inUse': 'قيد الاستخدام', 'pl.use': 'استخدام', 'pl.remove': 'إزالة {n}', 'pl.removeQ': 'إزالة "{n}"؟', 'pl.none': 'لا توجد قوائم بعد. أضف حساب IPTV بالأسفل.', 'pl.expires': 'ينتهي {d}', 'pl.cons': '{a}/{m} اتصالات', 'room.notFound': 'لم يتم العثور على الغرفة. تأكد من الرمز.', 'room.host': 'المضيف', 'room.watching': 'يشاهد', 'room.noAnswer': 'خادم الغرف لم يرد.', 'room.unreachable': 'تعذّر الوصول إلى خادم الغرف ({url}).', 'friends.sendFailed': 'تعذّر الإرسال. تحقق من الاتصال وحاول مرة أخرى.', 'friend.asking': 'جارٍ طلب الانضمام…', 'friend.sameRoom': 'أنتما في الغرفة نفسها بالفعل.', 'friend.wants': '{n} يريد إضافتك صديقاً', 'friend.accepted': 'قبل {n} طلبك', 'friend.decline': 'رفض', 'friend.cancel': 'إلغاء الطلب', 'friend.remove': 'إزالة الصديق', 'friend.removeQ': 'إزالة {n} من أصدقائك؟', 'friend.invited': 'تمت دعوة {n}', 'invite.text': 'دعاك إلى الغرفة {code}', 'invite.notNow': 'ليس الآن', 'room.waking': 'جارٍ تشغيل خادم الغرف… قد يستغرق ذلك دقيقة.', 'room.streamSlow': 'لم يبدأ البث بعد. ربما انقطع اتصال من يشارك.',
    'acc.delete': 'حذف الحساب', 'acc.deleteQ': 'حذف حساب {n} نهائياً؟ سيُمحى ملفك وأصدقاؤك وسجل المشاهدة، ولا يمكن التراجع عن ذلك.', 'acc.deleted': 'تم حذف حسابك وكل بياناته.', 'acc.deleteUnavailable': 'لا يمكن حذف الحساب من التطبيق بعد. حاول لاحقاً.', 'acc.deleteNoAccount': 'لست مسجّلاً بحساب.',
    'prayer.title': 'مواقيت الصلاة', 'prayer.setting': 'إيقاف مؤقت عند الصلاة', 'prayer.city': 'المدينة', 'prayer.method': 'طريقة الحساب', 'prayer.auto': 'تلقائي ({m})', 'prayer.hint': 'في الغرفة، مدينة المضيف تحدد المواقيت للجميع. يتوقف الفيلم عند الأذان وينتظر حتى يضغط المضيف تشغيل.', 'prayer.break': 'استراحة الصلاة', 'prayer.at': '{time} في {city}', 'prayer.waitHost': 'الفيلم ينتظر. سيضغط المضيف تشغيل عندما يعود الجميع.', 'prayer.waitYou': 'الفيلم ينتظر. اضغط متابعة عندما يعود الجميع.', 'prayer.resume': 'متابعة', 'prayer.soon': '{p} بعد دقيقتين ({c})', 'prayer.started': 'استراحة الصلاة: {p} ({c})', 'prayer.roomOn': 'استراحة الصلاة مفعّلة · مواقيت {c}', 'prayer.roomSwitch': 'إيقاف مؤقت عند الصلاة ({c})',
    'room.lock': 'قفل الغرفة (لا يدخل أحد جديد)', 'room.pwLabel': 'كلمة سر الغرفة', 'room.pwPh': 'من غير كلمة سر', 'room.pwSave': 'حفظ', 'room.pwTag': 'بكلمة سر', 'room.pwOn': 'الغرفة بقت بكلمة سر. رابط الدعوة فيه كلمة السر، واللي معاه الرمز بس هيتطلب منه يكتبها.', 'room.pwOff': 'الغرفة بقت من غير كلمة سر.', 'room.needPassword': 'الغرفة دي محتاجة كلمة سر.', 'room.wrongPassword': 'كلمة السر غلط.', 'room.pwAsk': 'كلمة سر الغرفة {code}', 'room.pwAskBtn': 'ادخل', 'room.badLink': 'ده مش رابط غرفة سهرة ولا رمز غرفة.', 'room.linkJoining': 'بدخلك الغرفة {code}…', 'room.lockedTag': 'مقفلة', 'room.nowLocked': 'تم قفل الغرفة، فلا يدخل أحد جديد.', 'room.nowOpen': 'الغرفة مفتوحة من جديد.', 'room.locked': 'هذه الغرفة مقفلة. اطلب من المضيف فتحها.', 'room.full': 'هذه الغرفة ممتلئة.', 'room.rate': 'محاولات كثيرة. انتظر دقيقة ثم حاول مرة أخرى.', 'room.busy': 'خادم الغرف مشغول. حاول مرة أخرى بعد دقيقة.', 'room.kick': 'إخراج من الغرفة', 'room.kickQ': 'إخراج {n} من الغرفة؟ لن يستطيع العودة إليها.', 'room.kickedN': 'تم إخراج {n} من الغرفة.', 'room.kickedYou': 'أخرجك المضيف من الغرفة.', 'room.kickedErr': 'تم إخراجك من هذه الغرفة، فلا يمكنك دخولها مجدداً.', 'room.actionsFor': 'خيارات {n}', 'room.giveControl': 'السماح بالتحكم', 'room.takeControl': 'إلغاء التحكم', 'room.makeHost': 'جعله المضيف', 'room.makeHostQ': 'جعل {n} مضيف الغرفة؟ سيتحكم هو في الغرفة بدلاً منك.', 'room.hostIsN': 'أصبح {n} المضيف.', 'room.canControl': 'يتحكم', 'room.youCanControl': 'سمح لك المضيف بالتحكم في التشغيل.', 'room.youCantControl': 'ألغى المضيف تحكمك في التشغيل.', 'room.canControlN': 'يمكن لـ {n} التحكم في التشغيل الآن.', 'room.cantControlN': 'لم يعد {n} يتحكم في التشغيل.', 'party.status': 'متصل · {n} يشاهدون', 'chat.open': 'فتح الدردشة', 'chat.voiceNote': 'رسالة صوتية', 'chat.soundSetting': 'صوت عند وصول رسائل الدردشة',
    'room.reconnecting': 'انقطع الاتصال. جارٍ إعادة الاتصال…', 'room.reconnected': 'عاد الاتصال.', 'room.lostRoom': 'تعذّرت إعادة الاتصال، فخرجت من الغرفة.',
    'voice.settings': 'الصوت','voice.input': 'الميكروفون', 'voice.output': 'السماعات', 'voice.default': 'الافتراضي في النظام', 'voice.micN': 'ميكروفون {n}', 'voice.spkN': 'سماعة {n}', 'voice.test': 'اختبار الميكروفون', 'voice.stopTest': 'إيقاف الاختبار', 'voice.allowMic': 'اسمح بالميكروفون لرؤية اسمه',
    'duck.setting': 'خفض صوت الفيلم عندما يتحدث أحد في المكالمة', 'duck.strength': 'مقدار الخفض', 'duck.light': 'خفيف', 'duck.medium': 'متوسط', 'duck.strong': 'قوي', 'duck.self': 'وأيضاً عندما أتحدث أنا',
    'voice.mode': 'طريقة الإدخال', 'voice.vad': 'عند التحدث', 'voice.ptt': 'اضغط للتحدث', 'voice.pttKey': 'مفتاح الضغط للتحدث', 'voice.pressKey': 'اضغط مفتاحاً…', 'voice.pttHint': 'اضغط عليه مطولاً وسهرة هي النافذة النشطة. انقر لاختيار مفتاح آخر.', 'voice.pttTitle': 'اضغط للتحدث: {key}',
    'voice.title': 'الصوت','voice.join': 'انضم للمكالمة الصوتية', 'voice.joining': 'جارٍ الاتصال…', 'voice.count': '{n} في المكالمة', 'voice.empty': 'لا أحد في المكالمة بعد', 'voice.inVoice': 'في المكالمة',
    'voice.mute': 'كتم الميكروفون', 'voice.unmute': 'إلغاء كتم الميكروفون', 'voice.deafen': 'كتم الصوت', 'voice.undeafen': 'إلغاء كتم الصوت', 'voice.leave': 'مغادرة المكالمة', 'voice.muted': 'الميكروفون مكتوم', 'voice.deafened': 'الصوت مكتوم', 'voice.connecting': 'جارٍ الاتصال', 'voice.volumeOf': 'مستوى صوت {name}', 'voice.diag': 'جودة الصوت', 'voice.diagDirect': 'مباشر', 'voice.diagRelay': 'عبر سيرفر', 'voice.diagMore': 'اضغط لعرض الأرقام', 'voice.q.good': 'ممتاز', 'voice.q.fair': 'متوسط', 'voice.q.poor': 'ضعيف', 'voice.q.wait': 'جارٍ القياس…',
    'voice.record': 'تسجيل رسالة صوتية', 'voice.recording': 'جارٍ التسجيل…', 'voice.play': 'تشغيل', 'voice.pause': 'إيقاف مؤقت', 'voice.position': 'موضع التشغيل', 'voice.you': 'أنت',
    'voice.serverOld': 'خادم الغرف لا يدعم الصوت بعد. حدّث الخادم ثم أعد الدخول للغرفة.', 'voice.micBlocked': 'لا يمكن الوصول إلى الميكروفون. اسمح لسهرة باستخدامه من إعدادات النظام.', 'voice.noMic': 'لم يُعثر على ميكروفون.', 'voice.tooShort': 'الرسالة قصيرة جداً. اضغط مرة وتحدّث ثم أرسل.', 'voice.tooBig': 'الرسالة الصوتية كبيرة جداً.', 'voice.cantPlay': 'تعذّر تشغيل هذه الرسالة الصوتية.',
    'link.clearAsk': 'مسح كل الروابط الأخيرة؟', 'link.cleared': 'تم مسح الروابط الأخيرة', 'link.removed': 'أُزيل الرابط من الأخيرة',
    'sl.title': 'الروابط المحفوظة', 'sl.newFolder': 'مجلد جديد', 'sl.newFolderName': 'اسم المجلد', 'sl.create': 'إنشاء', 'sl.unsorted': 'غير مصنّفة', 'sl.empty': 'احفظ رابطاً ليظهر هنا لاحقاً، داخل مجلد أو بدونه.', 'sl.pickFolder': 'احفظ في…', 'sl.moveTo': 'انقل إلى…', 'sl.saved': 'تم الحفظ في {name}', 'sl.moved': 'تم النقل إلى {name}', 'sl.removed': 'أُزيل الرابط المحفوظ', 'sl.folderRemoved': 'تم حذف المجلد. نُقلت روابطه إلى غير المصنّفة.', 'sl.deleteAsk': 'حذف "{name}"؟ ستنتقل روابطه إلى غير المصنّفة.', 'sl.save': 'حفظ', 'sl.move': 'نقل إلى مجلد', 'sl.rename': 'إعادة تسمية', 'sl.delete': 'حذف', 'sl.yesDelete': 'نعم، احذف', 'sl.needUrl': 'اكتب رابطاً أو الصقه أولاً.',
    'room.shareIptv': 'الضيوف يشغّلون IPTV الخاص بي مباشرة', 'room.shareIptvSub': 'جودة كاملة لا تعتمد على سرعة إنترنتك. يستخدم حساب IPTV الخاص بك على أجهزتهم، فتأكد من عدد الشاشات المسموح بها في اشتراكك.', 'room.directPlaying': 'يعمل مباشرة بجودة كاملة.', 'room.ownCopy': 'فتح نسختي من الملف', 'room.ownCopyPlaying': 'تعمل نسختك من الملف بجودة كاملة ومتزامنة مع الغرفة.',
    'upd.cardDownloading': 'جارٍ تنزيل سهرة {v}', 'upd.cardDownloadingSub': '{p}٪ · يمكنك متابعة المشاهدة', 'upd.cardAvailable': 'صدر سهرة {v}', 'upd.cardAvailableSub': 'نزّله من صفحة الإصدار.',
    'music.likedSongs': 'أغانٍ أعجبتك', 'music.yourPlaylists': 'قوائمك', 'music.yourArtists': 'فنانون تتابعهم', 'music.artist': 'فنان',
    'music.home': 'الرئيسية', 'music.explore': 'استكشاف', 'music.library': 'مكتبتي', 'music.newReleases': 'إصدارات جديدة', 'music.charts': 'الأكثر استماعاً', 'music.topSongs': 'أفضل الأغاني', 'music.playAll': 'تشغيل الكل', 'music.signInNote': 'سجّل الدخول لرؤية أغانيك وقوائمك وفنانيك المحفوظة.', 'music.savedAlbumsNote': 'الألبومات المحفوظة من مكتبة يوتيوب ميوزك تحتاج تسجيل دخول موسيقى، وهي غير متاحة في سهرة بعد — ستظهر هنا عند توفّرها.', 'music.history': 'سمعتها مؤخراً', 'mhist.title': 'سجل الاستماع', 'mhist.inSahra': 'في سهرة', 'mhist.cleared': 'مُسح سجل الاستماع.', 'mhist.clearedNotYt': 'مُسح سجل الاستماع في سهرة. سجلك على يوتيوب لم يتغيّر.', 'mhist.ytFailed': 'تعذّرت إزالتها من سجل يوتيوب. حاول مجدداً.', 'mhist.allYt': 'كل ما سمعته على يوتيوب', 'mhist.before': 'قبل ذلك', 'music.noHistory': 'لم تشغّل شيئاً بعد — ما تسمعه يظهر هنا.', 'music.clearHistory': 'مسح السجل', 'music.loadError': 'تعذّر تحميل الموسيقى الآن. تحقّق من اتصالك وحاول مجدداً.', 'music.exploreEmpty': 'هذا القسم غير متاح الآن.', 'music.searchError': 'تعذّر البحث الآن. تحقّق من اتصالك وحاول مجدداً.', 'music.noResults': 'لا توجد أغانٍ تطابق “{q}”.', 'music.nearest': 'لم نجد أغنية بهذا الاسم. هذه أقرب نتائج “{q}” في يوتيوب:', 'music.searchTop': 'الأكثر تطابقاً', 'music.topArtists': 'أبرز الفنانين',
    'player.inSync': 'متزامن · {n}',
    'stream.inApp': '{name} يعمل على الموبايل في تطبيقه فقط، فتحناه لك.', 'stream.needApp': '{name} يعمل على الموبايل في تطبيقه فقط. ثبّته من المتجر ثم افتحه من سهرة.', 'stream.inAppRoom': 'فتحنا نفس الحلقة في تطبيق {name}. التشغيل والإيقاف لا يتزامنان مع الغرفة، والصوت والدردشة باقيان في سهرة.',
    'iptv.emptyT': 'أضف قائمة IPTV', 'iptv.emptyS': 'عنوان السيرفر واسم المستخدم وكلمة المرور، أو رابط M3U. تبقى على هذا الكمبيوتر.', 'iptv.emptyBtn': 'إضافة قائمة',
    'yt.search': 'ابحث في يوتيوب', 'yt.loadingVideo': 'الفيديو بيحمّل…', 'yt.website': 'موقع يوتيوب', 'yt.signin': 'تسجيل الدخول', 'yt.signinGoogle': 'تسجيل الدخول بحساب Google', 'yt.account': 'حساب يوتيوب', 'yt.signOut': 'تسجيل الخروج', 'yt.staysSignedIn': 'يبقى سهرة متصلاً بحسابك حتى تسجّل الخروج.', 'yt.connected': 'تم ربط يوتيوب', 'yt.signedOut': 'تم تسجيل الخروج من يوتيوب', 'yt.notSetUp': 'تسجيل الدخول إلى يوتيوب لم يُجهَّز بعد في هذه النسخة. يمكنك البحث والمشاهدة بدون حساب.', 'yt.finishInBrowser': 'أكمل تسجيل الدخول في متصفحك', 'yt.finishInBrowserSub': 'فتحنا صفحة Google في متصفحك. اختر حسابك ووافق، ثم ارجع إلى سهرة.', 'yt.codeTitle': 'ربط حساب يوتيوب', 'yt.codeStep1': 'على هاتفك أو حاسوبك افتح', 'yt.codeStep2': 'وأدخل هذا الرمز، ثم اختر حسابك. ستتحدّث هذه الشاشة وحدها.', 'yt.openDevice': 'فتح الصفحة', 'yt.welcomeTitle': 'يوتيوب الخاص بك في سهرة', 'yt.welcomeSub': 'سجّل الدخول مرة واحدة في متصفحك لترى اشتراكاتك وقوائمك والفيديوهات التي أعجبتك، وشاهدها مع من تحب.', 'yt.welcomeSubCode': 'سجّل الدخول مرة واحدة برمز على google.com/device لترى اشتراكاتك وقوائمك والفيديوهات التي أعجبتك.', 'yt.searchOnly': 'ابحث بدون حساب', 'yt.subs': 'جديد من اشتراكاتك', 'yt.liked': 'فيديوهات أعجبتك', 'yt.playlists': 'قوائم التشغيل', 'yt.videos': '{n} فيديو', 'yt.nothing': 'لا يوجد شيء هنا بعد.', 'yt.loadError': 'يوتيوب لا يستجيب الآن. حاول مرة أخرى بعد قليل.', 'yt.noResults': 'لا نتائج لـ «{q}».', 'yt.back': 'رجوع', 'yt.notEmbeddable': 'هذا الفيديو لا يعمل خارج يوتيوب، فتحناه في صفحة يوتيوب.', 'yt.stuckRetry': 'الفيديو توقف، نشغّله من جديد من نفس الدقيقة…', 'yt.stuckGiveUp': 'الفيديو يتوقف كل مرة. جرّب فيديو آخر أو أعد فتح سهرة.',
    'cw.remove': 'إزالة', 'cw.clear': 'مسح الكل', 'cw.clearAsk': 'مسح القائمة كلها؟', 'cw.yes': 'نعم، امسح', 'cw.removed': 'أُزيل من متابعة المشاهدة', 'cw.cleared': 'تم مسح متابعة المشاهدة', 'cw.undo': 'تراجع',
    'common.menu': 'القائمة', 'common.or': 'أو ادخل برمز الغرفة', 'common.cancel': 'إلغاء',
    'greet.morning': 'صباح الخير', 'greet.afternoon': 'مساء الخير', 'greet.evening': 'سهرة سعيدة', 'greet.night': 'سهرة سعيدة',
    'auth.lede': 'شاهدوا معاً مع العائلة والأصدقاء أينما كانوا.', 'auth.signin': 'تسجيل الدخول', 'auth.signup': 'إنشاء حساب',
    'auth.username': 'اسم المستخدم', 'auth.display': 'الاسم الظاهر للآخرين', 'auth.password': 'كلمة المرور',
    'auth.offline': 'المتابعة بدون حساب', 'auth.google': 'المتابعة باستخدام Google', 'auth.or': 'أو باسم مستخدم', 'auth.googleWait': 'أكمل تسجيل الدخول في المتصفح…', 'auth.badEmail': 'اكتب اسم مستخدم مش إيميل. لو حسابك بجوجل ادخل بزرار جوجل، وعلى التلفزيون بكود QR.', 'auth.badUser': 'اسم المستخدم من 3 لـ20: حروف إنجليزي وأرقام و _ و . من غير مسافات.', 'auth.badPass': 'كلمة المرور 6 حروف على الأقل.', 'menu.title': 'ماذا سنشاهد الليلة؟', 'set.theme': 'المظهر', 'theme.system': 'مثل ويندوز', 'theme.light': 'فاتح', 'theme.dark': 'داكن', 'browse.continue': 'متابعة المشاهدة', 'browse.mylist': 'قائمتي', 'browse.cwEmpty': 'لا شيء للمتابعة بعد. ما تبدأ مشاهدته يظهر هنا.', 'browse.mlEmpty': 'قائمتك فارغة. افتح عملاً واختر «أضف إلى قائمتي».', 'ml.add': 'أضف إلى قائمتي', 'ml.inList': 'في قائمتي', 'ml.added': 'أُضيف إلى قائمتي', 'ml.removed': 'أُزيل من قائمتي', 'search.all': 'ابحث في كل شيء', 'search.live': 'ابحث في القنوات', 'search.movies': 'ابحث في الأفلام', 'search.series': 'ابحث في المسلسلات', 'upd.title': 'التحديثات', 'upd.check': 'البحث عن تحديثات', 'upd.restart': 'أعد التشغيل للتحديث', 'upd.checking': 'نبحث عن تحديثات…', 'upd.latest': 'لديك أحدث إصدار.', 'upd.dev': 'التحديثات تعمل في التطبيق المثبّت.', 'upd.downloading': 'نحمّل الإصدار {v}… {p}٪', 'upd.ready': 'الإصدار {v} جاهز.', 'upd.error': 'تعذّر البحث عن تحديثات. حاول لاحقاً.', 'upd.cardTitle': 'إصدار جديد من سهرة جاهز', 'upd.cardSub': 'يُثبَّت الإصدار {v} عند إعادة التشغيل.', 'upd.restartNow': 'أعد التشغيل الآن', 'upd.available': 'صدر الإصدار {v}.', 'upd.download': 'تنزيل', 'upd.later': 'لاحقاً', 'music.unavailable': 'لا يمكن تشغيل هذه الأغنية هنا. ننتقل إلى التالية.', 'auth.signout': 'تسجيل الخروج',
    'opt.iptv': 'IPTV', 'opt.iptvSub': 'قنوات مباشرة وأفلام ومسلسلات من قائمتك',
    'opt.link': 'يوتيوب ونتفليكس والروابط', 'opt.linkSub': 'كل شخص يفتحه بحسابه',
    'opt.screen': 'شارك شاشتك', 'opt.screenSub': 'نافذة أو الشاشة كاملة مع الصوت',
    'opt.file': 'شغّل ملف فيديو', 'opt.fileSub': 'يُبث من جهازك إلى الغرفة',
    'opt.together': 'شاهدوا معاً', 'opt.togetherSub': 'ابدأ غرفة أو ادخل برمز',
    'friends.title': 'الأصدقاء', 'friends.addPh': 'أضف باسم المستخدم', 'history.title': 'تابع المشاهدة',
    'nav.live': 'البث المباشر', 'nav.movies': 'أفلام', 'nav.series': 'مسلسلات',
    'browse.searchItems': 'ابحث في هذه الفئة', 'browse.filterCats': 'تصفية الفئات',
    'link.title': 'ماذا سنشاهد؟', 'link.sub': 'شاهد أو برايم فيديو أو أي صفحة فيها فيديو، أو رابط ‎.mp4 / .m3u8 مباشر. كل شخص يفتحه بحسابه.', 'link.open': 'افتح', 'link.paste': 'لصق', 'link.clipEmpty': 'لا يوجد شيء للصق. انسخ رابطاً أولاً.', 'link.perk1': 'بلا إعلانات ولا نوافذ منبثقة', 'link.perk1s': 'نحجب الإعلانات والنوافذ المنبثقة في كل المواقع.', 'link.perk2': 'الفيديو فقط', 'link.perk2s': 'إذا كانت الصفحة تعرض فيديو، اضغط «شغّل الفيديو فقط» لمشاهدته في مشغّل سهرة.', 'link.perk3': 'معاً', 'link.perk3s': 'مع تفعيل «المشاهدة معاً» يفتح الجميع الصفحة نفسها بتزامن.', 'link.recent': 'الأخيرة', 'link.found': 'شغّل الفيديو فقط', 'link.choose': 'اختر الفيديو', 'web.back': 'الصفحة السابقة', 'web.forward': 'الصفحة التالية', 'link.videoN': 'فيديو {n}', 'link.latest': 'الأحدث', 'link.stream': 'بث', 'link.foundMany': '{n} فيديوهات في هذه الصفحة',
    'svc.free': 'مجاني', 'svc.own': 'بحسابك',
    'screen.title': 'اختر ما تريد مشاركته',
    'file.drop': 'أسقط فيديو هنا', 'file.or': 'أو اضغط لاختيار ملف. يعمل MP4 و WebM ومعظم ملفات MKV.', 'file.note': 'الملف عندك فقط، والباقون يشاهدونه مبثوثاً من جهازك.',
    'room.lobbyTitle': 'ابدأ سهرة', 'room.lobby': 'ابدأ غرفة وأرسل الرمز، أو ادعُ أصدقاءك المتصلين.', 'room.create': 'ابدأ غرفة', 'room.join': 'دخول',
    'room.code': 'رمز الغرفة', 'room.guestCtl': 'يمكن للضيوف الإيقاف والتقديم', 'room.link': 'رابط', 'room.screen': 'الشاشة', 'room.file': 'ملف',
    'room.leave': 'غادر الغرفة', 'room.msgPh': 'رسالة', 'room.watchTogether': 'شاهدوا معاً', 'room.inRoom': 'غرفة {code} · {n}',
    'player.nothing': 'لا شيء قيد التشغيل', 'player.resync': 'مزامنة', 'player.stop': 'إيقاف', 'player.empty': 'لم يبدأ التشغيل بعد.',
    'acc.lede': 'بيانات IPTV محفوظة مشفّرة على هذا الجهاز ولا تُرسل إلى أي غرفة.', 'acc.xtream': 'خادم + اسم مستخدم', 'acc.m3u': 'رابط M3U',
    'acc.name': 'اسم القائمة', 'acc.server': 'عنوان الخادم', 'acc.user': 'اسم المستخدم', 'acc.pass': 'كلمة المرور', 'acc.m3uUrl': 'رابط M3U', 'acc.add': 'أضف القائمة', 'acc.unlimited': 'غير محدود',
    'set.lang': 'اللغة', 'set.liveFmt': 'صيغة البث المباشر', 'set.color': 'لونك في الغرف', 'set.advanced': 'متقدم', 'set.server': 'خادم الغرف', 'set.turn': 'خادم TURN (للشبكات المقيدة)', 'set.save': 'حفظ', 'set.ratings': 'تقييمات IMDb لأفلام ومسلسلات IPTV', 'set.ratingsCard': 'التقييم الظاهر على البوستر', 'set.ratingsImdb': 'IMDb', 'set.ratingsProvider': 'مزوّد IPTV', 'set.tmdbKey': 'مفتاحك الخاص لـ TMDB (اختياري)', 'set.tmdbHint': 'تجلب سهرة الترند والعناوين العربية دون مفتاح. إن أضفت مفتاحك من themoviedb.org فستستخدمه بدلاً من مفتاح سهرة.', 'set.omdbKey': 'مفتاح OMDb (اختياري — لعدد الأصوات)', 'set.omdbHint': 'مفتاح مجاني من omdbapi.com. يضيف عدد أصوات IMDb في صفحة التفاصيل.', 'lb.rate': 'قيّم على Letterboxd',
    'trending.movies': 'الرائج · أفلام', 'trending.series': 'الرائج · مسلسلات', 'trending.genres': 'الأنواع', 'trending.notInPlaylist': 'هذا العمل غير موجود في قائمتك. المعلومات هنا من TMDB فقط، ولا يوجد تشغيل من هنا.', 'trending.fromTmdb': 'البيانات والبوستر من TMDB.',
    'status.online': 'متصل', 'status.offline': 'غير متصل', 'status.inRoom': 'في غرفة', 'status.localOnly': 'بدون حساب',
    'friend.invite': 'دعوة', 'friend.join': 'انضم', 'friend.accept': 'قبول', 'friend.pending': 'بانتظار الموافقة',
    'friends.none': 'لا أصدقاء بعد. أضف العائلة باسم المستخدم في الأعلى.', 'friends.signin': 'سجّل الدخول لترى أصدقاءك المتصلين.',
    'history.none': 'ما تشاهده سيظهر هنا لتكمله لاحقاً.',
    'tg.sub': 'كل ما تشغّله يُفتح لكل من في غرفتك', 'tg.newRoom': 'تبدأ غرفة جديدة عند اختيارك', 'friends.online': 'متصلون الآن:',
    'card.iptv': 'بث مباشر وأفلام ومسلسلات', 'card.youtube': 'فيديوهات وبث مباشر', 'card.netflix': 'بحسابك الخاص', 'card.fileT': 'ملف فيديو', 'card.file': 'من جهازك', 'card.screenT': 'مشاركة الشاشة', 'card.screen': 'أي نافذة مع الصوت', 'card.linkT': 'أي رابط', 'card.link': 'أي موقع أو رابط فيديو',
    'browse.channels': '{n} قناة', 'browse.titles': '{n} عنوان', 'browse.showing': 'يُعرض {n}',
    'tv.home': 'الرئيسية', 'tv.search': 'بحث', 'party.title': 'سهرة جماعية', 'party.codeLabel': 'رمز الغرفة', 'party.people': 'الحضور', 'party.chat': 'الدردشة', 'common.copy': 'نسخ', 'nav.playlists': 'قوائم IPTV',
    'card.music': 'أغانٍ وكلمات واستماع جماعي', 'ytmrs.install': 'تثبيت ytm-rs', 'ytmrs.open': 'فتح ytm-rs', 'ytmrs.lede': 'يشغّل سهرة يوتيوب ميوزك في ytm-rs، تطبيق سريع ومجاني: صفحتك، البحث، كلمات متزامنة، وجلسات استماع جماعية.', 'ytmrs.f1': 'مجاني ومفتوح المصدر', 'ytmrs.f2': 'حوالي 11 ميغابايت، بدون إعداد', 'ytmrs.f3': 'سجّل الدخول بحساب Google الخاص بك', 'ytmrs.jam': 'للاستماع معاً: ابدأ Jam في ytm-rs والصق رابطه في دردشة الغرفة.', 'card.musicT': 'موسيقى', 'screen.music': 'موسيقى', 'music.search': 'ابحث عن أغنية أو فنان', 'music.signin': 'تسجيل الدخول',
    'card.streamT': 'منصات البث', 'card.stream': 'نتفليكس وشاهد وOSN+ والمزيد', 'screen.streaming': 'منصات البث', 'stream.title': 'منصات البث',
    'stream.sub': 'تُفتح كل منصة داخل سهرة بحسابك الخاص. سجّل الدخول مرة واحدة ويبقى محفوظاً. ومع تفعيل «المشاهدة معاً» يفتح كل من في غرفتك الصفحة نفسها.',
    'stream.open': 'افتح', 'stream.arabic': 'عربي', 'app.recovered': 'واجهت سهرة مشكلة وأُعيد تشغيلها. نكمل من حيث توقفت…', 'web.crashed': 'توقفت الصفحة عن العمل. نعيد فتحها من حيث توقفت…', 'link.expired': 'انتهت صلاحية رابط الفيديو. نعيد فتح الصفحة من حيث توقفت…', 'stream.forget': 'نسيان البريد المحفوظ', 'stream.forgotten': 'لن يُملأ بريدك في {name} تلقائياً بعد الآن. يبقى تسجيل دخولك في الموقع كما هو.',
    'pf.netflix': 'مسلسلات وأفلام عالمية', 'pf.shahid': 'مسلسلات عربية وقنوات MBC مباشرة', 'pf.osn': 'إنتاجات HBO وأعمال عربية حصرية', 'pf.disney': 'ديزني وبيكسار ومارفل وحرب النجوم',
    'pf.prime': 'أفلام ومسلسلات وأعمال Amazon الأصلية', 'pf.watchit': 'دراما وأفلام مصرية', 'pf.yango': 'أفلام ومسلسلات عربية وعالمية', 'pf.apple': 'أعمال Apple الأصلية',
    'qr.signIn': 'الدخول بكود QR', 'qr.title': 'امسح الكود عشان تدخل', 'qr.useUsername': 'الدخول باسم المستخدم بدل كده',
    'qr.step1': 'صوّر الكود بكاميرا أي موبايل (آيفون أو أندرويد). مش محتاج تنزّل حاجة.', 'qr.step2': 'ادخل بجوجل أو باسم مستخدم، أو اعمل حساب جديد.', 'qr.step3': 'اتأكد من الكود ووافق.',
    'qr.orType': 'الكود ده لازم يطابق اللي على الموبايل:', 'qr.waiting': 'مستني الموبايل…', 'qr.scanned': 'الموبايل شاف الكود…', 'qr.signingIn': 'بيدخل على الحساب…',
    'qr.failed': 'معرفناش نكمل الدخول. حاول تاني.', 'qr.notReady': 'الدخول بالـ QR لسه مش متجهز على السيرفر.', 'qr.noAccount': 'لازم تكون داخل على حسابك في سهرة على الموبايل الأول.',
    'qr.row': 'دخّل تلفزيون بكود QR', 'qr.rowSub': 'امسح الكود اللي على التلفزيون ويدخل على حسابك ده.', 'qr.scanTitle': 'امسح كود التلفزيون',
    'qr.pointAt': 'وجّه الكاميرا على الكود اللي على شاشة التلفزيون.', 'qr.orTypeHere': 'أو اكتب الكود اللي تحت الـ QR:', 'qr.typeCode': 'الكود', 'qr.next': 'التالي',
    'qr.badCode': 'الكود 8 حروف وأرقام، زي ABCD-2345.', 'qr.notOurs': 'ده مش كود دخول سهرة.', 'qr.camBlocked': 'الكاميرا مقفولة لسهرة. اسمح بيها من إعدادات الجهاز، أو اكتب الكود.', 'qr.noCam': 'مفيش كاميرا شغالة. اكتب الكود اللي تحت الـ QR.',
    'qr.confirmQ': 'تدخّل الجهاز ده على حسابك؟', 'qr.confirmWarn': 'وافق بس لو الكود ده ظاهر على تلفزيونك انت. اللي يوافق عليه بيدخل على حسابك.', 'qr.approve': 'أيوه، دخّله', 'qr.approving': 'بيدخّل التلفزيون…',
    'qr.done': 'تمام. {device} بيدخل على حسابك دلوقتي.', 'qr.ok': 'تمام', 'qr.codeGone': 'الكود ده خلص أو اتستخدم. اعرض كود جديد على التلفزيون وامسحه تاني.',
    'iptv.ispQuota': 'حوّل مزود الإنترنت الطلب إلى صفحة تنبيه: يبدو أن باقة الإنترنت نفدت. جدّد الباقة، أو افتح أي موقع في المتصفح واختر "متابعة التصفح"، ثم حاول مرة أخرى.', 'iptv.notFound': 'لم يعد هذا في قائمة التشغيل.', 'yh.panel': 'يوتيوب ويوتيوب ميوزك', 'yh.switch': 'أضف ما أشغّله في سهرة إلى سجل يوتيوب ويوتيوب ميوزك', 'yh.sub': 'فقط عندما تكون مسجّل الدخول في موقع يوتيوب المفتوح داخل سهرة؛ تسجيل الدخول بجوجل وحده لا يكفي. يُحسب بعدها في سجلك وملخص السنة (Recap) والترشيحات هناك.', 'iptv.html': 'أرسل الخادم صفحة ويب بدلاً من بيانات IPTV. تأكد من رابط الخادم، فقد يكون مزود الإنترنت يحجبه.',
    'screen.iptv': 'IPTV', 'screen.link': 'الروابط', 'screen.screen': 'مشاركة الشاشة', 'screen.file': 'ملف فيديو', 'screen.together': 'شاهدوا معاً', 'screen.player': 'قيد التشغيل', 'screen.playlists': 'قوائم التشغيل', 'screen.settings': 'الإعدادات',
  },
  en: {
    'rs.tabLink': 'Link', 'rs.tab': 'Ready sites', 'rs.new': 'New', 'rs.title': 'Ready sites', 'rs.sub': 'Sites Sahra cleans of ads and pop-ups, with a layout made for Sahra.', 'rs.stardima': 'Dubbed and subtitled cartoons', 'rs.open': 'Open', 'rs.cinema': 'Full screen', 'rs.cinemaOff': 'Back to the page', 'rs.cinemaTitle': "The video fills the screen, with Sahra's controls under it", 'rs.more': 'More sites coming',
    "vote.start": "Start a vote", "vote.idle": "What do we watch tonight?", "vote.title": "What do we watch?", "vote.opened": "{n} started a vote: what do we watch?", "vote.suggest": "Suggest", "vote.close": "Close vote", "vote.cancel": "Cancel vote", "vote.cancelled": "The vote was cancelled.", "vote.by": "by {n}", "vote.tie": "It's a tie. Pick one:", "vote.won": "{s} won. Starting…", "vote.failed": "Couldn't start {s}.", "vote.dup": "Already suggested", "vote.limitMe": "You can suggest up to 3 titles", "vote.limitRound": "This vote is full (12 titles)", "vote.bad": "That can't be suggested", "vote.mine": "My IPTV", "vote.theirs": "{n}'s IPTV", "vote.yt": "YouTube", "vote.netflix": "Search on Netflix", "vote.ask": "Ask the room", "vote.asked": "Asked the room. Their matches appear below.", "vote.nothing": "Not found", "vote.searching": "Searching…", "vote.link": "Suggest this link", "vote.page": "Suggest this page", "vote.sent": "Suggested", "vote.series": "Series · starts at episode 1", "vote.letSearch": "Let the room search my IPTV", "vote.q": "A film or series name, or paste a link", "vote.netflixHint": "Find it on Netflix, copy the title's link and paste it here.", "vote.empty": "No suggestions yet.", "vote.remove": "Remove", "vote.playNow": "Play this now", "vote.k.iptv": "IPTV", "vote.k.youtube": "YouTube", "vote.k.netflix": "Netflix", "vote.k.link": "Link",
    'np.stop': 'Stop playing', 'vp.siteMenu': "{name}'s subtitles and audio menu", 'clean.on': 'Clean view', 'clean.title': "Sahra's controls over the video, with subtitles and dubbing in its menu", 'clean.off': '{name} controls', 'clean.prompt': '{name} is asking something: answer it on the page',
    'vp.play': 'Play', 'vp.playKey': 'Play (Space)', 'vp.pauseKey': 'Pause (Space)', 'vp.seek': 'Seek', 'vp.back10': 'Back 10 seconds (←)', 'vp.fwd10': 'Forward 10 seconds (→)', 'vp.mute': 'Mute (M)', 'vp.volume': 'Volume', 'vp.live': 'LIVE', 'vp.subsKey': 'Subtitles (C)', 'vp.subs': 'Subtitles', 'vp.settings': 'Settings', 'vp.pip': 'Picture in picture', 'vp.pipNo': 'Picture in picture is not available for this video.', 'vp.fullKey': 'Fullscreen (F)', 'vp.exitFullKey': 'Exit fullscreen (F)', 'vp.backMenu': 'Back', 'vp.noSubs': 'This video has no subtitles.', 'vp.subsOff': 'Subtitles off', 'vp.subsOn': 'Subtitles: {l}', 'vp.off': 'Off', 'vp.speed': 'Speed', 'vp.quality': 'Quality', 'vp.audio': 'Audio', 'vp.normal': 'Normal', 'vp.auto': 'Auto', 'vp.autoQ': 'Auto ({q})', 'vp.nothing': 'Nothing to change for this stream.', 'vp.track': 'Track {n}', 'vp.audioN': 'Audio {n}',
    'room.ready': 'Room {code} is ready. Send the code to your family.', 'room.notReady': 'The room server did not answer. It may be waking up; try again in a moment.', 'room.created': 'Room created. Share the code!', 'room.youJoined': 'You joined the room.', 'room.joinedN': '{n} joined.', 'room.leftN': '{n} left.', 'room.nowHost': 'You are now the host.', 'room.sharerLeft': 'The person sharing left, so the stream ended.', 'room.stoppedN': '{n} stopped playback.', 'room.playingN': '{n} is playing: {s}', 'room.pausedN': '{n} paused.', 'room.playedN': '{n} pressed play.', 'room.noGuestCtl': 'The host has turned off guest controls.', 'room.onlyHost': 'Only the host can change what plays.', 'room.disconnected': 'Disconnected from server.', 'room.someone': 'Someone', 'common.cancel': 'Cancel', 'room.code': 'Room code', 'player.nothing': 'Nothing playing', 'room.enterCode': 'Enter the 6-letter room code.', 'room.starting': 'Starting your room…', 'iptv.seeAll': 'See all', 'iptv.all': 'All', 'room.blockedSrc': 'Blocked a room source with an unsupported address.', 'room.connectingTo': "Connecting to {n}'s stream…", 'room.ownLogin': 'Playing with your own IPTV login.', 'room.streamingFrom': 'Streaming from {n}…', 'room.codeCopied': 'Room code copied', 'party.copyLink': 'Invite link', 'party.linkHint': 'Friends open it in any browser, no install', 'party.linkCopied': 'Invite link copied. Send it on WhatsApp: friends join from their browser, no install.', 'party.inviteMsg': 'Watch with me on Sahra: {url}', 'room.inBrowser': 'in the browser', 'pl.m3u': 'M3U playlist', 'pl.inUse': 'In use', 'pl.use': 'Use', 'pl.remove': 'Remove {n}', 'pl.removeQ': 'Remove "{n}"?', 'pl.none': 'No playlists yet. Add your IPTV login below.', 'pl.expires': 'expires {d}', 'pl.cons': '{a}/{m} connections', 'room.notFound': 'Room not found. Check the code.', 'room.host': 'Host', 'room.watching': 'Watching', 'room.noAnswer': 'The room server did not answer.', 'room.unreachable': 'Could not reach the room server ({url}).', 'friends.sendFailed': "Couldn't send. Check your connection and try again.", 'friend.asking': 'Asking to join…', 'friend.sameRoom': "You're already in the same room.", 'friend.wants': '{n} wants to be friends', 'friend.accepted': '{n} accepted your request', 'friend.decline': 'Decline', 'friend.cancel': 'Cancel request', 'friend.remove': 'Remove friend', 'friend.removeQ': 'Remove {n} from your friends?', 'friend.invited': 'Invited {n}', 'invite.text': 'invited you to room {code}', 'invite.notNow': 'Not now', 'room.waking': 'Waking up the room server… this can take a minute.', 'room.streamSlow': "The stream hasn't started. The person sharing may have lost connection.",
    'acc.delete': 'Delete account', 'acc.deleteQ': 'Delete the account {n} for good? Your profile, friends and watch history are erased. This cannot be undone.', 'acc.deleted': 'Your account and all its data were deleted.', 'acc.deleteUnavailable': "Deleting accounts from the app isn't available yet. Try again later.", 'acc.deleteNoAccount': "You're not signed in to an account.",
    'prayer.title': 'Prayer times', 'prayer.setting': 'Pause at prayer times', 'prayer.city': 'City', 'prayer.method': 'Calculation method', 'prayer.auto': 'Automatic ({m})', 'prayer.hint': "In a room, the host's city sets the times for everyone. The film pauses at the adhan and waits until the host presses play.", 'prayer.break': 'Prayer break', 'prayer.at': '{time} in {city}', 'prayer.waitHost': 'The film is waiting. The host will press play when everyone is back.', 'prayer.waitYou': 'The film is waiting. Press Resume when everyone is back.', 'prayer.resume': 'Resume', 'prayer.soon': '{p} in 2 minutes ({c})', 'prayer.started': 'Prayer break: {p} ({c})', 'prayer.roomOn': 'Prayer breaks on · {c} times', 'prayer.roomSwitch': 'Pause at prayer times ({c})',
    'room.lock': 'Lock the room (no one new can join)', 'room.pwLabel': 'Room password', 'room.pwPh': 'No password', 'room.pwSave': 'Save', 'room.pwTag': 'Password', 'room.pwOn': 'The room now has a password. The invite link carries it; people with only the code are asked for it.', 'room.pwOff': 'The room no longer has a password.', 'room.needPassword': 'This room needs a password.', 'room.wrongPassword': 'Wrong password.', 'room.pwAsk': 'Password for room {code}', 'room.pwAskBtn': 'Join', 'room.badLink': "That isn't a Sahra room link or code.", 'room.linkJoining': 'Joining room {code}…', 'room.lockedTag': 'Locked', 'room.nowLocked': 'The room is locked: no one new can join.', 'room.nowOpen': 'The room is open again.', 'room.locked': 'This room is locked. Ask the host to open it.', 'room.full': 'This room is full.', 'room.rate': 'Too many tries. Wait a minute and try again.', 'room.busy': 'The room server is busy. Try again in a minute.', 'room.kick': 'Remove from room', 'room.kickQ': "Remove {n} from the room? They won't be able to come back.", 'room.kickedN': '{n} was removed from the room.', 'room.kickedYou': 'The host removed you from the room.', 'room.kickedErr': "You were removed from this room, so you can't join it again.", 'room.actionsFor': 'Options for {n}', 'room.giveControl': 'Allow control', 'room.takeControl': 'Remove control', 'room.makeHost': 'Make host', 'room.makeHostQ': 'Make {n} the host? They will run the room instead of you.', 'room.hostIsN': '{n} is now the host.', 'room.canControl': 'Can control', 'room.youCanControl': 'The host let you control playback.', 'room.youCantControl': 'The host took back your playback control.', 'room.canControlN': '{n} can control playback now.', 'room.cantControlN': '{n} no longer controls playback.', 'party.status': 'Connected · {n} watching', 'chat.open': 'Open chat', 'chat.voiceNote': 'Voice message', 'chat.soundSetting': 'Sound for new chat messages',
    'room.reconnecting': 'Connection lost. Reconnecting…', 'room.reconnected': 'Reconnected.', 'room.lostRoom': "Couldn't reconnect, so you left the room.",
    'voice.default': 'System default','voice.micN': 'Microphone {n}', 'voice.spkN': 'Speakers {n}', 'voice.test': 'Test microphone', 'voice.stopTest': 'Stop test', 'voice.pressKey': 'Press a key…', 'voice.pttTitle': 'Push to talk: {key}',
    'voice.join': 'Join voice','voice.joining': 'Connecting…', 'voice.count': '{n} in voice', 'voice.empty': 'No one in voice yet', 'voice.inVoice': 'In voice',
    'voice.mute': 'Mute', 'voice.unmute': 'Unmute', 'voice.deafen': 'Deafen', 'voice.undeafen': 'Undeafen', 'voice.leave': 'Leave voice', 'voice.muted': 'Muted', 'voice.deafened': 'Deafened', 'voice.connecting': 'Connecting', 'voice.volumeOf': 'Volume for {name}', 'voice.diag': 'Voice quality', 'voice.diagDirect': 'Direct', 'voice.diagRelay': 'Relay', 'voice.diagMore': 'Tap to show the numbers', 'voice.q.good': 'Good', 'voice.q.fair': 'Fair', 'voice.q.poor': 'Poor', 'voice.q.wait': 'Measuring…',
    'voice.record': 'Record a voice message', 'voice.play': 'Play', 'voice.pause': 'Pause', 'voice.position': 'Playback position', 'voice.you': 'You',
    'voice.serverOld': "The room server doesn't support voice yet. Update the server, then rejoin the room.", 'voice.micBlocked': "Sahra can't use the microphone. Allow it in your system settings.", 'voice.noMic': 'No microphone found.', 'voice.tooShort': 'Too short. Tap once, talk, then send.', 'voice.tooBig': 'That voice message is too large.', 'voice.cantPlay': "This voice message can't play.",
    'link.clearAsk': 'Clear all recent links?', 'link.cleared': 'Recent links cleared', 'link.removed': 'Link removed from Recent',
    'sl.title': 'Saved links', 'sl.newFolder': 'New folder', 'sl.newFolderName': 'Folder name', 'sl.create': 'Create', 'sl.unsorted': 'Unsorted', 'sl.empty': 'Save a link to find it here later, in a folder or not.', 'sl.pickFolder': 'Save to…', 'sl.moveTo': 'Move to…', 'sl.saved': 'Saved to {name}', 'sl.moved': 'Moved to {name}', 'sl.removed': 'Saved link removed', 'sl.folderRemoved': 'Folder deleted. Its links moved to Unsorted.', 'sl.deleteAsk': 'Delete "{name}"? Its links move to Unsorted.', 'sl.save': 'Save', 'sl.move': 'Move to folder', 'sl.rename': 'Rename', 'sl.delete': 'Delete', 'sl.yesDelete': 'Yes, delete', 'sl.needUrl': 'Type or paste a link first.',
    'room.shareIptv': 'Guests play my IPTV directly', 'room.shareIptvSub': 'Full quality, not limited by your internet. Uses your IPTV login on their devices, so check how many screens your plan allows.', 'room.directPlaying': 'Playing directly at full quality.', 'room.ownCopy': 'Open my own copy', 'room.ownCopyPlaying': 'Your copy plays at full quality, in sync with the room.',
    'upd.cardDownloading': 'Downloading Sahra {v}', 'upd.cardDownloadingSub': '{p}% · you can keep watching', 'upd.cardAvailable': 'Sahra {v} is out', 'upd.cardAvailableSub': 'Download it from the release page.',
    'music.likedSongs': 'Songs you liked', 'music.yourPlaylists': 'Your playlists', 'music.yourArtists': 'Artists you follow', 'music.artist': 'Artist',
    'music.home': 'Home', 'music.explore': 'Explore', 'music.library': 'Library', 'music.newReleases': 'New releases', 'music.charts': 'Charts', 'music.topSongs': 'Top songs', 'music.playAll': 'Play all', 'music.signInNote': 'Sign in to see your liked songs, playlists and artists.', 'music.savedAlbumsNote': 'Saved albums from your YouTube Music library need a signed-in music session, which Sahra does not have yet — they will appear here when that is available.', 'music.history': 'Recently played', 'mhist.title': 'Listening history', 'mhist.inSahra': 'in Sahra', 'mhist.cleared': 'Listening history cleared.', 'mhist.clearedNotYt': 'Listening history cleared in Sahra. Your YouTube history has not changed.', 'mhist.ytFailed': 'It could not be removed from your YouTube history. Try again.', 'mhist.allYt': 'Everything you played on YouTube', 'mhist.before': 'Before that', 'music.noHistory': 'Nothing played yet — what you listen to shows up here.', 'music.clearHistory': 'Clear history', 'music.loadError': 'Music is not loading right now. Check your connection and try again.', 'music.exploreEmpty': 'This section is not available right now.', 'music.searchError': 'Search failed — check your connection and try again.', 'music.noResults': 'No songs found for “{q}”.', 'music.nearest': 'No song has this name. The nearest YouTube has for “{q}”:', 'music.searchTop': 'Top match', 'music.topArtists': 'Top artists',
    'player.inSync': 'In sync · {n}',
    'stream.inApp': '{name} plays only in its own app on phones, so it opened there.', 'stream.needApp': '{name} plays only in its own app on phones. Install it from the store, then open it from Sahra.', 'stream.inAppRoom': 'Opened the same title in the {name} app. Play and pause there are not synced with the room; voice and chat stay in Sahra.',
    'iptv.emptyT': 'Add your IPTV playlist', 'iptv.emptyS': 'Your server address, username and password, or an M3U link. It stays on this computer.', 'iptv.emptyBtn': 'Add playlist',
    'yt.search': 'Search YouTube', 'yt.loadingVideo': 'Loading video…', 'yt.website': 'YouTube website', 'yt.signin': 'Sign in', 'yt.signinGoogle': 'Sign in with Google', 'yt.account': 'YouTube account', 'yt.signOut': 'Sign out', 'yt.staysSignedIn': 'Sahra stays signed in until you sign out.', 'yt.connected': 'YouTube is connected', 'yt.signedOut': 'Signed out of YouTube', 'yt.notSetUp': 'YouTube sign-in is not set up in this version yet. You can search and watch without an account.', 'yt.finishInBrowser': 'Finish signing in in your browser', 'yt.finishInBrowserSub': 'Google opened in your browser. Pick your account and allow, then come back to Sahra.', 'yt.codeTitle': 'Connect your YouTube account', 'yt.codeStep1': 'On your phone or computer, go to', 'yt.codeStep2': 'and enter this code, then pick your account. This screen updates by itself.', 'yt.openDevice': 'Open the page', 'yt.welcomeTitle': 'Your YouTube, in Sahra', 'yt.welcomeSub': 'Sign in once in your browser to see your subscriptions, playlists and liked videos, and watch them with others.', 'yt.welcomeSubCode': 'Sign in once with a code at google.com/device to see your subscriptions, playlists and liked videos.', 'yt.searchOnly': 'Search without an account', 'yt.subs': 'New from your subscriptions', 'yt.liked': 'Liked videos', 'yt.playlists': 'Your playlists', 'yt.videos': '{n} videos', 'yt.nothing': 'Nothing here yet.', 'yt.loadError': "YouTube isn't answering right now. Try again in a moment.", 'yt.noResults': 'No results for “{q}”.', 'yt.back': 'Back', 'yt.notEmbeddable': "This video can't play outside YouTube, so it opened on YouTube's page.", 'yt.stuckRetry': 'The video stopped. Starting it again at the same minute…', 'yt.stuckGiveUp': 'This video keeps stopping. Try another one or reopen Sahra.',
    'cw.remove': 'Remove', 'cw.clear': 'Clear all', 'cw.clearAsk': 'Clear the whole list?', 'cw.yes': 'Yes, clear', 'cw.removed': 'Removed from Continue watching', 'cw.cleared': 'Continue watching cleared', 'cw.undo': 'Undo',
    'greet.morning': 'Good morning', 'greet.afternoon': 'Good afternoon', 'greet.evening': 'Good evening', 'greet.night': 'Good evening',
    'acc.unlimited': 'Unlimited', 'room.inRoom': 'Room {code} · {n}',
    'auth.googleWait': 'Finish signing in in your browser…', 'auth.badEmail': 'Type a username, not an email. For a Google account use the Google button, or on a TV the QR code.', 'auth.badUser': 'A username is 3 to 20 English letters, numbers, _ or . with no spaces.', 'auth.badPass': 'The password needs at least 6 characters.',
    'link.clipEmpty': 'Nothing to paste. Copy a link first.',
    'browse.continue': 'Continue watching', 'browse.mylist': 'My list', 'browse.cwEmpty': 'Nothing to continue yet. What you start watching shows up here.', 'browse.mlEmpty': 'Your list is empty. Open a title and choose “Add to My list”.',
    'ml.add': 'Add to My list', 'ml.inList': 'In My list', 'ml.added': 'Added to My list', 'ml.removed': 'Removed from My list',
    'search.all': 'Search everything', 'search.live': 'Search channels', 'search.movies': 'Search movies', 'search.series': 'Search series',
    'upd.checking': 'Checking for updates…', 'upd.latest': 'You have the latest version.', 'upd.dev': 'Updates work in the installed app.',
    'upd.downloading': 'Downloading version {v}… {p}%', 'upd.ready': 'Version {v} is ready.', 'upd.error': 'Could not check for updates. Try again later.',
    'upd.cardTitle': 'A new version of Sahra is ready', 'upd.cardSub': 'Version {v} installs when you restart.', 'upd.restartNow': 'Restart now', 'upd.available': 'Version {v} is out.', 'upd.download': 'Download', 'upd.later': 'Later',
    'music.unavailable': "This song can't play here. Skipping to the next one.",
    'browse.channels': '{n} channels', 'browse.titles': '{n} titles', 'browse.showing': 'showing {n}',
    'tg.newRoom': 'A new room starts when you pick something', 'friends.online': 'Online now:',
    'nav.live': 'Live TV', 'nav.movies': 'Movies', 'nav.series': 'Series', 'history.title': 'Continue watching',
    'status.online': 'Online', 'status.offline': 'Offline', 'status.inRoom': 'In a room', 'status.localOnly': 'No account',
    'friend.invite': 'Invite', 'friend.join': 'Join', 'friend.accept': 'Accept', 'friend.pending': 'Waiting for them',
    'friends.none': 'No friends yet. Add family by their Sahra username above.', 'friends.signin': 'Sign in to see which friends are online.',
    'history.none': 'What you watch shows up here so you can pick it up later.',
    'card.streamT': 'Streaming', 'card.stream': 'Netflix, Shahid, OSN+ and more', 'screen.streaming': 'Streaming platforms', 'stream.title': 'Streaming platforms',
    'stream.open': 'Open', 'stream.arabic': 'Arabic', 'app.recovered': 'Sahra had a problem and restarted. Continuing where you were…', 'web.crashed': 'The page stopped working. Opening it again where you were…', 'link.expired': 'The video link expired. Opening the page again where you were…', 'web.back': 'Previous page', 'web.forward': 'Next page', 'link.choose': 'Choose a video', 'link.videoN': 'Video {n}', 'link.latest': 'Latest', 'link.stream': 'Stream', 'link.foundMany': '{n} videos on this page', 'stream.forget': 'Forget saved email', 'stream.forgotten': "{name} won't fill in your email any more. You stay signed in on the site itself.",
    'pf.netflix': 'Series and films from everywhere', 'pf.shahid': 'Arabic series and live MBC channels', 'pf.osn': 'HBO and exclusive Arabic originals', 'pf.disney': 'Disney, Pixar, Marvel, Star Wars',
    'pf.prime': 'Films, series and Amazon originals', 'pf.watchit': 'Egyptian drama and films', 'pf.yango': 'Arabic and international films and series', 'pf.apple': 'Apple Originals',
    'qr.signIn': 'Sign in with a QR code', 'qr.title': 'Scan to sign in', 'qr.useUsername': 'Sign in with a username instead',
    'qr.step1': 'Scan the code with any phone camera (iPhone or Android). Nothing to install.', 'qr.step2': 'Sign in with Google or a username, or make a new account.', 'qr.step3': 'Check the code and approve.',
    'qr.orType': 'This code must match the one on the phone:', 'qr.waiting': 'Waiting for your phone…', 'qr.scanned': 'Your phone saw the code…', 'qr.signingIn': 'Signing in…',
    'qr.failed': "Couldn't finish signing in. Try again.", 'qr.notReady': "QR sign-in isn't set up on the server yet.", 'qr.noAccount': 'Sign in to Sahra on this phone first.',
    'qr.row': 'Sign in a TV with a QR code', 'qr.rowSub': 'Scan the code on the TV and it signs in to this account.', 'qr.scanTitle': "Scan the TV's code",
    'qr.pointAt': 'Point the camera at the code on the TV screen.', 'qr.orTypeHere': 'Or type the code under the QR:', 'qr.typeCode': 'Code', 'qr.next': 'Next',
    'qr.badCode': 'The code is 8 letters and numbers, like ABCD-2345.', 'qr.notOurs': "That isn't a Sahra sign-in code.", 'qr.camBlocked': "Sahra can't use the camera. Allow it in the device settings, or type the code.", 'qr.noCam': 'No camera available. Type the code under the QR.',
    'qr.confirmQ': 'Sign this device in to your account?', 'qr.confirmWarn': 'Only approve if this code is on your own TV. Whatever you approve gets into your account.', 'qr.approve': 'Yes, sign it in', 'qr.approving': 'Signing the TV in…',
    'qr.done': 'Done. {device} is signing in to your account now.', 'qr.ok': 'OK', 'qr.codeGone': 'This code has run out or was used. Show a new code on the TV and scan again.',
    'iptv.ispQuota': 'Your internet provider redirected the request to a notice page: your data quota looks used up. Renew it, or open any site in a browser and choose "Continue browsing", then try again.', 'iptv.notFound': 'This is no longer in the playlist.', 'yh.panel': 'YouTube and YouTube Music', 'yh.switch': 'Add what I play in Sahra to my YouTube and YouTube Music history', 'yh.sub': 'Only when you are signed in on the YouTube website opened inside Sahra; the Google sign-in alone is not enough. It then counts in your history, Recap and recommendations there.', 'iptv.html': 'The server sent a web page instead of IPTV data. Check the server URL; your internet provider may also be blocking it.',
    'screen.iptv': 'IPTV', 'screen.music': 'Music', 'card.musicT': 'Music', 'screen.link': 'Links', 'screen.screen': 'Share screen', 'screen.file': 'Video file', 'screen.together': 'Watch together', 'screen.player': 'Now playing', 'screen.playlists': 'Playlists', 'screen.settings': 'Settings',
    'set.ratings': 'IMDb ratings for IPTV films & series', 'set.ratingsCard': 'Rating shown on posters', 'set.ratingsImdb': 'IMDb', 'set.ratingsProvider': 'IPTV provider', 'set.tmdbKey': 'Your own TMDB key (optional)', 'set.tmdbHint': 'Sahra gets trending titles and Arabic names without a key. Add your own from themoviedb.org to use it instead of Sahra\'s.', 'set.omdbKey': 'OMDb API key (optional — for vote counts)', 'set.omdbHint': 'Free key from omdbapi.com. Adds the IMDb vote count on the detail page.', 'lb.rate': 'Rate on Letterboxd',
    'trending.movies': 'Trending movies', 'trending.series': 'Trending series', 'trending.genres': 'Genres', 'trending.notInPlaylist': 'This title is not in your playlist. Info here is from TMDB only — nothing plays from here.', 'trending.fromTmdb': 'Data and poster from TMDB.',
  },
};

function t(key, vars = {}) {
  const lang = settings.get().lang;
  const L = I18N[lang] || {};
  // Counted words: "one song", "two songs" and (Arabic) 3 to 10 have their own forms where a text gives them.
  const n = Number(vars.n), form = n === 1 ? '.1' : lang === 'ar' && n === 2 ? '.2' : lang === 'ar' && n % 100 >= 3 && n % 100 <= 10 ? '.few' : '';
  let s = (form && L[key + form]) || L[key] || I18N.en[key] || EN_FROM_HTML[key] || key;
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


// ---------- Strings added in 0.6 (Continue watching, episodes) ----------
Object.assign(I18N.ar, {
  'common.close': 'إغلاق',
  'cw.filter': 'نوع المحتوى', 'cw.f.all': 'الكل', 'cw.f.iptv': 'IPTV', 'cw.f.youtube': 'يوتيوب', 'cw.f.music': 'موسيقى', 'cw.f.platforms': 'المنصات', 'cw.f.links': 'روابط', 'cw.noneHere': 'لا شيء هنا للمتابعة.', 'home.resume': 'تابع', 'home.listen': 'استمع', 'home.topEg': 'من الأكثر سماعًا في مصر الآن', 'home.watch': 'اتفرج', 'home.play': 'شغّل', 'home.pickFilm': 'فيلم · الأكثر مشاهدة النهارده', 'home.pickSeries': 'مسلسل · الأكثر مشاهدة النهارده', 'home.pickSinger': 'مغني · من الأكثر سماعًا في مصر', 'home.pickVideo': 'فيديو · ترند في مصر', 'home.prevSlide': 'السابق', 'home.nextSlide': 'التالي', 'sg.iptv': 'مقترحات لك من IPTV', 'sg.because': 'لأنك شاهدت {t}', 'sg.popular': 'الأكثر مشاهدة الآن',
    'sg.taste': 'على ذوقك',
  'detail.continueEp': 'تابع {ep} · {t}', 'detail.playEp': 'شغّل {ep}', 'detail.resumeAt': 'استكمل من {t}', 'detail.fromStart': 'من البداية', 'detail.playEp1': 'شغّل الحلقة الأولى', 'detail.play': 'تشغيل',
  'ep.list': 'الحلقات', 'ep.watched': 'اتشافت للآخر', 'ep.next': 'الحلقة التالية', 'ep.nextIn': 'الحلقة التالية خلال {n}', 'ep.playNow': 'شغّل الآن', 'ep.season': 'الموسم {n}', 'ep.seasonLabel': 'الموسم', 'ep.seasons1': 'موسم واحد', 'ep.seasonsN': '{n} مواسم', 'ep.episode': 'الحلقة {n}', 'ep.now': 'تُعرض الآن', 'ep.count': '{n} حلقة',
});
Object.assign(I18N.en, {
  'common.close': 'Close',
  'cw.filter': 'Kind', 'cw.f.all': 'All', 'cw.f.iptv': 'IPTV', 'cw.f.youtube': 'YouTube', 'cw.f.music': 'Music', 'cw.f.platforms': 'Platforms', 'cw.f.links': 'Links', 'cw.noneHere': 'Nothing to continue here.', 'home.resume': 'Continue', 'home.listen': 'Listen', 'home.topEg': 'Among the most played in Egypt now', 'home.watch': 'Watch', 'home.play': 'Play', 'home.pickFilm': 'Film · Trending today', 'home.pickSeries': 'Series · Trending today', 'home.pickSinger': 'Singer · Among the most played in Egypt', 'home.pickVideo': 'Video · Trending in Egypt', 'home.prevSlide': 'Previous', 'home.nextSlide': 'Next', 'sg.iptv': 'Suggested from IPTV', 'sg.because': 'Because you watched {t}', 'sg.popular': 'Popular right now',
    'sg.taste': 'Picked for your taste',
  'detail.continueEp': 'Continue {ep} · {t}', 'detail.playEp': 'Play {ep}', 'detail.resumeAt': 'Resume from {t}', 'detail.fromStart': 'From the start', 'detail.playEp1': 'Play episode 1', 'detail.play': 'Play',
  'ep.list': 'Episodes', 'ep.watched': 'Watched', 'ep.next': 'Next episode', 'ep.nextIn': 'Next episode in {n}', 'ep.playNow': 'Play now', 'ep.season': 'Season {n}', 'ep.seasonLabel': 'Season', 'ep.seasons1': '1 season', 'ep.seasonsN': '{n} seasons', 'ep.episode': 'Episode {n}', 'ep.now': 'Playing', 'ep.count': '{n} episodes',
});

// Settings in sections and account controls
Object.assign(I18N.ar, {
  'sect.account': 'الحساب والأصدقاء', 'sect.look': 'المظهر واللغة', 'sect.play': 'المشغل و IPTV', 'sect.room': 'الغرفة والصوت', 'sect.about': 'عن سهرة والتحديثات', 'sect.accountCtl': 'حسابك',
  'acc.changePass': 'تغيير كلمة المرور', 'acc.changePassSub': 'اختر كلمة مرور جديدة لهذا الحساب.', 'acc.passOld': 'كلمة المرور الحالية', 'acc.passNew': 'كلمة المرور الجديدة', 'acc.passNew2': 'كلمة المرور الجديدة مرة أخرى',
  'acc.passShort': 'استخدم 6 أحرف على الأقل.', 'acc.passMismatch': 'كلمتا المرور الجديدتان غير متطابقتين.', 'acc.passWrong': 'كلمة المرور الحالية غير صحيحة.', 'acc.passSame': 'اختر كلمة مرور مختلفة عن الحالية.', 'acc.passChanged': 'تم تغيير كلمة المرور.',
  'acc.signOutAll': 'تسجيل الخروج من كل الأجهزة', 'acc.signOutAllSub': 'كل جهاز مسجّل الدخول بهذا الحساب سيخرج، وهذا الجهاز معها.', 'acc.signOutAllQ': 'تسجيل الخروج من كل الأجهزة، وهذا الجهاز معها؟', 'acc.signedOutAll': 'تم تسجيل الخروج من كل الأجهزة.',
});
Object.assign(I18N.en, {
  'sect.account': 'Account & friends', 'sect.look': 'Look & language', 'sect.play': 'Player & IPTV', 'sect.room': 'Room & voice', 'sect.about': 'About & updates', 'sect.accountCtl': 'Your account',
  'acc.changePass': 'Change password', 'acc.changePassSub': 'Choose a new password for this account.', 'acc.passOld': 'Current password', 'acc.passNew': 'New password', 'acc.passNew2': 'New password again',
  'acc.passShort': 'Use at least 6 characters.', 'acc.passMismatch': "The new passwords don't match.", 'acc.passWrong': 'The current password is wrong.', 'acc.passSame': 'Choose a password different from the current one.', 'acc.passChanged': 'Your password was changed.',
  'acc.signOutAll': 'Sign out of all devices', 'acc.signOutAllSub': 'Every device signed in to this account, this one included, signs out.', 'acc.signOutAllQ': 'Sign out of every device, this one included?', 'acc.signedOutAll': 'Signed out of all devices.',
});

// Links: platforms are on the Streaming screen
Object.assign(I18N.ar, { 'link.sub': 'أي صفحة فيها فيديو، أو رابط ‎.mp4 / .m3u8 مباشر. كل شخص يفتحه بحسابه.' });
Object.assign(I18N.en, { 'link.sub': 'Any page with a video, or a direct .mp4 / .m3u8 link. Everyone opens it with their own account.' });

// Recovery email and "Forgot password?"
Object.assign(I18N.ar, {
  'rec.title': 'إيميل الاسترجاع', 'rec.none': 'غير مضاف بعد', 'rec.why': 'إذا نسيت كلمة المرور، يصل إلى هذا الإيميل رمز لتغييرها. لا يراه أحد غيرك.', 'rec.ph': 'you@example.com',
  'rec.remove': 'إزالة', 'rec.saved': 'تم حفظ إيميل الاسترجاع.', 'rec.removed': 'تمت إزالة إيميل الاسترجاع.', 'rec.bad': 'اكتب إيميلاً صحيحاً.',
  'rec.notReady': 'استعادة كلمة المرور غير مفعّلة بعد في سهرة.', 'rec.notReadyShort': 'غير مفعّل بعد',
  'rec.forgot': 'نسيت كلمة المرور؟', 'rec.forgotTitle': 'تغيير كلمة مرور منسية', 'rec.forgotLede': 'اكتب اسم المستخدم. إذا كان للحساب إيميل استرجاع، يصل إليه رمز من 6 أرقام.',
  'rec.code': 'الرمز من الإيميل', 'rec.send': 'إرسال الرمز', 'rec.backToSignIn': 'الرجوع لتسجيل الدخول',
  'rec.sent': 'إذا كان للحساب إيميل استرجاع فقد أُرسل إليه رمز. يصلح لمدة 15 دقيقة.', 'rec.expired': 'انتهت صلاحية الرمز. اطلب رمزاً جديداً.', 'rec.wrongCode': 'الرمز غير صحيح.', 'rec.done': 'تم تغيير كلمة المرور. سجّل الدخول بها الآن.',
});
Object.assign(I18N.en, {
  'rec.title': 'Recovery email', 'rec.none': 'Not added yet', 'rec.why': 'If you forget your password, a code to change it goes to this email. Only you can see it.', 'rec.ph': 'you@example.com',
  'rec.remove': 'Remove', 'rec.saved': 'Recovery email saved.', 'rec.removed': 'Recovery email removed.', 'rec.bad': 'Enter a valid email.',
  'rec.notReady': "Password recovery isn't set up in Sahra yet.", 'rec.notReadyShort': 'Not set up yet',
  'rec.forgot': 'Forgot password?', 'rec.forgotTitle': 'Change a forgotten password', 'rec.forgotLede': 'Enter your username. If the account has a recovery email, a 6-digit code goes to it.',
  'rec.code': 'Code from the email', 'rec.send': 'Send the code', 'rec.backToSignIn': 'Back to sign in',
  'rec.sent': 'If the account has a recovery email, a code was sent to it. It works for 15 minutes.', 'rec.expired': 'The code has expired. Ask for a new one.', 'rec.wrongCode': 'That code is wrong.', 'rec.done': 'Your password was changed. Sign in with it now.',
});

Object.assign(I18N.ar, { 'stream.signedIn': 'مسجّل الدخول' });
Object.assign(I18N.en, { 'stream.signedIn': 'Signed in' });

// Music: playlist pages, library parts, Google account menu
Object.assign(I18N.ar, {
  'music.playlist': 'قائمة تشغيل', 'music.songsN': '{n} أغنية', 'music.shuffle': 'تشغيل عشوائي', 'music.playlistError': 'تعذّر فتح قائمة التشغيل هذه.',
  'music.lib.playlists': 'قوائم التشغيل', 'music.lib.songs': 'الأغاني', 'music.lib.artists': 'الفنانون', 'music.lib.history': 'السجل',
  'yt.switch': 'تبديل الحساب', 'yt.googleAccount': 'حساب Google',
});
Object.assign(I18N.en, {
  'music.playlist': 'Playlist', 'music.songsN': '{n} songs', 'music.shuffle': 'Shuffle', 'music.playlistError': "This playlist couldn't be opened.",
  'music.lib.playlists': 'Playlists', 'music.lib.songs': 'Songs', 'music.lib.artists': 'Artists', 'music.lib.history': 'History',
  'yt.switch': 'Switch account', 'yt.googleAccount': 'Google account',
});

// Trending tab and "where to watch" search
Object.assign(I18N.ar, {
  'tv.trending': 'الترند', 'iptv.liveNow': 'مباشر الآن', 'iptv.moreMovies': 'أفلام أخرى', 'iptv.episodes': 'الحلقات', 'iptv.moreInfo': 'معلومات أكثر', 'iptv.kindSeries': 'مسلسل', 'iptv.kindFilm': 'فيلم', 'iptv.fillAll': 'أدخل الخادم واسم المستخدم وكلمة المرور.', 'iptv.pasteM3u': 'الصق رابط M3U.', 'iptv.checking': 'جارٍ التحقق من بيانات الدخول…', 'iptv.added': 'أُضيفت قائمة التشغيل.', 'iptv.genres': 'النوع', 'iptv.cast': 'الممثلون', 'iptv.director': 'المخرج', 'iptv.sideNote': 'يعمل من قائمة IPTV لديك. في الغرفة، من ليست لديه القائمة يصله البث من جهازك.', 'iptv.nothing': 'لا يوجد ما يُعرض في هذه القائمة.', 'iptv.noAnswer': 'قائمة التشغيل لا ترد. تحقّق من الاتصال وحاول مجدداً.', 'iptv.again': 'حاول مجدداً', 'trending.none': 'لا يوجد ترند الآن. حاول لاحقاً.', 'trending.off': 'الترند غير متاح الآن.',
  'search.noPlaylist': 'لا يوجد "{q}" في قائمتك.',
  'where.title': 'أين تشاهده', 'where.movie': 'فيلم', 'where.series': 'مسلسل', 'where.checking': 'جارٍ البحث…',
  'where.iptv': 'في قائمتك', 'where.nowhere': 'غير متوفر في قائمتك ولا في منصات سهرة', 'where.openOn': 'افتح {p}',
  'where.searchThere': 'ابحث عن {t} داخل {p}', 'where.credit': 'بيانات المنصات من TMDB وJustWatch، وقد تختلف حسب بلدك.',
});
Object.assign(I18N.en, {
  'tv.trending': 'Trending', 'iptv.liveNow': 'Live now', 'iptv.moreMovies': 'More movies', 'iptv.episodes': 'Episodes', 'iptv.moreInfo': 'More info', 'iptv.kindSeries': 'Series', 'iptv.kindFilm': 'Film', 'iptv.fillAll': 'Fill in the server, username and password.', 'iptv.pasteM3u': 'Paste the M3U link.', 'iptv.checking': 'Checking the login…', 'iptv.added': 'Playlist added.', 'iptv.genres': 'Genres', 'iptv.cast': 'Cast', 'iptv.director': 'Director', 'iptv.sideNote': 'Plays from your IPTV playlist. In a room, family without the playlist get your picture streamed to them.', 'iptv.nothing': 'There is nothing to show in this playlist.', 'iptv.noAnswer': 'Your playlist did not answer. Check the connection and try again.', 'iptv.again': 'Try again', 'trending.none': 'Nothing trending right now. Try again later.', 'trending.off': "Trending isn't available right now.",
  'search.noPlaylist': 'No "{q}" in your playlist.',
  'where.title': 'Where to watch', 'where.movie': 'Film', 'where.series': 'Series', 'where.checking': 'Checking…',
  'where.iptv': 'On your playlist', 'where.nowhere': "Not on your playlist or Sahra's platforms", 'where.openOn': 'Open {p}',
  'where.searchThere': 'Search for {t} on {p}', 'where.credit': 'Platform data from TMDB and JustWatch; it can differ by country.',
});

// Music home
Object.assign(I18N.ar, { 'mh.play': 'شغّل', 'mh.heroSub': 'كل اللي بتحبه في قائمة واحدة، وبتتجدد من سمعك هنا وعلى يوتيوب.', 'mh.both': 'من سهرة ومن يوتيوب', 'mh.mixes': 'مكساتك', 'mh.forgotten': 'مفضلات نسيتها', 'mh.artists': 'فنانينك المفضلين' });
Object.assign(I18N.en, { 'mh.play': 'Play', 'mh.heroSub': 'Everything you love in one list, kept fresh by what you play here and on YouTube.', 'mh.both': 'From Sahra and YouTube', 'mh.mixes': 'Your mixes', 'mh.forgotten': 'Forgotten favourites', 'mh.artists': 'Your favourite artists' });
Object.assign(I18N.ar, { 'music.listenAgain': 'استمع مرة أخرى', 'music.quickPicks': 'اختيارات سريعة', 'music.mixedForYou': 'ميكسات ليك', 'music.artistMix': 'ميكس {a}', 'music.artistMixSub': '{a} وفنانين شبهه', 'music.topEgypt': 'الأكثر سماعًا في مصر', 'music.topArtistsEgypt': 'أشهر الفنانين في مصر' });
Object.assign(I18N.en, { 'music.listenAgain': 'Listen again', 'music.quickPicks': 'Quick picks', 'music.mixedForYou': 'Mixed for you', 'music.artistMix': '{a} Mix', 'music.artistMixSub': '{a} and artists like them', 'music.topEgypt': 'Top songs in Egypt', 'music.topArtistsEgypt': 'Top artists in Egypt' });

// Add a link from inside a saved-links folder
Object.assign(I18N.ar, { 'sl.addHere': 'أضف رابط هنا', 'sl.addHerePh': 'الصق الرابط واضغط Enter', 'sl.add': 'إضافة' });
Object.assign(I18N.en, { 'sl.addHere': 'Add a link here', 'sl.addHerePh': 'Paste a link and press Enter', 'sl.add': 'Add' });

// Tabs in the page view
Object.assign(I18N.ar, { 'web.closeTab': 'إغلاق التبويب', 'web.tabsFull': 'فيه ٨ تبويبات مفتوحة. اقفل واحد عشان تفتح غيره.' });
Object.assign(I18N.en, { 'web.closeTab': 'Close tab', 'web.tabsFull': '8 tabs are open. Close one to open another.' });

Object.assign(I18N.ar, { 'prayer.searchCity': 'ابحث باسم المدينة أو المحافظة', 'prayer.noCity': 'مفيش مدينة بالاسم ده', 'prayer.today': 'مواقيت النهارده' });
Object.assign(I18N.en, { 'prayer.searchCity': 'Search by city or governorate', 'prayer.noCity': 'No city by that name', 'prayer.today': "Today's times" });
// What's new (renderer/whatsnew.js)
Object.assign(I18N.ar, { 'wn.title': 'إيه الجديد؟', 'wn.version': 'الإصدار {v}', 'wn.ok': 'تمام', 'wn.show': 'ما الجديد',
  'wn.next': 'التالي', 'wn.prev': 'السابق', 'wn.skip': 'تخطي', 'wn.count': '{i} من {n}', 'wn.oneByOne': 'واحد واحد', 'wn.all': 'كلهم مرة واحدة', 'wn.goTo': 'التحديث {i}' });
Object.assign(I18N.en, { 'wn.title': "What's new?", 'wn.version': 'Version {v}', 'wn.ok': 'Got it', 'wn.show': "What's new",
  'wn.next': 'Next', 'wn.prev': 'Previous', 'wn.skip': 'Skip', 'wn.count': '{i} of {n}', 'wn.oneByOne': 'One by one', 'wn.all': 'All at once', 'wn.goTo': 'Update {i}' });

// Android home screen widgets (Continue watching, Now playing)
Object.assign(I18N.ar, { 'cw.play': 'كمّل', 'widget.musicEmpty': 'شغّل أغنية في سهرة' });
Object.assign(I18N.en, { 'cw.play': 'Continue', 'widget.musicEmpty': 'Play a song in Sahra' });
Object.assign(I18N.ar, { 'car.home': 'الرئيسية', 'car.liked': 'المفضلة', 'car.playlists': 'القوايم', 'car.recent': 'الأخيرة', 'car.likedSongs': 'الأغاني المفضلة', 'car.shuffleAll': 'شغّل عشوائي', 'car.songs': 'أغنية', 'car.upNext': 'اللي جاي', 'car.openPhone': 'افتح سهرة على الموبايل وبعدين شغّل من هنا', 'car.allowCar': 'افتح سهرة على الموبايل مرة واحدة واسمح لها تشتغل من العربية', 'car.allowApp': 'عشان الأغاني تشتغل من العربية وسهرة مقفولة، اسمح لسهرة تظهر فوق التطبيقات (مرة واحدة بس)', 'car.allowBtn': 'اسمح', 'car.allowTitle': 'خلّي سهرة تشتغل من العربية', 'car.allowText': 'دوس هنا واسمح لسهرة تظهر فوق التطبيقات، وبعدها الأغاني هتشتغل من العربية حتى لو سهرة مقفولة', 'car.carChannel': 'أندرويد أوتو', 'car.shuffleOn': 'العشوائي شغال', 'car.shuffleOff': 'العشوائي مقفول', 'car.repeatAll': 'تكرار الكل', 'car.repeatOne': 'تكرار الأغنية', 'car.repeatOff': 'التكرار مقفول', 'car.like': 'ضيف للمفضلة', 'car.unlike': 'شيل من المفضلة', 'car.notFound': 'مفيش أغاني. اتأكد من النت وجرّب تاني.' });
Object.assign(I18N.en, { 'car.home': 'Home', 'car.liked': 'Liked', 'car.playlists': 'Playlists', 'car.recent': 'Recent', 'car.likedSongs': 'Liked songs', 'car.shuffleAll': 'Shuffle all', 'car.songs': 'songs', 'car.upNext': 'Up next', 'car.openPhone': 'Open Sahra on your phone, then play from here', 'car.allowCar': 'Open Sahra on your phone once and allow it to play from the car', 'car.allowApp': 'To play from the car while Sahra is closed, allow Sahra to display over other apps (just once)', 'car.allowBtn': 'Allow', 'car.allowTitle': 'Let Sahra play from the car', 'car.allowText': 'Tap, then allow Sahra to display over other apps. Songs then play from the car even when Sahra is closed.', 'car.carChannel': 'Android Auto', 'car.shuffleOn': 'Shuffle on', 'car.shuffleOff': 'Shuffle off', 'car.repeatAll': 'Repeat all', 'car.repeatOne': 'Repeat one', 'car.repeatOff': 'Repeat off', 'car.like': 'Like', 'car.unlike': 'Unlike', 'car.notFound': 'No songs found. Check the connection and try again.' });
// Likes and playlists kept on the YouTube account (music-yt.js).
Object.assign(I18N.ar, { 'myt.send': 'أرسلها إلى يوتيوب', 'myt.missing': '{n} أغنية في قوائمك لسه مش موجودة على يوتيوب.', 'myt.allow': 'اسمح لسهرة بحفظ إعجاباتك وقوائمك في حساب يوتيوب، فتظهر في YouTube Music أيضاً.', 'myt.allowBtn': 'اسمح', 'myt.on': 'إعجاباتك وقوائمك محفوظة في حساب يوتيوب.', 'myt.sending': 'نرسل {n} من التغييرات إلى يوتيوب…', 'myt.paused': 'وصل يوتيوب إلى حدّه لليوم. نرسل الباقي ({n}) بعد بضع ساعات.', 'myt.quota': 'وصل يوتيوب إلى حدّه لليوم، فنرسل الباقي لاحقاً. كل شيء محفوظ في سهرة.' });
Object.assign(I18N.en, { 'myt.send': 'Send them to YouTube', 'myt.missing': '{n} songs in your playlists are not on YouTube yet.', 'myt.allow': 'Let Sahra keep your likes and playlists on your YouTube account, so they show in YouTube Music too.', 'myt.allowBtn': 'Allow', 'myt.on': 'Your likes and playlists are kept on your YouTube account.', 'myt.sending': 'Sending {n} changes to YouTube…', 'myt.paused': "YouTube's limit for today is reached. The other {n} go up in a few hours.", 'myt.quota': "YouTube's limit for today is reached, so the rest goes up later. Everything is kept in Sahra." });

// Music screens (music-screens.js) and the song screen
Object.assign(I18N.ar, {
  'music.songsN.1': 'أغنية واحدة', 'music.songsN.2': 'أغنيتين', 'music.songsN.few': '{n} أغاني',
  'myt.missing.1': 'أغنية واحدة في قوائمك لسه مش موجودة على يوتيوب.', 'myt.missing.2': 'أغنيتين في قوائمك لسه مش موجودين على يوتيوب.', 'myt.missing.few': '{n} أغاني في قوائمك لسه مش موجودة على يوتيوب.',
  'mp.hours': '{h} س {m} د', 'mp.same': 'متزامنة مع يوتيوب', 'mp.sending': 'بتتبعت ليوتيوب', 'mp.missing': '{n} أغنية ناقصة على يوتيوب', 'mp.missing.1': 'أغنية ناقصة على يوتيوب', 'mp.missing.2': 'أغنيتين ناقصين على يوتيوب', 'mp.missing.few': '{n} أغاني ناقصة على يوتيوب',
  'mp.here': 'في سهرة بس', 'mp.notThere': 'مش على يوتيوب', 'mp.missingText': 'محفوظة عندك في سهرة. جنب كل قائمة مكتوب الناقص منها.', 'mp.signIn': 'اربط حسابك على يوتيوب', 'mp.allow': 'المزامنة محتاجة إذنك', 'mp.paused': 'المزامنة واقفة مؤقتًا',
  'mp.sort': 'الترتيب', 'mp.back': 'السابق', 'mp.forward': 'التالي', 'mp.loading': 'جاري التحميل…', 'mp.prev': 'الأغنية السابقة', 'mp.next': 'الأغنية التالية', 'mp.playPause': 'تشغيل أو إيقاف', 'mp.position': 'مكانك في الأغنية',
  'mp.together': 'اسمعوها سوا', 'mp.alike': 'زيها', 'mp.alikeFail': 'معرفتش أجيب أغاني شبهها دلوقتي.', 'mp.retry': 'جرّب تاني', 'mp.lyricsWait': 'بدوّر على الكلمات…', 'mp.lyricsNone': 'مفيش كلمات للأغنية دي.', 'mp.lyricsEarlier': 'قدّم الكلمات', 'mp.lyricsLater': 'أخّر الكلمات', 'mp.lyricsReset': 'دوس مرتين للرجوع للأصل',
  'mp.guest': '{p} بيختار الأغاني. هتسمع كل أغنية أول ما تبدأ.', 'mp.queueNone': 'مفيش أغاني جاية.', 'mp.videoInstead': 'الصوت لوحده ماشتغلش، فبشغّل الفيديو.', 'mp.sec': '{n} ث',
});
Object.assign(I18N.en, {
  'music.songsN.1': '1 song', 'myt.missing.1': '1 song in your playlists is not on YouTube yet.',
  'mp.hours': '{h} hr {m} min', 'mp.same': 'In step with YouTube', 'mp.sending': 'Going to YouTube', 'mp.missing': '{n} songs not on YouTube', 'mp.missing.1': '1 song not on YouTube',
  'mp.here': 'Only in Sahra', 'mp.notThere': 'Not on YouTube', 'mp.missingText': 'They are safe in Sahra. Each playlist below says what is missing.', 'mp.signIn': 'Connect your YouTube account', 'mp.allow': 'Syncing needs your permission', 'mp.paused': 'Syncing is paused',
  'mp.sort': 'Sort', 'mp.back': 'Back', 'mp.forward': 'Forward', 'mp.loading': 'Loading…', 'mp.prev': 'Previous song', 'mp.next': 'Next song', 'mp.playPause': 'Play or pause', 'mp.position': 'Position in the song',
  'mp.together': 'Listen together', 'mp.alike': 'Similar', 'mp.alikeFail': "Couldn't get similar songs right now.", 'mp.retry': 'Try again', 'mp.lyricsWait': 'Looking for lyrics…', 'mp.lyricsNone': 'No lyrics found for this song.', 'mp.lyricsEarlier': 'Lyrics earlier', 'mp.lyricsLater': 'Lyrics later', 'mp.lyricsReset': 'Double-click to reset',
  'mp.guest': "{p} is choosing the music. You'll hear each song as it starts.", 'mp.queueNone': 'Nothing queued.', 'mp.videoInstead': 'Sound alone did not work, so the video plays instead.', 'mp.sec': '{n} s',
});
