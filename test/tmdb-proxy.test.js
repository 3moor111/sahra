// server/tmdb-proxy.js: only allowed TMDB paths, the key stays on the server, cache and rate limit.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const TmdbProxy = require('../server/tmdb-proxy.js');

function fakeRes() {
  const r = { status: 0, headers: {}, body: '' };
  r.writeHead = (s, h) => { r.status = s; Object.assign(r.headers, h || {}); };
  r.end = (b) => { r.body = b === undefined ? '' : String(b); };
  return r;
}
function fakeFetch(status = 200, body = '{"results":[]}') {
  const f = async (url, opts) => { f.calls.push({ url, opts }); return { status, text: async () => body }; };
  f.calls = [];
  return f;
}
const get = (url) => ({ method: 'GET', url });

test('clean: allowed paths keep only known params; api_key and unknown ones are dropped', () => {
  const p = TmdbProxy.create({ key: 'k', fetchImpl: fakeFetch() });
  assert.equal(p.clean('/tmdb/3/search/movie?query=Dune&api_key=evil&language=ar&foo=1'), 'search/movie?language=ar&query=Dune&include_adult=false');
  assert.equal(p.clean('/tmdb/3/trending/tv/day?language=en-US'), 'trending/tv/day?language=en-US');
  assert.equal(p.clean('/tmdb/3/movie/550/watch/providers'), 'movie/550/watch/providers');
  assert.equal(p.clean('/tmdb/3/search/person?query=Nolan'), 'search/person?query=Nolan&include_adult=false');
  assert.equal(p.clean('/tmdb/3/person/525/combined_credits'), 'person/525/combined_credits');
  assert.equal(p.clean('/tmdb/3/person/525'), null);
  assert.equal(p.clean('/tmdb/3/account/123'), null);
  assert.equal(p.clean('/tmdb/3/movie/550/../../account'), null);
  assert.equal(p.clean('/tmdb/3/authentication/token/new'), null);
});

test('no key on the server: 503 and nothing is fetched', async () => {
  const f = fakeFetch();
  const p = TmdbProxy.create({ key: '', fetchImpl: f });
  const res = fakeRes();
  await p.handle(get('/tmdb/3/trending/movie/day'), res, '1.1.1.1');
  assert.equal(res.status, 503);
  assert.equal(f.calls.length, 0);
  assert.equal(p.enabled(), false);
});

test('a v3 key goes in the upstream query and never in the answer; answers are cached', async () => {
  const f = fakeFetch(200, '{"results":[{"id":1}]}');
  const p = TmdbProxy.create({ key: 'SECRETKEY123', fetchImpl: f });
  const a = fakeRes(), b = fakeRes();
  await p.handle(get('/tmdb/3/trending/movie/day?language=en-US'), a, '1.1.1.1');
  await p.handle(get('/tmdb/3/trending/movie/day?language=en-US'), b, '1.1.1.2');
  assert.equal(a.status, 200);
  assert.equal(a.headers['access-control-allow-origin'], '*');
  assert.ok(f.calls[0].url.startsWith('https://api.themoviedb.org/3/trending/movie/day?language=en-US&api_key=SECRETKEY123'));
  assert.equal(f.calls.length, 1);
  assert.equal(b.headers['x-cache'], 'hit');
  assert.ok(!a.body.includes('SECRETKEY123') && !JSON.stringify(a.headers).includes('SECRETKEY123'));
});

test('a v4 read token goes in the Authorization header, not the URL', async () => {
  const f = fakeFetch();
  const token = 'eyJ' + 'a'.repeat(120);
  const p = TmdbProxy.create({ key: token, fetchImpl: f });
  await p.handle(get('/tmdb/3/genre/movie/list'), fakeRes(), '1.1.1.1');
  assert.ok(!f.calls[0].url.includes(token));
  assert.equal(f.calls[0].opts.headers.authorization, `Bearer ${token}`);
});

test('a wrong key upstream (401) answers 503 no-key; other errors 502; not cached', async () => {
  const p = TmdbProxy.create({ key: 'k', fetchImpl: fakeFetch(401, '{"status_message":"Invalid API key"}') });
  const res = fakeRes();
  await p.handle(get('/tmdb/3/search/tv?query=x'), res, '1.1.1.1');
  assert.equal(res.status, 503);
  assert.ok(!res.body.includes('Invalid'));
  const q = TmdbProxy.create({ key: 'k', fetchImpl: fakeFetch(500, 'oops') });
  const r2 = fakeRes();
  await q.handle(get('/tmdb/3/search/tv?query=x'), r2, '1.1.1.1');
  assert.equal(r2.status, 502);
});

test('only GET; one address gets a fair share per minute', async () => {
  const f = fakeFetch();
  const p = TmdbProxy.create({ key: 'k', fetchImpl: f, now: () => 1000 });
  const post = fakeRes();
  await p.handle({ method: 'POST', url: '/tmdb/3/search/movie' }, post, 'x');
  assert.equal(post.status, 405);
  let last;
  for (let i = 0; i < 95; i++) { last = fakeRes(); await p.handle(get(`/tmdb/3/search/movie?query=q${i}`), last, '9.9.9.9'); }
  assert.equal(last.status, 429);
  const other = fakeRes();
  await p.handle(get('/tmdb/3/search/movie?query=zzz'), other, '8.8.8.8');
  assert.equal(other.status, 200);
});
