// MyCima inside Sahra: the readers of the site's pages (renderer/mycima-core.js), on small pages shaped like
// the live site's (a PHP Melody site, December 2026).
const test = require('node:test');
const assert = require('node:assert');
const M = require('../renderer/mycima-core.js');

const card = (id, title, extra = '', img = `https://vid.mycima.cc/uploads/thumbs/${id}-1.jpg`) => `
<li class="col-xs-6 col-sm-4 col-md-3"><div class="thumbnail"><div class="pm-video-thumb">
  <span class="rating">7.0 <i class="fa fa-star"></i></span>
  <span class="pm-label-duration">2:08:10</span>
  <a class="pm-watch-later-add btn" href="#modal-login-form"><i></i></a>
  <a href="https://vid.mycima.cc/watch.php?vid=${id}" title="${title}">
    <div class="pm-video-labels"><div class="ribon"><span class="hot" style="background:#f00;">${extra}</span></div></div>
    <img src="https://vid.mycima.cc/templates/3arbserv/img/melody-lzld.png" alt="${title}" data-echo="${img}" class="img-responsive">
  </a></div>
  <div class="caption"><h3><a href="https://vid.mycima.cc/watch.php?vid=${id}" title="${title}">${title}</a></h3></div></div></li>`;

test('addresses: a title, an episode kept by Sahra, other pages', () => {
  assert.deepStrictEqual(M.route('https://vid.mycima.cc/watch.php?vid=75b7d3ce0'), { kind: 'title', id: '75b7d3ce0' });
  assert.deepStrictEqual(M.route('https://vid.mycima.cc/watch.php?vid=e2e79ff97&show=1e21ad9bd'), { kind: 'episode', id: '1e21ad9bd', ep: 'e2e79ff97' });
  assert.deepStrictEqual(M.route(M.episodeUrl('1e21ad9bd', 'e2e79ff97')), { kind: 'episode', id: '1e21ad9bd', ep: 'e2e79ff97' });
  assert.deepStrictEqual(M.route('https://w10.mycima.cc/watch.php?vid=75b7d3ce0'), { kind: 'title', id: '75b7d3ce0' });
  assert.strictEqual(M.route('https://vid.mycima.cc/movies.php'), null);
  assert.strictEqual(M.route('https://evil.example/watch.php?vid=75b7d3ce0'), null);
});

test('names: the site\'s words around a title are taken off', () => {
  assert.strictEqual(M.nameOf('مشاهدة فيلم I Play Rocky 2026 مترجم'), 'I Play Rocky 2026');
  assert.strictEqual(M.nameOf('مسلسل البئر الأسود الحلقة 2 الثانية يوتيوب'), 'البئر الأسود');
  assert.strictEqual(M.nameOf('مسلسل البئر الأسود كامل'), 'البئر الأسود');
  assert.strictEqual(M.nameOf('مسلسل Tulsa King الموسم الرابع الحلقة 10 العاشرة مترجم'), 'Tulsa King الموسم الرابع');
  assert.strictEqual(M.kindOf('مشاهدة فيلم Dune 2026 مترجم'), 'movie');
  assert.strictEqual(M.kindOf('مسلسل البئر الأسود كامل'), 'show');
  assert.strictEqual(M.kindOf('مسلسل البئر الأسود الحلقة 2'), 'episode');
});

test('cards: title, picture (the lazy one), language, rating, length', () => {
  const [a, b] = M.cards(card('8928096bc', 'مشاهدة فيلم Avengers Doomsday 2026 مدبلج', 'CAMRip مدبلج') + card('1e21ad9bd', 'مسلسل البئر الأسود الحلقة 1 الاولى يوتيوب'));
  assert.strictEqual(a.id, '8928096bc');
  assert.strictEqual(a.kind, 'movie');
  assert.strictEqual(a.title, 'Avengers Doomsday 2026');
  assert.strictEqual(a.year, '2026');
  assert.strictEqual(a.lang, 'مدبلج');
  assert.deepStrictEqual(a.facts, ['مدبلج', 'CAMRip']);
  assert.strictEqual(a.rating, '7.0');
  assert.strictEqual(a.duration, '2:08:10');
  assert.strictEqual(a.poster, 'https://vid.mycima.cc/uploads/thumbs/8928096bc-1.jpg');
  assert.strictEqual(a.url, 'https://vid.mycima.cc/watch.php?vid=8928096bc');
  assert.strictEqual(b.kind, 'episode');
  assert.strictEqual(b.number, 1);
  assert.strictEqual(b.title, 'البئر الأسود');
});

test('cards: one card per title even when listed twice; blocks without a title link are skipped', () => {
  const html = card('aaa111', 'مشاهدة فيلم A 2025 مترجم') + card('aaa111', 'مشاهدة فيلم A 2025 مترجم') + '<li><a href="/index.php">home</a></li>';
  assert.strictEqual(M.cards(html).length, 1);
  assert.deepStrictEqual(M.cards('<html>nothing here</html>'), []);
  assert.deepStrictEqual(M.cards(''), []);
});

test('home: rows with their headings; a row of episodes is marked', () => {
  const html = `<h2>x</h2><ul class="row pm-ul-browse-videos list-unstyled">${card('e1e1e1', 'مسلسل A الحلقة 3')}${card('e2e2e2', 'مسلسل B الحلقة 9')}</ul>
    <div class="pm-section-head"><h2 class="pm-section-title"><a href="/movies.php">أحدث الأفلام</a></h2></div>
    <ul class="row pm-ul-browse-videos list-unstyled">${card('m1m1m1', 'مشاهدة فيلم M 2026 مترجم')}</ul>
    <div><h2 class="pm-section-title">افلام عربي</h2></div>
    <ul class="pm-ul-carousel-videos list-inline">${card('m2m2m2', 'مشاهدة فيلم N 2024 مترجم')}</ul>`;
  const h = M.home(html);
  assert.strictEqual(h.rows.length, 3);
  assert.strictEqual(h.rows[0].episodes, true);
  assert.strictEqual(h.rows[1].title, 'أحدث الأفلام');
  assert.strictEqual(h.rows[1].items[0].id, 'm1m1m1');
  assert.strictEqual(h.rows[2].title, 'افلام عربي');
  assert.deepStrictEqual(M.home('<html></html>').rows, []);
});

test('list: its cards, the page it is on and the last page', () => {
  const html = `<ul class="row pm-ul-browse-videos">${card('x1x1x1', 'مشاهدة فيلم X 2020 مترجم')}</ul>
    <ul class="pagination pagination-sm"><li><a href="movies.php?&page=1">1</a></li><li class="active"><a href="#">2</a></li><li><a href="movies.php?&page=3">3</a></li><li><a href="movies.php?&page=415">415</a></li></ul>`;
  const l = M.list(html);
  assert.strictEqual(l.items.length, 1);
  assert.strictEqual(l.page, 2);
  assert.strictEqual(l.last, 415);
  assert.deepStrictEqual(M.list(''), { items: [], page: 1, last: 1 });
});

test('works: an episode and its series count once', () => {
  const items = M.cards(card('a1a1a1', 'مسلسل البئر الأسود الحلقة 2') + card('a2a2a2', 'مسلسل البئر الأسود الحلقة 1') + card('a3a3a3', 'مسلسل البئر الأسود كامل') + card('b1b1b1', 'مشاهدة فيلم Z 2020 مترجم'));
  assert.deepStrictEqual(M.works(items).map((x) => x.id), ['a1a1a1', 'a3a3a3', 'b1b1b1']);
});

const seriesPage = (active = '') => `<html><head><title>مسلسل البئر الأسود</title>
<meta property="og:image" content="https://vid.mycima.cc/uploads/thumbs/27f91beaf-1.jpg" /></head><body>
<h1>مسلسل البئر الأسود الحلقة 2 الثانية يوتيوب</h1>
<div class="Tab"><button class="tablinks active" onclick="openCity(event, 'Season1')">الموسم 1</button><button class="tablinks" onclick="openCity(event, 'Season2')">الموسم 2</button></div>
<div class="SeasonsEpisodesMain"><div class="Tab">
<div id="Season1" class="tabcontent" ><ul><a href="https://vid.mycima.cc/watch.php?vid=e2e79ff97" class="${active === 'e2e79ff97' ? 'active' : ''}" title="مسلسل البئر الأسود الحلقة 2">الحلقة 2 </a><a href="https://vid.mycima.cc/watch.php?vid=1e21ad9bd" class="" title="مسلسل البئر الأسود الحلقة 1">الحلقة 1 </a></ul></div>
<div id="Season2" class="tabcontent" ><ul><a href="https://vid.mycima.cc/watch.php?vid=2b2b2b2b2" class="" title="مسلسل البئر الأسود الموسم الثاني الحلقة 1">الحلقة 1 </a></ul></div>
</div></div>
<div class="pm-video-description"><div itemprop="description"><p>قصة المسلسل: شاب يعود لقريته.</p><p>فريق التمثيل:أونور تونا وأوزجي تورير</p><p><a href="//vid.mycima.cc/uploads/articles/1eaaba2a.jpg"><img src="//vid.mycima.cc/uploads/articles/1eaaba2a.jpg" width="200"></a></p></div>
<div class="video-info-container"><div class="info-row"><div class="info-label">الاقسام</div><div class="info-value"><a href="#">مسلسلات</a> <a href="#">مسلسلات تركية</a></div></div></div></div></body></html>`;

test('details: a series page names its seasons, episodes (oldest first) and the series by its first episode', () => {
  const d = M.details(seriesPage('e2e79ff97'), 'https://vid.mycima.cc/watch.php?vid=e2e79ff97');
  assert.strictEqual(d.kind, 'show');
  assert.strictEqual(d.title, 'البئر الأسود');
  assert.strictEqual(d.show, '1e21ad9bd');
  assert.strictEqual(d.episode, 'e2e79ff97');
  assert.strictEqual(d.number, 2);
  assert.deepStrictEqual(d.seasons.map((s) => [s.name, s.episodes.map((e) => e.number)]), [['الموسم 1', [1, 2]], ['الموسم 2', [1]]]);
  assert.strictEqual(d.story, 'قصة المسلسل: شاب يعود لقريته.');
  assert.strictEqual(d.cast, 'أونور تونا وأوزجي تورير');
  assert.strictEqual(d.poster, 'https://vid.mycima.cc/uploads/articles/1eaaba2a.jpg');
  assert.strictEqual(d.thumb, 'https://vid.mycima.cc/uploads/thumbs/27f91beaf-1.jpg');
  assert.deepStrictEqual(d.cats, ['مسلسلات', 'مسلسلات تركية']);
});

test('details: a film has no seasons; the search-engine blurb is not shown as its story', () => {
  const html = `<h1>مشاهدة فيلم I Play Rocky 2026 مترجم</h1><div itemprop="description"><p>مشاهدة وتنزيل فيلم "I Play Rocky" مترجم اون لاين كامل يوتيوب</p></div><div class="video-info-container">`;
  const d = M.details(html, 'https://vid.mycima.cc/watch.php?vid=75b7d3ce0');
  assert.strictEqual(d.kind, 'movie');
  assert.strictEqual(d.id, '75b7d3ce0');
  assert.strictEqual(d.title, 'I Play Rocky 2026');
  assert.strictEqual(d.year, '2026');
  assert.strictEqual(d.lang, 'مترجم');
  assert.strictEqual(d.story, '');
  assert.deepStrictEqual(M.details('', '').seasons, []);
});

test('servers: the player page\'s iframe, and Mixdrop from the downloads page', () => {
  const embed = '<div id="video_player_container"><iframe src="https://vipserver.liiivideo.com/embed-3zqzqzt86ms6.html" scrolling="no"></iframe></div>';
  assert.strictEqual(M.embedFrame(embed), 'https://vipserver.liiivideo.com/embed-3zqzqzt86ms6.html');
  assert.strictEqual(M.embedFrame('<html></html>'), '');
  const dl = '<a href="https://vipserver.liiivideo.com/d/3zqzqzt86ms6.html">x</a><a href="https://mixdrop.top/f/jddnqe43b7okdvr?download">y</a><a href="https://hgcloud.to/d/jwe68uhxjodk">z</a>';
  assert.deepStrictEqual(M.downloadServers(dl), [{ name: 'Mixdrop', page: 'https://mixdrop.top/e/jddnqe43b7okdvr' }]);
  assert.deepStrictEqual(M.downloadServers(''), []);
});

test('video file: from the packed setup of a server page, and Mixdrop\'s wurl', () => {
  const packed = `<script>eval(function(p,a,c,k,e,d){while(c--)if(k[c])p=p.replace(new RegExp('\\\\b'+c.toString(a)+'\\\\b','g'),k[c]);return p}('0:"1"',36,2,'file|https://cdn.example.cc/hls2/a_,l,h,.urlset/master.m3u8?t=abc&s=1'.split('|'),0,{}))</script>`;
  assert.strictEqual(M.unpack(packed), 'file:"https://cdn.example.cc/hls2/a_,l,h,.urlset/master.m3u8?t=abc&s=1"');
  assert.deepStrictEqual(M.mediaIn(packed), { url: 'https://cdn.example.cc/hls2/a_,l,h,.urlset/master.m3u8?t=abc&s=1', kind: 'hls' });
  assert.deepStrictEqual(M.mediaIn('<script>MDCore.wurl = "//a-delivery.mxcontent.net/v/x.mp4?s=1";</script>'), { url: 'https://a-delivery.mxcontent.net/v/x.mp4?s=1', kind: 'file' });
  assert.strictEqual(M.mediaIn('Video embed restricted for this domain'), null);
  assert.strictEqual(M.mediaIn(''), null);
});

test('addresses of lists and search', () => {
  assert.strictEqual(M.listAddress('movies', 1), 'https://vid.mycima.cc/movies.php');
  assert.strictEqual(M.listAddress('series', 3), 'https://vid.mycima.cc/all-series.php?page=3');
  assert.strictEqual(M.listAddress('movies', 2, 'all-english-movies'), 'https://vid.mycima.cc/category.php?cat=all-english-movies&page=2&order=DESC');
  assert.strictEqual(M.searchAddress('dune part', 2), 'https://vid.mycima.cc/search.php?keywords=dune%20part&page=2');
});
