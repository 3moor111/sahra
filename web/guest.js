/* Sahra browser guest: join a room from a link (https://<server>/r/<CODE>) with no install.
 *
 * Speaks the app's room protocol (server/server.js, renderer/room.js): hello, join, members, source, sync,
 * chat, signal, ping, ice. What it can show:
 *  - YouTube (and music, which is a YouTube video) and direct media links: played here, kept in sync with the
 *    same rules as the app (server clock from the quickest ping, small drift closed by playing up to 5% faster
 *    or slower, jumps aimed ahead by how long loading took).
 *  - The host's screen, a file, IPTV, or a link this browser cannot open itself: the picture the person
 *    sharing relays over WebRTC (asked for with 'want-stream'). Never anyone's IPTV login.
 *  - Netflix and other streaming platforms: only in the app, with your own account.
 */
'use strict';

const APP_URL = 'https://github.com/3moor111/sahra/releases/latest';
const COLORS = ['#B3261E', '#E8B931', '#14B88F', '#8B5CF6', '#3B82F6', '#EC4899', '#F97316', '#06B6D4'];
const $ = (s) => document.querySelector(s);
function el(tag, attrs = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (v != null && v !== false) n.setAttribute(k, v);
  }
  for (const k of kids) if (k != null) n.append(k);
  return n;
}
const store = {
  get(k) { try { return localStorage.getItem('sahra.' + k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem('sahra.' + k, v); } catch {} },
};

// ---------- Words (Arabic and English) ----------
const STR = {
  en: {
    'join.lead': "You're invited to watch together", 'join.room': 'Room', 'join.codeLabel': 'Room code', 'join.nameLabel': 'Your name',
    'join.namePh': 'What should friends call you?', 'join.go': 'Join the room', 'join.pwLabel': 'Room password', 'err.password': 'This room needs a password.', 'err.wrong-password': 'Wrong password.', 'app.open': 'Open in the Sahra app', 'app.openSmall': 'Already have Sahra? Join from the app', 'join.joining': 'Joining…', 'join.waking': 'Waking the room server… this can take a minute.',
    'join.note': 'Plays right here in your browser. No install, no account.', 'join.needName': 'Type your name first.', 'join.needCode': 'Type the 6-letter room code.',
    'app.get': 'Get the Sahra app', 'app.getShort': 'Get the app', 'app.platforms': 'Windows · Mac · Android: voice, Netflix and more',
    'app.why': 'Voice chat, Netflix and streaming sites, your own IPTV, sharing your screen.',
    'err.not-found': 'Room not found. It may have ended, or the code is wrong.', 'err.locked': 'The host locked this room. Ask them to open it.',
    'err.full': 'This room is full.', 'err.rate': 'Too many tries. Wait a minute and try again.', 'err.kicked': 'You were removed from this room.',
    'err.busy': 'The room server is busy. Try again in a minute.', 'err.noServer': "Couldn't reach the room server. Check your connection.", 'err.noAnswer': 'The room server did not answer.',
    'top.people': '{n} watching', 'top.reconnecting': 'Reconnecting…',
    'people.n': 'People ({n})', 'people.host': 'Host', 'people.watching': 'Watching', 'people.browser': 'In the browser', 'people.control': 'Can control', 'people.you': 'you', 'people.voice': 'in voice',
    'card.nothing': 'Nothing is playing yet', 'card.nothingT': 'When the host plays something, it shows here.',
    'card.connecting': "Connecting to {n}'s picture…", 'card.connectingT': 'This takes a few seconds.',
    'card.slow': "The picture hasn't arrived", 'card.slowT': '{n} may have lost connection, or your network blocks it.', 'card.retry': 'Try again',
    'card.app': '{s} plays only in the Sahra app', 'card.appT': 'Each person watches with their own account. Get the app, then join with code {code}.',
    'card.site': '{n} opened a website', 'card.siteT': 'Websites play in the Sahra app. You can open the page yourself, but it will not be in sync.', 'card.open': 'Open the page',
    'card.music': 'Music: {s}', 'card.cantPlay': "This can't play in a browser", 'card.cantPlayT': 'Get the app to watch it together.',
    'card.loading': 'Loading…',
    'stage.tap': 'Tap to play with sound', 'stage.sync': 'Sync', 'stage.full': 'Full screen', 'stage.synced': 'Back in sync',
    'chat.ph': 'Say something…', 'chat.send': 'Send', 'chat.you': 'You', 'chat.voiceNote': 'Voice message',
    'sys.youJoined': 'You joined. Say hi!', 'sys.joinedN': '{n} joined.', 'sys.leftN': '{n} left.', 'sys.kickedN': '{n} was removed.',
    'sys.playingN': '{n} is playing: {s}', 'sys.stoppedN': '{n} stopped playback.', 'sys.pausedN': '{n} paused.', 'sys.playedN': '{n} pressed play.',
    'sys.nowHost': 'You are now the host.', 'sys.hostIsN': '{n} is now the host.', 'sys.reconnected': 'Back in the room.', 'sys.sharerLeft': 'The person sharing left, so the picture ended.',
    'pr.break': 'Prayer break', 'pr.at': '{time} in {city}', 'pr.wait': 'The film is waiting. The host will press play when everyone is back.', 'pr.soon': '{p} in 2 minutes ({c})', 'pr.started': 'Prayer break: {p} ({c})',
    'sys.locked': 'The room is locked: no one new can join.', 'sys.open': 'The room is open again.', 'sys.youCanControl': 'The host let you play, pause and seek.', 'sys.youCantControl': 'The host took back control.',
    'toast.onlyHost': 'Only the host controls playback here.', 'room.leave': 'Leave room',
    'end.left': 'You left the room', 'end.leftT': 'Come back any time while the room is open.', 'end.kicked': 'You were removed', 'end.kickedT': 'The host removed you from this room.',
    'end.lost': 'Connection lost', 'end.lostT': "We couldn't get back into the room. It may have ended.", 'end.rejoin': 'Join again',
    "vote.title": "What do we watch?", "vote.hint": "Tap a title to vote. Tap again to take your vote back.", "vote.empty": "No suggestions yet. People in the app suggest titles.", "vote.by": "by {n}", "vote.opened": "{n} started a vote: what do we watch?", "vote.won": "{s} won.", "vote.failed": "Couldn't start {s}.", "vote.cancelled": "The vote was cancelled.",
    'kind.screen': 'a shared screen', 'kind.file': 'a video file', 'kind.iptv': 'live TV', 'someone': 'Someone',
  },
  ar: {
    'join.lead': 'معزوم على سهرة مشاهدة مع أصحابك', 'join.room': 'الغرفة', 'join.codeLabel': 'رمز الغرفة', 'join.nameLabel': 'اسمك',
    'join.namePh': 'أصحابك يعرفوك باسم إيه؟', 'join.go': 'ادخل الغرفة', 'join.pwLabel': 'كلمة سر الغرفة', 'err.password': 'الغرفة دي محتاجة كلمة سر.', 'err.wrong-password': 'كلمة السر غلط.', 'app.open': 'افتح في تطبيق سهرة', 'app.openSmall': 'عندك سهرة؟ ادخل من التطبيق', 'join.joining': 'جارٍ الدخول…', 'join.waking': 'جارٍ تشغيل خادم الغرف… قد يستغرق دقيقة.',
    'join.note': 'تشتغل هنا في المتصفح. بدون تثبيت وبدون حساب.', 'join.needName': 'اكتب اسمك الأول.', 'join.needCode': 'اكتب رمز الغرفة المكوّن من 6 أحرف.',
    'app.get': 'حمّل تطبيق سهرة', 'app.getShort': 'حمّل التطبيق', 'app.platforms': 'ويندوز · ماك · أندرويد: صوت ونتفليكس والمزيد',
    'app.why': 'مكالمة صوتية، نتفليكس ومواقع البث، حساب IPTV الخاص بك، ومشاركة الشاشة.',
    'err.not-found': 'لم يتم العثور على الغرفة. ربما انتهت، أو الرمز غلط.', 'err.locked': 'المضيف قفل الغرفة. اطلب منه يفتحها.',
    'err.full': 'الغرفة ممتلئة.', 'err.rate': 'محاولات كثيرة. انتظر دقيقة وحاول تاني.', 'err.kicked': 'تمت إزالتك من هذه الغرفة.',
    'err.busy': 'خادم الغرف مشغول. حاول بعد دقيقة.', 'err.noServer': 'تعذّر الوصول إلى خادم الغرف. تأكد من الاتصال.', 'err.noAnswer': 'خادم الغرف لم يرد.',
    'top.people': '{n} يشاهدون', 'top.reconnecting': 'جارٍ إعادة الاتصال…',
    'people.n': 'الموجودون ({n})', 'people.host': 'المضيف', 'people.watching': 'يشاهد', 'people.browser': 'من المتصفح', 'people.control': 'يمكنه التحكم', 'people.you': 'أنت', 'people.voice': 'في المكالمة',
    'card.nothing': 'لا شيء يُعرض بعد', 'card.nothingT': 'لما المضيف يشغّل حاجة، هتظهر هنا.',
    'card.connecting': 'جارٍ الاتصال بصورة {n}…', 'card.connectingT': 'ثوانٍ قليلة.',
    'card.slow': 'الصورة لم تصل', 'card.slowT': 'ربما انقطع اتصال {n}، أو شبكتك تمنعها.', 'card.retry': 'حاول مرة أخرى',
    'card.app': '{s} يعمل في تطبيق سهرة فقط', 'card.appT': 'كل شخص يشاهد بحسابه. حمّل التطبيق، ثم ادخل بالرمز {code}.',
    'card.site': '{n} فتح موقعاً', 'card.siteT': 'المواقع تعمل في تطبيق سهرة. يمكنك فتح الصفحة بنفسك، لكنها لن تكون متزامنة.', 'card.open': 'افتح الصفحة',
    'card.music': 'موسيقى: {s}', 'card.cantPlay': 'هذا لا يعمل في المتصفح', 'card.cantPlayT': 'حمّل التطبيق لتشاهدوه معاً.',
    'card.loading': 'جارٍ التحميل…',
    'stage.tap': 'اضغط للتشغيل بالصوت', 'stage.sync': 'مزامنة', 'stage.full': 'ملء الشاشة', 'stage.synced': 'رجعت متزامن',
    'chat.ph': 'اكتب رسالة…', 'chat.send': 'إرسال', 'chat.you': 'أنت', 'chat.voiceNote': 'رسالة صوتية',
    'sys.youJoined': 'دخلت الغرفة. سلّم على أصحابك!', 'sys.joinedN': 'انضم {n}.', 'sys.leftN': 'غادر {n}.', 'sys.kickedN': 'تمت إزالة {n}.',
    'sys.playingN': '{n} يشغّل: {s}', 'sys.stoppedN': 'أوقف {n} التشغيل.', 'sys.pausedN': 'أوقف {n} مؤقتاً.', 'sys.playedN': 'شغّل {n}.',
    'sys.nowHost': 'أصبحت أنت المضيف.', 'sys.hostIsN': '{n} أصبح المضيف.', 'sys.reconnected': 'رجعت للغرفة.', 'sys.sharerLeft': 'غادر من كان يشارك، فانتهت الصورة.',
    'pr.break': 'استراحة الصلاة', 'pr.at': '{time} في {city}', 'pr.wait': 'الفيلم ينتظر. سيضغط المضيف تشغيل عندما يعود الجميع.', 'pr.soon': '{p} بعد دقيقتين ({c})', 'pr.started': 'استراحة الصلاة: {p} ({c})',
    'sys.locked': 'تم قفل الغرفة، فلا يدخل أحد جديد.', 'sys.open': 'الغرفة مفتوحة مرة أخرى.', 'sys.youCanControl': 'المضيف سمح لك بالتشغيل والإيقاف والتقديم.', 'sys.youCantControl': 'المضيف استرجع التحكم.',
    'toast.onlyHost': 'المضيف فقط يتحكم في التشغيل هنا.', 'room.leave': 'غادر الغرفة',
    'end.left': 'خرجت من الغرفة', 'end.leftT': 'ارجع في أي وقت طالما الغرفة مفتوحة.', 'end.kicked': 'تمت إزالتك', 'end.kickedT': 'المضيف أزالك من هذه الغرفة.',
    'end.lost': 'انقطع الاتصال', 'end.lostT': 'لم نتمكن من الرجوع للغرفة. ربما انتهت.', 'end.rejoin': 'ادخل مرة أخرى',
    "vote.title": "نتفرج على إيه؟", "vote.hint": "اضغط على عنوان لتصوّت. اضغط مرة أخرى لسحب صوتك.", "vote.empty": "لا توجد اقتراحات بعد. من في التطبيق يقترحون العناوين.", "vote.by": "من {n}", "vote.opened": "{n} بدأ تصويت: نتفرج على إيه؟", "vote.won": "فاز {s}.", "vote.failed": "تعذّر تشغيل {s}.", "vote.cancelled": "تم إلغاء التصويت.",
    'kind.screen': 'شاشة مشتركة', 'kind.file': 'ملف فيديو', 'kind.iptv': 'بث مباشر', 'someone': 'شخص ما',
  },
};
let lang = store.get('web.lang') || (/^ar\b/i.test(navigator.language || '') ? 'ar' : 'en');
function t(k, vars) {
  let s = (STR[lang] && STR[lang][k]) || STR.en[k] || k;
  if (vars) for (const [a, b] of Object.entries(vars)) s = s.split('{' + a + '}').join(b);
  return s;
}
function applyLang() {
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  document.querySelectorAll('[data-i18n]').forEach((n) => { n.textContent = t(n.dataset.i18n); });
  document.querySelectorAll('[data-i18n-ph]').forEach((n) => { n.placeholder = t(n.dataset.i18nPh); });
  document.querySelectorAll('[data-i18n-aria]').forEach((n) => { n.setAttribute('aria-label', t(n.dataset.i18nAria)); });
  document.querySelectorAll('[data-lang-toggle]').forEach((n) => { n.textContent = lang === 'ar' ? 'English' : 'عربي'; n.lang = lang === 'ar' ? 'en' : 'ar'; });
  if (Room.code) { UI.top(); UI.people(); Stage.refreshCard(); }
}

let toastTimer;
function toast(text, ms = 3200) {
  const n = $('#toast');
  n.textContent = text;
  n.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => n.classList.add('hidden'), ms);
}

/** Speed for room sync: the room's speed, nudged up to 5% to close a small drift (as renderer/player.js). */
function syncRate(base, nudge, ahead) {
  const k = nudge ? Math.max(-0.05, Math.min(0.05, -ahead / 4)) : 0;
  return Math.round(base * (1 + k) * 1000) / 1000;
}
function loadScript(src) {
  return new Promise((resolve, reject) => { const s = el('script', { src }); s.onload = resolve; s.onerror = reject; document.head.append(s); });
}

// ---------- Players ----------

/** A direct video or HLS link, played here. */
class VideoAdapter {
  constructor(box, { url, live, onDead }) {
    this.live = !!live;
    this.suppressUntil = 0;
    this.onLocal = () => {};
    const v = (this.video = el('video', { playsinline: '', 'webkit-playsinline': '', controls: '', preload: 'auto' }));
    box.replaceChildren(v);
    let dead = false;
    const die = () => { if (dead || this.destroyed) return; dead = true; onDead?.(); };
    v.addEventListener('error', die);
    this.loadTimer = setTimeout(() => { if (v.readyState < 2) die(); }, 15000);
    v.addEventListener('loadeddata', () => { clearTimeout(this.loadTimer); Stage.showMedia(); });
    const hlsLike = /\.m3u8(\?|$)/i.test(url);
    if (hlsLike && !v.canPlayType('application/vnd.apple.mpegurl')) {
      // Chrome, Firefox and Android: HLS through hls.js (loaded only when needed).
      (window.Hls ? Promise.resolve() : loadScript('/web/vendor/hls.light.min.js')).then(() => {
        if (this.destroyed) return;
        if (!window.Hls?.isSupported()) return die();
        this.hls = new Hls({ enableWorker: true, lowLatencyMode: false });
        this.hls.on(Hls.Events.ERROR, (_, d) => { if (d.fatal) die(); });
        this.hls.on(Hls.Events.LEVEL_LOADED, (_, d) => { if (d.details?.live) this.live = true; });
        this.hls.loadSource(url);
        this.hls.attachMedia(v);
      }, die);
    } else v.src = url;
    for (const ev of ['play', 'pause', 'seeked']) {
      v.addEventListener(ev, () => { if (Date.now() >= this.suppressUntil) this.onLocal(ev === 'seeked' ? 'seek' : ev, this.state()); });
    }
  }
  state() {
    const v = this.video;
    return { time: v.currentTime, paused: v.paused, rate: v.playbackRate, live: this.live || v.duration === Infinity, waiting: !v.paused && v.readyState < 3 && !v.ended };
  }
  isBuffered(t) {
    const b = this.video.buffered;
    for (let i = 0; i < b.length; i++) if (t >= b.start(i) && t < b.end(i) - 0.5) return true;
    return false;
  }
  async apply(cmd) {
    const v = this.video;
    this.suppressUntil = Date.now() + 600;
    if (cmd.time !== undefined && !this.live && Math.abs(v.currentTime - cmd.time) > 0.3) v.currentTime = cmd.time;
    if (cmd.paused === false && v.paused) await Stage.play(v);
    if (cmd.paused === true && !v.paused) v.pause();
  }
  setSyncRate(base, nudge, ahead = 0) {
    if (this.live) return;
    const r = syncRate(base, nudge, ahead);
    this.syncBase = nudge ? base : null;
    if (Math.abs(this.video.playbackRate - r) > 0.001) this.video.playbackRate = r;
  }
  destroy() {
    this.destroyed = true;
    clearTimeout(this.loadTimer);
    try { this.hls?.destroy(); } catch {}
    this.video.removeAttribute('src');
    try { this.video.load(); } catch {}
    this.video.remove();
  }
}

/** YouTube (videos and the room's music), through YouTube's own embedded player. */
const YT_STATE = { UNSTARTED: -1, ENDED: 0, PLAYING: 1, PAUSED: 2, BUFFERING: 3, CUED: 5 };
let ytReady = null;
function loadYouTube() {
  if (window.YT?.Player) return Promise.resolve();
  ytReady ||= new Promise((resolve, reject) => {
    window.onYouTubeIframeAPIReady = () => resolve();
    loadScript('https://www.youtube.com/iframe_api').catch(reject);
  });
  return ytReady;
}
class YouTubeAdapter {
  constructor(box, { videoId, start = 0, onDead }) {
    this.live = false;
    this.suppressUntil = 0;
    this.onLocal = () => {};
    this.ready = false;
    const host = el('div');
    box.replaceChildren(host);
    loadYouTube().then(() => {
      if (this.destroyed) return;
      this.p = new YT.Player(host, {
        videoId, width: '100%', height: '100%',
        playerVars: { autoplay: 1, playsinline: 1, rel: 0, modestbranding: 1, start: Math.floor(start), origin: location.origin },
        events: {
          onReady: () => {
            this.ready = true;
            Stage.showMedia();
            Room.resync();
          },
          onStateChange: (e) => this.changed(e.data),
          onError: () => onDead?.(),
        },
      });
    }, () => onDead?.());
    // YouTube says nothing when someone drags its progress bar: notice a jump in time instead.
    this.watch = setInterval(() => {
      if (!this.ready) return;
      const now = performance.now(), st = this.state();
      if (this.last && !st.paused && !this.last.paused && Date.now() >= this.suppressUntil) {
        const expected = this.last.time + ((now - this.last.at) / 1000) * st.rate;
        if (Math.abs(st.time - expected) > 1.5) this.onLocal('seek', st);
      }
      this.last = { time: st.time, paused: st.paused, at: now };
    }, 500);
  }
  changed(s) {
    if (s === YT_STATE.PLAYING) Stage.showMedia();
    if (Date.now() < this.suppressUntil) return;
    if (s === YT_STATE.PLAYING && this.wasPaused) this.onLocal('play', this.state());
    if (s === YT_STATE.PAUSED) this.onLocal('pause', this.state());
    this.wasPaused = s !== YT_STATE.PLAYING && s !== YT_STATE.BUFFERING;
  }
  state() {
    if (!this.ready) return { time: 0, paused: true, rate: 1, live: false, waiting: true };
    const s = this.p.getPlayerState();
    return { time: this.p.getCurrentTime() || 0, paused: s !== YT_STATE.PLAYING && s !== YT_STATE.BUFFERING, rate: this.p.getPlaybackRate() || 1, live: false, waiting: s === YT_STATE.BUFFERING };
  }
  isBuffered(t) {
    if (!this.ready) return false;
    const d = this.p.getDuration() || 0, cur = this.p.getCurrentTime() || 0;
    return t >= cur && t < (this.p.getVideoLoadedFraction() || 0) * d - 0.5;
  }
  get holding() { return Date.now() < (this.holdUntil || 0); }
  apply(cmd) {
    if (!this.ready) return;
    clearTimeout(this.holdTimer);
    this.holdUntil = 0;
    this.suppressUntil = Date.now() + 1200;
    this.last = null;
    if (cmd.time !== undefined && Math.abs(this.p.getCurrentTime() - cmd.time) > 0.3) this.p.seekTo(cmd.time, true);
    const s = this.p.getPlayerState();
    if (cmd.paused === false && s !== YT_STATE.PLAYING && s !== YT_STATE.BUFFERING) { this.p.playVideo(); Stage.checkStarted(this); }
    if (cmd.paused === true && s !== YT_STATE.PAUSED) this.p.pauseVideo();
  }
  /** YouTube's embedded player takes speeds above 1 in 0.05 steps (1.05) but rounds slower ones up to 1.
   *  So: behind the room, play 5-10% faster; ahead of it by more than a moment, hold still that long. Past 1 s, jump. */
  get jumpAt() { return 1; }
  setSyncRate(base, nudge, ahead = 0) {
    if (!this.ready) return;
    clearTimeout(this.holdTimer);
    const want = nudge && ahead < 0 ? Math.round((base * (ahead < -0.25 ? 1.1 : 1.05)) / 0.05) * 0.05 : base;
    if (Math.abs(this.p.getPlaybackRate() - want) > 0.001) this.p.setPlaybackRate(want);
    if (nudge && ahead > 0.25 && this.p.getPlayerState() === YT_STATE.PLAYING) {
      this.suppressUntil = Date.now() + ahead * 1000 + 1200;
      this.last = null;
      this.p.pauseVideo();
      this.holdUntil = Date.now() + ahead * 1000 + 500;
      this.holdTimer = setTimeout(() => { if (this.ready) this.p.playVideo(); }, ahead * 1000);
    }
  }
  destroy() {
    this.destroyed = true;
    clearInterval(this.watch);
    clearTimeout(this.holdTimer);
    try { this.p?.destroy(); } catch {}
  }
}

/** The picture someone relays over WebRTC: their screen, a file, IPTV. */
class StreamAdapter {
  constructor(box) {
    this.video = el('video', { playsinline: '', autoplay: '', controls: '' });
    box.replaceChildren(this.video);
  }
  setStream(stream) {
    this.video.srcObject = stream;
    this.video.addEventListener('loadeddata', () => Stage.showMedia(), { once: true });
    Stage.play(this.video);
  }
  destroy() { this.video.srcObject = null; this.video.remove(); }
}

// ---------- Prayer break: the host's app pauses the room at the adhan in the host's city ----------
const PrayerCard = {
  NAMES: { en: { fajr: 'Fajr', dhuhr: 'Dhuhr', asr: 'Asr', maghrib: 'Maghrib', isha: 'Isha' }, ar: { fajr: 'الفجر', dhuhr: 'الظهر', asr: 'العصر', maghrib: 'المغرب', isha: 'العشاء' } },
  muted: null, // a live video muted under the card
  name(n) { return (this.NAMES[lang] || this.NAMES.en)[n] || n; },
  time(at, tz) {
    try { return new Date(at).toLocaleTimeString(lang === 'ar' ? 'ar-EG' : 'en-US', { timeZone: tz || undefined, hour: 'numeric', minute: '2-digit' }); }
    catch { return new Date(at).toLocaleTimeString(); }
  },
  onMessage(msg) {
    if (msg.phase === 'soon') { const s = t('pr.soon', { p: this.name(msg.name), c: msg.city || '' }); UI.system(s); toast(s); }
    else if (msg.phase === 'break') { this.show(msg); UI.system(t('pr.started', { p: this.name(msg.name), c: msg.city || '' })); }
    else if (msg.phase === 'end') this.close();
  },
  show(p) {
    this.close();
    const v = $('#media video');
    if (v && !Number.isFinite(v.duration) && !v.muted) { v.muted = true; this.muted = v; } // live: cannot wait, so silent
    const card = document.createElement('div');
    card.id = 'prayerCard'; card.className = 'prayer-card';
    card.setAttribute('role', 'dialog'); card.setAttribute('aria-live', 'assertive'); card.setAttribute('aria-label', t('pr.break'));
    const add = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; card.append(n); return n; };
    add('div', 'pc-moon').setAttribute('aria-hidden', 'true');
    add('span', 'pc-label', t('pr.break'));
    add('h2', '', this.name(p.name));
    add('p', 'pc-when', t('pr.at', { time: this.time(p.at, p.tz), city: p.city || '' }));
    add('p', 'pc-wait', t('pr.wait'));
    $('#stage').append(card);
  },
  close() {
    $('#prayerCard')?.remove();
    if (this.muted) { this.muted.muted = false; this.muted = null; }
  },
};

// ---------- The stage: what the room watches ----------
const Stage = {
  adapter: null,
  kind: null, // 'video' | 'yt' | 'stream'
  cardState: null,
  get box() { return $('#media'); },

  stop() {
    clearTimeout(this.relayTimer);
    clearTimeout(this.startTimer);
    this.adapter?.destroy();
    this.adapter = null;
    this.kind = null;
    this.box.replaceChildren();
    $('#stage').classList.remove('playing');
    $('#tapPlay').classList.add('hidden');
    $('#syncBtn').classList.add('hidden');
  },

  /** Show what the room plays: here if a browser can, else the relayed picture, else a card. */
  show(src) {
    this.stop();
    Room.closeInPeer();
    $('#nowPlaying').textContent = src ? (src.title || src.url || '') : '';
    if (!src) return this.card('nothing');
    const yt = (src.kind === 'web' && (src.yt || youTubeId(src.url))) || (src.kind === 'music' && src.videoId);
    if (yt && /^[\w-]{6,20}$/.test(yt)) return this.playYouTube(yt);
    switch (src.kind) {
      case 'web':
        return this.card(src.platform ? 'app' : 'site', src);
      case 'media': {
        // A link that needs a referrer, or plain http on this https page, cannot load here: take the relay.
        const blocked = src.referer || (location.protocol === 'https:' && /^http:/i.test(src.url)) || !/^https?:/i.test(src.url);
        if (blocked) return this.relay(src);
        return this.playVideo(src.url, src.live, () => this.relay(src));
      }
      case 'iptv': return this.relay(src); // never a login: only the host's relayed picture
      case 'screen': case 'file': return this.relay(src, true);
      default: return this.card('cantPlay');
    }
  },

  playVideo(url, live, onDead) {
    this.kind = 'video';
    this.card('loading');
    this.adapter = new VideoAdapter(this.box, { url, live, onDead });
    this.adapter.onLocal = (a, st) => Room.onLocal(a, st);
    this.syncable();
  },

  playYouTube(videoId) {
    this.kind = 'yt';
    this.card('loading');
    const st = Room.lastState;
    this.adapter = new YouTubeAdapter(this.box, { videoId, start: st ? Room.expectedTime(st) : 0, onDead: () => this.card('cantPlay') });
    this.adapter.onLocal = (a, s) => Room.onLocal(a, s);
    this.syncable();
  },

  syncable() { $('#syncBtn').classList.toggle('hidden', Room.isHost); },

  /** The person sharing relays their picture. Screens and files come by themselves; for the rest we ask. */
  relay(src, comesAnyway) {
    this.stop();
    this.kind = 'stream';
    this.adapter = new StreamAdapter(this.box);
    this.card('connecting', src);
    let tries = 0;
    const ask = () => {
      if (this.kind !== 'stream' || Room.source !== src) return;
      if (this.adapter?.video.srcObject) return;
      if (tries++ >= 3) return this.card('slow', src);
      Room.signal(src.ownerId, { kind: 'want-stream' });
      this.relayTimer = setTimeout(ask, 10000);
    };
    // A screen or file is offered to everyone who joins: give that a moment before asking.
    this.relayTimer = setTimeout(ask, comesAnyway ? 5000 : 0);
  },

  onStream(stream) {
    if (this.kind !== 'stream') { this.stop(); this.kind = 'stream'; this.adapter = new StreamAdapter(this.box); }
    clearTimeout(this.relayTimer);
    this.adapter.setStream(stream);
  },

  showMedia() {
    this.cardState = null;
    $('#card').classList.add('hidden');
    $('#stage').classList.add('playing');
  },

  card(kind, src) {
    this.cardState = { kind, src };
    this.refreshCard();
  },
  refreshCard() {
    const c = this.cardState;
    const card = $('#card');
    if (!c) return card.classList.add('hidden');
    const owner = Room.nameOf(c.src?.ownerId);
    const site = c.src?.site || c.src?.title || 'Netflix';
    const words = {
      nothing: [t('card.nothing'), t('card.nothingT')],
      loading: [t('card.loading'), ''],
      connecting: [t('card.connecting', { n: owner }), t('card.connectingT')],
      slow: [t('card.slow'), t('card.slowT', { n: owner })],
      app: [t('card.app', { s: site }), t('card.appT', { code: Room.code })],
      site: [t('card.site', { n: owner }), t('card.siteT')],
      cantPlay: [t('card.cantPlay'), t('card.cantPlayT')],
    }[c.kind];
    $('#cardTitle').textContent = words[0];
    $('#cardText').textContent = words[1];
    card.classList.toggle('busy', c.kind === 'loading' || c.kind === 'connecting');
    const actions = [];
    if (c.kind === 'slow') actions.push(el('button', { class: 'btn btn-sm', type: 'button', onclick: () => this.relay(c.src) }, t('card.retry')));
    if (c.kind === 'site' && /^https:\/\//i.test(c.src?.url || '')) actions.push(el('a', { class: 'btn btn-sm', href: c.src.url, target: '_blank', rel: 'noopener noreferrer' }, t('card.open')));
    if (['app', 'site', 'cantPlay'].includes(c.kind)) actions.push(el('a', { class: 'btn btn-primary btn-sm', href: APP_URL, target: '_blank', rel: 'noopener' }, t('app.getShort')));
    $('#cardActions').replaceChildren(...actions);
    card.classList.remove('hidden');
    $('#stage').classList.remove('playing');
  },

  /** Start a <video> with sound; a browser that refuses (no tap yet) plays it muted and offers a tap for sound. */
  async play(v) {
    try { await v.play(); return; } catch {}
    v.muted = true;
    try { await v.play(); } catch {}
    this.offerTap(() => { v.muted = false; v.play().catch(() => {}); Room.resync(); });
  },
  /** YouTube asked to play: if the browser blocked it, offer a tap. */
  checkStarted(a) {
    clearTimeout(this.startTimer);
    this.startTimer = setTimeout(() => {
      if (this.adapter !== a || !a.ready) return;
      const s = a.p.getPlayerState();
      if (s !== YT_STATE.PLAYING && s !== YT_STATE.BUFFERING && Room.lastState && !Room.lastState.paused) {
        this.offerTap(() => { a.p.unMute(); a.p.playVideo(); setTimeout(() => Room.resync(), 600); });
      }
    }, 2500);
  },
  offerTap(go) {
    const b = $('#tapPlay');
    b.classList.remove('hidden');
    b.onclick = () => { b.classList.add('hidden'); go(); };
  },

  react(emoji) {
    const n = el('span', { class: 'float-emoji', style: `inset-inline-start:${8 + Math.random() * 74}%` }, emoji);
    $('#reactLayer').append(n);
    setTimeout(() => n.remove(), 2700);
  },
};

function youTubeId(url) {
  try {
    const u = new URL(url);
    const h = u.hostname.replace(/^(www|m|music)\./, '');
    if (h === 'youtu.be') return u.pathname.slice(1).split('/')[0];
    if (h === 'youtube.com' || h === 'youtube-nocookie.com') {
      if (u.searchParams.get('v')) return u.searchParams.get('v');
      const m = u.pathname.match(/^\/(?:embed|shorts|live)\/([\w-]+)/);
      if (m) return m[1];
    }
  } catch {}
  return null;
}

// ---------- The room connection ----------
const Room = {
  ws: null, id: null, token: null, code: null, hostId: null, members: [], features: [],
  guestControl: false, locked: false, source: null, sourceAt: 0, lastState: null, quietUntil: 0,
  clockOffset: 0, clockSamples: [], turn: [], iceReady: false, inPeer: null, reconnecting: false, joinWait: null,

  get isHost() { return !!this.id && this.id === this.hostId; },
  get me() { return this.members.find((m) => m.id === this.id); },
  get canControl() { return this.isHost || this.guestControl || !!this.me?.control; },
  nameOf(id) { return this.members.find((m) => m.id === id)?.name || t('someone'); },
  get device() {
    let d = store.get('device');
    if (!d) { d = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join(''); store.set('device', d); }
    return d;
  },
  get color() {
    let c = store.get('web.color');
    if (!c) { c = COLORS[Math.floor(Math.random() * COLORS.length)]; store.set('web.color', c); }
    return c;
  },

  connect() {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host);
      this.drop();
      this.ws = ws;
      let greeted = false;
      const timer = setTimeout(() => { ws.close(); reject(new Error(t('err.noServer'))); }, 60000);
      const slow = setTimeout(() => !greeted && UI.joinNote(t('join.waking')), 4000);
      ws.onmessage = (e) => {
        if (this.ws !== ws) return;
        this.lastHeard = Date.now();
        let msg; try { msg = JSON.parse(e.data); } catch { return; }
        if (msg.type === 'error' && !greeted) { clearTimeout(timer); clearTimeout(slow); this.drop(); return reject(new Error(this.errorText(msg))); }
        if (msg.type === 'hello') {
          greeted = true; clearTimeout(timer); clearTimeout(slow);
          this.id = msg.id; this.token = msg.token || null;
          this.features = Array.isArray(msg.features) ? msg.features : [];
          this.clockOffset = msg.now - Date.now();
          this.clockSamples = [];
          for (let i = 0; i < 5; i++) setTimeout(() => this.ws === ws && this.ping(), 150 + i * 250);
          resolve();
        }
        this.handle(msg);
      };
      ws.onerror = () => { clearTimeout(timer); clearTimeout(slow); reject(new Error(t('err.noServer'))); };
      ws.onclose = () => {
        clearTimeout(timer); clearTimeout(slow);
        reject(new Error(t('err.noServer')));
        if (this.ws === ws && this.code) this.lost();
      };
    });
  },
  drop(keepOpen) {
    const ws = this.ws;
    this.ws = null;
    if (!ws) return null;
    ws.onmessage = ws.onclose = ws.onerror = null;
    if (!keepOpen) try { ws.close(); } catch {}
    return ws;
  },
  send(msg) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(msg)); },
  signal(to, data) { if (to) this.send({ type: 'signal', to, data }); },
  errorText(msg) {
    if (msg.code && STR.en['err.' + msg.code]) return t('err.' + msg.code);
    return msg.message === 'Room not found' ? t('err.not-found') : msg.message || t('err.noAnswer');
  },

  async join(code, name, password = '') {
    this.name = name;
    await this.connect();
    await new Promise((resolve, reject) => {
      this.firstJoin = { resolve, reject };
      setTimeout(() => reject(new Error(t('err.noAnswer'))), 10000);
      this.send({ type: 'join', code, name, color: this.color, device: this.device, web: true, ...(password ? { password } : {}) });
    }).finally(() => { this.firstJoin = null; });
  },
  leave() { this.reconnecting = false; this.send({ type: 'leave' }); this.drop(); this.reset(); },

  // Clock and keep-alive (as the app): the quickest round trip gives the truest server clock.
  ping() { this.send({ type: 'ping', t: Date.now() }); },
  onPong(msg) {
    if (!Number.isFinite(msg.t) || !Number.isFinite(msg.now)) return;
    const rtt = Date.now() - msg.t;
    if (rtt < 0 || rtt > 10000) return;
    this.clockSamples.push({ rtt, offset: msg.now - (msg.t + rtt / 2) });
    if (this.clockSamples.length > 12) this.clockSamples.shift();
    this.clockOffset = this.clockSamples.reduce((a, b) => (b.rtt < a.rtt ? b : a)).offset;
  },
  serverNow() { return Date.now() + this.clockOffset; },
  startWatch() {
    clearInterval(this.watchTimer);
    this.lastHeard = Date.now();
    this.watchTimer = setInterval(() => {
      if (!this.code || this.reconnecting) return;
      if (Date.now() - this.lastHeard > 11000) return this.lost();
      this.ping();
    }, 4000);
  },
  /** Back on the page (phone unlocked, tab shown): check the connection at once. */
  poke() {
    if (!this.code || this.reconnecting) return;
    const asked = Date.now();
    this.ping();
    setTimeout(() => { if (this.code && !this.reconnecting && this.lastHeard < asked) this.lost(); }, 3500);
  },

  /** The connection died: come back into the same place with the resume token. */
  async lost() {
    if (this.reconnecting || !this.code) return;
    this.reconnecting = true;
    const back = { code: this.code, resume: { id: this.id, token: this.token } };
    const stale = this.drop(true);
    const closeStale = () => { try { stale?.close(); } catch {} };
    setTimeout(closeStale, 30000);
    this.closeInPeer();
    UI.top();
    for (let i = 0; i < 10 && this.reconnecting; i++) {
      try {
        await this.connect();
        this.send({ type: 'join', code: back.code, name: this.name, color: this.color, resume: back.resume, device: this.device, web: true });
        const result = await new Promise((done) => { this.joinWait = done; setTimeout(() => done('timeout'), 8000); });
        this.joinWait = null;
        if (result === 'joined') { closeStale(); UI.system(t('sys.reconnected')); return; }
        if (result === 'error') break;
      } catch {}
      if (!this.reconnecting) return;
      await new Promise((r) => setTimeout(r, Math.min(15000, 1000 * 2 ** i)));
    }
    closeStale();
    if (!this.reconnecting) return;
    this.drop();
    this.reset();
    UI.end('lost');
  },

  reset() {
    clearInterval(this.watchTimer);
    clearInterval(this.hb);
    this.vote = null;
    this.reconnecting = false;
    this.closeInPeer();
    Stage.stop();
    PrayerCard.close();
    this.code = null; this.source = null; this.members = []; this.lastState = null;
    this.turn = []; this.iceReady = false;
  },

  handle(msg) {
    switch (msg.type) {
      case 'error':
        if (this.joinWait) { this.joinWait('error'); break; }
        if (this.firstJoin) { this.firstJoin.reject(Object.assign(new Error(this.errorText(msg)), { code: msg.code })); this.drop(); break; }
        toast(this.errorText(msg));
        break;
      case 'pong': this.onPong(msg); break;
      case 'kicked': this.drop(); this.reset(); UI.end('kicked'); break;
      case 'ice':
        this.turn = Array.isArray(msg.iceServers) ? msg.iceServers.filter((s) => s && (typeof s.urls === 'string' || Array.isArray(s.urls))) : [];
        this.iceReady = true;
        break;
      case 'joined': {
        const resumed = !!this.joinWait;
        this.firstJoin?.resolve();
        if (this.features.includes('ice') && !this.iceReady) this.send({ type: 'ice' });
        this.code = msg.code; this.hostId = msg.hostId; this.members = msg.members || [];
        this.guestControl = !!msg.guestControl; this.locked = !!msg.locked;
        this.vote = msg.vote || null;
        if (msg.prayer) setTimeout(() => PrayerCard.show(msg.prayer), 0); else PrayerCard.close(); // after the stage is set up
        clearInterval(this.hb);
        this.hb = setInterval(() => this.heartbeat(), 2000);
        this.startWatch();
        if (resumed) {
          this.reconnecting = false;
          this.joinWait('joined');
          const same = JSON.stringify({ ...msg.source, ownerId: 0 }) === JSON.stringify({ ...this.source, ownerId: 0 });
          this.source = msg.source;
          if (msg.state) this.lastState = msg.state;
          if (!same || Stage.kind === 'stream') Stage.show(msg.source);
          else if (msg.state) this.applyState(msg.state);
        } else {
          UI.enterRoom();
          UI.system(t('sys.youJoined'));
          this.source = msg.source || null;
          this.sourceAt = Date.now();
          this.lastState = msg.state || null;
          Stage.show(this.source);
        }
        UI.top(); UI.people(); UI.vote();
        break;
      }
      case 'members': {
        const leftName = msg.left ? this.nameOf(msg.left) : '';
        const wasHost = this.isHost;
        this.members = msg.members || [];
        if (msg.hostId) this.hostId = msg.hostId;
        if (msg.resumed) {
          const { from, to } = msg.resumed;
          if (this.source?.ownerId === from) {
            this.source.ownerId = to;
            // Their old link to us died with their connection: ask again for an on-demand picture.
            if (Stage.kind === 'stream' && this.source.relay !== 'all') { this.closeInPeer(); Stage.relay(this.source); }
          }
        }
        if (msg.promoted) UI.system(msg.promoted.to === this.id ? t('sys.nowHost') : t('sys.hostIsN', { n: this.nameOf(msg.promoted.to) }));
        if (msg.granted?.id === this.id) { const k = msg.granted.control ? 'sys.youCanControl' : 'sys.youCantControl'; UI.system(t(k)); toast(t(k)); }
        if (msg.joined) UI.system(t('sys.joinedN', { n: msg.joined.name }));
        if (msg.left) {
          UI.system(t(msg.kicked ? 'sys.kickedN' : 'sys.leftN', { n: leftName }));
          if (msg.hostId === this.id && !wasHost) UI.system(t('sys.nowHost'));
          if (this.source?.ownerId === msg.left && Stage.kind === 'stream') { this.closeInPeer(); Stage.stop(); Stage.card('nothing'); UI.system(t('sys.sharerLeft')); }
        }
        Stage.syncable();
        UI.top(); UI.people();
        break;
      }
      case 'settings': {
        const was = this.locked;
        this.guestControl = !!msg.guestControl;
        if ('locked' in msg) this.locked = !!msg.locked;
        if (was !== this.locked) UI.system(t(this.locked ? 'sys.locked' : 'sys.open'));
        UI.people();
        break;
      }
      case 'source':
        this.source = msg.source || null;
        this.sourceAt = Date.now();
        this.lastState = null;
        PrayerCard.close();
        if (!this.source) UI.system(t('sys.stoppedN', { n: this.nameOf(msg.from) }));
        else UI.system(t('sys.playingN', { n: this.nameOf(msg.from), s: sourceName(this.source) }));
        Stage.show(this.source);
        break;
      case 'sync':
        if (msg.action === 'heartbeat') { if (Date.now() > this.quietUntil) this.applyState(msg, true); }
        else {
          this.quietUntil = Date.now() + 3000;
          if (!msg.paused) PrayerCard.close(); // the host pressed play: the prayer break is over
          this.applyState(msg);
          if (msg.action !== 'seek') UI.system(t(msg.paused ? 'sys.pausedN' : 'sys.playedN', { n: this.nameOf(msg.from) }));
        }
        break;
      case 'chat': UI.chat(msg); break;
      case 'vote-state': {
        if (!this.vote && msg.vote && msg.from && msg.from !== this.id) { UI.system(t('vote.opened', { n: this.nameOf(msg.from) })); toast(t('vote.opened', { n: this.nameOf(msg.from) })); }
        if (this.vote && msg.cancelled) UI.system(t('vote.cancelled'));
        this.vote = msg.vote || null;
        UI.vote();
        break;
      }
      case 'vote-result': UI.system(t(msg.failed ? 'vote.failed' : 'vote.won', { s: msg.suggestion?.source?.title || '' })); break;
      case 'voice-msg': UI.voiceNote(msg); break;
      case 'voice': {
        const m = this.members.find((x) => x.id === msg.id);
        if (m) { m.voice = msg.voice || null; UI.people(); }
        break;
      }
      case 'signal': this.onSignal(msg.from, msg.data); break;
      case 'prayer': PrayerCard.onMessage(msg); break;
    }
  },

  // ---------- Sync (the app's rules, renderer/room.js) ----------
  onLocal(action, st) {
    if (!this.code || !Stage.adapter || Stage.kind === 'stream') return;
    if (!this.isHost && action === 'play' && Date.now() - (this.sourceAt || 0) < 8000) return; // the player starting by itself
    if (!this.canControl) {
      toast(t('toast.onlyHost'));
      clearTimeout(this.snapTimer);
      this.snapTimer = setTimeout(() => this.resync(), 1200);
      return;
    }
    this.quietUntil = Date.now() + 3000;
    const rate = Stage.adapter.syncBase || st.rate || 1;
    Stage.adapter.setSyncRate?.(rate, false);
    this.lastState = { paused: st.paused, time: st.time, rate, at: this.serverNow() };
    this.send({ type: 'sync', action, paused: st.paused, time: st.time, rate, at: this.serverNow() });
  },
  /** A browser guest can end up host (the host left): then it leads the room's clock too. */
  heartbeat() {
    if (!this.code || !this.isHost || !Stage.adapter || !['video', 'yt'].includes(Stage.kind)) return;
    const st = Stage.adapter.state();
    if (Stage.kind === 'yt' && !Stage.adapter.ready) return;
    this.send({ type: 'sync', action: 'heartbeat', paused: st.paused, time: st.time, rate: Stage.adapter.syncBase || st.rate || 1, at: this.serverNow() });
  },
  expectedTime(state) {
    return state.paused ? state.time : state.time + ((this.serverNow() - state.at) / 1000) * (state.rate || 1);
  },
  applyState(state, isHeartbeat) {
    const a = Stage.adapter;
    this.lastState = state;
    if (!a || !['video', 'yt'].includes(Stage.kind) || (Stage.kind === 'yt' && !a.ready)) return;
    if (isHeartbeat && a.holding) return; // waiting a moment for the room to catch up (YouTube)
    const cur = a.state();
    const live = cur.live || this.source?.live;
    const target = this.expectedTime(state);
    const ahead = cur.time - target;
    if (isHeartbeat && cur.paused === state.paused) {
      if (cur.waiting && !state.paused) {
        this.waitingSince ||= Date.now();
        if (Date.now() - this.waitingSince < 10000) return;
      } else this.waitingSince = 0;
      if (this.jumped && !cur.waiting && !live) {
        this.jumped = false;
        this.seekLead = Math.max(0, Math.min(8, (this.seekLead ?? 1) - ahead));
      }
      if (live || Math.abs(ahead) < (a.jumpAt || 2)) {
        if (!live) a.setSyncRate?.(state.rate || 1, !state.paused && Math.abs(ahead) >= 0.08, ahead);
        return;
      }
    }
    a.setSyncRate?.(state.rate || 1, false);
    let time = live ? undefined : target;
    if (time !== undefined && isHeartbeat && !state.paused && ahead < 0 && a.isBuffered && !a.isBuffered(target)) {
      time += this.seekLead ?? 1;
      this.jumped = true;
    }
    this.waitingSince = 0;
    a.apply({ paused: state.paused, time });
  },
  resync() { if (this.lastState) this.applyState(this.lastState); },

  // ---------- The relayed picture (WebRTC, as Room.onSignal in the app) ----------
  iceServers() { return [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }, ...this.turn]; },
  async onSignal(from, data) {
    if (!data || typeof data.kind !== 'string' || data.kind.startsWith('v-')) return; // voice calls: app only
    if (data.kind === 'offer') {
      if (!this.source || from !== this.source.ownerId) return; // only the person sharing may send a picture
      if (Stage.kind !== 'stream') return; // playing it here ourselves
      this.closeInPeer();
      const pc = (this.inPeer = new RTCPeerConnection({ iceServers: this.iceServers() }));
      pc.ontrack = (e) => { if (this.inPeer === pc) Stage.onStream(e.streams[0] || new MediaStream([e.track])); };
      pc.onicecandidate = (e) => e.candidate && this.signal(from, { kind: 'ice', candidate: e.candidate, dir: 'toSender' });
      try {
        await pc.setRemoteDescription(data.sdp);
        await pc.setLocalDescription(await pc.createAnswer());
        this.signal(from, { kind: 'answer', sdp: pc.localDescription });
      } catch (e) { console.warn('relay offer', e); }
    } else if (data.kind === 'ice' && data.dir === 'toViewer') {
      if (from !== this.source?.ownerId) return;
      try { await this.inPeer?.addIceCandidate(data.candidate); } catch {}
    }
  },
  closeInPeer() { try { this.inPeer?.close(); } catch {} this.inPeer = null; },
};

function sourceName(s) {
  if (s.title) return s.title;
  return { screen: t('kind.screen'), file: t('kind.file'), iptv: t('kind.iptv') }[s.kind] || s.url || s.kind;
}

// ---------- Page ----------
const UI = {
  enterRoom() {
    $('#joinView').classList.add('hidden');
    $('#endView').classList.add('hidden');
    $('#roomView').classList.remove('hidden');
    $('#chatLog').replaceChildren();
    $('#peopleBox').open = matchMedia('(min-width: 900px)').matches;
  },
  end(kind) {
    $('#roomView').classList.add('hidden');
    $('#joinView').classList.add('hidden');
    $('#endView').classList.remove('hidden');
    $('#endTitle').textContent = t('end.' + kind);
    $('#endText').textContent = t('end.' + kind + 'T');
    $('#rejoinBtn').classList.toggle('hidden', kind === 'kicked');
    document.title = 'Sahra · سهرة';
  },
  joinNote(text) { $('#joinErr').textContent = text; $('#joinErr').style.color = 'var(--muted)'; },
  top() {
    $('#topCode').textContent = Room.code || '';
    $('#topStatus').textContent = Room.reconnecting ? t('top.reconnecting') : t('top.people', { n: Room.members.length });
    document.title = `${Room.code} · Sahra`;
  },
  avatar(m, cls = 'av') {
    const c = /^#[0-9a-f]{6}$/i.test(m.color || '') ? m.color : '#B3261E';
    return el('span', { class: cls, style: `background:${c}` }, ([...(m.name || '?').trim()][0] || '?').toUpperCase());
  },
  /** "What do we watch?": titles people in the app suggested; tap to vote. */
  vote() {
    const v = Room.vote;
    $('#voteCard').classList.toggle('hidden', !v);
    if (!v) return;
    const mine = v.suggestions.find((s) => s.votes.includes(Room.id))?.id;
    const list = $('#voteCardList');
    list.replaceChildren(...v.suggestions.map((s) => el('li', {}, el('button', { class: 'vote-pick' + (s.id === mine ? ' chosen' : ''), type: 'button', 'aria-pressed': String(s.id === mine), onclick: () => Room.send({ type: 'vote', id: s.id === mine ? null : s.id }) },
      el('span', { class: 'vote-t' }, el('b', {}, s.source.title || s.source.url || ''), el('small', {}, t('vote.by', { n: Room.nameOf(s.by) }))),
      el('span', { class: 'vote-dots' }, ...s.votes.map((id) => { const m = Room.members.find((x) => x.id === id); return el('i', { class: 'vote-dot', style: 'background:' + (/^#[0-9a-f]{6}$/i.test(m?.color || '') ? m.color : '#8f8982') }); })),
      el('span', { class: 'vote-n' }, String(s.votes.length))))));
    list.append(el('li', { class: 'vote-hint' }, v.suggestions.length ? t('vote.hint') : t('vote.empty')));
  },
  people() {
    const ms = Room.members;
    $('#peopleSum').textContent = t('people.n', { n: ms.length });
    $('#peopleFaces').replaceChildren(...ms.slice(0, 5).map((m) => this.avatar(m)));
    $('#people').replaceChildren(...ms.map((m) => {
      const role = [m.id === Room.hostId || m.host ? t('people.host') : m.control && !Room.guestControl ? t('people.control') : t('people.watching')];
      if (m.web) role.push(t('people.browser'));
      if (m.voice) role.push(t('people.voice'));
      return el('li', {}, this.avatar(m), el('div', { class: 'who' },
        el('span', { class: 'nm' }, m.name + (m.id === Room.id ? ` (${t('people.you')})` : '')), el('span', { class: 'rl' }, role.join(' · '))));
    }));
  },
  line(node) {
    const log = $('#chatLog');
    const atEnd = log.scrollHeight - log.scrollTop - log.clientHeight < 60;
    log.append(node);
    while (log.children.length > 300) log.firstChild.remove();
    if (atEnd) log.scrollTop = log.scrollHeight;
  },
  system(text) { this.line(el('div', { class: 'msg sys' }, text)); },
  chat(msg) {
    const text = String(msg.text || '');
    if (/^\p{Extended_Pictographic}️?$/u.test(text.trim())) return Stage.react(text.trim());
    const mine = msg.from === Room.id;
    this.line(el('div', { class: 'msg' + (mine ? ' me' : '') }, el('b', {}, mine ? t('chat.you') : msg.name || Room.nameOf(msg.from)), text));
  },
  voiceNote(msg) {
    if (typeof msg.data !== 'string' || !/^audio\/[\w.+-]+/.test(msg.mime || '')) return;
    try {
      const bin = atob(msg.data);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const url = URL.createObjectURL(new Blob([bytes], { type: msg.mime.split(';')[0] }));
      this.line(el('div', { class: 'msg' }, el('b', {}, (msg.name || Room.nameOf(msg.from)) + ' · ' + t('chat.voiceNote')), el('audio', { controls: '', preload: 'metadata', src: url })));
    } catch {}
  },
};

function codeFromPath() {
  const m = location.pathname.match(/^\/r\/([A-Za-z0-9]{4,16})\/?$/);
  return m ? m[1].toUpperCase() : '';
}

function boot() {
  applyLang();
  document.querySelectorAll('[data-lang-toggle]').forEach((b) => b.addEventListener('click', () => {
    lang = lang === 'ar' ? 'en' : 'ar';
    store.set('web.lang', lang);
    applyLang();
  }));
  let code = codeFromPath();
  let password = (new URLSearchParams(location.hash.slice(1)).get('p') || '').slice(0, 32);
  if (password) $('#pwInput').value = password;
  // "Open in the Sahra app": the app's own room link; on Android the system opens Sahra if it is installed.
  const appLink = () => {
    const c = code || $('#codeInput').value.trim().toUpperCase();
    const q = password || $('#pwInput').value.trim();
    const path = 'room/' + c + (q ? '?p=' + encodeURIComponent(q) : '');
    return /Android/i.test(navigator.userAgent) ? `intent://${path}#Intent;scheme=sahra;package=app.sahra.watchtogether;end` : 'sahra://' + path;
  };
  $('#openApp').classList.toggle('hidden', !code);
  $('#openApp').addEventListener('click', (e) => { e.preventDefault(); location.href = appLink(); });
  $('#codeText').textContent = code;
  $('#codeShow').classList.toggle('hidden', !code);
  $('#codeField').classList.toggle('hidden', !!code);
  $('#nameInput').value = store.get('web.name') || '';
  (code ? $('#nameInput') : $('#codeInput')).focus({ preventScroll: true });

  const go = async () => {
    const err = $('#joinErr');
    err.textContent = ''; err.style.color = '';
    if (!code) {
      const c = $('#codeInput').value.trim().toUpperCase();
      if (!/^[A-Z0-9]{4,16}$/.test(c)) { err.textContent = t('join.needCode'); return; }
      code = c;
    }
    const name = $('#nameInput').value.trim().slice(0, 32);
    if (!name) { err.textContent = t('join.needName'); $('#nameInput').focus(); return; }
    store.set('web.name', name);
    const btn = $('#joinBtn');
    btn.disabled = true; btn.firstElementChild.textContent = t('join.joining');
    const pw = $('#pwInput').value.trim().slice(0, 32);
    try {
      await Room.join(code, name, pw);
      if (location.pathname !== '/r/' + code) history.replaceState(null, '', '/r/' + code);
    } catch (e) {
      Room.drop();
      err.style.color = '';
      err.textContent = e.message;
      // A password room: show the box for it.
      if (e.code === 'password' || e.code === 'wrong-password') { $('#pwField').classList.remove('hidden'); $('#pwInput').focus(); }
      if (!codeFromPath()) code = '';
    } finally {
      btn.disabled = false; btn.firstElementChild.textContent = t('join.go');
    }
  };
  $('#joinForm').addEventListener('submit', (e) => { e.preventDefault(); go(); });
  $('#rejoinBtn').addEventListener('click', () => { $('#endView').classList.add('hidden'); $('#joinView').classList.remove('hidden'); go(); });
  $('#leaveBtn').addEventListener('click', () => { Room.leave(); UI.end('left'); });

  $('#chatForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const text = $('#chatInput').value.trim();
    if (!text) return;
    Room.send({ type: 'chat', text: text.slice(0, 1000) });
    $('#chatInput').value = '';
  });
  $('#reactions').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b) Room.send({ type: 'chat', text: b.textContent });
  });
  $('#syncBtn').addEventListener('click', () => { Room.resync(); toast(t('stage.synced'), 1500); });
  $('#fullBtn').addEventListener('click', () => {
    const s = $('#stage');
    const v = s.querySelector('video');
    if (document.fullscreenElement) return document.exitFullscreen().catch(() => {});
    if (s.requestFullscreen) s.requestFullscreen().catch(() => v?.webkitEnterFullscreen?.());
    else v?.webkitEnterFullscreen?.(); // iPhone: only the video itself goes full screen
  });

  document.addEventListener('visibilitychange', () => { if (!document.hidden) Room.poke(); });
  window.addEventListener('online', () => Room.poke());
}

boot();
