// The loading picture over a YouTube video (sahraYtLoading), and what Android's copy of the page script must carry out.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\r\n/g, '\n'); // Windows checkouts
const part = (src, from) => { const a = src.indexOf(from); assert.ok(a >= 0, from); return src.slice(a, src.indexOf('\n}\n', a) + 2); };

test('the loading picture is the same on the computer and on Android', () => {
  const name = 'function sahraYtLoading(';
  assert.equal(part(read('webview-preload.js'), name), part(read('mobile/webview-inject.js'), name));
});

test("Android carries out Sahra's own presses on a YouTube video (chapters, the small player)", () => {
  const src = read('mobile/webview-inject.js');
  const at = src.indexOf("channel === 'wt-do' && cmd && YT_EMBED");
  assert.ok(at > 0);
  for (const op of ['play', 'pause', 'seek', 'muted', 'rate']) assert.ok(src.slice(at, at + 900).includes(`cmd.op === '${op}'`), op);
});

test("a room and the history keep the plain address, without this device's language", () => {
  const src = read('renderer/player.js');
  const line = (n) => src.match(new RegExp(`^const ${n} = .*$`, 'm'))[0];
  const { ytHl, noHl } = new Function('YouTube', `${line('ytHl')}\n${line('noHl')}\nreturn { ytHl, noHl };`)({ lang: () => 'ar' });
  const url = 'https://www.youtube.com/embed/aircAruvnKk?autoplay=1&start=200';
  assert.equal(ytHl(url), url + '&hl=ar');
  assert.equal(noHl(ytHl(url)), url);
  assert.equal(ytHl('https://example.com/a?b=1'), 'https://example.com/a?b=1');
  assert.equal(noHl('https://example.com/a?b=1&hl=ar'), 'https://example.com/a?b=1&hl=ar');
});
