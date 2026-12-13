// WATCH IT: its website's Continue watching row goes straight to the player (#/details/shows/170/play);
// Sahra sends that tap to the show's page (#/details/shows/170) instead, as WATCH IT's own app does.
// Runs the part of webview-preload.js that the page gets (the same code the Android build copies) in jsdom.
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

let jsdom = null;
try { jsdom = require('jsdom'); } catch { try { if (process.env.SAHRA_JSDOM) jsdom = require(process.env.SAHRA_JSDOM); } catch {} }
const src = fs.readFileSync(path.join(__dirname, '..', 'webview-preload.js'), 'utf8');
const A = '// ---- watchit details start ----', B = '// ---- watchit details end ----';
const part = src.slice(src.indexOf('\n', src.indexOf(A)) + 1, src.indexOf(B));
const open = [];
after(() => { for (const w of open) try { w.close(); } catch {} });
const tick = (ms = 20) => new Promise((r) => setTimeout(r, ms));

function page(hash, host = 'www.watchit.com') {
  const { JSDOM } = jsdom;
  const dom = new JSDOM('<!doctype html><body><a id="cw" href="#/details/shows/170/play">Continue</a><a id="ep" href="#/details/shows/170/play?episode=3">Episode 3</a><a id="other" href="#/details/shows/99/play">Other</a><a id="movie" href="#/details/movies/55/play">Movie</a></body>', { url: `https://${host}/${hash}`, runScripts: 'outside-only' });
  open.push(dom.window);
  dom.window.eval(`${part}\nsahraWatchitDetails();`);
  return dom.window;
}
const click = (w, id) => w.document.getElementById(id).dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
const skip = !jsdom && 'jsdom is not installed';

test('the Android build can copy the WATCH IT part (markers in webview-preload.js)', () => {
  assert.ok(src.indexOf(A) > 0 && src.indexOf(B) > src.indexOf(A));
  assert.ok(part.includes('function sahraWatchitDetails'));
  assert.ok(fs.readFileSync(path.join(__dirname, '..', 'mobile', 'build-web.js'), 'utf8').includes(A));
});

test('a Continue watching link from the home page opens the show page, and Back returns home', { skip }, async () => {
  const w = page('#/home');
  click(w, 'cw');
  await tick();
  assert.equal(w.location.hash, '#/details/shows/170');
  w.history.back();
  await tick(50);
  assert.equal(w.location.hash, '#/home', 'Back returns to the list');
  click(w, 'movie');
  await tick();
  assert.equal(w.location.hash, '#/details/movies/55', 'movies too');
});

test('the site moving to the player by itself (router) is swapped for the show page', { skip }, async () => {
  const w = page('#/home');
  w.history.pushState({}, '', '#/details/shows/170/play');
  await tick();
  assert.equal(w.location.hash, '#/details/shows/170');
  w.history.back();
  await tick(50);
  assert.equal(w.location.hash, '#/home', 'the player step was swapped, so Back returns to the list');
  w.location.hash = '#/home';
  await tick();
  w.location.hash = '#/details/shows/99/play';
  await tick();
  assert.equal(w.location.hash, '#/details/shows/99', 'a plain hash change as well');
});

test('Play on the show page itself still plays, and so do its episodes', { skip }, async () => {
  const w = page('#/details/shows/170');
  click(w, 'cw');
  await tick();
  assert.equal(w.location.hash, '#/details/shows/170/play');
  w.history.pushState({}, '', '#/details/shows/170/play?episode=4');
  await tick();
  assert.equal(w.location.hash, '#/details/shows/170/play?episode=4', 'next episode from the player');
  const v = page('#/details/shows/170');
  v.history.pushState({}, '', '#/details/shows/170/play');
  await tick();
  assert.equal(v.location.hash, '#/details/shows/170/play');
});

test('another show\'s player from a show page goes to that show\'s page', { skip }, async () => {
  const w = page('#/details/shows/170');
  click(w, 'other');
  await tick();
  assert.equal(w.location.hash, '#/details/shows/99');
});

test('a player address opened directly still plays, and other sites are left alone', { skip }, async () => {
  const w = page('#/details/shows/170/play');
  await tick();
  assert.equal(w.location.hash, '#/details/shows/170/play');
  const o = page('#/home', 'www.example.com');
  click(o, 'cw');
  await tick();
  assert.equal(o.location.hash, '#/details/shows/170/play');
});
