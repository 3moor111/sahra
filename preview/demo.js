/* Preview-only: sample data and a simulated room so the real UI runs in a browser.
 * Nothing here ships in the app. */
(function () {
  const PAL = [['#5a2a22', '#1c1c20'], ['#2f4a55', '#16181c'], ['#4a3a24', '#1c1a16'], ['#3c2a48', '#17151c'], ['#25463a', '#141a17'], ['#5b4320', '#1d1712']];
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const svgUrl = (svg) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  function poster(title, i) {
    const [a, b] = PAL[i % PAL.length];
    const words = title.split(' '); const lines = []; let cur = '';
    for (const w of words) { if ((cur + ' ' + w).trim().length > 14) { lines.push(cur.trim()); cur = w; } else cur += ' ' + w; }
    lines.push(cur.trim());
    const text = lines.slice(0, 3).map((l, k) => `<text x="16" y="${230 + k * 22}" font-family="Readex Pro, sans-serif" font-size="19" font-weight="600" fill="#EFE7DA">${esc(l)}</text>`).join('');
    return svgUrl(`<svg xmlns="http://www.w3.org/2000/svg" width="200" height="300"><defs><linearGradient id="g" x1="0" y1="0" x2="0.6" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="200" height="300" fill="url(#g)"/><circle cx="${60 + (i * 37) % 90}" cy="${70 + (i * 23) % 60}" r="${40 + (i % 3) * 14}" fill="#EFE7DA" opacity=".07"/>${text}</svg>`);
  }
  function backdrop(title, i) {
    const [a, b] = PAL[i % PAL.length];
    return svgUrl(`<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900"><defs><radialGradient id="r" cx="${0.55 + (i % 3) * 0.12}" cy="0.35" r="0.8"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="#08080a"/></radialGradient></defs><rect width="1600" height="900" fill="url(#r)"/><path d="M0 700 Q400 560 800 640 T1600 600 V900 H0z" fill="#000" opacity=".45"/><path d="M0 760 Q500 650 1000 720 T1600 700 V900 H0z" fill="#000" opacity=".5"/><circle cx="${1100 + (i % 4) * 60}" cy="230" r="90" fill="#F4EEE4" opacity=".12"/></svg>`);
  }
  function logo(name, i) {
    const c = ['#B3261E', '#C9A227', '#6F9A6B', '#7C8FC4', '#D9774A'][i % 5];
    const ini = name.replace(/[^A-Za-z0-9 ]/g, '').split(' ').filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
    return svgUrl(`<svg xmlns="http://www.w3.org/2000/svg" width="120" height="80"><rect width="120" height="80" rx="10" fill="#1A1A1E"/><text x="60" y="51" text-anchor="middle" font-family="Readex Pro, sans-serif" font-size="28" font-weight="700" fill="${c}">${ini}</text></svg>`);
  }

  const LIVE = {
    'AR | MBC': ['MBC 1 HD', 'MBC Drama', 'MBC 2', 'MBC 3', 'MBC Action', 'MBC Masr', 'MBC Masr 2', 'MBC Max', 'MBC Bollywood', 'MBC Iraq'],
    'AR | Rotana': ['Rotana Cinema', 'Rotana Khalijia', 'Rotana Drama', 'Rotana Classic', 'Rotana Comedy', 'Rotana Kids'],
    'Sports': ['beIN Sports 1', 'beIN Sports 2', 'beIN Sports 3', 'SSC 1', 'SSC 2', 'AD Sports 1', 'Dubai Sports'],
    'Kids': ['Spacetoon', 'MBC 3', 'Cartoon Network Arabic', 'Majid Kids', 'Baraem', 'Jeem'],
    'News': ['Al Jazeera', 'Al Arabiya', 'Sky News Arabia', 'Asharq News', 'BBC Arabic'],
    'Documentary': ['National Geographic Abu Dhabi', 'Al Jazeera Documentary', 'Nat Geo Wild'],
    'Quran': ['Saudi Quran', 'Sharjah Quran', 'Makkah Live'],
  };
  const MOVIES = {
    'Arabic movies': ['The Last Evening', 'Desert Wind', 'A Window on Cairo', 'Saffron House', 'Neighbours', 'Night Train to Aqaba', 'Grandma’s Recipe', 'The Wedding Week', 'Old City Lights', 'Two Tickets', 'Rooftop Summer', 'The Tailor of Amman'],
    'Egyptian classics': ['River of Love', 'The Black Cat', 'Return of the Spirit', 'A Day Without Rain', 'Cairo Station Story', 'The Postman'],
    'Action': ['Red Line', 'Desert Pursuit', 'The Convoy', 'Last Signal', 'Iron Port'],
    'Family': ['The Big Move', 'Eid Holiday', 'Camel Race', 'The Lost Kite', 'Our Little Shop'],
  };
  const SERIES = { 'Ramadan series': ['The Family House', 'Al Hara Stories', 'Silk Road Hotel', 'Under One Roof'], 'Turkish dubbed': ['Blue Bridge', 'The Orchard'], 'Kids series': ['Adventures of Badr', 'Captain Sami'] };

  const cats = (obj) => Object.keys(obj).map((n, i) => ({ category_id: String(i + 1), category_name: n }));
  let sid = 1000;
  const liveStreams = {}, vod = {}, series = {};
  Object.entries(LIVE).forEach(([c, list], ci) => (liveStreams[ci + 1] = list.map((n, i) => ({ stream_id: sid++, name: n, stream_icon: logo(n, i + ci) }))));
  Object.entries(MOVIES).forEach(([c, list], ci) => (vod[ci + 1] = list.map((n, i) => ({ stream_id: sid++, name: n, stream_icon: poster(n, i + ci * 3), container_extension: 'mp4', rating: (6.4 + ((i * 7 + ci) % 30) / 10).toFixed(1), _bd: backdrop(n, i + ci) }))));
  Object.entries(SERIES).forEach(([c, list], ci) => (series[ci + 1] = list.map((n, i) => ({ series_id: sid++, name: n, cover: poster(n, i + ci * 2 + 1), rating: (7.1 + ((i * 5 + ci) % 20) / 10).toFixed(1), _bd: backdrop(n, i + ci + 2) }))));
  const all = (o) => Object.values(o).flat();

  window.sahra = {
    async loadAccounts() { return [{ id: 'demo', type: 'xtream', name: 'Home IPTV', server: 'http://demo.example:8080', username: 'demo', password: 'demo' }]; },
    async saveAccounts() { return true; },
    async fetchText() { return '#EXTM3U'; },
    async platform() { return 'win32'; },
    async selectScreen() { return true; },
    async openExternal() {},
    async screenSources() {
      const mk = (name, i) => ({ id: 's' + i, name, thumb: svgUrl(`<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180" fill="${PAL[i][0]}"/><rect x="14" y="14" width="292" height="20" rx="4" fill="#0006"/><rect x="14" y="44" width="180" height="120" rx="6" fill="#0004"/><rect x="204" y="44" width="102" height="56" rx="6" fill="#0004"/></svg>`) });
      return [mk('Entire screen', 0), mk('Screen 2', 1), mk('Chrome: Family photos', 2), mk('VLC media player', 3), mk('Spotify', 4)];
    },
    async xtream({ action, params = {} }) {
      await new Promise((r) => setTimeout(r, 250));
      const c = params.category_id;
      switch (action) {
        case undefined: return { user_info: { auth: 1, username: 'demo', status: 'Active', exp_date: String(Date.now() / 1000 + 86400 * 300), active_cons: '0', max_connections: '1' }, server_info: {} };
        case 'get_live_categories': return cats(LIVE);
        case 'get_vod_categories': return cats(MOVIES);
        case 'get_series_categories': return cats(SERIES);
        case 'get_live_streams': return c ? liveStreams[c] : all(liveStreams);
        case 'get_vod_streams': return c ? vod[c] : all(vod);
        case 'get_series': return c ? series[c] : all(series);
        case 'get_vod_info': {
          const m = all(vod).find((x) => String(x.stream_id) === String(params.vod_id));
          return { info: { name: m.name, backdrop_path: [m._bd], movie_image: m.stream_icon, rating: m.rating, releasedate: '2024-05-01', duration: '01:52:00', genre: 'Drama, Family, Comedy', cast: 'Layla Haddad, Omar Saleh, Rana Aziz, Karim Nasser', director: 'Samir Khoury', plot: 'Sample film used to preview the layout. In the app this shows the description your IPTV provider sends, with its real cast, rating and backdrop.' } };
        }
        case 'get_series_info': {
          const s = all(series).find((x) => String(x.series_id) === String(params.series_id));
          const ep = (n) => Array.from({ length: n }, (_, i) => ({ id: sid++, episode_num: i + 1, title: `Episode ${i + 1}`, container_extension: 'mp4', info: { duration: `00:${40 + (i % 9)}:00` } }));
          return { info: { name: s.name, cover: s.cover, backdrop_path: [s._bd], genre: 'Drama, Family', releaseDate: '2025', rating: s.rating, cast: 'Nadia Farouk, Yousef Amin, Huda Karim', director: 'Rami Haddad', plot: 'Sample series used to preview the layout. Your provider’s real description, cast and episode pictures show here.' }, episodes: { 1: ep(15), 2: ep(30) } };
        }
      }
      return [];
    },
  };

  /* ---------- Sample signed-in account ---------- */
  const FRIENDS = [
    { id: 'u1', username: 'omar', display_name: 'Omar', color: '#E8B931', state: 'accepted' },
    { id: 'u2', username: 'mama', display_name: 'Mama', color: '#3CCF7A', state: 'accepted' },
    { id: 'u3', username: 'lina', display_name: 'Lina', color: '#5B8DEF', state: 'accepted' },
    { id: 'u4', username: 'khaled', display_name: 'Khaled', color: '#D9774A', state: 'accepted' },
    { id: 'u5', username: 'noor', display_name: 'Noor', color: '#B7799B', state: 'incoming' },
  ];
  Object.defineProperty(Account, 'configured', { get: () => true });
  Object.assign(Account, {
    async init() {
      this.user = { id: 'me' };
      this.profile = { id: 'me', username: 'shahd', display_name: 'Shahd', color: '#E0322A' };
      this.friends = FRIENDS.map((f) => ({ ...f }));
      this.online = new Map([['u1', { room: '' }], ['u2', { room: '' }], ['u3', { room: 'H4LQ2P' }]]);
      const m = all(vod), s = all(series);
      this.history = [
        { key: 'a', kind: 'iptv', title: m[0].name, source: { kind: 'iptv', host: 'demo.example:8080', streamType: 'movies', streamId: m[0].stream_id, ext: 'mp4', title: m[0].name, image: m[0]._bd }, position: 3125, duration: 6420 },
        { key: 'b', kind: 'iptv', title: s[0].name + ' S1E7', source: { kind: 'iptv', host: 'demo.example:8080', streamType: 'episode', streamId: 1, ext: 'mp4', title: s[0].name, image: s[0]._bd }, position: 1300, duration: 2700 },
        { key: 'c', kind: 'iptv', title: 'MBC Drama', source: { kind: 'iptv', host: 'demo.example:8080', streamType: 'live', streamId: 1001, ext: 'm3u8', live: true, title: 'MBC Drama' }, position: 0, duration: null },
        { key: 'd', kind: 'web', title: 'youtube.com', source: { kind: 'web', url: 'https://www.youtube.com' }, position: 620, duration: null },
      ];
      return 'signed-in';
    },
    async signIn(u) { this.profile = { id: 'me', username: u, display_name: u, color: '#B3261E' }; this.user = { id: 'me' }; this.emit(); },
    async signUp(u, p, d) { return this.signIn(d || u); },
    async signOut() { this.user = null; this.profile = null; this.emit(); },
    async saveProgress() {}, async setPresence() {}, async invite() {}, listen() {},
    async acceptFriend(id) { this.friends.find((f) => f.id === id).state = 'accepted'; this.online.set(id, { room: '' }); this.emit(); },
    async addFriend(u) { this.friends.push({ id: 'x' + Date.now(), username: u, display_name: u, color: '#C9A227', state: 'outgoing' }); this.emit(); },
    async updateProfile(p) { Object.assign(this.profile, p); this.emit(); },
  });
  window.resume = null;

  /* ---------- Simulated room server ---------- */
  class FakeWS {
    constructor() {
      this.readyState = 1; this.me = 'me-' + Math.random().toString(16).slice(2, 6);
      setTimeout(() => this.emit({ type: 'hello', id: this.me, now: Date.now() }), 300);
    }
    emit(m) { this.onmessage && this.onmessage({ data: JSON.stringify(m) }); }
    close() { this.readyState = 3; clearTimeout(this.t1); clearTimeout(this.t2); clearTimeout(this.t3); clearTimeout(this.t4); }
    send(raw) {
      const m = JSON.parse(raw);
      const meMember = { id: this.me, name: m.name || 'Shahd', color: m.color || '#E0322A', host: true };
      if (m.type === 'create' || m.type === 'join') {
        this.members = [meMember];
        this.emit({ type: 'joined', code: m.type === 'create' ? 'K7M2QX' : (m.code || 'H4LQ2P'), you: this.me, hostId: this.me, members: this.members, source: null, state: null, guestControl: true });
        const join = (id, name, color) => { const j = { id, name, color, host: false }; this.members = [...this.members, j]; this.emit({ type: 'members', members: this.members, joined: j }); };
        this.t1 = setTimeout(() => join('o', 'Omar', '#E8B931'), 1800);
        this.t2 = setTimeout(() => { join('m', 'Mama', '#3CCF7A'); this.emit({ type: 'chat', from: 'o', name: 'Omar', text: 'وصلت 👋' }); }, 3600);
        this.t3 = setTimeout(() => this.emit({ type: 'chat', from: 'm', name: 'Mama', text: 'Pick something we all like' }), 5200);
        this.t4 = setTimeout(() => { join('l', 'Lina', '#5B8DEF'); this.emit({ type: 'chat', from: 'l', name: 'Lina', text: '❤️' }); }, 7000);
      } else if (m.type === 'chat') this.emit({ type: 'chat', from: this.me, name: 'Shahd', text: m.text });
      else if (m.type === 'sync' && m.action !== 'heartbeat') setTimeout(() => this.emit({ type: 'chat', from: 'o', name: 'Omar', text: m.paused ? 'ok paused' : 'yalla' }), 1200);
    }
  }
  window.WebSocket = FakeWS;

  /* ---------- Preview player: a moving test card instead of real video ---------- */
  class PreviewAdapter {
    constructor(stage, opts) {
      this.onLocal = () => {}; this.onNavigate = () => {};
      this.t = 0; this.paused = false; this.live = !!opts.live || !opts.url;
      this.title = (Player.source && Player.source.title) || opts.url || 'Preview';
      this.c = el('canvas', { style: 'width:100%;height:100%;display:block' });
      stage.append(this.c);
      this.video = { duration: this.live ? Infinity : 5400, readyState: 4, addEventListener() {} };
      const ctx = this.c.getContext('2d');
      let last = performance.now();
      const draw = (now) => {
        if (!this.c.isConnected) return;
        const w = (this.c.width = this.c.clientWidth * devicePixelRatio), h = (this.c.height = this.c.clientHeight * devicePixelRatio);
        if (!this.paused) this.t += (now - last) / 1000; last = now;
        const g = ctx.createLinearGradient(0, 0, w, h);
        const k = (Math.sin(this.t / 4) + 1) / 2;
        g.addColorStop(0, `rgb(${40 + 50 * k},${30 + 20 * k},${50})`); g.addColorStop(1, '#0c0c0e');
        ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#EFE7DA'; ctx.font = `600 ${Math.round(h / 14)}px Readex Pro, sans-serif`; ctx.textAlign = 'center';
        ctx.fillText(this.title, w / 2, h / 2);
        ctx.font = `400 ${Math.round(h / 30)}px Readex Pro, sans-serif`; ctx.fillStyle = '#BDB4A6';
        ctx.fillText((this.paused ? 'Paused · ' : '') + (this.live ? 'Live · preview' : fmtTime(this.t) + ' / 1:30:00 · preview'), w / 2, h / 2 + h / 12);
        requestAnimationFrame(draw);
      };
      requestAnimationFrame(draw);
      this.c.addEventListener('click', () => { this.paused = !this.paused; this.onLocal(this.paused ? 'pause' : 'play', this.state()); });
    }
    state() { return { time: this.t, paused: this.paused, rate: 1, live: this.live }; }
    async apply(cmd) { if (cmd.time !== undefined && !this.live) this.t = cmd.time; if (cmd.paused !== undefined) this.paused = cmd.paused; }
    navigate() {} captureStream() { return null; }
    destroy() { this.c.remove(); }
  }
  MediaAdapter = PreviewAdapter;
  WebAdapter = PreviewAdapter;
  StreamAdapter = PreviewAdapter;
  LocalPreviewAdapter = class extends PreviewAdapter { constructor(stage) { super(stage, { live: true }); } };
  navigator.mediaDevices && (navigator.mediaDevices.getDisplayMedia = async () => ({ getVideoTracks: () => [{ addEventListener() {} }], getTracks: () => [] }));
})();

/* ---------- Preview: sample YouTube Music data ---------- */
(function () {
  window.SAHRA_PREVIEW = true;
  const svgUrl = (svg) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  const cols = [['#7a2e8a', '#e0563c'], ['#1f5f8b', '#46c2b0'], ['#8a5a1f', '#e8b931'], ['#2a2a6e', '#d35d9c'], ['#1e6b46', '#c3e05a'], ['#6e2a2a', '#f08a5d']];
  const cover = (t, i) => { const [a, b] = cols[i % cols.length]; return svgUrl(`<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="400" height="400" fill="url(#g)"/><circle cx="${120 + (i * 53) % 160}" cy="${130 + (i * 31) % 120}" r="${70 + (i % 3) * 25}" fill="#fff" opacity=".12"/></svg>`); };
  const S = (title, artist, album, d, i) => ({ kind: 'song', videoId: 'demo' + i, title, artist, album, duration: d, art: cover(title, i) });
  const songs = [
    S('Evening Lights', 'Layla Haddad', 'Rooftop Sessions', '3:41', 0), S('Ya Habibi Taala', 'Omar Saleh', 'Old City', '4:05', 1),
    S('Desert Rain', 'Rana Aziz', 'Sand & Sea', '3:18', 2), S('Amman Nights', 'Karim Nasser', 'Amman Nights', '3:52', 3),
    S('Qahwa Song', 'Nadia Farouk', 'Mornings', '2:58', 4), S('Kalam El Leil', 'Yousef Amin', 'Kalam', '4:22', 5),
    S('Saffron Street', 'Huda Karim', 'Saffron', '3:33', 6), S('Light On The Sea', 'Samir Khoury', 'Coast', '3:07', 7),
  ];
  const cards = ['Arabic Hits', 'Chill Evening', 'Family Classics', 'Road Trip', 'Ramadan Nights', 'Oud & Strings'].map((t, i) => ({ kind: 'card', title: t, subtitle: 'Playlist · Sample', art: cover(t, i + 2), playlistId: 'PLdemo' + i }));
  YTM.home = async () => [{ title: 'Quick picks', items: songs }, { title: 'Mixed for the evening', items: cards }];
  YTM.search = async (q) => songs.filter((s) => (s.title + s.artist).toLowerCase().includes(q.toLowerCase())).concat(songs).slice(0, 8);
  YTM.queue = async () => songs.slice().reverse();
  YTM.tracks = async () => songs;
  YTM.lyrics = async () => ({ plain: '', lines: [
    [0, 'Sample lyrics for the preview'], [4, 'The evening lights come on'], [8, 'Everyone is here tonight'], [12, 'Same song, same moment'],
    [16, 'From Amman to Cairo'], [20, 'The room is full of voices'], [24, 'One more song, then sleep'], [28, 'Real lyrics come from LRCLIB'], [32, 'and move with the music'],
  ].map(([t, line]) => ({ t, line })) });
})();
