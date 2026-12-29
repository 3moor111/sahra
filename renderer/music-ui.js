/* The music screens' shared pieces: the action sheet (song menu, add to playlist, sleep timer),
 * liking, playlists, the mini player that stays at the bottom while music plays, listening stats,
 * and drag to reorder. The store itself is in music-lib.js. */

Object.assign(I18N.ar, {
  'ml.like': 'أعجبني', 'ml.unlike': 'إزالة من الأغاني اللي عجبتك', 'ml.liked': 'اتضافت للأغاني اللي عجبتك', 'ml.unliked': 'اتشالت من الأغاني اللي عجبتك',
  'ml.dislike': 'مش عاجباني', 'ml.disliked': 'تمام، مش هتتشغل تاني في القوائم', 'ml.undislike': 'شيل «مش عاجباني»',
  'ml.addTo': 'أضف لقائمة تشغيل', 'ml.newPl': 'قائمة جديدة', 'ml.plName': 'اسم القائمة', 'ml.save': 'حفظ', 'ml.cancel': 'إلغاء',
  'ml.added': 'اتضافت لـ «{p}»', 'ml.addedN': 'اتضاف {n} أغنية لـ «{p}»', 'ml.already': 'موجودة بالفعل في «{p}»',
  'ml.playNext': 'شغّلها بعد الحالية', 'ml.addQueue': 'أضف للطابور', 'ml.queuedNext': 'هتشتغل بعد الحالية', 'ml.queued': 'اتضافت للطابور',
  'ml.goArtist': 'روح للفنان', 'ml.goAlbum': 'روح للألبوم', 'ml.radio': 'راديو من الأغنية دي', 'ml.share': 'نسخ الرابط', 'ml.copied': 'اتنسخ الرابط',
  'ml.removeQueue': 'شيلها من الطابور', 'ml.removePl': 'شيلها من القائمة', 'ml.removed': 'اتشالت', 'ml.undo': 'تراجع',
  'ml.rename': 'تغيير الاسم', 'ml.delete': 'حذف القائمة', 'ml.deleted': 'اتحذفت «{p}»', 'ml.empty': 'القائمة فاضية. ضيف أغاني من أي مكان بزرار ⋯',
  'ml.notifyOff': 'الإشعارات مقفولة لسهرة، فالأغنية مش هتظهر في شريط الإشعارات', 'ml.notifyOn': 'شغّلها',
  'ml.recentSearch': 'عمليات البحث الأخيرة', 'ml.clear': 'مسح', 'ml.remove': 'شيل',
  'ml.k.all': 'الكل', 'ml.k.songs': 'أغاني', 'ml.k.videos': 'فيديوهات', 'ml.k.albums': 'ألبومات', 'ml.k.artists': 'فنانين', 'ml.k.playlists': 'قوائم', 'ml.k.podcasts': 'بودكاست',
  'ml.moods': 'المزاج والأنواع', 'ml.madeForYou': 'معمول ليك', 'ml.myMix': 'مزيجك', 'ml.mixLoading': 'بجهز مزيجك…',
  'ml.voice': 'بحث بالصوت', 'ml.voicePrompt': 'قول اسم أغنية أو فنان', 'ml.voiceNone': 'البحث بالصوت مش متاح على الموبايل ده', 'ml.voicePlaying': 'بشغّل: {q}',
  'ml.quality': 'الجودة', 'ml.qualityNext': 'الجودة الجديدة هتبدأ من الأغنية الجاية', 'ml.q.high': 'عالية', 'ml.q.normal': 'عادية', 'ml.q.low': 'موفرة للنت',
  'ml.credits': 'صناع الأغنية', 'ml.noCredits': 'يوتيوب ميوزك معندوش أسماء صناع الأغنية دي.', 'ml.translate': 'ترجمة الكلمات', 'ml.fullLyrics': 'الكلمات بالشاشة كلها', 'ml.translating': 'بترجم الكلمات…', 'ml.translateError': 'معرفتش أترجم الكلمات دلوقتي.',
  'ml.copyLog': 'نسخ سجل المشاكل', 'ml.logCopied': 'اتنسخ السجل. ابعته في رسالة', 'ml.logEmpty': 'السجل فاضي', 'ml.sound': 'الصوت', 'ml.audioOnly': 'صوت بس', 'ml.showVideo': 'اعرض الفيديو', 'ml.eq': 'المعادل', 'ml.xfade': 'الانتقال بين الأغاني', 'ml.gapless': 'من غير فواصل', 'ml.xfadeN': 'تداخل {n} ث',
  'ml.cmSong': 'الأغنية', 'ml.cmVideo': 'الفيديو',
  'ml.queueTab': 'الطابور', 'ml.lyricsTab': 'الكلمات', 'ml.queueEmpty': 'مفيش أغاني في الطابور', 'ml.queueHint': 'من البحث دوس على زرار الطابور جنب أي أغنية، وهتشتغل بعد الحالية.',
  'ml.minimise': 'صغّر', 'ml.sleep': 'مؤقت النوم', 'ml.sleepOff': 'إيقاف المؤقت', 'ml.sleepMin': '{n} دقيقة', 'ml.sleepEnd': 'آخر الأغنية', 'ml.sleepSet': 'الموسيقى هتقف بعد {n} دقيقة', 'ml.sleepSetEnd': 'الموسيقى هتقف آخر الأغنية', 'ml.sleepDone': 'وقفت الموسيقى (مؤقت النوم)', 'ml.sleepLeft': 'باقي {n} دقيقة',
  'ml.shuffleOn': 'التشغيل العشوائي شغال', 'ml.shuffleOff': 'التشغيل العشوائي مقفول', 'ml.repeatAll': 'تكرار الكل', 'ml.repeatOne': 'تكرار الأغنية', 'ml.repeatOff': 'التكرار مقفول',
  'ml.volume': 'الصوت', 'ml.mute': 'كتم الصوت', 'ml.more': 'المزيد',
  'ml.saveQueue': 'احفظ الطابور كقائمة', 'ml.clearQueue': 'امسح الطابور', 'ml.queueCleared': 'اتمسح الطابور', 'ml.offlineNext': 'مفيش نت: الأغنية اللي بعدها مش متحملة', 'ml.nowPlaying': 'شغالة دلوقتي', 'ml.upNext': 'اللي جاي', 'ml.panelOpen': 'افتح الكلمات والطابور', 'ml.panelClose': 'اقفل الكلمات والطابور',
  'ml.saveAlbum': 'احفظ الألبوم', 'ml.savedAlbum': 'محفوظ', 'ml.follow': 'تابع', 'ml.following': 'بتتابعه',
  'ml.albums': 'الألبومات', 'ml.stats': 'إحصائياتك', 'ml.noAlbums': 'لسه مفيش ألبومات محفوظة. افتح أي ألبوم ودوس «احفظ الألبوم».', 'ml.noArtists': 'لسه مش بتتابع فنانين. افتح صفحة أي فنان ودوس «تابع».',
  'ml.noLiked': 'لسه مفيش أغاني عجبتك. دوس ♡ في المشغل أو من قائمة ⋯', 'ml.noPls': 'لسه مفيش قوائم.', 'ml.filter': 'دوّر هنا', 'ml.sortRecent': 'الأحدث', 'ml.sortAZ': 'أ - ي', 'ml.sortArtist': 'الفنان', 'ml.sortZA': 'ي - أ', 'ml.sortCustom': 'ترتيبي', 'ml.sortLatest': 'آخر المضاف', 'ml.sortOldest': 'الأقدم', 'ml.sortCount': 'الأكثر أغاني',
  'ml.minutes': '{n} دقيقة', 'ml.statsMonth': 'الشهر ده', 'ml.statsYear': 'السنة دي', 'ml.statsAll': 'كله', 'ml.statsTime': 'وقت الاستماع', 'ml.statsPlays': 'مرات التشغيل', 'ml.topSongs': 'أكتر أغاني سمعتها', 'ml.topArtists': 'أكتر فنانين سمعتهم', 'ml.statsNone': 'لسه مفيش إحصائيات. اسمع شوية وارجع هنا.', 'ml.statsNote': 'الإحصائيات محفوظة على الجهاز ده بس.', 'ml.statsNoteAll': 'الإحصائيات من كل أجهزتك على حسابك.',
  'ml.swipeHint': 'اسحب لتحت عشان تصغّرها', 'ml.open': 'افتح المشغل', 'ml.stop': 'إيقاف',
});
Object.assign(I18N.en, {
  'ml.like': 'Like', 'ml.unlike': 'Remove from liked songs', 'ml.liked': 'Added to liked songs', 'ml.unliked': 'Removed from liked songs',
  'ml.dislike': "Don't like", 'ml.disliked': "Got it, it won't play in your queues again", 'ml.undislike': "Remove “don't like”",
  'ml.addTo': 'Add to playlist', 'ml.newPl': 'New playlist', 'ml.plName': 'Playlist name', 'ml.save': 'Save', 'ml.cancel': 'Cancel',
  'ml.added': 'Added to “{p}”', 'ml.addedN': '{n} songs added to “{p}”', 'ml.already': 'Already in “{p}”',
  'ml.playNext': 'Play next', 'ml.addQueue': 'Add to queue', 'ml.queuedNext': 'Plays next', 'ml.queued': 'Added to the queue',
  'ml.goArtist': 'Go to artist', 'ml.goAlbum': 'Go to album', 'ml.radio': 'Start radio', 'ml.share': 'Copy link', 'ml.copied': 'Link copied',
  'ml.removeQueue': 'Remove from queue', 'ml.removePl': 'Remove from playlist', 'ml.removed': 'Removed', 'ml.undo': 'Undo',
  'ml.rename': 'Rename', 'ml.delete': 'Delete playlist', 'ml.deleted': 'Deleted “{p}”', 'ml.empty': 'This playlist is empty. Add songs from anywhere with the ⋯ button.',
  'ml.notifyOff': 'Notifications are off for Sahra, so the song can\'t show in the notification shade', 'ml.notifyOn': 'Turn on',
  'ml.recentSearch': 'Recent searches', 'ml.clear': 'Clear', 'ml.remove': 'Remove',
  'ml.k.all': 'All', 'ml.k.songs': 'Songs', 'ml.k.videos': 'Videos', 'ml.k.albums': 'Albums', 'ml.k.artists': 'Artists', 'ml.k.playlists': 'Playlists', 'ml.k.podcasts': 'Podcasts',
  'ml.moods': 'Moods & genres', 'ml.madeForYou': 'Made for you', 'ml.myMix': 'Your mix', 'ml.mixLoading': 'Making your mix…',
  'ml.voice': 'Voice search', 'ml.voicePrompt': 'Say a song or an artist', 'ml.voiceNone': 'Voice search isn\'t available on this phone', 'ml.voicePlaying': 'Playing: {q}',
  'ml.quality': 'Quality', 'ml.qualityNext': 'The new quality starts with the next song', 'ml.q.high': 'High', 'ml.q.normal': 'Normal', 'ml.q.low': 'Data saver',
  'ml.credits': 'Song credits', 'ml.noCredits': 'YouTube Music has no credits for this song.', 'ml.translate': 'Translate lyrics', 'ml.fullLyrics': 'Full-screen lyrics', 'ml.translating': 'Translating the lyrics…', 'ml.translateError': 'Couldn\'t translate the lyrics right now.',
  'ml.copyLog': 'Copy problem log', 'ml.logCopied': 'Log copied. Paste it in a message', 'ml.logEmpty': 'The log is empty', 'ml.sound': 'Sound', 'ml.audioOnly': 'Sound only', 'ml.showVideo': 'Show the video', 'ml.eq': 'Equalizer', 'ml.xfade': 'Between songs', 'ml.gapless': 'Gapless', 'ml.xfadeN': '{n}s crossfade',
  'ml.cmSong': 'Song', 'ml.cmVideo': 'Video',
  'ml.queueTab': 'Queue', 'ml.lyricsTab': 'Lyrics', 'ml.queueEmpty': 'Your queue is empty', 'ml.queueHint': 'In search, tap the queue button beside any song and it plays after this one.',
  'ml.minimise': 'Minimise', 'ml.sleep': 'Sleep timer', 'ml.sleepOff': 'Turn off timer', 'ml.sleepMin': '{n} minutes', 'ml.sleepEnd': 'End of song', 'ml.sleepSet': 'Music stops in {n} minutes', 'ml.sleepSetEnd': 'Music stops at the end of this song', 'ml.sleepDone': 'Music stopped (sleep timer)', 'ml.sleepLeft': '{n} min left',
  'ml.shuffleOn': 'Shuffle on', 'ml.shuffleOff': 'Shuffle off', 'ml.repeatAll': 'Repeat all', 'ml.repeatOne': 'Repeat this song', 'ml.repeatOff': 'Repeat off',
  'ml.volume': 'Volume', 'ml.mute': 'Mute', 'ml.more': 'More',
  'ml.saveQueue': 'Save queue as playlist', 'ml.clearQueue': 'Clear queue', 'ml.queueCleared': 'Queue cleared', 'ml.offlineNext': 'No internet: the next song is not downloaded', 'ml.nowPlaying': 'Now playing', 'ml.upNext': 'Up next', 'ml.panelOpen': 'Show lyrics and queue', 'ml.panelClose': 'Hide lyrics and queue',
  'ml.saveAlbum': 'Save album', 'ml.savedAlbum': 'Saved', 'ml.follow': 'Follow', 'ml.following': 'Following',
  'ml.albums': 'Albums', 'ml.stats': 'Your stats', 'ml.noAlbums': 'No saved albums yet. Open any album and press “Save album”.', 'ml.noArtists': 'You don’t follow any artists yet. Open an artist and press “Follow”.',
  'ml.noLiked': 'No liked songs yet. Press ♡ in the player or from the ⋯ menu.', 'ml.noPls': 'No playlists yet.', 'ml.filter': 'Find in here', 'ml.sortRecent': 'Recent', 'ml.sortAZ': 'A to Z', 'ml.sortArtist': 'Artist', 'ml.sortZA': 'Z to A', 'ml.sortCustom': 'My order', 'ml.sortLatest': 'Latest added', 'ml.sortOldest': 'Oldest', 'ml.sortCount': 'Most songs',
  'ml.minutes': '{n} min', 'ml.statsMonth': 'This month', 'ml.statsYear': 'This year', 'ml.statsAll': 'All', 'ml.statsTime': 'Listening time', 'ml.statsPlays': 'Plays', 'ml.topSongs': 'Your top songs', 'ml.topArtists': 'Your top artists', 'ml.statsNone': 'No stats yet. Listen for a while and come back.', 'ml.statsNote': 'Stats are kept on this device only.', 'ml.statsNoteAll': 'Stats from all your devices on your account.',
  'ml.swipeHint': 'Swipe down to minimise', 'ml.open': 'Open the player', 'ml.stop': 'Stop',
});

/* ---------- Action sheet: a bottom sheet on phones, a small card on computers ---------- */
const Sheet = {
  cur: null,
  /** items: [{ icon, label, onclick, danger, on }] or null for a divider. body: extra node. */
  open({ title, sub, art, items = [], body, onClose }) {
    this.close();
    const close = () => this.close();
    const head = title ? el('div', { class: 'msheet-head' },
      art !== undefined ? el('div', { class: 'msheet-art', style: art ? `background-image:url("${String(art).replace(/"/g, '%22')}")` : '' }) : null,
      el('div', { class: 'msheet-titles' }, el('b', {}, title), sub ? el('small', {}, sub) : null)) : null;
    const list = el('div', { class: 'msheet-items' }, items.map((it) => (it
      ? el('button', { class: 'msheet-item' + (it.danger ? ' danger' : '') + (it.on ? ' on' : ''), type: 'button', onclick: () => { close(); it.onclick(); } },
          it.icon ? icon(it.icon) : null, el('span', {}, it.label), it.on ? icon('i-check', 'ic msheet-check') : null)
      : el('hr', { class: 'msheet-hr' }))));
    const panel = el('div', { class: 'msheet glass', role: 'dialog', 'aria-modal': 'true' }, el('span', { class: 'msheet-grip', 'aria-hidden': 'true' }), head, body || null, items.length ? list : null);
    const back = el('div', { class: 'msheet-back', onclick: (e) => { if (e.target === back) close(); } }, panel);
    const onKey = (e) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); e.preventDefault(); close(); } };
    document.addEventListener('keydown', onKey, true);
    // Drag the sheet down to close it, as on phones.
    let y0 = null;
    panel.addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch' && !e.target.closest('input, .msheet-items')) y0 = e.clientY; });
    panel.addEventListener('pointermove', (e) => { if (y0 != null) panel.style.transform = `translateY(${Math.max(0, e.clientY - y0)}px)`; });
    panel.addEventListener('pointerup', (e) => { if (y0 == null) return; const dy = e.clientY - y0; y0 = null; if (dy > 80) close(); else panel.style.transform = ''; });
    document.body.append(back);
    requestAnimationFrame(() => back.classList.add('in'));
    this.cur = { back, onKey, onClose };
    panel.querySelector('input, button')?.focus({ preventScroll: true });
    return { close };
  },
  close() {
    const c = this.cur;
    if (!c) return;
    this.cur = null;
    document.removeEventListener('keydown', c.onKey, true);
    c.back.classList.remove('in');
    c.back.classList.add('out');
    if (c.onClose) setTimeout(c.onClose, 0); // after a chosen item's own onclick
    setTimeout(() => c.back.remove(), 220);
  },
  /** A name box. Resolves the text, or null when cancelled. */
  prompt(title, value = '') {
    return new Promise((resolve) => {
      let done = false;
      const finish = (v) => { if (done) return; done = true; this.close(); resolve(v); };
      const input = el('input', { class: 'input', value, maxlength: 80, placeholder: t('ml.plName'), 'aria-label': t('ml.plName') });
      const form = el('form', { class: 'msheet-form', onsubmit: (e) => { e.preventDefault(); const v = input.value.trim(); if (v) finish(v); } },
        input,
        el('div', { class: 'msheet-btns' },
          el('button', { class: 'btn btn-ghost', type: 'button', onclick: () => finish(null) }, t('ml.cancel')),
          el('button', { class: 'btn btn-primary', type: 'submit' }, t('ml.save'))));
      this.open({ title, body: form });
      const c = this.cur;
      const orig = c.back.remove.bind(c.back);
      c.back.remove = () => { orig(); finish(null); };
      setTimeout(() => { input.focus(); input.select(); }, 60);
    });
  },
};

/* ---------- Drag to reorder (mouse and touch): rows with a .drag-handle ----------
 * Like YouTube Music and Spotify: the row lifts and follows the finger, the other rows slide out of its way,
 * and near the top or bottom edge the list scrolls by itself, faster the closer the finger is to the edge (and
 * the longer it stays there), so a song can go straight to the very top or bottom of a long list in one drag.
 * It used to move one place per finger movement and scroll a little only while the finger moved. */
function makeSortable(list, onMove) {
  /** The box that really scrolls around the list (the song panel, the music page, or the page itself). */
  const scrollerOf = (node) => {
    for (let n = node.parentElement; n && n !== document.body; n = n.parentElement) {
      const oy = getComputedStyle(n).overflowY;
      if (/(auto|scroll|overlay)/.test(oy) && n.scrollHeight > n.clientHeight + 1) return n;
    }
    return document.scrollingElement || document.documentElement;
  };
  list.addEventListener('pointerdown', (e) => {
    const handle = e.target.closest('.drag-handle');
    if (!handle || !list.contains(handle) || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const item = handle.closest('li');
    const rows = [...list.children];
    const from = rows.indexOf(item);
    if (from < 0 || rows.length < 2) return;
    e.preventDefault();
    const scroller = scrollerOf(list);
    const page = scroller === document.scrollingElement || scroller === document.documentElement;
    // Every row's place inside the list, measured once (independent of scrolling).
    const top0 = list.getBoundingClientRect().top;
    const boxes = rows.map((r) => { const b = r.getBoundingClientRect(); return { top: b.top - top0, h: b.height }; });
    const st = getComputedStyle(item);
    const step = boxes[from].h + (parseFloat(st.marginTop) || 0) + (parseFloat(st.marginBottom) || 0);
    const grabY = e.clientY - top0; // where the finger took the row, in the list
    // A row with no handle (the song playing now, in Up next) stays where it is: rows move only up to it.
    let lo = 0, hi = rows.length - 1;
    rows.forEach((r, k) => { if (!r.querySelector('.drag-handle')) { if (k < from) lo = Math.max(lo, k + 1); else if (k > from) hi = Math.min(hi, k - 1); } });
    let lastY = e.clientY, to = from, raf = 0, edgeSince = 0, lastT = 0, done = false;
    item.classList.add('dragging');
    list.classList.add('sorting');
    try { handle.setPointerCapture(e.pointerId); } catch {}
    try { navigator.vibrate?.(8); } catch {}

    /** Draws the row under the finger and the others out of its way; works out where it would land. */
    const place = () => {
      const y = lastY - list.getBoundingClientRect().top; // the finger, in the list (scrolling included)
      const dy = Math.max(boxes[lo].top - boxes[from].top, Math.min(boxes[hi].top + boxes[hi].h - boxes[from].top - boxes[from].h, y - grabY));
      const mid = boxes[from].top + boxes[from].h / 2 + dy;
      to = from;
      rows.forEach((r, k) => {
        if (k === from) return;
        if (k < lo || k > hi) { r.style.transform = ''; return; }
        const m = boxes[k].top + boxes[k].h / 2;
        let shift = 0;
        // At or past a row's middle counts, so the row pushed all the way to the end lands there.
        if (k < from && mid <= m) { shift = step; to--; }
        else if (k > from && mid >= m) { shift = -step; to++; }
        r.style.transform = shift ? `translateY(${shift}px)` : '';
      });
      item.style.transform = `translateY(${dy}px)`;
    };
    /** Near an edge the list scrolls by itself, every frame, until the finger leaves the edge or lets go. */
    const tick = (now) => {
      if (done) return;
      const r = page ? { top: 0, bottom: innerHeight } : scroller.getBoundingClientRect();
      const zone = Math.max(40, Math.min(110, (r.bottom - r.top) * 0.2));
      const over = lastY < r.top + zone ? -(r.top + zone - lastY) : lastY > r.bottom - zone ? lastY - (r.bottom - zone) : 0;
      // Measured in time, not frames, so a slow phone scrolls as far as a fast one.
      const dt = lastT ? Math.min(250, now - lastT) : 16;
      lastT = now;
      if (over) {
        if (!edgeSince) edgeSince = now;
        const depth = Math.min(1, Math.abs(over) / zone);
        const hurry = Math.min(3, 1 + (now - edgeSince) / 700); // held at the edge: faster and faster
        const before = scroller.scrollTop;
        scroller.scrollTop += Math.sign(over) * Math.max(1, (0.15 + depth * depth) * 1.4 * hurry * dt); // up to about 4000 px a second
        if (scroller.scrollTop !== before) place();
      } else edgeSince = 0;
      raf = requestAnimationFrame(tick);
    };
    const move = (ev) => { lastY = ev.clientY; place(); };
    const finish = () => {
      if (done) return;
      done = true;
      cancelAnimationFrame(raf);
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', finish);
      handle.removeEventListener('pointercancel', finish);
      handle.removeEventListener('lostpointercapture', finish);
      list.classList.remove('sorting');
      for (const r of rows) r.style.transform = '';
      item.classList.remove('dragging');
      if (to !== from) {
        list.insertBefore(item, to > from ? rows[to].nextSibling : rows[to]);
        onMove(from, to);
      }
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', finish);
    handle.addEventListener('pointercancel', finish);
    handle.addEventListener('lostpointercapture', finish);
    raf = requestAnimationFrame(tick);
  });
}

/* ---------- Liking, playlists, the song menu ---------- */
const MusicUI = {
  /** The id of the song playing now (the one the mini player shows), or null. */
  playingId() { return Player.kind === 'music' ? (Player.adapter?.src || Player.source)?.videoId || null : null; },
  /** Gold mark on the playing song in every list on screen; moves when the song changes. */
  markPlaying() {
    const id = this.playingId();
    for (const r of document.querySelectorAll('.song-row[data-vid]')) {
      if (r.closest('.np-queue')) continue; // the queue marks its own current row by position
      r.classList.toggle('active', !!id && r.dataset.vid === id);
    }
  },
  lib: MusicLib.createStore(undefined, () => { MusicUI.sync().schedule(); CarLib.schedule(); }),
  stats: MusicLib.createStats(),
  /** Recent music searches, the same on every device of the account (user-docs.js). */
  recent: {
    list: () => UserDocs.list('music_searches'),
    load() { return this.list().items().map((x) => x.q); },
    add(q) { this.list().add({ q }); },
    remove(q) { this.list().remove({ q }); },
    clear() { this.list().empty(); },
  },

  sync() {
    return (this._sync ||= MusicLib.createSync({
      store: this.lib,
      userId: () => (typeof Account !== 'undefined' && Account.user?.id) || null,
      remote: Account.docRemote('music_library'),
    }));
  },
  /** Bring the library from the account (on sign-in, and when the music screen opens). */
  pull(force) {
    const id = typeof Account !== 'undefined' && Account.user?.id;
    if (!id) return;
    const now = Date.now();
    if (!force && this._pulled?.id === id && now - this._pulled.at < 30000) return;
    this._pulled = { id, at: now };
    this.sync().pull().then((changed) => { if (changed) this.changed(); });
  },
  /** The library kept on the YouTube account too (music-yt.js), when the YouTube sign-in may make changes. */
  yt() {
    return (this._yt ||= MusicYT.create({
      store: this.lib,
      api: YouTube.libraryApi(),
      onChanged: () => this.changed(),
      onStop: (kind) => this.ytStopped(kind),
    }));
  },
  /** Likes and playlists are on the YouTube account now (the same account this library was tied to). */
  ytActive() { const a = this.lib.load().yt; return !!a && YouTube.canEdit && a === YouTube.status.profile?.channelId; },
  ytSync(force = false) { if (YouTube.canEdit) this.yt().sync({ force }).catch(() => {}); },
  ytStopped(kind) {
    const day = new Date().toDateString();
    if (kind === 'quota' && this._ytQuotaToast !== day) { this._ytQuotaToast = day; toast(t('myt.quota'), 6000); }
    if (kind === 'scope') { YouTube.status.canEdit = false; this.changed(); }
  },

  bindAccount() {
    if (this._bound || typeof Account === 'undefined') return;
    this._bound = true;
    Account.on(() => { if (Account.user?.id && this._pulled?.id !== Account.user.id) this.pull(true); });
    const before = Account.beforeSignOut, after = Account.onSignedOut;
    Account.beforeSignOut = async () => { await Promise.all([before?.(), this.sync().flush()]); };
    Account.onSignedOut = (id) => { after?.(id); this._pulled = null; this.sync().signedOut(id); this.changed(); };
    // Likes and playlists made on another device show here within a minute, without opening anything.
    SyncCore.every('musicLib', () => {
      if (!Account.user?.id) return;
      this.sync().poll().then((changed) => { if (changed) this.changed(); });
      this.ytSync();
    });
  },

  /** Something in the library changed: draw what shows it again. */
  changed() {
    if (typeof CarLib !== 'undefined') CarLib.schedule?.();
    Player.adapter?.syncModes?.();
    MusicMini.sync(true);
    if (typeof Music !== 'undefined' && Music.view === 'library' && $('#app')?.dataset.screen === 'music' && !Music.libraryAgain?.()) Music.renderView('library');
    if (typeof Music !== 'undefined' && Music.view === 'detail' && Music.detailRefresh) Music.detailRefresh();
  },

  isLiked(song) { return !!song?.videoId && this.lib.isLiked(song.videoId); },
  isDisliked(song) { return !!song?.videoId && this.lib.isDisliked(song.videoId); },
  toggleLike(song) {
    if (!song?.videoId) return;
    const on = this.lib.setLiked(song, !this.isLiked(song));
    this.yt().liked(song, on);
    toast(t(on ? 'ml.liked' : 'ml.unliked'), 1800);
    this.changed();
    return on;
  },
  toggleDislike(song) {
    if (!song?.videoId) return;
    const on = this.lib.setDisliked(song, !this.isDisliked(song));
    this.yt().disliked(song, on);
    if (on) toast(t('ml.disliked'), 2400);
    this.changed();
    // A song you don't like that is playing now is skipped.
    if (on && Player.kind === 'music' && Player.source?.videoId === song.videoId) Music.next();
    return on;
  },

  async newPlaylist(songs = []) {
    const name = await Sheet.prompt(t('ml.newPl'));
    if (!name) return null;
    const p = this.lib.createPlaylist(name, songs);
    if (p) this.yt().pushPlaylist(p.id);
    if (p) { toast(songs.length ? (songs.length > 1 ? t('ml.addedN', { n: p.songs.length, p: p.name }) : t('ml.added', { p: p.name })) : p.name, 2200); this.changed(); }
    return p;
  },
  addToPlaylist(songs, title) {
    songs = (Array.isArray(songs) ? songs : [songs]).filter((s) => s?.videoId);
    if (!songs.length) return;
    const lists = this.lib.load().playlists;
    const one = songs.length === 1 ? songs[0] : null;
    Sheet.open({
      title: t('ml.addTo'), sub: title || (one ? [one.title, one.artist].filter(Boolean).join(' · ') : t('music.songsN', { n: songs.length })), art: one?.art,
      items: [
        { icon: 'i-plus', label: t('ml.newPl'), onclick: () => this.newPlaylist(songs) },
        ...lists.map((p) => ({ icon: 'i-list', label: `${p.name}  ·  ${p.songs.length}`, on: !!one && p.songs.some((s) => s.videoId === one.videoId), onclick: () => {
          const n = this.lib.addToPlaylist(p.id, songs.map((x) => ({ ...x, item: '' })));
          if (n) this.yt().pushPlaylist(p.id);
          toast(n ? (songs.length > 1 ? t('ml.addedN', { n, p: p.name }) : t('ml.added', { p: p.name })) : t('ml.already', { p: p.name }), 2200);
          this.changed();
        } })),
      ],
    });
  },

  /** Who sang, wrote and produced the song, as YouTube Music lists it. */
  async credits(song) {
    let list = [];
    try { list = await YTM.credits(song.videoId); } catch {}
    const body = list.length
      ? el('dl', { class: 'ml-credits' }, list.flatMap((c) => [el('dt', {}, c.role), el('dd', { dir: 'auto' }, c.names)]))
      : el('p', { class: 'muted', style: 'padding:8px 4px' }, t('ml.noCredits'));
    Sheet.open({ title: t('ml.credits'), sub: [song.title, song.artist].filter(Boolean).join(' · '), art: song.art || '', body });
  },

  /** The ⋯ menu of a song. ctx: { queueIndex } in the queue, { playlistId, index } in a Sahra playlist. */
  songMenu(song, ctx = {}) {
    if (!song?.videoId) return;
    const liked = this.isLiked(song), disliked = this.isDisliked(song);
    const playing = Player.kind === 'music';
    const items = [];
    if (playing && ctx.queueIndex == null) {
      items.push({ icon: 'i-queue-next', label: t('ml.playNext'), onclick: () => Music.playNext([song]) });
      items.push({ icon: 'i-list', label: t('ml.addQueue'), onclick: () => Music.addToQueue([song]) });
    }
    items.push({ icon: liked ? 'i-heart-fill' : 'i-heart', label: t(liked ? 'ml.unlike' : 'ml.like'), onclick: () => this.toggleLike(song) });
    items.push({ icon: 'i-playlist-add', label: t('ml.addTo'), onclick: () => this.addToPlaylist([song]) });
    const dl = typeof Offline !== 'undefined' ? Offline.menuItem(song) : null; // Download / Remove download
    if (dl) items.push(dl);
    items.push({ icon: 'i-radio', label: t('ml.radio'), onclick: () => Music.play([song], 0) });
    if (song.artist || song.artistId) items.push({ icon: 'i-person', label: t('ml.goArtist'), onclick: () => this.goArtist(song) });
    if (song.albumId) items.push({ icon: 'i-disc', label: t('ml.goAlbum'), onclick: () => this.goTo({ browseId: song.albumId, title: song.album, art: song.art }) });
    items.push({ icon: 'i-person', label: t('ml.credits'), onclick: () => this.credits(song) });
    items.push({ icon: 'i-share', label: t('ml.share'), onclick: () => this.share(song) });
    items.push(null);
    if (ctx.queueIndex != null && ctx.queueIndex !== Music.index) items.push({ icon: 'i-x', label: t('ml.removeQueue'), onclick: () => Music.removeAt(ctx.queueIndex) });
    if (ctx.playlistId) items.push({ icon: 'i-trash', label: t('ml.removePl'), danger: true, onclick: () => this.removeFromPlaylist(ctx.playlistId, ctx.index) });
    items.push({ icon: disliked ? 'i-dislike-fill' : 'i-dislike', label: t(disliked ? 'ml.undislike' : 'ml.dislike'), onclick: () => this.toggleDislike(song) });
    Sheet.open({ title: song.title, sub: [song.artist, song.album].filter(Boolean).join(' · '), art: song.art || '', items });
  },

  removeFromPlaylist(id, index) {
    const removed = this.lib.removeFromPlaylist(id, index);
    if (!removed) return;
    this.yt().removedSong(removed);
    this.changed();
    toast(t('ml.removed'), 4000, { label: t('ml.undo'), onclick: () => {
      const p = this.lib.playlist(id);
      if (!p) return;
      this.lib.addToPlaylist(id, [{ ...removed, item: '' }]);
      this.lib.moveInPlaylist(id, 0, index); // it was added at the top: back to its own place
      this.yt().pushPlaylist(id);
      this.changed();
    } });
  },

  async share(song) {
    const url = 'https://music.youtube.com/watch?v=' + encodeURIComponent(song.videoId);
    try { await navigator.clipboard.writeText(url); toast(t('ml.copied'), 1800); }
    catch {
      const ta = el('textarea', { style: 'position:fixed;opacity:0' }); ta.value = url; document.body.append(ta); ta.select();
      try { document.execCommand('copy'); toast(t('ml.copied'), 1800); } catch { toast(url, 5000); }
      ta.remove();
    }
  },

  /** Open an album or artist page on the music screen. */
  goTo(item) {
    if (App.screen !== 'music') App.go('music');
    Music.openDetail(item);
  },
  async goArtist(song) {
    if (song.artistId) return this.goTo({ browseId: song.artistId, title: song.artist, round: true });
    // No artist link on this song: look the name up and open the artist it finds.
    if (App.screen !== 'music') App.go('music');
    const name = (song.artist || '').split(/,|&| و | x | feat\.? /i)[0].trim();
    try {
      const r = await YTM.search(name);
      const a = r.cards.find((c) => /ARTIST/.test(c.pageType || '') || c.round || /^UC/.test(c.browseId || ''));
      if (a) return Music.openDetail(a);
    } catch {}
    $('#musicSearch').value = name;
    Music.search(name);
  },

  /* ---------- Sleep timer ---------- */
  sleepMenu() {
    const s = Music.sleep;
    const mins = [5, 10, 15, 30, 45, 60, 90];
    const left = s?.at ? Math.max(1, Math.round((s.at - Date.now()) / 60000)) : null;
    Sheet.open({
      title: t('ml.sleep'), sub: s ? (s.end ? t('ml.sleepEnd') : t('ml.sleepLeft', { n: left })) : '',
      items: [
        ...mins.map((n) => ({ icon: 'i-moon', label: t('ml.sleepMin', { n }), onclick: () => Music.setSleep(n) })),
        { icon: 'i-moon', label: t('ml.sleepEnd'), on: !!s?.end, onclick: () => Music.setSleep('end') },
        ...(s ? [null, { icon: 'i-x', label: t('ml.sleepOff'), onclick: () => Music.setSleep(null) }] : []),
      ],
    });
  },

  /* ---------- Stats ---------- */
  /** The same totals as stats.summary(months), from the account's record of every device (null: not signed
   * in, recording off, or the account can't be read). */
  async accountStats(months) {
    if (typeof Activity === 'undefined' || !Activity.signedIn || !Activity.on) return null;
    const now = new Date().getFullYear();
    const years = months ? [...new Set(months.map((m) => Number(m.slice(0, 4))))] : [now - 1, now];
    const rows = [];
    for (const y of years) {
      const got = await Activity.yearRows(y).catch(() => null);
      if (!got || got.from !== 'account') return null;
      rows.push(...got.rows);
    }
    const want = months ? new Set(months) : null;
    const songs = new Map(), artists = new Map();
    let sec = 0, plays = 0;
    for (const r of rows) {
      if (r.c !== 'music' || (want && !want.has(r.d.slice(0, 7)))) continue;
      sec += r.s || 0; plays += r.p || 0;
      const o = songs.get(r.i) || { videoId: r.i, title: r.t, artist: r.m?.a || '', art: r.m?.art || '', n: 0, sec: 0 };
      o.n += r.p || 0; o.sec += r.s || 0;
      songs.set(r.i, o);
      if (r.m?.a) { const a = artists.get(r.m.a) || { name: r.m.a, n: 0, sec: 0 }; a.n += r.p || 0; a.sec += r.s || 0; artists.set(r.m.a, a); }
    }
    const rank = (a, b) => (b.sec - a.sec) || (b.n - a.n);
    return { sec, plays, songs: [...songs.values()].sort(rank), artists: [...artists.values()].sort(rank) };
  },
  renderStats(box) {
    const now = new Date();
    const y = now.getFullYear();
    const ranges = {
      month: [MusicLib.monthOf(now.getTime())],
      year: Array.from({ length: now.getMonth() + 1 }, (_, i) => `${y}-${String(i + 1).padStart(2, '0')}`),
      all: undefined,
    };
    let range = localStorage.getItem('sahra.musicStatsRange') || 'month';
    const chips = el('div', { class: 'cw-filters music-chips', role: 'group' });
    const view = el('div', {});
    const show = (k) => {
      range = k;
      localStorage.setItem('sahra.musicStatsRange', k);
      chips.querySelectorAll('.chip').forEach((c) => c.classList.toggle('active', c.dataset.k === k));
      const local = this.stats.summary(ranges[k]);
      // Signed in, the totals are the account's: every device's listening (activity.js keeps it per day).
      // This device's own come first only when the account takes long, so the numbers do not jump.
      const mine = typeof Activity !== 'undefined' && Activity.signedIn && Activity.on;
      const late = mine ? setTimeout(() => { if (range === k) draw(local); }, 1200) : draw(local);
      if (mine) view.replaceChildren();
      this.accountStats(ranges[k]).catch(() => null).then((acc) => {
        clearTimeout(late);
        if (range === k && view.isConnected && (acc || mine)) draw(acc || local, !!acc);
      });
    };
    const draw = (sum, all) => {
      view.replaceChildren();
      if (!sum.plays && !sum.sec) { view.append(el('p', { class: 'music-note' }, t('ml.statsNone'))); return; }
      view.append(el('div', { class: 'ml-stat-cards' },
        el('div', { class: 'ml-stat glass' }, el('small', {}, t('ml.statsTime')), el('b', { class: 'num' }, t('ml.minutes', { n: Math.round(sum.sec / 60).toLocaleString() }))),
        el('div', { class: 'ml-stat glass' }, el('small', {}, t('ml.statsPlays')), el('b', { class: 'num' }, sum.plays.toLocaleString()))));
      const top = sum.songs.slice(0, 10).map((s) => ({ ...s, duration: t('ml.minutes', { n: Math.max(1, Math.round(s.sec / 60)) }) }));
      if (top.length) view.append(el('div', { class: 'music-lib-head' }, el('h2', {}, t('ml.topSongs'))),
        el('ol', { class: 'song-list' }, top.map((s, i) => Music.songRow(s, i, () => Music.play(top, i, { keep: true }), false, i + 1))));
      const arts = sum.artists.slice(0, 8);
      const max = arts[0]?.sec || 1;
      if (arts.length) view.append(el('div', { class: 'music-lib-head' }, el('h2', {}, t('ml.topArtists'))),
        el('ol', { class: 'ml-bars' }, arts.map((a, i) => el('li', {},
          el('button', { type: 'button', class: 'ml-bar', onclick: () => this.goArtist({ artist: a.name }) },
            el('span', { class: 'num' }, String(i + 1)), el('span', { class: 'ml-bar-name' }, a.name),
            el('span', { class: 'ml-bar-fill', style: `--w:${Math.max(4, Math.round((a.sec / max) * 100))}%` }),
            el('small', { class: 'num' }, t('ml.minutes', { n: Math.max(1, Math.round(a.sec / 60)) })))))));
      view.append(el('p', { class: 'music-note' }, t(all ? 'ml.statsNoteAll' : 'ml.statsNote')));
    };
    for (const k of Object.keys(ranges)) chips.append(el('button', { class: 'chip', type: 'button', 'data-k': k, onclick: () => show(k) }, t('ml.stats' + k[0].toUpperCase() + k.slice(1))));
    box.append(chips, view);
    show(range);
  },
};

/* ---------- Mini player: stays at the bottom of every screen while music plays ---------- */
const MusicMini = {
  root: null,
  ensure() {
    if (this.root) return this.root;
    this.art = el('div', { class: 'mm-art' });
    this.title = el('b', { class: 'mm-title' });
    this.artist = el('small', { class: 'mm-artist' });
    this.like = el('button', { class: 'mm-btn mm-like', type: 'button', 'aria-label': t('ml.like'), onclick: (e) => { e.stopPropagation(); const s = this.song(); if (s) MusicUI.toggleLike(s); } }, icon('i-heart'));
    this.prev = el('button', { class: 'mm-btn mm-prev', type: 'button', 'aria-label': t('mp.prev'), onclick: (e) => { e.stopPropagation(); Music.prev(); } }, icon('i-prev'));
    this.play = el('button', { class: 'mm-btn mm-play', type: 'button', 'aria-label': t('mp.playPause'), onclick: (e) => { e.stopPropagation(); Player.adapter?.toggle?.(); } }, icon('i-play'));
    this.next = el('button', { class: 'mm-btn', type: 'button', 'aria-label': t('mp.next'), onclick: (e) => { e.stopPropagation(); Music.next(); } }, icon('i-next'));
    this.close = el('button', { class: 'mm-btn mm-close', type: 'button', 'aria-label': t('ml.stop'), title: t('ml.stop'), onclick: (e) => { e.stopPropagation(); App.stop(); } }, icon('i-x'));
    this.bar = el('span', { class: 'mm-bar' });
    this.root = el('div', { class: 'mini-player glass hidden', role: 'button', tabindex: '0', 'aria-label': t('ml.open'), onclick: () => { if (!this.dragged) SongSheet.open(); }, onkeydown: (e) => { if (e.key === 'Enter' && e.target === this.root) SongSheet.open(); } },
      this.art, el('div', { class: 'mm-text' }, this.title, this.artist), this.like, this.prev, this.play, this.next, this.close, this.bar);
    // Pull it up with a finger and the song screen comes up with it (let go early and it drops back).
    let y0 = null, x0 = 0, drag = null, last = null, prev = null;
    this.root.addEventListener('touchstart', (e) => {
      if (e.touches.length !== 1 || e.target.closest('.mm-btn')) { y0 = null; return; }
      y0 = e.touches[0].clientY; x0 = e.touches[0].clientX; drag = null; this.dragged = false;
      last = prev = { y: y0, t: Date.now() };
    }, { passive: true });
    this.root.addEventListener('touchmove', (e) => {
      if (y0 == null) return;
      const y = e.touches[0].clientY, dx = Math.abs(e.touches[0].clientX - x0);
      prev = last; last = { y, t: Date.now() };
      if (!drag) {
        if (y0 - y > 8 && y0 - y > dx) { drag = SongSheet.dragFromMini(y0); this.dragged = true; }
        else if (dx > 14 || y - y0 > 14) { y0 = null; return; }
      }
      if (drag) { e.preventDefault(); drag.move(y); }
    }, { passive: false });
    const end = () => {
      if (y0 == null) return;
      y0 = null;
      if (drag) { const v = last && prev && last.t > prev.t ? (last.y - prev.y) / (last.t - prev.t) : 0; drag.end(last.y, v); drag = null; }
      setTimeout(() => { this.dragged = false; }, 350);
    };
    this.root.addEventListener('touchend', end);
    this.root.addEventListener('touchcancel', end);
    $('#app').append(this.root);
    new MutationObserver(() => this.sync(true)).observe($('#app'), { attributes: true, attributeFilter: ['data-screen'] });
    return this.root;
  },
  song() { return Player.kind === 'music' ? Player.adapter?.src || Player.source : null; },
  sync(force) {
    if (typeof Player === 'undefined' || !$('#app')) return;
    const root = this.ensure();
    const a = Player.kind === 'music' ? Player.adapter : null;
    const screen = $('#app').dataset.screen;
    const show = !!a && !['player', 'auth'].includes(screen);
    root.classList.toggle('hidden', !show);
    $('#app').classList.toggle('has-mini', show);
    if (!a) { if (this.key != null) { this.key = null; MusicUI.markPlaying(); } return; }
    const s = a.src || {};
    if (force || this.key !== s.videoId) {
      this.key = s.videoId;
      MusicUI.markPlaying();
      this.art.style.backgroundImage = s.art ? `url("${String(s.art).replace(/"/g, '%22')}")` : '';
      this.title.textContent = s.title || '';
      this.artist.textContent = s.artist || '';
    }
    const liked = MusicUI.isLiked(s);
    if (this._liked !== liked || force) { this._liked = liked; this.like.replaceChildren(icon(liked ? 'i-heart-fill' : 'i-heart')); this.like.classList.toggle('on', liked); }
    const paused = !!a.last?.paused;
    if (this._paused !== paused || force) { this._paused = paused; this.play.replaceChildren(icon(paused ? 'i-play' : 'i-pause')); }
    const d = a.last?.duration;
    this.bar.style.transform = `scaleX(${d ? Math.min(1, (a.last.time || 0) / d) : 0})`;
  },
};
