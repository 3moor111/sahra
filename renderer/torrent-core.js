/* What the torrent side of the local server and the player agree on, with no sockets in it, so it runs in
 * node tests. The torrent itself lives in main.js (WebTorrent); this is the magnet it is given, which file of
 * the torrent to play, what to show while it downloads, and what to say when nothing comes.
 *
 * Used by main.js (the server) and renderer/library.js (the player). */
const TorrentCore = (() => {
  const str = (v, n = 300) => (typeof v === 'string' ? v.slice(0, n) : '');
  // What a browser's <video> can play. A torrent's largest file is often a film; its extras are not.
  const VIDEO = /\.(mp4|m4v|webm|mkv|mov|avi|ogv|ts)$/i;
  const TYPES = { mp4: 'video/mp4', m4v: 'video/mp4', webm: 'video/webm', mkv: 'video/x-matroska', mov: 'video/quicktime', avi: 'video/x-msvideo', ogv: 'video/ogg', ts: 'video/mp2t' };

  /** A BitTorrent info hash as hex (40) or base32 (32), or ''. */
  function infoHash(v) {
    const h = str(v, 60).trim();
    if (/^[0-9a-f]{40}$/i.test(h)) return h.toLowerCase();
    if (/^[a-z2-7]{32}$/i.test(h)) return h.toLowerCase();
    return '';
  }

  /** The magnet the client is given: the hash, the torrent's name, and any trackers the addon named. */
  function magnet(hash, { name, sources } = {}) {
    const h = infoHash(hash);
    if (!h) return '';
    const q = new URLSearchParams();
    if (str(name, 200)) q.set('dn', str(name, 200));
    for (const tr of Array.isArray(sources) ? sources.slice(0, 12) : []) {
      const t = str(tr, 300).trim();
      if (/^(udp|wss?|https?):\/\//i.test(t)) q.append('tr', t);
    }
    return `magnet:?xt=urn:btih:${h}${q.toString() ? '&' + q.toString() : ''}`;
  }

  /** The file to play: the largest video, or the largest file when nothing looks like video.
   *  files: [{ name, length }] -> { index, name, length } or null. */
  function pickFile(files) {
    const list = (Array.isArray(files) ? files : []).map((f, i) => ({ index: i, name: str(f && f.name, 300), length: Number(f && f.length) || 0 }))
      .filter((f) => f.length > 0);
    if (!list.length) return null;
    const video = list.filter((f) => VIDEO.test(f.name));
    const from = video.length ? video : list;
    return from.reduce((best, f) => (f.length > best.length ? f : best), from[0]);
  }

  /** The type the player is told, from the file's name. */
  const videoType = (name) => TYPES[(String(name || '').split('.').pop() || '').toLowerCase()] || 'application/octet-stream';

  /** '/torrent/<hash>/<index>' -> { hash, index }; index null when the address names no file. */
  function parsePath(pathname) {
    const m = /^\/torrent\/([^/]+)(?:\/([^/]+))?\/?$/.exec(String(pathname || ''));
    if (!m) return null;
    const hash = infoHash(m[1]);
    if (!hash) return null;
    const i = m[2] === undefined ? null : Number(m[2]);
    return { hash, index: Number.isInteger(i) && i >= 0 ? i : null };
  }

  const path = (hash, index) => `/torrent/${infoHash(hash)}${Number.isInteger(index) && index >= 0 ? '/' + index : ''}`;

  /** What the client says about a torrent, in the few numbers the screen shows. Accepts a snapshot so it can
   *  be tested: { numPeers, progress, downloadSpeed, downloaded, length, ready, metadata } */
  function state(t) {
    const s = t && typeof t === 'object' ? t : {};
    const peers = Number(s.numPeers) || 0;
    const progress = Math.max(0, Math.min(1, Number(s.progress) || 0));
    return {
      peers,
      progress,
      percent: Math.round(progress * 100),
      speed: Math.max(0, Number(s.downloadSpeed) || 0),
      downloaded: Math.max(0, Number(s.downloaded) || 0),
      length: Math.max(0, Number(s.length) || 0),
      ready: !!s.ready,
      metadata: !!s.metadata,
    };
  }

  /**
   * What to tell the person, as a key the screen turns into a sentence.
   * 'downloaded' when the whole torrent is here, 'buffering' while bytes come in (or before any have),
   * 'noPeers' when nothing connected after a while, 'dead' when even the torrent's description never arrived.
   * waited: seconds since the torrent was added.
   */
  function phase(st, waited) {
    const s = state(st);
    const t = Number(waited) || 0;
    if (!s.metadata && t > 25) return 'dead';
    if (s.ready && s.progress >= 0.99) return 'downloaded';
    if (s.downloaded > 0) return 'buffering';
    if (!s.peers && t > 12) return 'noPeers';
    return 'buffering';
  }

  const api = { infoHash, magnet, pickFile, videoType, parsePath, path, state, phase, VIDEO };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  return api;
})();
