// Stardima inside Sahra: the readers of the site's pages and answers (renderer/stardima-core.js), on pages
// saved from the live site on 30 December 2026, after it was rebuilt (test/fixtures/stardima).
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
  for (const s of h.hero) {
    assert.ok(s.title && s.id && s.backdrop.startsWith('https://') && /^\d{4}$/.test(s.year), s.url);
    assert.match(s.url, /^https:\/\/www\.stardima\.com\/(movie|tvshow)\/[^/]+$/);
  }
  const names = h.rows.map((r) => r.title);
  for (const n of ['مسلسلات', 'أفلام', 'الرائج', 'أُضيف حديثًا']) assert.ok(names.includes(n), n);
  const films = h.rows.find((r) => r.title === 'أفلام');
  assert.ok(films.items.length >= 10);
  for (const c of films.items) assert.ok(c.kind === 'movie' && c.title && c.poster && c.year, c.url);
  assert.ok(h.rows.find((r) => r.title === 'مسلسلات').items.every((c) => c.kind === 'show'));
  for (const r of h.rows) for (const c of r.items) assert.ok(c.title && (c.poster || c.backdrop), r.title + ' ' + c.url);
});

test('lists and search: the cards and the page numbers', () => {
  const l = S.list(fx('films-page.html'));
  assert.strictEqual(l.page, 2);
  assert.ok(l.last > 20);
  assert.strictEqual(l.items.length, 36);
  assert.ok(l.items.every((c) => c.kind === 'movie' && c.title && c.poster.startsWith('https://')));
  assert.deepStrictEqual(S.list('not a page'), { items: [], page: 1, last: 1 });
  assert.strictEqual(S.listAddress('movies', 2), 'https://www.stardima.com/aflam?page=2');
  assert.strictEqual(S.listAddress('series', 1, { language: 'dub', category: 'all' }), 'https://www.stardima.com/mosalsalat?language=dub');
  assert.strictEqual(S.searchAddress(' سبونج '), 'https://www.stardima.com/search?query=%D8%B3%D8%A8%D9%88%D9%86%D8%AC');
  const g = S.suggestions(fx('suggest.json'));
  assert.ok(g.length >= 3 && g.every((c) => c.title && c.id && c.url.startsWith(S.BASE + '/')));
  assert.deepStrictEqual(S.suggestions('<html>'), []);
});

test("the site's filters are read from its films page", () => {
  const by = Object.fromEntries(S.filters(fx('films-page.html')).map((g) => [g.name, g]));
  assert.deepStrictEqual(Object.keys(by), ['category', 'language', 'status', 'year', 'sort']);
  for (const g of Object.values(by)) assert.strictEqual(g.options[0].value, 'all');
  assert.ok(by.language.options.some((o) => o.value === 'dub'));
  assert.ok(by.category.options.length > 20);
  assert.ok(by.year.options.some((o) => o.value === '2024'));
});

test("a title's page: picture, year, story, the play link and a series' seasons", () => {
  const m = S.details(fx('movie.html'), 'https://www.stardima.com/movie/6b34c0dd40e7e');
  assert.strictEqual(m.kind, 'movie');
  assert.ok(m.title && m.story.length > 20);
  assert.strictEqual(m.year, '2026');
  assert.strictEqual(m.lang, 'مدبلج فصحى');
  assert.strictEqual(m.play, 'https://www.stardima.com/play/6b34c0dd40e7e');
  assert.match(m.backdrop, /w1280/);
  assert.match(m.poster, /w342/);
  assert.strictEqual(m.members, false);
  assert.deepStrictEqual(m.seasons, []);
  const s = S.details(fx('show.html'), 'https://www.stardima.com/tvshow/video-58');
  assert.strictEqual(s.kind, 'show');
  assert.strictEqual(s.title, 'المحقق كونان');
  assert.strictEqual(s.play, 'https://www.stardima.com/tvshow/video-58/play');
  assert.ok(s.seasons.length >= 13);
  assert.deepStrictEqual(s.seasons[1], { id: 'video-58?season=2', number: 2 });
  assert.strictEqual(S.route(s.play).kind, 'show');
});

test("a season's episodes, 24 at a time", () => {
  const s = S.season(fx('show.html'), 'video-58?season=1');
  assert.strictEqual(s.episodes.length, 24);
  assert.ok(s.episodes.every((e) => e.id && e.number && !e.members));
  assert.strictEqual(s.more, 'https://www.stardima.com/tvshow/video-58?season=1&from=25');
  assert.strictEqual(S.seasonAddress('video-58?season=2'), 'https://www.stardima.com/tvshow/video-58?season=2');
});

test('player pages: the video page', () => {
  assert.match(S.playPage(fx('movie-play.html')).video, /^https:\/\/v2\.hyperwatching\.com\/p\/\w+$/);
  const e = S.playPage(fx('show-play.html'));
  assert.ok(S.hashOf(e.video));
  assert.strictEqual(e.season, 2);
  assert.strictEqual(e.number, 41);
});

test('the video page: its servers, best first', () => {
  const v = S.videoPage(fx('video-page.html'));
  assert.ok(v.hash && v.servers.every((s) => +s.id > 0));
  assert.strictEqual(new Set(v.servers.map((s) => s.id)).size, v.servers.length);
  assert.deepStrictEqual(S.orderServers(v.servers).map((s) => s.name).slice(0, 2), ['Uqload', 'Mixdrop']);
  assert.strictEqual(S.hashOf('https://v2.hyperwatching.com/p/1edh4gWyVAY5'), '1edh4gWyVAY5');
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

test('home cards that look different are still read (another class, address without www)', () => {
  const h = fx('home.html').replace(/class="(card|t10|cl-c|now-c|soon-c)/g, 'class="x-$1').replace(/href="\/(tvshow|movie)/g, 'href="https://stardima.com/$1');
  const home = S.home(h);
  assert.ok(home.rows.length >= 3);
  for (const r of home.rows) for (const it of r.items) assert.ok(it.title && !/^شاهد/.test(it.title) && it.url.startsWith(S.BASE + '/'), it.url);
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

test("links on Stardima's other addresses are read and asked at www.stardima.com", () => {
  const M = 'https://watch-17.stardima.com.im';
  const home = S.home(fx('home.html').replace(/href="\//g, `href="${M}/`));
  assert.ok(home.hero.length >= 3 && home.rows.length >= 4);
  for (const it of [...home.hero, ...home.rows.flatMap((r) => r.items)]) assert.ok(it.url.startsWith(S.BASE + '/'), it.url);
  assert.equal(S.route(M + '/tvshow/abc/play/12').kind, 'episode');
  assert.equal(S.route('https://stardima.com.evil.example/movie/x'), null);
  assert.equal(S.route('https://evilstardima.com/movie/x'), null);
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
