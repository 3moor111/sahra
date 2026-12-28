/* The Music home made for the person: what goes in it and in which order (Music.renderHome in music.js draws it).
 * Its shelves come from the person's own music page on YouTube (the TV client with their Google sign-in: YouTube
 * Music's mixes made for them, Listen again, forgotten favourites, their artists), together with what Sahra knows
 * (songs played and liked here). Without that sign-in the home is made from Sahra's side alone.
 * The last home is kept on the device, so Music opens at once and the new one takes its place when it is ready.
 * No DOM here: it runs in node tests (test/music-home.test.js). */
const MusicHome = (() => {
  const KEY = 'sahra.musicHome', VERSION = 1;
  const FRESH_MS = 20 * 60000; // younger than this: shown as it is, nothing is asked for
  const OLD_MS = 7 * 86400000; // older than this: not shown at all
  const PAGES = 8;

  const plain = (s) => String(s || '').replace(/[\u064b-\u0652\u0670]/g, '').toLowerCase();
  // Shelves known by their name (Arabic and English, the two languages Sahra asks in).
  const NAMES = [
    ['again', /^(listen again|الاستماع مجددا)/], ['recent', /^(recently played|محتوى تمت مشاهدته مؤخرا)/],
    ['forgotten', /^(forgotten favorites|اغان تعجبك لم|أغان تعجبك لم)/], ['videos', /^(recommended music videos|فيديوهات موسيقية مقترحة)/],
    ['fresh', /^(new releases|إصدارات جديدة)/], ['charts', /^(top charts|top 20 |أهم التصنيفات|أبرز 20 )/],
    ['community', /^(from the community|من المنتدى)/], ['shorts', /^(heard in shorts|أغان مسموعة في)/],
  ];
  /** What a shelf is: by what is in it where that tells (it holds in any language), else by its name; '' for the rest. */
  function kindOf(s) {
    const most = (test) => s.items.filter(test).length * 2 > s.items.length;
    if (most((x) => /^RDTMAK/.test(x.playlistId || ''))) return 'mixed';
    if (most((x) => /^RDEM/.test(x.playlistId || ''))) return 'artistMix';
    if (most((x) => /^RDGMEM/.test(x.playlistId || ''))) return 'moodMix';
    if (most((x) => x.kind === 'channel')) return 'artists';
    const name = plain(s.title);
    return NAMES.find(([, re]) => re.test(name))?.[0] || '';
  }

  /** One of YouTube's items as the Music screens take it: a song, or a card that opens. */
  function cardOf(x) {
    if (x.kind === 'video') return { kind: 'song', videoId: x.videoId, title: x.title, artist: (x.channel || '').replace(/ - Topic$/, ''), album: '', duration: x.duration || '', art: x.thumb };
    if (x.kind === 'channel') return { kind: 'card', browseId: x.channelId, title: x.title, subtitle: '', art: x.thumb, round: true, pageType: 'MUSIC_PAGE_TYPE_ARTIST' };
    return { kind: 'card', playlistId: x.playlistId, ...(x.videoId ? { videoId: x.videoId } : {}), title: x.title, subtitle: x.by, art: x.thumb, pageType: 'MUSIC_PAGE_TYPE_PLAYLIST' };
  }
  const idOf = (x) => x.videoId && x.kind === 'song' ? x.videoId : x.playlistId || x.browseId || x.videoId;

  /** The person's shelves by what they are: { mixed: [cards], again: […], …, more: [{ title, items }] }. */
  function sort(shelves) {
    const out = { more: [] };
    for (const s of shelves) {
      const kind = kindOf(s), items = s.items.map(cardOf);
      if (!kind) { if (s.title) out.more.push({ title: s.title, items }); continue; }
      if (kind === 'community' || kind === 'shorts' || kind === 'charts') continue; // strangers' playlists; Egypt's top songs have their own place
      if (kind === 'moodMix') { out.moodMix = { title: s.title, items }; continue; }
      const have = new Set((out[kind] ||= []).map(idOf));
      out[kind].push(...items.filter((x) => !have.has(idOf(x)) && have.add(idOf(x))));
    }
    return out;
  }

  /** The mix that leads the page: My Supermix, or the first of the person's own mixes. */
  function lead(mixed) {
    return (mixed || []).find((x) => /supermix|تشكيلتي المفضلة/.test(plain(x.title))) || (mixed || [])[0] || null;
  }

  /** Listen again: what was played in Sahra and what was played on YouTube, taking turns, each once. */
  function again(sahra, ...theirs) {
    const yt = theirs.flat().filter(Boolean), out = [], seen = new Set();
    const add = (x) => { if (x && !seen.has(idOf(x))) { seen.add(idOf(x)); out.push(x); } };
    for (let i = 0; i < Math.max(sahra.length, yt.length); i++) { if (sahra[i]) add({ kind: 'song', ...sahra[i] }); add(yt[i]); }
    return out;
  }

  const seconds = (d) => String(d || '').split(':').reduce((n, x) => n * 60 + (Number(x) || 0), 0);
  /** Quick picks: a song from each list in turn; not what was just played, not disliked, no hour-long concerts. */
  function picks(lists, { played = [], disliked = () => false, max = 24 } = {}) {
    const skip = new Set(played.map((x) => x.videoId)), out = [];
    const rows = lists.map((l) => (l || []).filter((x) => x.videoId && x.kind !== 'card' && !disliked(x) && seconds(x.duration) <= 600));
    for (let i = 0; out.length < max && rows.some((l) => i < l.length); i++) {
      for (const l of rows) if (l[i] && out.length < max && !skip.has(l[i].videoId)) { skip.add(l[i].videoId); out.push({ ...l[i], kind: 'song' }); }
    }
    return out;
  }

  /** Liked songs not played for long, for a person whose YouTube gives none: the oldest likes, other ones each day. */
  function forgotten(liked, played, day = Math.floor(Date.now() / 86400000), max = 12) {
    const skip = new Set(played.map((x) => x.videoId)), old = liked.slice(20).filter((x) => !skip.has(x.videoId));
    if (old.length < 6) return [];
    const from = (day * max) % old.length;
    return [...old.slice(from), ...old.slice(0, from)].slice(0, max).map((x) => ({ ...x, kind: 'song' }));
  }

  /** All of the person's music page. ask(body, more) → YouTube's answer; onPart(sorted) is called as the pages come. */
  async function load(ask, parse, onPart = () => {}) {
    const shelves = [], sides = [];
    let j = await ask({ browseId: 'FEtopics_music' }, false);
    for (let i = 0; i < PAGES; i++) {
      for (const s of parse.musicShelves(j)) {
        shelves.push(s);
        // These hold more than the six YouTube sends at first.
        if (s.more && /^(again|forgotten|mixed|videos)$/.test(kindOf(s))) sides.push(ask({ continuation: s.more }, true).then((r) => { s.items.push(...parse.musicMore(r)); }).catch(() => {}));
      }
      if (i === 2) { await Promise.all(sides); onPart(sort(shelves)); }
      const more = parse.more(j);
      if (!more || i === PAGES - 1) break;
      try { j = await ask({ continuation: more }, true); } catch { break; } // what came so far is shown
    }
    await Promise.all(sides);
    return sort(shelves);
  }

  // ---------- The last home, on this device ----------
  /** who: the YouTube account and the language it was made for. */
  function saved(storage, who, now = Date.now()) {
    try {
      const x = JSON.parse(storage.getItem(KEY) || 'null');
      return x && x.v === VERSION && x.who === who && now - x.at < OLD_MS && now >= x.at ? { ...x.data, fresh: now - x.at < FRESH_MS } : null;
    } catch { return null; }
  }
  function save(storage, who, data, now = Date.now()) {
    try { storage.setItem(KEY, JSON.stringify({ v: VERSION, who, at: now, data })); } catch {}
  }

  const api = { KEY, kindOf, sort, lead, again, picks, forgotten, load, saved, save };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  return api;
})();
