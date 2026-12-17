/* Songs and videos played in Sahra go into the person's own YouTube Music and YouTube history (watch
 * history, Recap, recommendations), as YouTube's own player would add them. Only when they are signed in to
 * youtube.com inside Sahra (the website views), and only while the Settings switch is on (it is by default).
 *
 * A play counts once 30 seconds of it were heard or watched, once per play. The music player tells us how much
 * of a song was heard (heard()); videos are watched for here (tick()). The asking itself is window.sahra.ytPlayed
 * (main.js on the computer, mobile/android.js on the phone; both use media-core.js ytPlayed). It is not an
 * official YouTube feature, so a failure only writes a line in the problem log and nothing else changes. */
const YtHistory = (() => {
  const KEY = 'sahra.ytHistory.on';
  const AFTER = 30; // seconds heard or watched before a play counts, about as YouTube counts one

  /** The counting, without the app around it (for tests): send(videoId, where) is called once per play. */
  function createCounter(send, after = AFTER) {
    let cur = null; // { id, where, sec, sent }
    return {
      /** sec more seconds of videoId heard or watched; where 'music' or 'video'. */
      heard(videoId, where, sec) {
        if (typeof videoId !== 'string' || !videoId || !(sec > 0)) return;
        if (!cur || cur.id !== videoId || cur.where !== where) cur = { id: videoId, where, sec: 0, sent: false };
        cur.sec += Math.min(sec, 15);
        if (!cur.sent && cur.sec >= after) { cur.sent = true; send(videoId, where); }
      },
      /** The same song or video starts again from the beginning (repeat): a new play. */
      again(videoId) { if (cur && cur.id === videoId) cur = null; },
      get current() { return cur ? { ...cur } : null; },
    };
  }

  const store = () => { try { return localStorage; } catch { return null; } };
  const isOn = () => { const s = store(); return !s || s.getItem(KEY) !== '0'; };
  const setOn = (on) => { const s = store(); if (s) s.setItem(KEY, on ? '1' : '0'); };

  const counter = createCounter((id, where) => {
    if (!isOn() || typeof window === 'undefined' || !window.sahra || !window.sahra.ytPlayed) return;
    Promise.resolve(window.sahra.ytPlayed(id, where)).catch(() => {});
  });

  let last = null; // the video's last seen place, for tick()
  /** Every few seconds: a YouTube video playing in Sahra's player (not a song, not a preview). */
  function tick() {
    const now = Date.now();
    const P = typeof Player !== 'undefined' ? Player : null;
    const src = P && P.source, ad = P && P.adapter;
    if (!src || !ad || !src.yt || P.kind === 'music' || P.kind === 'preview') { last = null; return; }
    let st;
    try { st = ad.state ? ad.state() : null; } catch { st = null; }
    if (!st || !Number.isFinite(st.time)) { last = null; return; }
    if (last && last.id === src.yt && !st.paused && st.time !== last.time) {
      if (st.time < 3 && last.time > AFTER) counter.again(src.yt); // started over
      counter.heard(src.yt, 'video', (now - last.at) / 1000);
    }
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

  return { createCounter, heard: (id, where, sec) => counter.heard(id, where, sec), again: (id) => counter.again(id), isOn, setOn, start, tick, AFTER };
})();
if (typeof module === 'object' && module.exports) module.exports = YtHistory;
