/* What the local streaming server and the player agree on, with no sockets in it, so it runs in node tests.
 *
 * A stream an addon gives can be one Sahra's page cannot fetch: the addon asks for its own request headers
 * (behaviorHints.proxyHeaders) or the file is on another site that does not allow the page to read it (CORS).
 * So the player asks the small server in main.js instead, which makes the request itself with those headers
 * and passes the answer back - status, byte ranges and all.
 *
 * Used by main.js (the server) and renderer/library.js (the player). */
const StreamProxy = (() => {
  // Headers that would break the request or the answer if an addon (or a link) supplied them.
  const DROP = new Set(['host', 'connection', 'content-length', 'transfer-encoding', 'upgrade', 'keep-alive', 'te', 'trailer', 'accept-encoding']);
  const str = (v, n = 800) => (typeof v === 'string' ? v.slice(0, n) : '');

  /** Only header names and values that can be sent: no line breaks, none of the ones that break a request. */
  function cleanHeaders(headers) {
    const out = {};
    if (!headers || typeof headers !== 'object' || Array.isArray(headers)) return out;
    for (const [rawName, rawValue] of Object.entries(headers)) {
      const name = str(rawName, 60).trim();
      if (!name || !/^[A-Za-z0-9!#$%&'*+.^_`|~-]+$/.test(name) || DROP.has(name.toLowerCase())) continue;
      const value = str(Array.isArray(rawValue) ? rawValue.join(', ') : String(rawValue ?? '')).trim();
      if (!value || /[\r\n]/.test(value)) continue; // a line break in a value would end the header and start another
      out[name] = value;
    }
    return out;
  }

  /** The headers the addon asked for, out of its behaviorHints.proxyHeaders ({ request, response }). */
  const requestHeaders = (proxyHeaders) => cleanHeaders(proxyHeaders && proxyHeaders.request);
  const responseHeaders = (proxyHeaders) => cleanHeaders(proxyHeaders && proxyHeaders.response);

  /**
   * The address the player asks for: <base>/proxy?t=<token>&url=<stream>&h=<the addon's headers as JSON>.
   * '' when there is nothing to proxy (not an http(s) address).
   */
  function proxyUrl(base, token, url, proxyHeaders) {
    if (!/^https?:\/\//i.test(String(url || '')) || !base) return '';
    const q = new URLSearchParams({ t: String(token || ''), url: String(url) });
    const h = requestHeaders(proxyHeaders);
    const r = responseHeaders(proxyHeaders);
    if (Object.keys(h).length || Object.keys(r).length) q.set('h', JSON.stringify({ request: h, response: r }));
    return `${String(base).replace(/\/+$/, '')}/proxy?${q.toString()}`;
  }

  /** 'bytes=0-99' -> { start: 0, end: 99 }; 'bytes=100-' -> { start: 100, end: null }; 'bytes=-500' -> { suffix: 500 }.
   *  null when the header is not a byte range at all; { invalid: true } when it is one but says nothing usable. */
  function parseRange(value) {
    const m = /^bytes=(\d*)-(\d*)$/.exec(String(value || '').trim());
    if (!m) return null;
    const start = m[1], end = m[2];
    if (!start && !end) return { invalid: true };
    if (!start) return { suffix: Number(end) };
    return { start: Number(start), end: end === '' ? null : Number(end) };
  }

  /** A parsed range against the real size: the bytes to send, { unsatisfiable: true }, or null when the whole
   *  file is wanted (no range, or one that cannot be used). */
  function resolveRange(range, size) {
    if (!range || range.invalid) return null;
    const total = Number(size);
    if (!Number.isFinite(total) || total < 0) return null;
    if (range.suffix != null) {
      if (!Number.isFinite(range.suffix) || range.suffix <= 0) return { unsatisfiable: true };
      return { start: Math.max(0, total - range.suffix), end: total - 1 };
    }
    const end = range.end == null ? total - 1 : Math.min(range.end, total - 1);
    if (!Number.isFinite(range.start) || range.start >= total || end < range.start) return { unsatisfiable: true };
    return { start: range.start, end };
  }

  const contentRange = (r, size) => `bytes ${r.start}-${r.end}/${size}`;

  /** What a status means for the person watching: a dead link, a source that refuses us, the addon's fault,
   *  or Sahra's own server not answering. The player turns this into one sentence. */
  function failure(status) {
    const n = Number(status) || 0;
    if (!n) return 'unreachable';
    if (n === 401 || n === 403 || n === 407) return 'refused';
    if (n === 404 || n === 410) return 'gone';
    if (n === 408 || n === 504) return 'timeout';
    if (n === 429) return 'busy';
    if (n >= 500) return 'upstream';
    return 'failed';
  }

  const api = { cleanHeaders, requestHeaders, responseHeaders, proxyUrl, parseRange, resolveRange, contentRange, failure };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  return api;
})();
