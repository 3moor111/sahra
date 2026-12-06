// "What do we watch tonight?": one voting round per room. Pure data, no sockets (server.js does the talking).
// A suggestion: { id, by, owner, ref, source, at }
//  - by: who suggested it; owner: whose app plays it (usually `by`; another member when suggesting their IPTV hit)
//  - ref: private to the owner's app (finds the item in its own catalog); never sent to anyone else
const crypto = require('crypto');

const LIMITS = { PER_PERSON: 3, PER_ROUND: 12 };

const newId = () => crypto.randomBytes(6).toString('hex');

function createRound() {
  return { id: newId(), suggestions: [], votes: new Map() };
}

/** A YouTube video id from a watch, youtu.be, Shorts, live or embed link, else ''. */
function ytId(url) {
  let u;
  try { u = new URL(url); } catch { return ''; }
  const h = u.hostname.toLowerCase().replace(/^(www|m|music)\./, '');
  let id = '';
  if (h === 'youtu.be') id = u.pathname.split('/')[1] || '';
  else if (h === 'youtube.com' || h === 'youtube-nocookie.com') {
    id = u.searchParams.get('v') || '';
    const m = !id && u.pathname.match(/^\/(?:shorts|live|embed|v)\/([^/?#]+)/);
    if (m) id = m[1];
  }
  return /^[\w-]{6,32}$/.test(id) ? id : '';
}

// Query parameters that only say where a link was shared from, not what it shows.
const TRACKING = /^(utm_\w+|trkid|tctx|fbclid|gclid|si|feature|ref|ref_src|igshid|mc_\w+)$/i;

/** One key per page: YouTube by video id, Netflix by title id (any country path), others without tracking bits. */
function webKey(url) {
  const yt = ytId(url);
  if (yt) return 'yt:' + yt;
  let u;
  try { u = new URL(url); } catch { return 'web:' + String(url || ''); }
  const host = u.hostname.toLowerCase().replace(/^(www|m)\./, '');
  const nf = /(^|\.)netflix\.com$/.test(host) && u.pathname.match(/^(?:\/[a-z]{2}(?:-[a-z]{2})?)?\/(?:title|watch)\/(\d+)/i);
  if (nf) return 'nf:' + nf[1];
  const q = [...u.searchParams].filter(([k]) => !TRACKING.test(k)).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return 'web:' + host + (u.port ? ':' + u.port : '') + u.pathname.replace(/\/+$/, '') + (q.length ? '?' + new URLSearchParams(q) : '');
}

/** The same title, whatever the extra bits of its address: used to refuse duplicates and to check the winner. */
function sourceKey(s) {
  if (!s) return '';
  if (s.kind === 'web') return s.yt ? 'yt:' + s.yt : webKey(s.url);
  if (s.kind === 'iptv') {
    if (s.streamId && s.host) return `iptv:${s.host}:${s.streamType || ''}:${s.streamId}`;
    return `iptvm:${s.ownerId || ''}:${String(s.title || '').toLowerCase()}`;
  }
  return s.kind + ':' + (s.url || s.videoId || s.title || '');
}

function addSuggestion(round, { by, owner, ref, source, at }) {
  const src = { ...source, ownerId: owner };
  if (round.suggestions.length >= LIMITS.PER_ROUND) return { ok: false, code: 'limit-round' };
  if (round.suggestions.filter((s) => s.by === by).length >= LIMITS.PER_PERSON) return { ok: false, code: 'limit-person' };
  const key = sourceKey(src);
  if (round.suggestions.some((s) => sourceKey(s.source) === key)) return { ok: false, code: 'duplicate' };
  const suggestion = { id: newId(), by, owner, ref: String(ref || '').slice(0, 40), source: src, at };
  round.suggestions.push(suggestion);
  return { ok: true, suggestion };
}

function removeSuggestion(round, sid) {
  const i = round.suggestions.findIndex((s) => s.id === sid);
  if (i < 0) return false;
  round.suggestions.splice(i, 1);
  for (const [m, v] of round.votes) if (v === sid) round.votes.delete(m);
  return true;
}

function castVote(round, memberId, sid) {
  if (sid === null || sid === undefined) { round.votes.delete(memberId); return true; }
  if (!round.suggestions.some((s) => s.id === sid)) return false;
  round.votes.set(memberId, sid);
  return true;
}

const votersOf = (round, sid) => [...round.votes].filter(([, v]) => v === sid).map(([m]) => m);

/** `pick` (any suggestion) overrules the votes. Otherwise most votes wins; a tie returns the tied ids. */
function decide(round, pick) {
  if (pick) { const w = round.suggestions.find((s) => s.id === pick); if (w) return { winner: w }; }
  if (round.suggestions.length === 1) return { winner: round.suggestions[0] };
  let best = -1, top = [];
  for (const s of round.suggestions) {
    const n = votersOf(round, s.id).length;
    if (n > best) { best = n; top = [s]; } else if (n === best) top.push(s);
  }
  return top.length === 1 ? { winner: top[0] } : { tie: top.map((s) => s.id) };
}

function publicState(round) {
  return {
    id: round.id,
    suggestions: round.suggestions.map((s) => ({ id: s.id, by: s.by, owner: s.owner, source: s.source, votes: votersOf(round, s.id) })),
  };
}

/** Same person, new connection id. */
function remapMember(round, from, to) {
  for (const s of round.suggestions) {
    if (s.by === from) s.by = to;
    if (s.owner === from) { s.owner = to; s.source.ownerId = to; }
  }
  if (round.votes.has(from)) { round.votes.set(to, round.votes.get(from)); round.votes.delete(from); }
}

/** They really left: their vote goes, and so do the IPTV titles only their app could play. */
function dropMember(round, memberId) {
  let changed = round.votes.delete(memberId);
  for (const s of round.suggestions.filter((x) => x.owner === memberId && x.source.kind === 'iptv')) changed = removeSuggestion(round, s.id) || changed;
  return changed;
}

function matchesWinner(source, winner) {
  return !!source && !!winner && sourceKey(source) === sourceKey(winner.source);
}

module.exports = { LIMITS, createRound, sourceKey, addSuggestion, removeSuggestion, castVote, decide, publicState, remapMember, dropMember, matchesWinner };
