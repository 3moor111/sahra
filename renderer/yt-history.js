/* Songs and videos played in Sahra go into the person's own YouTube Music and YouTube history (watch
 * history, Recap, recommendations), as YouTube's own player would add them. Only when they are signed in to
 * youtube.com inside Sahra (the website views), and only while the Settings switch is on (it is by default).
 *
 * A play counts once 30 seconds of it were heard or watched, once per play. The music player tells us how much
 * of a song was heard (heard()); videos are watched for here (tick()), Shorts by their own player (short()).
 * A video's place is sent too, so YouTube shows how far it was watched and carries on from there. The asking itself is window.sahra.ytPlayed
 * (main.js on the computer, mobile/android.js on the phone; both use media-core.js ytPlayed). It is not an
 * official YouTube feature, so a failure only writes a line in the problem log and nothing else changes. */
const YtHistory = (() => {
  const KEY = 'sahra.ytHistory.on';
  const AFTER = 30; // seconds heard or watched before a play counts, about as YouTube counts one
  const EVERY = 40; // seconds watched between two places sent to YouTube
  const SHORT_AFTER = 4; // a Short counts once it was watched, not swiped past

  /** The counting, without the app around it (for tests): send(videoId, where) is called once per play. */
  function createCounter(send, after = AFTER) {
    let cur = null; // { id, where, sec, sent }
    return {
      /** sec more seconds of videoId heard or watched; where 'music' or 'video'. need: seconds before it counts. */
      heard(videoId, where, sec, need = after) {
        if (typeof videoId !== 'string' || !videoId || !(sec > 0)) return;
        if (!cur || cur.id !== videoId || cur.where !== where) cur = { id: videoId, where, sec: 0, sent: false };
        cur.sec += Math.min(sec, 15);
        if (!cur.sent && cur.sec >= need) { cur.sent = true; send(videoId, where); }
      },
      /** The same song or video starts again from the beginning (repeat): a new play. */
      again(videoId) { if (cur && cur.id === videoId) cur = null; },
      get current() { return cur ? { ...cur } : null; },
    };
  }

  /** Where a video is, once its play counted: send(videoId, { start, from, at, len }) every `every` seconds
   *  watched, and when it is paused or left. from to at: the part watched since the last one. */
  function createPlaces(send, every = EVERY) {
    let cur = null; // { id, at, len, on, sec: watched since the last one sent, start }
    const flush = () => {
      if (!cur || !cur.on || !(cur.at > 0) || (!cur.start && cur.sec < 3)) return;
      send(cur.id, { start: cur.start, from: Math.max(0, cur.at - cur.sec), at: cur.at, len: cur.len });
      cur.sec = 0;
      cur.start = false;
    };
    return {
      /** The video is at `at` of `len` after sec more seconds watched. */
      moved(id, at, len, sec, paused) {
        if (!cur || cur.id !== id) { flush(); cur = { id, at: 0, len: 0, on: false, sec: 0, start: true }; }
        cur.at = at;
        if (len > 0) cur.len = len;
        cur.sec += Math.max(0, Math.min(sec, 15));
        if (cur.on && (paused || cur.sec >= every)) flush();
      },
      /** The play counted: its first place goes now, and the later ones after it. */
      counted(id) { if (cur && cur.id === id) { cur.on = true; cur.start = true; flush(); } },
      left() { flush(); cur = null; },
    };
  }

  const store = () => { try { return localStorage; } catch { return null; } };
  const isOn = () => { const s = store(); return !s || s.getItem(KEY) !== '0'; };
  const setOn = (on) => { const s = store(); if (s) s.setItem(KEY, on ? '1' : '0'); };

  // One after the other: a place belongs to the play sent before it.
  let line = Promise.resolve();
  const tell = (id, where, place) => {
    if (!isOn() || typeof window === 'undefined' || !window.sahra || !window.sahra.ytPlayed) return;
    line = line.then(() => window.sahra.ytPlayed(id, where, place)).catch(() => {});
  };
  const places = createPlaces((id, place) => tell(id, 'video', place));
  const counter = createCounter((id, where) => (where === 'video' ? places.counted(id) : tell(id, where)));
  const shorts = createCounter((id) => tell(id, 'video', { start: true, from: 0, at: shortAt.time, len: shortAt.len }), SHORT_AFTER);
  let shortAt = {};
  /** A Short playing: its player says twice a second where it is. */
  function short(id, st) {
    if (!id || st.paused || !(st.time > 0)) return;
    if (shortAt.id !== id) shortAt = { id, at: Date.now() };
    shortAt.time = st.time;
    shortAt.len = Number.isFinite(st.duration) ? st.duration : 0;
    const now = Date.now();
    shorts.heard(id, 'video', (now - shortAt.at) / 1000);
    shortAt.at = now;
  }

  let last = null; // the video's last seen place, for tick()
  /** Every few seconds: a YouTube video playing in Sahra's player (not a song, not a preview). */
  function tick() {
    const now = Date.now();
    const P = typeof Player !== 'undefined' ? Player : null;
    const src = P && P.source, ad = P && P.adapter;
    if (!src || !ad || !src.yt || P.kind === 'music' || P.kind === 'preview') { if (last) places.left(); last = null; return; }
    let st;
    try { st = ad.state ? ad.state() : null; } catch { st = null; }
    if (!st || !Number.isFinite(st.time)) { last = null; return; }
    const len = !st.live && Number.isFinite(st.duration) ? st.duration : 0;
    const same = last && last.id === src.yt, moving = same && !st.paused && st.time !== last.time;
    const sec = moving ? (now - last.at) / 1000 : 0;
    if (same && st.time < 3 && last.time > AFTER) counter.again(src.yt); // started over
    places.moved(src.yt, st.time, len, sec, !!st.paused);
    // A video shorter than a minute counts once half of it was watched.
    if (sec) counter.heard(src.yt, 'video', sec, len ? Math.min(AFTER, len / 2) : AFTER);
    last = { id: src.yt, at: now, time: st.time };
  }

  let started = false;
  function start() {
    if (started) return;
    started = true;
    setInterval(tick, 5000);
    const sw = typeof document !== 'undefined' && document.getElementById('setYtHistory');
    if (sw) {
      sw.checked = isOn();
      sw.addEventListener('change', () => setOn(sw.checked));
    }
  }

  return { createCounter, createPlaces, short, heard: (id, where, sec) => counter.heard(id, where, sec), again: (id) => counter.again(id), isOn, setOn, start, tick, AFTER };
})();
if (typeof module === 'object' && module.exports) module.exports = YtHistory;
