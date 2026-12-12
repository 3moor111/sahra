/* IPTV playlists: Xtream Codes API (server + username + password) and plain M3U URLs.
 * Same model as IPTV Smarters: Live TV / Movies (VOD) / Series, each split into categories. */
class IPTV {
  constructor(account) {
    this.acc = account;
    this.cache = new Map();
    this.m3u = null; // parsed entries for M3U accounts
  }

  get isXtream() { return this.acc.type === 'xtream'; }
  get base() { return this.acc.server.replace(/\/+$/, ''); }

  api(action, params) {
    const { server, username, password } = this.acc;
    return window.sahra.xtream({ server, username, password, action, params }).catch((e) => { throw IPTV.friendlyError(e); });
  }

  /** Why a reply that should be JSON or M3U is not: 'iptv:isp-quota' when an internet provider swapped in
   * its own notice page (e.g. Telecom Egypt's "you have consumed 100% of your quota" redirect, which takes
   * over every plain-http request), 'iptv:html' for any other web page, '' when it is not HTML at all.
   * main.js keeps a copy of this check (it cannot load this file). */
  static htmlReason(text) {
    const head = String(text || '').slice(0, 20000);
    if (!/<html|<!doctype/i.test(head)) return '';
    return /quota|consumed\s+\d+\s*%|redirection page|tedata\.net|استهلاك|باقت/i.test(head) ? 'iptv:isp-quota' : 'iptv:html';
  }

  /** Turns the codes above, as they come back through IPC, into a message the user can act on. */
  static friendlyError(e) {
    const m = String((e && e.message) || e);
    if (m.includes('iptv:isp-quota')) return new Error(t('iptv.ispQuota'));
    if (m.includes('iptv:html')) return new Error(t('iptv.html'));
    return e;
  }

  async cached(key, fn) {
    if (!this.cache.has(key)) this.cache.set(key, fn().catch((e) => { this.cache.delete(key); throw e; }));
    return this.cache.get(key);
  }

  /** Validates the login. Returns { user_info, server_info } for Xtream, or { count } for M3U. */
  async login() {
    if (this.isXtream) {
      const res = await this.api();
      if (!res || !res.user_info || Number(res.user_info.auth) !== 1) throw new Error('Login failed — check server, username and password.');
      this.info = res;
      return res;
    }
    await this.loadM3U();
    return { count: this.m3u.length };
  }

  async loadM3U() {
    if (this.m3u) return this.m3u;
    const text = await window.sahra.fetchText(this.acc.m3u);
    if (!/#EXTM3U|#EXTINF/.test(text)) {
      const why = IPTV.htmlReason(text);
      throw why ? IPTV.friendlyError(new Error(why)) : new Error('That URL is not an M3U playlist.');
    }
    this.m3u = IPTV.parseM3U(text);
    return this.m3u;
  }

  static parseM3U(text) {
    const out = [];
    let cur = null;
    for (const raw of text.split(/\r?\n/)) {
      const line = raw.trim();
      if (line.startsWith('#EXTINF')) {
        const attr = (k) => (line.match(new RegExp(k + '="([^"]*)"')) || [])[1] || '';
        cur = { name: line.slice(line.lastIndexOf(',') + 1).trim() || attr('tvg-name'), logo: attr('tvg-logo'), group: attr('group-title') || 'Uncategorized' };
      } else if (line && !line.startsWith('#') && cur) {
        cur.url = line;
        cur.kind = /\/movie\//.test(line) ? 'movies' : /\/series\//.test(line) ? 'series' : 'live';
        cur.id = String(out.length);
        out.push(cur);
        cur = null;
      }
    }
    return out;
  }

  /** kind: 'live' | 'movies' | 'series' → [{ id, name }] */
  async categories(kind) {
    if (this.isXtream) {
      const action = { live: 'get_live_categories', movies: 'get_vod_categories', series: 'get_series_categories' }[kind];
      const cats = await this.cached('cats:' + kind, () => this.api(action));
      return [{ id: 'all', name: t('iptv.all') }, ...(cats || []).map((c) => ({ id: String(c.category_id), name: c.category_name }))];
    }
    const entries = (await this.loadM3U()).filter((e) => e.kind === kind);
    const groups = [...new Set(entries.map((e) => e.group))];
    return [{ id: 'all', name: t('iptv.all') }, ...groups.map((g) => ({ id: g, name: g }))];
  }

  /** Items in a category → [{ id, name, logo, ext, kind, raw }] */
  async items(kind, catId) {
    if (this.isXtream) {
      const action = { live: 'get_live_streams', movies: 'get_vod_streams', series: 'get_series' }[kind];
      const params = catId && catId !== 'all' ? { category_id: catId } : {};
      const list = await this.cached(`items:${kind}:${catId}`, () => this.api(action, params));
      return (list || []).map((s) => ({
        kind,
        id: String(kind === 'series' ? s.series_id : s.stream_id),
        name: s.name,
        logo: s.stream_icon || s.cover || '',
        ext: s.container_extension || 'mp4',
        raw: s,
      }));
    }
    const entries = (await this.loadM3U()).filter((e) => e.kind === kind && (catId === 'all' || e.group === catId));
    return entries.map((e) => ({ kind, id: e.id, name: e.name, logo: e.logo, url: e.url, m3uItem: true }));
  }

  /** Xtream series → { info, seasons: { '1': [episode…] } } */
  async seriesInfo(seriesId) {
    const res = await this.cached('series:' + seriesId, () => this.api('get_series_info', { series_id: seriesId }));
    return { info: res.info || {}, seasons: res.episodes || {} };
  }

  /** Xtream movie details (plot, cast, backdrop…). M3U entries have none. */
  async vodInfo(id) {
    if (!this.isXtream) return {};
    const res = await this.cached('vod:' + id, () => this.api('get_vod_info', { vod_id: id }));
    return (res && res.info) || {};
  }

  streamUrl(item) {
    if (item.url) return item.url;
    const { username: u, password: p } = this.acc;
    const e = encodeURIComponent;
    if (item.kind === 'live') return `${this.base}/live/${e(u)}/${e(p)}/${item.id}.${settings.get().liveFmt}`;
    if (item.kind === 'movies') return `${this.base}/movie/${e(u)}/${e(p)}/${item.id}.${item.ext}`;
    if (item.kind === 'episode') return `${this.base}/series/${e(u)}/${e(p)}/${item.id}.${item.ext}`;
    throw new Error('Unknown item');
  }

  /** What we tell the room. Never contains the username/password. */
  roomSource(item) {
    const live = item.kind === 'live';
    if (!this.isXtream) return { kind: 'iptv', title: item.name, live, relayOnly: true };
    const src = { kind: 'iptv', title: item.name, live, host: hostOf(this.acc.server), streamType: item.kind, streamId: item.id, ext: item.ext };
    // An episode also names its series (id, name, season, number): Continue watching keeps one place per
    // series, and the player offers the next episode and the episode list.
    if (item.kind === 'episode' && item.seriesId) Object.assign(src, { seriesId: String(item.seriesId), seriesName: item.seriesName, season: Number(item.season), episode: Number(item.episode) });
    return src;
  }

  /** A guest with their own login on the same IPTV server can play the stream directly. */
  static resolveForGuest(source, accounts) {
    if (source.relayOnly || !source.host) return null;
    const acc = accounts.find((a) => a.type === 'xtream' && hostOf(a.server) === source.host);
    if (!acc) return null;
    return new IPTV(acc).streamUrl({ kind: source.streamType, id: source.streamId, ext: source.ext });
  }
}
