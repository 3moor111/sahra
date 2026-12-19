const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const L = require('../renderer/laroza-core.js');

const fx = (name) => fs.readFileSync(path.join(__dirname, 'fixtures', 'laroza', name), 'utf8');

test('route parses Laroza URLs and mirrors', () => {
  assert.deepEqual(L.route('https://laroza-tv.cyou/home.24'), { kind: 'home' });
  assert.deepEqual(L.route('https://laroza-tv.cyou/video.php?vid=Y5xKodoHY'), { kind: 'video', id: 'Y5xKodoHY' });
  assert.deepEqual(L.route('https://laroza-tv.cyou/play.php?vid=Y5bXZrT5h'), { kind: 'play', id: 'Y5bXZrT5h' });
  assert.deepEqual(L.route('https://laroza-tv.cyou/view-serie1.php?ser=1ccf8ebce'), { kind: 'series', id: '1ccf8ebce' });
  assert.deepEqual(L.route('https://laroza-tv.cyou/category.php?cat=all_movies_13'), { kind: 'cat', cat: 'all_movies_13' });
  assert.deepEqual(L.route('https://laroza-tv.cyou/search.php?keywords=2026'), { kind: 'search', q: '2026' });
  assert.deepEqual(L.route('https://www.laroza.now/video.php?vid=abc123'), { kind: 'video', id: 'abc123' });
  assert.equal(L.canon('https://laroza.now/video.php?vid=abc123'), 'https://laroza-tv.cyou/video.php?vid=abc123');
  assert.equal(L.route('https://example.com/video.php?vid=abc'), null);
});

test('home parses hero slider JSON and rows', () => {
  const h = L.home(fx('home.html'));
  assert.ok(h.hero.length >= 5, `expected hero slides, got ${h.hero.length}`);
  assert.ok(h.hero[0].title);
  assert.ok(h.hero[0].url.includes('video.php?vid='));
  assert.ok(h.hero[0].poster.startsWith('https://'));
  assert.ok(h.rows.length >= 5, `expected rows, got ${h.rows.length}`);
  for (const r of h.rows) {
    assert.ok(r.items.length > 0, `row "${r.title}" empty`);
    assert.ok(r.items[0].title && r.items[0].url && r.items[0].poster);
  }
});

test('category list parses cards and pagination', () => {
  const r = L.list(fx('cat.html'));
  assert.ok(r.items.length >= 20, `got ${r.items.length}`);
  assert.ok(r.last > 10, `expected many pages, got ${r.last}`);
  assert.ok(r.items[0].url.includes('video.php?vid='));
  assert.ok(r.items[0].poster.startsWith('https://'));
});

test('categories page parses all categories', () => {
  const cats = L.categories(fx('cats.html'));
  assert.ok(cats.length >= 12, `got ${cats.length}`);
  assert.ok(cats.some((c) => c.slug === 'all_movies_13'));
  assert.ok(cats.some((c) => c.slug === 'arabic-movies35'));
  assert.ok(cats.some((c) => c.slug === 'arabic-series46'));
});

test('series directory parses lr-series-card items', () => {
  const r = L.list(fx('series.html'));
  assert.ok(r.items.length >= 10, `got ${r.items.length}`);
  assert.equal(r.items[0].kind, 'series');
  assert.ok(r.items[0].url.includes('view-serie1.php?ser='));
  assert.ok(r.last > 10);
});

test('series details parses metadata and episodes', () => {
  const s = L.seriesDetails(fx('view-serie.html'), 'https://laroza-tv.cyou/view-serie1.php?ser=1ccf8ebce');
  assert.equal(s.id, '1ccf8ebce');
  assert.ok(s.title.includes('Devil'));
  assert.ok(s.poster.startsWith('https://'));
  assert.ok(s.story.length > 20);
  assert.equal(s.episodes.length, 5);
  assert.ok(s.episodes[0].url.includes('video.php?vid='));
});

test('movie and episode details parse cleanly', () => {
  const m = L.videoDetails(fx('movie.html'), 'https://laroza-tv.cyou/video.php?vid=Y5xKodoHY');
  assert.equal(m.id, 'Y5xKodoHY');
  assert.ok(m.title.includes('7Dogs') || m.title.includes('سفن'));
  assert.ok(m.play.includes('play.php?vid=Y5xKodoHY'));
  assert.ok(m.poster.startsWith('https://'));

  const e = L.videoDetails(fx('ep.html'), 'https://laroza-tv.cyou/video.php?vid=Y5bXZrT5h');
  assert.equal(e.id, 'Y5bXZrT5h');
  assert.equal(e.kind, 'episode');
  assert.ok(e.episodes.length >= 20, `expected episodes dropdown, got ${e.episodes.length}`);
  assert.ok(e.play.includes('play.php?vid=Y5bXZrT5h'));
});

test('playPage extracts servers and orders working ones first', () => {
  const p = L.playPage(fx('play.html'));
  assert.ok(p.servers.length >= 10, `got ${p.servers.length}`);
  assert.ok(p.download.includes('download.php?vid=Y5bXZrT5h'));
  const ord = L.orderServers(p.servers);
  assert.ok(/okhd/i.test(ord[0].url));
  assert.ok(/film77/i.test(ord[1].url));
  assert.ok(/mixdrop/i.test(ord[2].url));
  assert.ok(/mp4plus/i.test(ord[3].url));
  assert.ok(/vidoba/i.test(ord[4].url));
  assert.ok(/anafast/i.test(ord[5].url));
});

test('search page parses results and pagination', () => {
  const r = L.list(fx('search.html'));
  assert.ok(r.items.length >= 20);
  assert.ok(r.last > 1);
});

test('mediaIn extracts HLS and MP4 from plain and Mixdrop scripts', () => {
  assert.deepEqual(L.mediaIn('sources: [{file:"https://cdn1.okprimeone.site/hls2/a/master.m3u8?t=1"}]'), {
    url: 'https://cdn1.okprimeone.site/hls2/a/master.m3u8?t=1', kind: 'hls',
  });
  assert.deepEqual(L.mediaIn('MDCore.wurl = "//q2dgt5pce.mxcontent.net/v2/abc.mp4?s=1";'), {
    url: 'https://q2dgt5pce.mxcontent.net/v2/abc.mp4?s=1', kind: 'file',
  });
  assert.equal(L.mediaIn('<html>nothing here</html>'), null);
});
