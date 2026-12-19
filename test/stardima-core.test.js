// Stardima inside Sahra: the readers of the site's pages and answers (renderer/stardima-core.js), on pages
// saved from the live site in December 2026 (test/fixtures/stardima).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const S = require('../renderer/stardima-core.js');

const fx = (f) => fs.readFileSync(path.join(__dirname, 'fixtures', 'stardima', f), 'utf8');

test('addresses: films, series, episodes and player pages', () => {
  assert.deepStrictEqual(S.route('https://www.stardima.com/movie/6b20410a788bb'), { kind: 'movie', id: '6b20410a788bb' });
  assert.deepStrictEqual(S.route('https://www.stardima.com/tvshow/6b218e4c8399e'), { kind: 'show', id: '6b218e4c8399e' });
  assert.deepStrictEqual(S.route('https://www.stardima.com/tvshow/6b218e4c8399e/play/107992'), { kind: 'episode', id: '6b218e4c8399e', ep: '107992' });
  assert.deepStrictEqual(S.route('/play/6b20410a788bb'), { kind: 'play', id: '6b20410a788bb' });
  assert.strictEqual(S.route('https://stake.com/sports/home'), null);
  assert.strictEqual(S.route('https://a.stardima.com/assets/ui/live'), null);
});

test('home: the top slides and the rows with their cards', () => {
  const h = S.home(fx('home.html'));
  assert.ok(h.hero.length >= 3, 'slides');
  const s = h.hero[0];
  assert.strictEqual(s.title, 'ويستوريا العصا والسيف');
  assert.strictEqual(s.kind, 'show');
  assert.match(s.backdrop, /^https:\/\/image\.tmdb\.org\/t\/p\/w1280\//);
  assert.match(s.poster, /^https:\/\//);
  assert.strictEqual(s.year, '2024');
  assert.ok(s.story.length > 40 && !s.story.includes('**'));
  const names = h.rows.map((r) => r.title);
  for (const n of ['مسلسلات', 'أفلام', 'الرائج']) assert.ok(names.includes(n), n);
  const films = h.rows.find((r) => r.title === 'أفلام');
  assert.ok(films.items.length >= 10);
  for (const c of films.items) {
    assert.strictEqual(c.kind, 'movie');
    assert.match(c.url, /^https:\/\/www\.stardima\.com\/movie\//);
    assert.ok(c.title && c.poster, c.url);
  }
  const series = h.rows.find((r) => r.title === 'مسلسلات');
  assert.ok(series.items.every((c) => c.kind === 'show'));
  // Each card once per row, and no card with an empty name.
  for (const r of h.rows) assert.strictEqual(new Set(r.items.map((c) => c.url)).size, r.items.length);
  // A few are for members only (the site's "exclusive" mark).
  assert.ok(h.rows.flatMap((r) => r.items).some((c) => c.members));
  assert.ok(h.rows.flatMap((r) => r.items).filter((c) => !c.members).length > 30);
});

test('lists and search: the JSON answers', () => {
  const l = S.list(fx('series-p2.json'));
  assert.strictEqual(l.page, 2);
  assert.ok(l.last > 100);
  assert.strictEqual(l.items.length, 15);
  assert.ok(l.items.every((c) => c.kind === 'show' && c.poster && c.title));
  const s = S.list(fx('search.json'));
  assert.ok(s.items.length >= 5);
  assert.ok(s.items.some((c) => c.kind === 'movie'));
  assert.ok(s.items[0].title.includes('سبونج'));
  assert.deepStrictEqual(S.list('not json'), { items: [], page: 1, last: 1 });
  assert.strictEqual(S.listAddress('movies', 2), 'https://www.stardima.com/aflam?page=2');
  assert.strictEqual(S.listAddress('series', 1, { language: 'dub', category: 'all' }), 'https://www.stardima.com/mosalsalat?language=dub');
  assert.strictEqual(S.searchAddress(' سبونج '), 'https://www.stardima.com/search?query=%D8%B3%D8%A8%D9%88%D9%86%D8%AC');
});

test("a title's page: picture, year, story and the play link", () => {
  const m = S.details(fx('movie.html'), 'https://www.stardima.com/movie/6b20410a788bb');
  assert.strictEqual(m.kind, 'movie');
  assert.strictEqual(m.title, 'باتمان: سقوط الفارس الجزء ١: سقوط الفارس');
  assert.strictEqual(m.year, '2026');
  assert.strictEqual(m.lang, 'مترجم');
  assert.strictEqual(m.rating, '9');
  assert.strictEqual(m.play, 'https://www.stardima.com/play/6b20410a788bb');
  assert.match(m.backdrop, /w1280/);
  const s = S.details(fx('show.html'), 'https://www.stardima.com/tvshow/6b218e4c8399e');
  assert.strictEqual(s.kind, 'show');
  assert.strictEqual(s.title, 'ويستوريا العصا والسيف');
  assert.strictEqual(s.lang, 'مدبلج فصحى');
  assert.strictEqual(s.play, 'https://www.stardima.com/tvshow/6b218e4c8399e/play/107992');
  assert.ok(!s.story.includes('**'));
});

test('player pages: the video page, and a series’ seasons', () => {
  const m = S.playPage(fx('movie-play.html'));
  assert.strictEqual(m.video, 'https://v2.hyperwatching.com/watch/1edh4gWyVAY5');
  const e = S.playPage(fx('show-play.html'));
  assert.strictEqual(e.video, 'https://v2.hyperwatching.com/watch/hPwZPRkftxlu');
  assert.deepStrictEqual(e.seasons.map((x) => x.id), ['4472']);
  assert.match(e.seasons[0].name, /S01/);
  assert.strictEqual(e.season, '4472');
  assert.strictEqual(e.episode, '107992');
  assert.strictEqual(e.number, 1);
});

test("a season's episodes", () => {
  const s = S.season(fx('season.json'));
  assert.strictEqual(s.series, '6b218e4c8399e');
  assert.ok(s.episodes.length >= 6);
  assert.deepStrictEqual(s.episodes[1], { id: '107993', number: 2, title: 'As Though Undaunted', raw: 'Wistoria - Wand And Sword - S01e02 - As Though Undaunted [1080P]', video: 'https://v2.hyperwatching.com/watch/xAVY9C8QMmCO', members: false });
  assert.strictEqual(S.cleanEpisodeTitle('Show - S01E05 - Episode 5'), '');
  assert.strictEqual(S.cleanEpisodeTitle('سبونج بوب الحلقة 3'), '');
  assert.strictEqual(S.seasonAddress(4472), 'https://www.stardima.com/series/season/4472?X-Requested-With=XMLHttpRequest');
});

test('the video page: its servers, best first', () => {
  const v = S.videoPage(fx('video-page.html'));
  assert.strictEqual(v.hash, '1edh4gWyVAY5');
  assert.deepStrictEqual(v.servers.map((s) => s.name), ['Lulustream', 'Uqload', 'Mixdrop', 'Savefiles', 'Streamhg']);
  assert.deepStrictEqual(S.orderServers(v.servers).map((s) => s.name).slice(0, 3), ['Uqload', 'Mixdrop', 'Lulustream']);
  assert.strictEqual(S.hashOf('https://v2.hyperwatching.com/watch/1edh4gWyVAY5'), '1edh4gWyVAY5');
  assert.strictEqual(S.serverUrlAddress('1edh4gWyVAY5', '2985624'), 'https://v2.hyperwatching.com/embed/1edh4gWyVAY5/server/2985624/url');
});

test("a server's page: the wrapper taken off, and the video file found inside", () => {
  assert.strictEqual(S.serverPage(fx('server-lulu.json')), 'https://lulustream.com/e/g334fge09cbk');
  assert.strictEqual(S.serverPage(fx('server-mixdrop.json')), 'https://mixdrop.ag/e/owwkp97vavnrkv');
  assert.strictEqual(S.serverPage('{"watch_url":"https:\\/\\/uqload.vc\\/embed-1q6pqthksndx.html"}'), 'https://uqload.vc/embed-1q6pqthksndx.html');
  const uq = S.mediaIn(fx('server-uqload.html'));
  assert.strictEqual(uq.kind, 'hls');
  assert.match(uq.url, /^https:\/\/strm9\.uqload\.vc\/hls2\/.+master\.m3u8\?t=/);
  const lu = S.mediaIn(fx('server-lulu.html'));
  assert.strictEqual(lu.kind, 'hls');
  assert.match(lu.url, /master\.m3u8/);
  const md = S.mediaIn(fx('server-mixdrop.html'));
  assert.strictEqual(md.kind, 'file');
  assert.match(md.url, /^https:\/\/[a-z0-9]+\.mxcontent\.net\/v2\/owwkp97vavnrkv\.mp4\?/);
  assert.strictEqual(S.mediaIn('<html>nothing</html>'), null);
});

test('home cards that look different are still read (no h3, no "Poster for", address without www)', () => {
  const C = require('../renderer/stardima-core.js');
  const fs = require('fs');
  const path = require('path');
  const h = fs.readFileSync(path.join(__dirname, 'fixtures/stardima/home.html'), 'utf8')
    .replace(/<h3[^>]*>[\s\S]*?<\/h3>/g, '').replace(/Poster for /g, '')
    .replace(/https:\/\/www\.stardima\.com\/(tvshow|movie)/g, 'https://stardima.com/$1');
  const home = C.home(h);
  assert.ok(home.rows.length >= 3);
  for (const r of home.rows) {
    assert.ok(r.items.length >= 10);
    for (const it of r.items) { assert.ok(it.title && !/^شاهد/.test(it.title)); assert.ok(it.url.startsWith(C.BASE + '/')); }
  }
  assert.ok(home.rows[0].items.filter((i) => i.poster).length >= 10);
});

test('rows read from the drawn page keep only Stardima titles', () => {
  const C = require('../renderer/stardima-core.js');
  const rows = C.fromLinks([{ title: 'مسلسلات', items: [
    { url: 'https://stardima.com/tvshow/abc', title: 'Poster for Ben 10', poster: 'https://image.tmdb.org/a.jpg' },
    { url: 'https://evil.example/movie/1', title: 'x' },
    { url: 'https://www.stardima.com/movie/m1', title: 'شاهد الآن' },
    { url: 'https://www.stardima.com/movie/m2', title: 'Film', poster: 'javascript:alert(1)' }] }]);
  assert.equal(rows.length, 1);
  assert.deepEqual(rows[0].items.map((i) => [i.id, i.title, i.poster]), [['abc', 'Ben 10', 'https://image.tmdb.org/a.jpg'], ['m2', 'Film', '']]);
});

test('a list that comes back as a web page gives its cards', () => {
  const C = require('../renderer/stardima-core.js');
  const l = C.list('<div><a href="/movie/abc" title="X"><img data-src="/p.jpg" src="data:image/gif;base64,R0"></a></div>');
  assert.equal(l.items.length, 1);
  assert.equal(l.items[0].poster, C.BASE + '/p.jpg');
});

test('the home page as the site served it on 18 December 2026 (an icon inside the carousel button)', () => {
  const C = require('../renderer/stardima-core.js');
  const h = require('fs').readFileSync(require('path').join(__dirname, 'fixtures/stardima/home-2026-12-18.html'), 'utf8');
  const home = C.home(h);
  assert.ok(home.hero.length >= 3);
  assert.ok(home.hero.every((s) => s.title && s.url && s.backdrop));
  assert.ok(home.rows.length >= 4);
  assert.ok(home.rows.every((r) => r.items.length >= 10));
});

test("links on Stardima's other addresses are read and asked at www.stardima.com", () => {
  const C = require('../renderer/stardima-core.js');
  const fs = require('fs');
  const path = require('path');
  const M = 'https://watch-vc.stardima.com.im';
  const h = fs.readFileSync(path.join(__dirname, 'fixtures/stardima/home-2026-12-18.html'), 'utf8').split('https://www.stardima.com').join(M);
  const home = C.home(h);
  assert.ok(home.hero.length >= 3 && home.rows.length >= 4);
  for (const it of [...home.hero, ...home.rows.flatMap((r) => r.items)]) assert.ok(it.url.startsWith(C.BASE + '/'), it.url);
  assert.equal(C.route(M + '/tvshow/abc/play/12').kind, 'episode');
  assert.equal(C.route('https://stardima.com.evil.example/movie/x'), null);
  assert.equal(C.route('https://evilstardima.com/movie/x'), null);
});

test("the site's filters are read from its films page, and a filter goes into the list address", () => {
  const C = require('../renderer/stardima-core.js');
  const fs = require('fs');
  const path = require('path');
  const f = C.filters(fs.readFileSync(path.join(__dirname, 'fixtures/stardima/films-page.html'), 'utf8'));
  const by = Object.fromEntries(f.map((g) => [g.name, g]));
  assert.deepEqual(by.language.options.map((o) => o.value), ['all', 'sub', 'dub']);
  assert.deepEqual(by.premium.options.map((o) => o.value), ['all', 'paid', 'free']);
  assert.ok(by.category.options.length > 20);
  assert.ok(by.category.options.every((o) => o.value && o.label));
  const u = new URL(C.listAddress('movies', 2, { language: 'dub', category: 'all', premium: 'free' }));
  assert.equal(u.searchParams.get('language'), 'dub');
  assert.equal(u.searchParams.get('premium'), 'free');
  assert.equal(u.searchParams.get('category'), null);
  assert.equal(u.searchParams.get('page'), '2');
});

test('search suggestions that come back as a plain list give cards', () => {
  const C = require('../renderer/stardima-core.js');
  const r = C.list(JSON.stringify([{ title: 'كونان', url: 'https://www.stardima.com/tvshow/abc', image: 'https://www.stardima.com/storage/x.jpg', year: 2020 }]));
  assert.equal(r.items.length, 1);
  assert.equal(r.items[0].title, 'كونان');
  assert.ok(r.items[0].poster.includes('x.jpg'));
});

test('cartoon songs: the list, its four lists, a search and a song\'s karaoke words', () => {
  const list = S.songs(fx('songs.json'));
  assert.equal(list.length, 3); // the hidden song and the one with no video are left out
  assert.deepStrictEqual(list.map((x) => x.id), ['1797440543525', '1794691222822', '1791536303047']); // newest first
  const m = list[0];
  assert.equal(m.videoId, '1Rm9s0u5L78');
  assert.equal(m.duration, '3:02');
  assert.equal(m.playlist, 'sad');
  assert.equal(m.plays, 11);
  assert.ok(m.art.includes('/vi/1Rm9s0u5L78/'));
  assert.deepStrictEqual(m.people, ['Jsr671 Gs']); // who sent it, not the admin who approved it
  assert.deepStrictEqual(list[2].people, ['Jsr671 Gs', 'Rachidi Anass']);
  const pl = S.playlists(fx('playlists.json'));
  assert.deepStrictEqual(pl.map((p) => p.id), ['classics', 'adventure', 'sad', 'user-playlist']);
  assert.ok(pl[0].about.length > 10);
  // Search as people type it: no hamza, ى for ي, letters stretched, the name of who wrote the words.
  assert.deepStrictEqual(S.findSongs(list, 'اهلا').map((x) => x.id), ['1791536303047']);
  assert.deepStrictEqual(S.findSongs(list, 'مـاوكلى').map((x) => x.id), ['1797440543525']);
  assert.deepStrictEqual(S.findSongs(list, 'rachidi').map((x) => x.id), ['1791536303047']);
  assert.equal(S.findSongs(list, '').length, 3);
  assert.equal(S.findSongs(list, 'لا يوجد').length, 0);
  const lrc = S.songLyrics(fx('song-lyrics.json'));
  assert.ok(lrc.startsWith('[00:22.82]في الغابة'));
  assert.equal(S.songLyrics('{"lyrics":""}'), '');
  assert.equal(S.songLyrics('<!doctype html>'), '');
  assert.equal(S.songLyricsAddress('179'), 'https://music.stardima.com/api/songs/179/lyrics');
  assert.equal(S.songsAddress(), 'https://music.stardima.com/api/songs');
});

test('works: search shows series and films only, an episode becomes its series once', () => {
  const C = require('../renderer/stardima-core.js');
  const out = C.works([
    { kind: 'show', id: 'a', ep: '9', url: 'https://www.stardima.com/tvshow/a/play/9', title: 'Naruto - الحلقة 9', poster: 'p' },
    { kind: 'show', id: 'a', ep: null, url: 'https://www.stardima.com/tvshow/a', title: 'Naruto' },
    { kind: 'show', id: 'b', ep: '3', url: 'https://www.stardima.com/tvshow/b/play/3', title: 'Bleach حلقة 3', poster: 'q' },
    { kind: 'movie', id: 'm', ep: null, url: 'https://www.stardima.com/movie/m', title: 'Film' },
  ]);
  assert.deepEqual(out.map((x) => [x.kind, x.id, x.title, x.url, x.ep]), [
    ['show', 'a', 'Naruto', 'https://www.stardima.com/tvshow/a', null],
    ['show', 'b', 'Bleach', 'https://www.stardima.com/tvshow/b', null],
    ['movie', 'm', 'Film', 'https://www.stardima.com/movie/m', null],
  ]);
});
