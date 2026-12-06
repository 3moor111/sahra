// server/vote.js: the "What do we watch tonight?" round (suggestions, votes, winner), no network.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const V = require('../server/vote.js');

const yt = (id, extra = {}) => ({ kind: 'web', url: 'https://www.youtube.com/watch?v=' + id + (extra.q || ''), yt: id, title: 'YT ' + id });
const tv = (streamId) => ({ kind: 'iptv', title: 'Movie ' + streamId, host: 'tv.example.com', streamType: 'movies', streamId: String(streamId), ext: 'mp4' });
const add = (r, by, source, owner = by, ref = 'ref-' + by) => V.addSuggestion(r, { by, owner, ref, source, at: 1 });

test('limits: 3 per person, 12 per round', () => {
  const r = V.createRound();
  for (let i = 0; i < 3; i++) assert.equal(add(r, 'a', yt('a' + i)).ok, true);
  assert.deepEqual(add(r, 'a', yt('a3')), { ok: false, code: 'limit-person' });
  for (const p of ['b', 'c', 'd']) for (let i = 0; i < 3; i++) assert.equal(add(r, p, yt(p + i)).ok, true);
  assert.equal(r.suggestions.length, 12);
  assert.deepEqual(add(r, 'e', yt('e0')), { ok: false, code: 'limit-round' });
});

test('duplicate: same YouTube video or same IPTV stream', () => {
  const r = V.createRound();
  assert.equal(add(r, 'a', yt('abc')).ok, true);
  assert.deepEqual(add(r, 'b', yt('abc', { q: '&t=5' })), { ok: false, code: 'duplicate' });
  assert.equal(add(r, 'a', tv(9)).ok, true);
  assert.deepEqual(add(r, 'b', tv(9)), { ok: false, code: 'duplicate' });
});

test('votes: one per person, changeable, clearable', () => {
  const r = V.createRound();
  const s1 = add(r, 'a', yt('1')).suggestion.id, s2 = add(r, 'b', yt('2')).suggestion.id;
  assert.equal(V.castVote(r, 'a', s1), true);
  assert.equal(V.castVote(r, 'a', s2), true);
  const st = V.publicState(r);
  assert.deepEqual(st.suggestions.find((s) => s.id === s1).votes, []);
  assert.deepEqual(st.suggestions.find((s) => s.id === s2).votes, ['a']);
  assert.equal(V.castVote(r, 'a', 'nope'), false);
  assert.equal(V.castVote(r, 'a', null), true);
  assert.deepEqual(V.publicState(r).suggestions.find((s) => s.id === s2).votes, []);
});

test('decide: most votes, tie, pick overrules, no votes', () => {
  const r = V.createRound();
  const s1 = add(r, 'a', yt('1')).suggestion.id, s2 = add(r, 'b', yt('2')).suggestion.id, s3 = add(r, 'c', yt('3')).suggestion.id;
  assert.deepEqual(V.decide(r), { tie: [s1, s2, s3] });
  V.castVote(r, 'a', s1); V.castVote(r, 'b', s1); V.castVote(r, 'c', s2);
  assert.equal(V.decide(r).winner.id, s1);
  V.castVote(r, 'd', s2);
  assert.deepEqual(V.decide(r), { tie: [s1, s2] });
  assert.equal(V.decide(r, s3).winner.id, s3);
  const one = V.createRound();
  const only = add(one, 'a', yt('x')).suggestion.id;
  assert.equal(V.decide(one).winner.id, only);
  assert.deepEqual(V.decide(V.createRound()), { tie: [] });
});

test('no ref in the public state', () => {
  const r = V.createRound();
  add(r, 'a', yt('1'), 'a', 'secret-ref');
  assert.ok(!JSON.stringify(V.publicState(r)).includes('secret-ref'));
});

test('remapMember moves suggestions, ownership and votes', () => {
  const r = V.createRound();
  const s = add(r, 'a', tv(1)).suggestion.id;
  V.castVote(r, 'a', s);
  V.remapMember(r, 'a', 'a2');
  const sg = r.suggestions[0];
  assert.equal(sg.by, 'a2'); assert.equal(sg.owner, 'a2'); assert.equal(sg.source.ownerId, 'a2');
  assert.deepEqual(V.publicState(r).suggestions[0].votes, ['a2']);
});

test('dropMember removes their IPTV suggestions and vote, keeps web ones', () => {
  const r = V.createRound();
  add(r, 'a', tv(1)); const w = add(r, 'a', yt('w')).suggestion.id;
  const other = add(r, 'b', yt('b')).suggestion.id;
  V.castVote(r, 'a', other); V.castVote(r, 'b', w);
  assert.equal(V.dropMember(r, 'a'), true);
  assert.deepEqual(r.suggestions.map((s) => s.id), [w, other]);
  assert.deepEqual(V.publicState(r).suggestions.find((s) => s.id === other).votes, []);
  assert.deepEqual(V.publicState(r).suggestions.find((s) => s.id === w).votes, ['b']);
});

test('removeSuggestion drops its votes', () => {
  const r = V.createRound();
  const s = add(r, 'a', yt('1')).suggestion.id;
  V.castVote(r, 'b', s);
  assert.equal(V.removeSuggestion(r, s), true);
  assert.equal(r.votes.size, 0);
  assert.equal(V.removeSuggestion(r, s), false);
});

test('matchesWinner and sourceKey', () => {
  const r = V.createRound();
  const w = add(r, 'a', yt('abc')).suggestion;
  assert.equal(V.matchesWinner(yt('abc', { q: '&x=1' }), w), true);
  const t = add(r, 'b', tv(1)).suggestion;
  assert.equal(V.matchesWinner(tv(2), t), false);
  assert.equal(V.matchesWinner({ ...tv(1), ownerId: 'b' }, t), true);
  const m3u = { kind: 'iptv', title: 'Film', relayOnly: true };
  const m = add(r, 'c', m3u).suggestion;
  assert.equal(V.matchesWinner({ ...m3u, ownerId: 'c' }, m), true);
  assert.equal(V.sourceKey({ kind: 'web', url: 'https://x.com/a' }), 'web:x.com/a');
});

test('duplicate: the same link with tracking bits, a Shorts link or a Netflix country path', () => {
  const r = V.createRound();
  const web = (url) => ({ kind: 'web', url, title: url });
  assert.equal(add(r, 'a', web('https://www.netflix.com/title/80100172?trkid=123&tctx=0')).ok, true);
  assert.deepEqual(add(r, 'b', web('https://www.netflix.com/eg-en/title/80100172')), { ok: false, code: 'duplicate' });
  assert.equal(add(r, 'a', yt('abcdEFG1234')).ok, true);
  assert.deepEqual(add(r, 'b', web('https://youtube.com/shorts/abcdEFG1234?si=x')), { ok: false, code: 'duplicate' });
  assert.equal(add(r, 'c', web('https://example.com/page?id=1&utm_source=x#top')).ok, true);
  assert.deepEqual(add(r, 'd', web('https://example.com/page/?id=1')), { ok: false, code: 'duplicate' });
  assert.equal(add(r, 'd', web('https://example.com/page?id=2')).ok, true, 'a different id is a different page');
});
