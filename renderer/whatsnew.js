/* "What's new": once after each update, a short list of what changed, in the app's language.
 * Shown again from Settings > About. A fresh install sees nothing (there is nothing "new" to it).
 * Add an entry to NOTES with every version that people should hear about.
 */
const WhatsNew = (() => {
  const SEEN_KEY = 'sahra.seenVersion';

  const NOTES = {
    '0.6.0': {
      ar: [
        'المسلسلات: زر الحلقة التالية وقائمة الحلقات داخل المشغّل.',
        'متابعة المشاهدة: مكان واحد لكل عنوان، يفتح صفحة العمل، ويكمّل من حيث توقفت حتى لو فتحت الحلقة بنفسك.',
        'أسماء الحلقات صارت نظيفة: اسم المسلسل ورقم الحلقة فقط.',
        'زر الإعدادات داخل المشغّل وفي كل الشاشات، والإعدادات مقسّمة إلى أقسام.',
        'الحساب: تغيير كلمة المرور، والخروج من كل الأجهزة، وإيميل لاسترداد كلمة المرور.',
        'الروابط المحفوظة على حسابك، فتظهر على أي جهاز.',
        'النوافذ المنبثقة التي تفتحها بنفسك تعمل، والإعلانات تُحجب.',
        'الموسيقى: قوائم التشغيل تفتح كصفحة، وتصميم جديد، وزر لحساب Google.',
        'تبويب الترند، وبحث شامل يوضح أين تجد العمل: في قائمتك أو على المنصات.',
        'IPTV يفتح ملء الشاشة، وعلامة تسجيل الدخول على كل المنصات.',
      ],
      en: [
        'Series: a Next episode button and an episode list inside the player.',
        'Continue watching: one place per title, opens its page, and resumes even when you open the episode yourself.',
        'Episode names are clean now: just the series and the episode number.',
        'A settings button in the player and on every screen, and Settings split into sections.',
        'Account: change your password, sign out of every device, and a recovery email for a forgotten password.',
        'Saved links live on your account, so they show on any device.',
        "Pop-ups you open yourself now work, and ad pop-ups stay blocked.",
        'Music: playlists open as a page, a new layout, and a Google account button.',
        'A Trending tab, and a search that shows where a title is: your playlist or the platforms.',
        'IPTV opens full screen, and every platform shows when you are signed in.',
      ],
    },
  };

  /** '0.6.0-test.3' -> '0.6.0' (a test build shows the notes of the version it leads to). */
  const base = (v) => String(v || '').split(/[-+]/)[0];

  /** -1, 0 or 1, comparing '0.10.2' and '0.9.9' as numbers. */
  function compare(a, b) {
    const pa = String(a || '0').split('.').map((x) => parseInt(x, 10) || 0);
    const pb = String(b || '0').split('.').map((x) => parseInt(x, 10) || 0);
    for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
      const d = (pa[i] || 0) - (pb[i] || 0);
      if (d) return d > 0 ? 1 : -1;
    }
    return 0;
  }

  /** Notes for this version in this language, or null. */
  function notesFor(version, lang) {
    const n = NOTES[base(version)];
    if (!n) return null;
    return n[lang === 'ar' ? 'ar' : 'en'] || n.en || null;
  }

  /**
   * Show now? Only after an update: the version moved up since the last one seen, and it has notes.
   * hasData: this device ran Sahra before (an upgrade from a version older than this feature,
   * which never saved a seen version).
   */
  function shouldShow({ seen, current, hasData }) {
    current = base(current); seen = seen ? base(seen) : seen;
    if (!current || !NOTES[current]) return false;
    if (!seen) return !!hasData;
    return compare(current, seen) > 0;
  }

  /** Decide with real storage, and remember the version either way. */
  function check(current, storage) {
    const store = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
    current = base(current);
    if (!store || !current) return false;
    let seen = null, hasData = false;
    try {
      seen = store.getItem(SEEN_KEY);
      if (!seen) for (let i = 0; i < (store.length || 0); i++) { const k = store.key(i); if (k && k.startsWith('sahra.') && k !== SEEN_KEY) { hasData = true; break; } }
    } catch { return false; }
    const show = shouldShow({ seen, current, hasData });
    if (!seen || compare(current, seen) > 0) { try { store.setItem(SEEN_KEY, current); } catch {} }
    return show;
  }

  const api = { NOTES, SEEN_KEY, base, compare, notesFor, shouldShow, check };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  return api;
})();
