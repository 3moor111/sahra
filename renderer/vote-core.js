/* Sahra "What do we watch tonight?" vote: title matching for the "where is it?" search and labels for suggestions.
 * No network. Loads as a <script> (window.SahraVote) or with require() in tests. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SahraVote = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /** Lowercase, no accents or Arabic marks, one spelling for letters people write either way, no "(2019)" or "[4K]". */
  function normTitle(s) {
    return String(s || '')
      .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
      .normalize('NFD').replace(/\p{M}/gu, '')
      .replace(/ـ/g, '') // tatweel
      .replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .trim();
  }

  /** Items (with `name`) whose title has every word of `q`: exact first, then starts-with, then the rest; shorter first. */
  function matchTitles(items, q, limit = 20) {
    const nq = normTitle(q);
    if (!nq) return [];
    const words = nq.split(' ');
    const out = [];
    for (const it of items || []) {
      const n = normTitle(it && it.name);
      if (!n || !words.every((w) => n.includes(w))) continue;
      // Whole words beat part of a word: "matrix" → "The Matrix" before "Matrixx".
      const rank = n === nq || n.replace(/^(the|a|an|al) /, '') === nq ? 0
        : n.startsWith(nq + ' ') ? 1 : (' ' + n + ' ').includes(' ' + nq + ' ') ? 2 : n.startsWith(nq) ? 3 : 4;
      out.push({ it, rank, len: n.length });
    }
    out.sort((a, b) => a.rank - b.rank || a.len - b.len);
    return out.slice(0, limit).map((x) => x.it);
  }

  /** Same rules as server/vote.js sourceKey (the same title, whatever the extra bits of its address). */
  function sourceKey(s) {
    if (!s) return '';
    if (s.kind === 'web') return s.yt ? 'yt:' + s.yt : 'web:' + s.url;
    if (s.kind === 'iptv') {
      if (s.streamId && s.host) return `iptv:${s.host}:${s.streamType || ''}:${s.streamId}`;
      return `iptvm:${s.ownerId || ''}:${String(s.title || '').toLowerCase()}`;
    }
    return s.kind + ':' + (s.url || s.videoId || s.title || '');
  }

  function badge(s) {
    if (!s) return 'link';
    if (s.kind === 'iptv') return 'iptv';
    if (s.yt) return 'youtube';
    try { if (/(^|\.)netflix\.com$/i.test(new URL(s.url).hostname)) return 'netflix'; } catch {}
    return 'link';
  }

  const netflixSearchUrl = (q) => 'https://www.netflix.com/search?q=' + encodeURIComponent(String(q || '').trim());

  return { normTitle, matchTitles, sourceKey, badge, netflixSearchUrl };
});
