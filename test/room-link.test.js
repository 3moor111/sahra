// Room links: the codes and passwords that Room.parseLink reads from a pasted or opened link.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const src = fs.readFileSync(path.join(__dirname, '..', 'renderer', 'room.js'), 'utf8');
const ctx = { document: { addEventListener() {}, hidden: false }, window: { addEventListener() {} }, navigator: {}, localStorage: { getItem() { return null; }, setItem() {} }, console, URLSearchParams, setTimeout, clearTimeout, setInterval, clearInterval };
vm.createContext(ctx);
vm.runInContext(src + '\n;globalThis.__Room = Room;', ctx);
const Room = ctx.__Room;

test('a bare code', () => {
  assert.deepEqual({ ...Room.parseLink(' k7m2qx ') }, { code: 'K7M2QX', password: '' });
});
test('the invite link, with and without a password', () => {
  assert.deepEqual({ ...Room.parseLink('https://sahra-rooms.onrender.com/r/K7M2QX') }, { code: 'K7M2QX', password: '' });
  assert.deepEqual({ ...Room.parseLink('https://sahra-rooms.onrender.com/r/k7m2qx#p=s%D8%B3r%201') }, { code: 'K7M2QX', password: 'sسr 1' });
});
test("the app's own link", () => {
  assert.deepEqual({ ...Room.parseLink('sahra://room/K7M2QX?p=abc') }, { code: 'K7M2QX', password: 'abc' });
  assert.deepEqual({ ...Room.parseLink('sahra://room/K7M2QX/') }, { code: 'K7M2QX', password: '' });
});
test('anything else is not a room', () => {
  for (const x of ['', 'hi', 'https://evil.example/x/K7M2QX', 'sahra://other/K7M2QX', 'K7']) assert.equal(Room.parseLink(x), null, x);
});
