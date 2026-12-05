// Playback sync in the app (renderer/room.js + syncRate from renderer/player.js), run in a vm with stubs:
// server clock from pongs, small drift closed by speed, big drift jumps, host speed followed.
const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const dir = path.join(__dirname, '..', 'renderer');

function load() {
  const ctx = {
    console, setTimeout, clearTimeout, setInterval, clearInterval, Math, JSON, Date, Number, Array, Promise, Object, String,
    document: { addEventListener() {} }, window: { addEventListener() {} }, $: () => null,
    settings: { get: () => ({ turn: '' }) },
    t: (k, p) => k + (p ? JSON.stringify(p) : ''),
  };
  vm.createContext(ctx);
  const player = fs.readFileSync(path.join(dir, 'player.js'), 'utf8');
  vm.runInContext(player.match(/function syncRate[\s\S]*?\r?\n}\r?\n/)[0] + ';this.syncRate=syncRate;', ctx);
  vm.runInContext(fs.readFileSync(path.join(dir, 'room.js'), 'utf8').split('/* Room activity pulse')[0] + ';this.Room=Room;', ctx);
  return ctx;
}

/** A fake player: time advances by 2 s × rate per heartbeat. */
function fakePlayer(ctx, start) {
  const v = { time: start, paused: false, rate: 1, seeks: 0 };
  const adapter = {
    state: () => ({ time: v.time, paused: v.paused, rate: v.rate, live: false }),
    apply(c) { if (c.time !== undefined) { v.time = c.time; v.seeks++; } },
    setSyncRate(base, nudge, ahead = 0) { this.syncBase = nudge ? base : null; v.rate = ctx.syncRate(base, nudge, ahead); },
  };
  ctx.Player = { adapter, kind: 'media' };
  return { v, adapter };
}

let ctx, Room;
beforeEach(() => { ctx = load(); Room = ctx.Room; Room.source = { kind: 'media' }; });

test('clock offset: the shortest round trip wins', () => {
  let fakeNow = 1e12;
  ctx.Date = { now: () => fakeNow };
  const TRUE = 5000;
  Room.clockSamples = [];
  for (const [up, down] of [[180, 20], [40, 260], [12, 14], [90, 90], [300, 30]]) {
    const sent = fakeNow; fakeNow += up; const srv = fakeNow + TRUE; fakeNow += down;
    Room.onPong({ t: sent, now: srv });
  }
  assert.ok(Math.abs(Room.clockOffset - TRUE) <= 2, `offset ${Room.clockOffset}`);
  Room.onPong({ t: fakeNow - 20000, now: 1 }); // a 20 s trip is ignored
  assert.ok(Math.abs(Room.clockOffset - TRUE) <= 2);
  Room.onPong({ now: 1 }); // old server: no t
  assert.equal(Room.clockSamples.length, 5);
});

test('0.7 s drift closes by speed, without a jump, then back to normal speed', () => {
  Room.clockOffset = 0;
  const { v, adapter } = fakePlayer(ctx, 50.7);
  let hostT = 50, maxRate = 1, minRate = 1;
  for (let s = 0; s < 30; s++) {
    Room.applyState({ paused: false, time: hostT, rate: 1, at: Date.now() }, true);
    maxRate = Math.max(maxRate, v.rate); minRate = Math.min(minRate, v.rate);
    hostT += 2; v.time += 2 * v.rate;
  }
  assert.equal(v.seeks, 0);
  assert.ok(Math.abs(v.time - hostT) < 0.08, `left ${v.time - hostT}`);
  assert.ok(minRate >= 0.95 && maxRate <= 1.05, `${minRate}–${maxRate}`);
  assert.equal(v.rate, 1);
  assert.equal(adapter.syncBase, null);
});

test('big drift jumps; host speed followed; no nudge while paused', () => {
  Room.clockOffset = 0;
  const { v, adapter } = fakePlayer(ctx, 10);
  Room.applyState({ paused: false, time: 200, rate: 1, at: Date.now() }, true);
  assert.equal(v.seeks, 1);
  assert.ok(Math.abs(v.time - 200) < 0.05);
  Room.applyState({ paused: false, time: 200, rate: 1.5, at: Date.now() }, true);
  assert.equal(v.rate, 1.5);
  Room.applyState({ paused: true, time: 200.5, rate: 1, at: Date.now() }, true);
  assert.equal(v.rate, 1);
  adapter.syncBase = 1.25; v.rate = 1.29;
  assert.equal(Room.baseRate(adapter.state()), 1.25, 'heartbeat sends the chosen speed, not the nudge');
});

test('while loading after a jump: no new jump for up to 10 s', () => {
  Room.clockOffset = 0;
  const { v, adapter } = fakePlayer(ctx, 0);
  adapter.state = () => ({ time: v.time, paused: false, rate: 1, live: false, waiting: true });
  Room.applyState({ paused: false, time: 100, rate: 1, at: Date.now() }, true);
  assert.equal(v.seeks, 0, 'left alone while waiting');
  Room.waitingSince = Date.now() - 11000;
  Room.applyState({ paused: false, time: 100, rate: 1, at: Date.now() }, true);
  assert.equal(v.seeks, 1, 'gives up waiting after 10 s');
});

test('host tools and control rights', () => {
  Room.id = 'me'; Room.code = 'ABCDEF'; Room.hostId = 'h';
  Room.members = [{ id: 'h', host: true }, { id: 'me' }];
  Room.guestControl = false;
  assert.equal(Room.canControl, false);
  Room.members[1].control = true; // the host granted me control
  assert.equal(Room.canControl, true);
  Room.members[1].control = false; Room.guestControl = true;
  assert.equal(Room.canControl, true);
  const sent = [];
  Room.send = (m) => sent.push(m);
  Room.kick('x'); Room.setLocked(1); Room.grant('x', 0); Room.promote('x');
  assert.deepEqual(JSON.parse(JSON.stringify(sent)), [{ type: 'kick', id: 'x' }, { type: 'lock', locked: true }, { type: 'grant', id: 'x', control: false }, { type: 'promote', id: 'x' }]);
});

test('server refusals shown in the person\'s language; old servers\' English kept', () => {
  assert.equal(Room.errorText({ code: 'locked', message: 'This room is locked.' }), 'room.locked');
  assert.equal(Room.errorText({ code: 'rate' }), 'room.rate');
  assert.equal(Room.errorText({ message: 'Room not found' }), 'room.notFound');
  assert.equal(Room.errorText({ code: 'something-new', message: 'Plain text' }), 'Plain text');
});
