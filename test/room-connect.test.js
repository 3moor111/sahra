// Opening the room connection: a hanging connection must not hold the person up (renderer/room.js connect).
const { test, mock } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const src = fs.readFileSync(path.join(__dirname, '..', 'renderer', 'room.js'), 'utf8');

function setup({ onLine = true } = {}) {
  const made = [], toasts = [];
  class WS {
    constructor() { this.readyState = 0; this.closed = false; made.push(this); }
    close() { this.closed = true; }
    send() {}
    say(m) { this.onmessage?.({ data: JSON.stringify(m) }); }
  }
  const box = { textContent: '', classList: { hidden: false, add() { this.hidden = true; } } };
  const ctx = {
    document: { addEventListener() {}, hidden: false }, window: { addEventListener() {} }, navigator: { onLine },
    localStorage: { getItem: () => null, setItem() {} }, console, URLSearchParams, WebSocket: WS,
    setTimeout: (...a) => setTimeout(...a), clearTimeout: (x) => clearTimeout(x), setInterval: (...a) => setInterval(...a), clearInterval: (x) => clearInterval(x),
    settings: { get: () => ({ server: 'wss://rooms.example' }) }, t: (k) => k, toast: (m) => { box.textContent = m; box.classList.hidden = false; toasts.push(m); }, $: () => box,
  };
  vm.createContext(ctx);
  vm.runInContext(src + '\n;globalThis.__Room = Room;', ctx);
  return { Room: ctx.__Room, made, toasts, box };
}
const hello = { type: 'hello', id: 'me', token: 'k', now: 0, features: [] };

test('a connection that hangs is closed and a new one made', async () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const { Room, made } = setup();
    const p = Room.connect();
    assert.equal(made.length, 1);
    mock.timers.tick(3000);
    assert.equal(made.length, 2);
    assert.equal(made[0].closed, true); // first closed: a browser opens one at a time to a server
    made[1].say(hello);
    await p;
    assert.equal(Room.ws, made[1]);
    mock.timers.tick(60000);
    assert.equal(made.length, 2); // no more are opened
    assert.equal(made[1].closed, false);
  } finally { mock.timers.reset(); }
});

test('an open connection is kept while its hello is on the way; "waking up" shows until then', async () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const { Room, made, toasts, box } = setup();
    const p = Room.connect();
    made[0].readyState = 1;
    mock.timers.tick(8000);
    assert.equal(made.length, 1);
    assert.deepEqual(toasts, ['room.waking']);
    made[0].say(hello);
    await p;
    assert.equal(Room.ws, made[0]);
    assert.equal(box.classList.hidden, true); // "waking up" goes away
  } finally { mock.timers.reset(); }
});

test('no internet is told at once; a refusal too; leaving stops the tries', async () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    let s = setup({ onLine: false });
    let p = s.Room.connect();
    s.made[0].onerror();
    await assert.rejects(p, /unreachable/);

    s = setup(); // online, but it breaks: twice more, then told
    p = s.Room.connect();
    s.made[0].onerror();
    mock.timers.tick(800);
    s.made[1].onclose();
    mock.timers.tick(800);
    s.made[2].onerror();
    await assert.rejects(p, /unreachable/);
    assert.equal(s.made.length, 3);

    s = setup();
    p = s.Room.connect();
    s.made[0].say({ type: 'error', code: 'busy', message: 'busy' });
    await assert.rejects(p, /busy/i);

    s = setup();
    p = s.Room.connect();
    s.Room.dropSocket();
    await assert.rejects(p);
    mock.timers.tick(60000);
    assert.equal(s.made.length, 1);
    assert.equal(s.made[0].closed, true);
  } finally { mock.timers.reset(); }
});
