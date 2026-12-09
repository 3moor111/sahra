// renderer/chattoasts.js: stack cap, notification tags, permission decision, capped queue.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { ChatToastStack, chatTag, shouldAskNotification, pushCapped, CHAT_TOAST_MAX, CHAT_QUEUE_MAX } = require('../renderer/chattoasts.js');

test('stack keeps at most 3 toasts, evicting the oldest', () => {
  const s = new ChatToastStack();
  const a = s.push('one');
  s.push('two');
  s.push('three');
  assert.equal(s.items.length, 3);
  const d = s.push('four');
  assert.equal(s.items.length, CHAT_TOAST_MAX);
  assert.deepEqual(s.items.map((x) => x.text), ['two', 'three', 'four']);
  assert.ok(!s.items.some((x) => x.id === a.id));
  assert.ok(d.id > a.id);
});

test('dismiss removes only that toast; clear empties', () => {
  const s = new ChatToastStack();
  const a = s.push('one');
  s.push('two');
  s.dismiss(a.id);
  assert.deepEqual(s.items.map((x) => x.text), ['two']);
  s.dismiss(9999); // unknown id: no-op
  assert.equal(s.items.length, 1);
  s.clear();
  assert.equal(s.items.length, 0);
});

test('notification tags are unique per message', () => {
  const a = chatTag(1, 1000);
  const b = chatTag(2, 1000);
  const c = chatTag(1, 1001);
  assert.ok(a.startsWith('sahra-chat-'));
  assert.notEqual(a, b);
  assert.notEqual(a, c);
  assert.notEqual(b, c);
});

test('permission is asked only while undecided and not yet asked this session', () => {
  assert.equal(shouldAskNotification('default', false), true);
  assert.equal(shouldAskNotification('default', true), false);
  assert.equal(shouldAskNotification('granted', false), false);
  assert.equal(shouldAskNotification('denied', false), false);
});

test('pushCapped holds at most the cap, oldest first out', () => {
  const q = [];
  for (let i = 0; i < CHAT_QUEUE_MAX + 2; i++) pushCapped(q, { type: 'chat', text: 'm' + i }, CHAT_QUEUE_MAX);
  assert.equal(q.length, CHAT_QUEUE_MAX);
  assert.equal(q[0].text, 'm2');
  assert.equal(q[q.length - 1].text, 'm' + (CHAT_QUEUE_MAX + 1));
});
