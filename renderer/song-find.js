/* Finding a song by how its name sounds: "3ein se7reya", "ein sehreya" and "عين سحرية" are one name, "بيليفر" is
 * "Believer", and a wrong letter or two still finds it. Used by the "Find in here" boxes (playlists, liked songs,
 * downloads) and to tell which of YouTube's answers is about what was typed (YTM.search in music.js).
 * Words are turned into sounds; then the least costly way to read what was typed inside the name is measured.
 * No DOM here: it runs in node tests (test/song-find.test.js). */
const SongFind = (() => {
  /* The sounds: vowels a i u (light: often left out in one script and written in the other), consonants by a letter
   * of their own. X = ش/sh, K = خ/kh/5, G = غ/gh, Q = ق, E = ع/3, T = ث, D = ذ/ظ, "'" = hamza/2. */
  const AR = { ا: 'a', أ: 'a', إ: 'a', آ: 'a', ٱ: 'a', ى: 'a', ة: 'a', ء: "'", ؤ: 'u', ئ: 'i', و: 'u', ي: 'i', ی: 'i', ب: 'b', پ: 'b', ت: 't', ث: 'T', ج: 'g', چ: 'g', ح: 'h', خ: 'K',
    د: 'd', ذ: 'D', ر: 'r', ز: 'z', س: 's', ش: 'X', ص: 's', ض: 'd', ط: 't', ظ: 'D', ع: 'E', غ: 'G', ف: 'f', ڤ: 'f', ق: 'Q', ك: 'k', ک: 'k', گ: 'g', ل: 'l', م: 'm', ن: 'n', ه: 'h' };
  const LA = { a: 'a', e: 'i', i: 'i', y: 'i', o: 'u', u: 'u', w: 'u', b: 'b', p: 'b', c: 'k', k: 'k', q: 'Q', d: 'd', f: 'f', v: 'f', g: 'g', j: 'g', h: 'h', l: 'l', m: 'm', n: 'n', r: 'r', s: 's', t: 't', z: 'z' };
  const PAIR = { sh: 'X', ch: 'X', kh: 'K', gh: 'G', th: 'T', dh: 'D', ph: 'f', ck: 'k' };
  const DIGIT = { 2: "'", 3: 'E', 5: 'K', 6: 't', 7: 'h', 8: 'G', 9: 's' };
  const VOWEL = /[aiu]/;
  const plain = (s) => String(s || '').normalize('NFKD').replace(/[\u0300-\u036f\u0610-\u061a\u064b-\u065f\u0670\u0640\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '').toLowerCase()
    .replace(/[٠-٩]/g, (d) => d.charCodeAt(0) - 0x660);
  /** The same letters however they are typed: أ إ آ ا, ى ي, ة ه, no marks. */
  const letters = (s) => plain(s).replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/['’`]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

  /** One word as sounds. A digit is a letter only inside a word written with Latin letters ("3ein", not "2026"). */
  function sounds(word) {
    const w = plain(word).replace(/[^\p{L}\p{N}]/gu, ''), franco = /[a-z]/.test(w);
    let out = '';
    for (let i = 0; i < w.length; i++) {
      const two = PAIR[w.slice(i, i + 2)];
      let c = two;
      if (two) i++;
      else if (w[i] === 'x') c = 'ks';
      else if (w[i] === 'c' && /[eiy]/.test(w[i + 1] || '')) c = 's';
      else c = AR[w[i]] || LA[w[i]] || (franco && DIGIT[w[i]]) || w[i];
      if (out.slice(-1) !== c) out += c; // a doubled letter is one sound
    }
    return out;
  }
  const words = (s) => plain(s).replace(/['’`]/g, '').split(/[^\p{L}\p{N}]+/u).filter(Boolean);

  /* How far two sounds are: 0 the same, 1 nothing alike. */
  const NEAR = { "'Q": 0.1, Qk: 0.1, Qg: 0.3, Tt: 0.2, Ts: 0.2, Dd: 0.2, Dz: 0.1, Gg: 0.3, Kk: 0.4, Kh: 0.5, Xs: 0.6, gk: 0.6, bf: 0.7, sz: 0.4, dt: 0.6, "'E": 0.2, Xg: 0.6 };
  function apart(a, b) {
    if (a === b) return 0;
    const va = VOWEL.test(a), vb = VOWEL.test(b);
    if (va && vb) return a !== 'i' && b !== 'i' ? 0.3 : 0.15;
    if (va || vb) return /[E'hQ]/.test(va ? b : a) ? 0.25 : 1; // قلبي is said and written "alby"
    return NEAR[a + b] ?? NEAR[b + a] ?? 1;
  }
  const leave = (c) => (VOWEL.test(c) ? 0.15 : /[E']/.test(c) ? 0.2 : c === 'h' ? 0.5 : 1);

  /** The least cost of reading q somewhere in the text t (sounds, words apart by a space), starting where a word starts
   *  (or after its ال). What follows q in the text costs nothing, so a word can be found while it is still being typed. */
  function cost(q, t) {
    let prev = new Array(t.length + 1);
    for (let j = 0; j <= t.length; j++) prev[j] = j === 0 || t[j - 1] === ' ' || (t[j - 1] === 'l' && /[ai]/.test(t[j - 2] || '') && (j === 2 || t[j - 3] === ' ')) ? 0 : Infinity;
    for (let j = 1; j <= t.length; j++) if (t[j - 1] !== ' ') prev[j] = Math.min(prev[j], prev[j - 1] + leave(t[j - 1]));
    for (let i = 1; i <= q.length; i++) {
      const row = [prev[0] + leave(q[i - 1])];
      for (let j = 1; j <= t.length; j++) row[j] = t[j - 1] === ' ' ? Math.min(row[j - 1] + 0.05, prev[j] + leave(q[i - 1]))
        : Math.min(prev[j - 1] + apart(q[i - 1], t[j - 1]), prev[j] + leave(q[i - 1]), row[j - 1] + leave(t[j - 1]));
      prev = row;
    }
    return Math.min(...prev);
  }
  const weight = (q) => [...q].reduce((n, c) => n + (VOWEL.test(c) ? 0.25 : /[E'h]/.test(c) ? 0.7 : 1), 0);
  /** What may differ: nothing much in a short word, a letter in a long one. */
  const allowed = (q) => { const w = weight(q); return w < 2 ? 0.2 : w < 3 ? 0.4 : w < 4 ? 0.7 : Math.min(2, w * 0.27); };

  const kept = new Map(); // the sounds of a name, once
  function textOf(name) {
    let v = kept.get(name);
    if (!v) { if (kept.size > 6000) kept.clear(); kept.set(name, v = { letters: letters(name), sounds: words(name).map(sounds).filter(Boolean).join(' ') }); }
    return v;
  }

  /** A reader for what was typed: name => how far the name is from it: 0 the letters as typed, more for words that only
   *  sound like it, Infinity when it is something else. */
  function reader(typed) {
    const q = letters(typed), flat = q.split(' ').filter(Boolean);
    let ws = words(typed).map(sounds).filter(Boolean);
    const main = ws.filter((w) => !/^[ai]l$/.test(w)); // "el" and "ال" alone say nothing
    if (main.length) ws = main;
    ws = ws.map((w) => [w, ...(/^[ai]l./.test(w) && weight(w) > 2.5 ? [w.slice(2)] : [])]);
    const whole = ws.length > 1 ? ws.map((w) => w[0]).join('') : '';
    return (name) => {
      if (!flat.length) return 0;
      const t = textOf(name);
      if (flat.every((w) => t.letters.includes(w))) return 0;
      if (!t.sounds || !ws.length) return Infinity;
      let far = 0;
      for (const forms of ws) {
        const c = Math.min(...forms.map((w) => { const x = cost(w, t.sounds); return x <= allowed(w) ? x : Infinity; }));
        far = Math.max(far, c);
      }
      if (far < Infinity) return 0.01 + far;
      // Words joined or split another way: "ma basalemsh" and "مبسلمش".
      const all = whole && weight(whole) >= 3 ? cost(whole, t.sounds) : Infinity;
      return all <= allowed(whole) * 0.8 ? 0.1 + all : Infinity;
    };
  }
  const nameOf = (x) => [x.title, x.artist, x.album].filter(Boolean).join(' ');

  /** The songs of a list that fit what was typed, as [song, its place in the list]: the closest first, else as the list
   *  has them. Once something fits well, names that are only a little like it are left out. */
  function filter(list, typed) {
    const read = reader(typed);
    const rows = list.map((x, i) => [x, i, read(nameOf(x))]).filter((r) => r[2] < Infinity);
    const best = Math.min(...rows.map((r) => r[2]));
    return rows.filter((r) => r[2] <= best + 0.35).sort((a, b) => a[2] - b[2] || a[1] - b[1]).map(([x, i]) => [x, i]);
  }
  const matches = (typed, name) => reader(typed)(name) < Infinity;

  const api = { filter, matches, reader, sounds, letters };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  return api;
})();
