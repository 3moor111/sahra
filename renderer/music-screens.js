/* Parts shared by the Music screens: the coloured head of a playlist or album, the "how much is on YouTube"
 * card, and a playlist as a row in the library. The pure parts (colour, length, standing) run in node tests. */
const MusicScreens = (() => {
  const COLOURS = ['#8f2b17', '#174b45', '#54305e', '#26375f', '#6a4a12', '#3d4a1c'];
  /** Always the same colour for the same playlist. */
  function colour(seed) {
    let h = 0;
    for (const c of String(seed || '')) h = (h * 31 + c.codePointAt(0)) >>> 0;
    return COLOURS[h % COLOURS.length];
  }
  const secs = (d) => {
    const p = String(d || '').split(':').map(Number);
    return p.length < 2 || p.some((n) => !Number.isFinite(n)) ? 0 : p.reduce((a, n) => a * 60 + n, 0);
  };
  /** How long the songs last together, in minutes; 0 when too many of them have no length to say it honestly. */
  function minutes(songs) {
    const known = (songs || []).map((s) => secs(s.duration)).filter(Boolean);
    if (!known.length || known.length < songs.length * 0.9) return 0;
    return Math.max(1, Math.round((known.reduce((a, n) => a + n, 0) / known.length) * songs.length / 60));
  }
  /** Of the songs in playlists: how many YouTube has. A song YouTube no longer offers ('none') is not missing. */
  function share(playlists) {
    let all = 0, there = 0;
    for (const p of playlists || []) for (const s of p.songs) { all++; if (s.item) there++; }
    return { all, there, part: all ? there / all : 1 };
  }

  const url = (a) => (a ? `background-image:url("${a.replace(/"/g, '%22')}")` : '');
  function lengthText(songs) {
    const m = minutes(songs);
    if (!m) return '';
    return m < 60 ? t('ml.minutes', { n: m }) : t('mp.hours', { h: Math.floor(m / 60), m: m % 60 });
  }
  /** "46 songs · 2 hr 52 min" */
  const about = (songs) => [t('music.songsN', { n: songs.length }), lengthText(songs)].filter(Boolean).join(' · ');

  function hero({ art, kind, title, sub, seed, round, symbol = 'i-list', actions = [], after = null }) {
    return el('header', { class: 'mp-hero', style: `--c:${colour(seed || title)}` },
      el('div', { class: 'mp-hero-art' + (round ? ' round' : ''), style: url(art) }, art ? null : icon(symbol)),
      el('div', { class: 'mp-hero-text' },
        kind ? el('small', {}, kind) : null,
        el('h2', { dir: 'auto' }, title),
        sub ? el('p', {}, sub) : null,
        el('div', { class: 'mp-hero-actions' }, actions.filter(Boolean)), after));
  }

  /** What a playlist's row and page say about YouTube. */
  const LINES = { same: 'mp.same', sending: 'mp.sending', missing: 'mp.missing', here: 'mp.here' };
  function standing(p) {
    if (!MusicUI.ytActive()) return null;
    const s = MusicUI.yt().standing(p.id);
    return s && el('span', { class: 'mp-st ' + s.state }, t(LINES[s.state], { n: s.n }));
  }

  /** The library's card: signed out, no permission, waiting, or songs YouTube does not have. All well: one quiet line. */
  function syncCard({ signedIn, canEdit, lib, signIn, allow, send }) {
    const card = (title, text, button, ring) => el('div', { class: 'mp-sync' },
      ring == null ? el('span', { class: 'mp-sync-ic' }, icon('i-sync')) : el('span', { class: 'mp-ring', style: `--p:${Math.round(ring * 100)}` }),
      el('div', {}, el('b', {}, title), text ? el('p', {}, text) : null), button);
    const btn = (label, onclick) => el('button', { class: 'btn mp-white', type: 'button', onclick }, label);
    if (!signedIn) return card(t('mp.signIn'), t('music.signInNote'), btn(t('music.signin'), signIn));
    if (!canEdit) return card(t('mp.allow'), t('myt.allow'), btn(t('myt.allowBtn'), allow));
    if (!MusicUI.ytActive()) return null;
    const yt = MusicUI.yt(), waiting = yt.waiting(), missing = yt.missing(), at = share(lib.playlists).part;
    if ((yt.state().pausedUntil || 0) > Date.now()) return card(t('mp.paused'), t('myt.paused', { n: waiting }), null, at);
    if (waiting) return card(t('myt.sending', { n: waiting }), '', null, at);
    if (missing) return card(t('myt.missing', { n: missing }), t('mp.missingText'), btn(t('myt.send'), (e) => { e.currentTarget.disabled = true; send(); }), at);
    return el('p', { class: 'music-note myt-note' }, icon('i-check'), ' ', t('myt.on'));
  }

  function row({ title, sub, art, state, open, menu }) {
    return el('li', { class: 'mp-pl' },
      el('button', { class: 'mp-pl-open', type: 'button', onclick: open },
        el('span', { class: 'mp-pl-art', style: url(art) }, art ? null : icon('i-list')),
        el('span', { class: 'mp-pl-text' }, el('b', { dir: 'auto' }, title), el('small', {}, sub)),
        state || el('span', { class: 'mp-st none' })),
      menu ? el('button', { class: 'song-more', type: 'button', 'aria-label': t('ml.more'), title: t('ml.more'), onclick: menu }, icon('i-more')) : null);
  }

  const api = { colour, minutes, share, about, hero, standing, syncCard, row };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  return api;
})();
