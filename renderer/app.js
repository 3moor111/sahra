/* App shell: navigation, IPTV browsing, playlists, link / screen / file sources. */
const MAX_TILES = 400;
const MEDIA_EXT = /\.(mp4|m4v|webm|mkv|mov|m3u8|ts|mp3|aac)(\?|$)/i;

const App = {
  accounts: [],
  iptv: null,
  browseKind: 'live',
  items: [],

  async init() {
    this.accounts = (await window.sahra.loadAccounts()) || [];
    this.bindNav();
    this.bindHome();
    this.bindAccounts();
    this.bindSettings();
    this.bindRoom();
    this.bindModals();
    this.bindPlayer();
    Player.onLocal = (ev, st) => Room.onLocal(ev, st);
    Player.onNavigate = (url) => this.onWebNavigate(url);
    this.renderAccounts();
    await this.activate(localStorage.getItem('sahra.active'));
    RoomUI.render();
    if (settings.get().name === 'Guest') toast('Tip: set your display name in Settings.', 4000);
  },

  show(view) {
    const target = ['live', 'movies', 'series'].includes(view) ? 'browse' : view;
    $$('.view').forEach((v) => v.classList.toggle('active', v.id === 'view-' + target));
    $$('.sidebar nav button').forEach((b) => b.classList.toggle('active', b.dataset.view === view));
  },

  bindNav() {
    $$('.sidebar nav button').forEach((b) => b.addEventListener('click', () => {
      const v = b.dataset.view;
      if (['live', 'movies', 'series'].includes(v)) this.browse(v);
      else this.show(v);
    }));
    $('#nowPlaying').addEventListener('click', () => this.show('player'));
  },

  bindHome() {
    $$('[data-go]').forEach((b) => b.addEventListener('click', () => this.browse(b.dataset.go)));
    document.addEventListener('click', (e) => {
      const b = e.target.closest('[data-action]');
      if (!b) return;
      const a = b.dataset.action;
      if (a === 'room') this.toggleRoom(true);
      if (a === 'link') this.openModal('#linkModal');
      if (a === 'screen') this.pickScreen();
      if (a === 'file') $('#fileInput').click();
    });
    $('#accountSelect').addEventListener('change', (e) => this.activate(e.target.value));
  },

  // ---------- Playlists ----------

  async activate(id) {
    const acc = this.accounts.find((a) => a.id === id) || this.accounts[0];
    const sel = $('#accountSelect');
    sel.innerHTML = '';
    sel.classList.toggle('hidden', !this.accounts.length);
    for (const a of this.accounts) sel.append(el('option', { value: a.id, selected: a === acc }, a.name));
    const info = $('#accountInfo');
    info.innerHTML = '';
    if (!acc) {
      this.iptv = null;
      $('#homeTitle').textContent = 'Welcome to Sahra';
      return;
    }
    localStorage.setItem('sahra.active', acc.id);
    this.iptv = new IPTV(acc);
    $('#homeTitle').textContent = acc.name;
    $('#homeSub').textContent = 'Connecting…';
    try {
      const res = await this.iptv.login();
      if (this.iptv.isXtream) {
        const u = res.user_info;
        $('#homeSub').textContent = `Logged in as ${u.username}`;
        const pill = (t) => el('span', { class: 'pill' }, t);
        info.append(pill('Status: ' + u.status), pill('Expires: ' + fmtDate(u.exp_date)), pill(`Connections: ${u.active_cons}/${u.max_connections}`));
      } else {
        $('#homeSub').textContent = `M3U playlist · ${res.count} entries`;
      }
    } catch (e) {
      $('#homeSub').textContent = '⚠ ' + e.message;
    }
  },

  bindAccounts() {
    let type = 'xtream';
    $$('.tab').forEach((t) => t.addEventListener('click', () => {
      type = t.dataset.tab;
      $$('.tab').forEach((x) => x.classList.toggle('active', x === t));
      $('.xtream-only').classList.toggle('hidden', type !== 'xtream');
      $('.m3u-only').classList.toggle('hidden', type !== 'm3u');
    }));
    $('#accountForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = new FormData(e.target);
      let server = String(f.get('server') || '').trim();
      if (server && !/^https?:\/\//i.test(server)) server = 'http://' + server;
      const acc = {
        id: crypto.randomUUID(),
        type,
        name: String(f.get('name')).trim(),
        server,
        username: String(f.get('username') || '').trim(),
        password: String(f.get('password') || ''),
        m3u: String(f.get('m3u') || '').trim(),
      };
      if (type === 'xtream' && !(acc.server && acc.username && acc.password)) return ($('#accountMsg').textContent = 'Fill in server, username and password.');
      if (type === 'm3u' && !acc.m3u) return ($('#accountMsg').textContent = 'Enter the M3U URL.');
      $('#accountMsg').textContent = 'Checking login…';
      try {
        await new IPTV(acc).login();
      } catch (err) {
        $('#accountMsg').textContent = '⚠ ' + err.message;
        return;
      }
      this.accounts.push(acc);
      await window.sahra.saveAccounts(this.accounts);
      e.target.reset();
      $('#accountMsg').textContent = '✓ Added';
      this.renderAccounts();
      await this.activate(acc.id);
    });
  },

  renderAccounts() {
    const list = $('#accountList');
    list.innerHTML = '';
    if (!this.accounts.length) list.append(el('p', { class: 'muted' }, 'No playlists yet. Add your IPTV login below — it is stored encrypted on this computer only.'));
    for (const a of this.accounts) {
      list.append(el('div', { class: 'account-row' },
        el('div', { class: 'grow' }, el('b', {}, a.name), el('div', { class: 'muted' }, a.type === 'xtream' ? `${hostOf(a.server)} · ${a.username}` : 'M3U playlist')),
        el('button', { onclick: () => { this.activate(a.id); this.show('home'); } }, 'Use'),
        el('button', { class: 'danger', onclick: async () => {
          if (!confirm(`Remove "${a.name}"?`)) return;
          this.accounts = this.accounts.filter((x) => x !== a);
          await window.sahra.saveAccounts(this.accounts);
          this.renderAccounts();
          this.activate(localStorage.getItem('sahra.active'));
        } }, 'Remove'),
      ));
    }
  },

  // ---------- Browse (Live / Movies / Series) ----------

  async browse(kind) {
    this.show(kind);
    this.browseKind = kind;
    $('#seriesDetail').classList.add('hidden');
    $('#browseTitle').textContent = { live: 'Live TV', movies: 'Movies', series: 'Series' }[kind];
    $('#itemGrid').className = 'grid' + (kind === 'live' ? ' live' : '');
    $('#catList').innerHTML = '';
    $('#itemGrid').innerHTML = '';
    $('#catSearch').value = '';
    if (!this.iptv) {
      $('#itemGrid').append(el('div', { class: 'spinner' }, 'Add a playlist first (Playlists in the sidebar).'));
      return;
    }
    $('#itemGrid').append(el('div', { class: 'spinner' }, 'Loading categories…'));
    try {
      this.cats = await this.iptv.categories(kind);
    } catch (e) {
      $('#itemGrid').innerHTML = '';
      $('#itemGrid').append(el('div', { class: 'spinner' }, '⚠ ' + e.message));
      return;
    }
    this.renderCats();
    const first = this.cats[1] || this.cats[0];
    if (first) this.openCat(first.id);
  },

  renderCats() {
    const q = $('#catSearch').value.toLowerCase();
    const ul = $('#catList');
    ul.innerHTML = '';
    for (const c of this.cats.filter((c) => c.name.toLowerCase().includes(q))) {
      ul.append(el('li', { 'data-id': c.id, class: c.id === this.catId ? 'active' : '', onclick: () => this.openCat(c.id) }, c.name));
    }
  },

  async openCat(id) {
    this.catId = id;
    $$('#catList li').forEach((li) => li.classList.toggle('active', li.dataset.id === id));
    const grid = $('#itemGrid');
    grid.innerHTML = '';
    grid.append(el('div', { class: 'spinner' }, 'Loading…'));
    try {
      this.items = await this.iptv.items(this.browseKind, id);
    } catch (e) {
      grid.innerHTML = '';
      grid.append(el('div', { class: 'spinner' }, '⚠ ' + e.message));
      return;
    }
    if (this.catId === id) this.renderItems();
  },

  renderItems() {
    const q = $('#itemSearch').value.toLowerCase();
    const list = this.items.filter((i) => (i.name || '').toLowerCase().includes(q));
    const grid = $('#itemGrid');
    grid.innerHTML = '';
    $('#itemCount').textContent = `${list.length} items` + (list.length > MAX_TILES ? ` (showing ${MAX_TILES}, search to narrow)` : '');
    const frag = document.createDocumentFragment();
    for (const item of list.slice(0, MAX_TILES)) {
      const poster = el('div', { class: 'poster' });
      if (item.logo) poster.style.backgroundImage = `url("${item.logo.replace(/"/g, '%22')}")`;
      else poster.textContent = item.kind === 'live' ? '📡' : '🎬';
      frag.append(el('div', { class: 'card-item', title: item.name, onclick: () => this.openItem(item) }, poster, el('div', { class: 'name' }, item.name)));
    }
    grid.append(frag);
  },

  openItem(item) {
    if (item.kind === 'series' && !item.m3uItem) return this.openSeries(item);
    if (item.kind === 'series') item = { ...item, kind: 'movies' };
    this.playIptv(item);
  },

  async openSeries(item) {
    const box = $('#seriesDetail');
    box.classList.remove('hidden');
    box.innerHTML = '';
    box.append(el('div', { class: 'spinner' }, 'Loading series…'));
    let data;
    try { data = await this.iptv.seriesInfo(item.id); } catch (e) { box.innerHTML = ''; box.append(el('div', { class: 'spinner' }, '⚠ ' + e.message)); return; }
    const info = data.info;
    const seasons = Object.keys(data.seasons).sort((a, b) => a - b);
    const epBox = el('div', { class: 'episodes' });
    const seasonBtns = el('div', { class: 'seasons' });
    const showSeason = (s) => {
      $$('button', seasonBtns).forEach((b) => b.classList.toggle('active', b.dataset.s === s));
      epBox.innerHTML = '';
      for (const ep of data.seasons[s]) {
        epBox.append(el('div', {
          class: 'episode',
          onclick: () => this.playIptv({ kind: 'episode', id: String(ep.id), ext: ep.container_extension || 'mp4', name: `${item.name} S${s}E${ep.episode_num} ${ep.title || ''}`.trim() }),
        }, el('span', {}, `E${ep.episode_num} · ${ep.title || ''}`), el('span', { class: 'muted' }, ep.info?.duration || '▶')));
      }
    };
    for (const s of seasons) seasonBtns.append(el('button', { 'data-s': s, onclick: () => showSeason(s) }, 'Season ' + s));
    box.innerHTML = '';
    box.append(
      el('button', { class: 'ghost', onclick: () => box.classList.add('hidden') }, '← Back'),
      el('div', { class: 'series-head' },
        info.cover ? el('img', { src: info.cover }) : null,
        el('div', {}, el('h1', {}, info.name || item.name), el('p', { class: 'muted' }, [info.genre, info.releaseDate, info.rating && '★ ' + info.rating].filter(Boolean).join(' · ')), el('p', {}, info.plot || ''))),
      seasonBtns, epBox,
    );
    if (seasons.length) showSeason(seasons[0]);
    else epBox.append(el('p', { class: 'muted' }, 'No episodes found.'));
  },

  // ---------- Starting things locally (and sharing them with the room) ----------

  canStart() {
    if (Room.inRoom && !Room.canControl) { toast('The host controls what plays in this room.'); return false; }
    return true;
  },

  playIptv(item) {
    if (!this.canStart()) return;
    const url = this.iptv.streamUrl(item);
    const source = { ...this.iptv.roomSource(item), relay: 'ondemand' };
    Player.load('media', source, { url, live: item.kind === 'live' });
    Room.setSource(source);
  },

  openLink(raw) {
    let url = raw.trim();
    if (!url) return;
    if (!/^https?:\/\//i.test(url)) url = 'https://' + url;
    if (!this.canStart()) return;
    const source = MEDIA_EXT.test(url)
      ? { kind: 'media', url, title: decodeURIComponent(url.split('/').pop().split('?')[0]) || url, live: /\.m3u8/i.test(url) ? undefined : false }
      : { kind: 'web', url, title: hostOf(url).replace(/^www\./, '') };
    Player.load(source.kind, source, { url, live: source.live });
    Room.setSource(source);
  },

  async pickScreen() {
    if (!this.canStart()) return;
    const grid = $('#screenGrid');
    grid.innerHTML = '';
    const platform = await window.sahra.platform();
    $('#screenNote').textContent = platform === 'win32'
      ? 'System audio is shared too. Note: Netflix and other DRM video shows black when screen-shared — use "Link" for those instead.'
      : 'macOS: grant Screen Recording permission when asked. System audio is not captured on macOS. DRM video (Netflix…) shows black — use "Link" instead.';
    this.openModal('#screenModal');
    const sources = await window.sahra.screenSources();
    for (const s of sources) {
      grid.append(el('button', { onclick: () => this.startScreen(s) }, el('img', { src: s.thumb }), s.name));
    }
  },

  async startScreen(s) {
    this.closeModals();
    await window.sahra.selectScreen(s.id);
    let stream;
    try {
      stream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 30 }, audio: true });
    } catch (e) {
      toast('Screen share was blocked: ' + e.message);
      return;
    }
    const source = { kind: 'screen', title: `${settings.get().name}'s screen`, relay: 'all' };
    Player.load('preview', source, stream);
    stream.getVideoTracks()[0].addEventListener('ended', () => this.stop());
    if (Room.setSource(source)) Room.startBroadcast(stream);
  },

  playFile(file) {
    if (!file || !this.canStart()) return;
    const source = { kind: 'file', title: file.name, relay: 'all' };
    Player.load('media', source, { file });
    if (Room.setSource(source)) Room.relayMyPlayer('all');
  },

  stop() {
    Player.stop();
    if (Room.inRoom && Room.canControl && Room.isOwner) {
      Room.source = null;
      Room.stopBroadcast();
      Room.send({ type: 'source', source: null });
    }
  },

  // ---------- Things the room tells us to play ----------

  async playRoomSource(src) {
    const accounts = this.accounts;
    switch (src.kind) {
      case 'web':
        if (Player.kind === 'web' && Player.adapter) {
          Player.adapter.navigate(src.url);
          Player.source = src;
          $('#playerTitle').textContent = src.title;
          this.show('player');
        } else Player.load('web', src, { url: src.url });
        break;
      case 'media':
        Player.load('media', src, { url: src.url, live: src.live });
        break;
      case 'screen':
      case 'file':
        Player.load('stream', src, { waitingText: `Connecting to ${Room.nameOf(src.ownerId)}'s stream…` });
        break;
      case 'iptv': {
        const url = IPTV.resolveForGuest(src, accounts);
        if (url) {
          Player.load('media', src, { url, live: src.live });
          toast('Playing with your own IPTV login.');
        } else {
          Player.load('stream', src, { waitingText: `Streaming from ${Room.nameOf(src.ownerId)}…` });
          Room.signal(src.ownerId, { kind: 'want-stream' });
        }
        break;
      }
    }
  },

  onWebNavigate(url) {
    // The person who opened a website "leads" browsing: their navigation moves everyone.
    clearTimeout(this.navTimer);
    this.navTimer = setTimeout(() => {
      if (!Room.inRoom || !Room.isOwner || Room.source?.kind !== 'web' || Room.source.url === url) return;
      Room.source = { ...Room.source, url };
      Room.send({ type: 'source', source: Room.source });
    }, 800);
  },

  // ---------- Room panel ----------

  toggleRoom(force) {
    const p = $('#roomPanel');
    const open = force ?? p.classList.contains('hidden');
    p.classList.toggle('hidden', !open);
  },

  bindRoom() {
    $('#toggleRoom').addEventListener('click', () => this.toggleRoom());
    $('#closeRoom').addEventListener('click', () => this.toggleRoom(false));
    $('#btnCreate').addEventListener('click', async () => {
      RoomUI.error('');
      try { await Room.create(); } catch (e) { RoomUI.error(e.message + ' — check Settings → Room server.'); }
    });
    const join = async () => {
      const code = $('#joinCode').value.trim();
      if (code.length < 4) return RoomUI.error('Enter the room code.');
      RoomUI.error('');
      try { await Room.join(code); } catch (e) { RoomUI.error(e.message); }
    };
    $('#btnJoin').addEventListener('click', join);
    $('#joinCode').addEventListener('keydown', (e) => e.key === 'Enter' && join());
    $('#btnLeave').addEventListener('click', () => { Room.leave(); $('#chatLog').innerHTML = ''; });
    $('#copyCode').addEventListener('click', () => { navigator.clipboard.writeText(Room.code); toast('Room code copied'); });
    $('#guestCtl').addEventListener('change', (e) => Room.send({ type: 'settings', guestControl: e.target.checked }));
    $('#chatForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const t = $('#chatInput').value.trim();
      if (!t) return;
      Room.send({ type: 'chat', text: t });
      $('#chatInput').value = '';
    });
  },

  bindPlayer() {
    $('#btnStop').addEventListener('click', () => this.stop());
    $('#btnResync').addEventListener('click', () => Room.resync());
    $('#webUrl').addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || Player.kind !== 'web') return;
      let u = e.target.value.trim();
      if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
      Player.adapter.view.loadURL(u);
    });
    $('#fileInput').addEventListener('change', (e) => { this.playFile(e.target.files[0]); e.target.value = ''; });
    setInterval(() => {
      const b = $('#syncBadge');
      const show = Room.inRoom && !!Player.source;
      b.classList.toggle('hidden', !show);
      $('#btnResync').classList.toggle('hidden', !show || !['media', 'web'].includes(Player.kind) || Room.isHost);
      if (show) b.textContent = `● Synced · ${Room.members.length} watching`;
    }, 1000);
  },

  // ---------- Settings & modals ----------

  bindSettings() {
    const s = settings.get();
    $('#setName').value = s.name;
    $('#setServer').value = s.server;
    $('#setTurn').value = s.turn;
    $('#setLiveFmt').value = s.liveFmt;
    $('#saveSettings').addEventListener('click', () => {
      settings.set({ name: $('#setName').value.trim() || 'Guest', server: $('#setServer').value.trim() || 'ws://localhost:8787', turn: $('#setTurn').value.trim(), liveFmt: $('#setLiveFmt').value });
      toast('Saved');
    });
  },

  openModal(sel) { $(sel).classList.remove('hidden'); if (sel === '#linkModal') setTimeout(() => $('#linkInput').focus(), 50); },
  closeModals() { $$('.modal').forEach((m) => m.classList.add('hidden')); },

  bindModals() {
    $$('[data-close]').forEach((b) => b.addEventListener('click', () => this.closeModals()));
    $$('.modal').forEach((m) => m.addEventListener('click', (e) => e.target === m && this.closeModals()));
    $$('#linkModal [data-url]').forEach((b) => b.addEventListener('click', () => { $('#linkInput').value = b.dataset.url; }));
    const go = () => { const v = $('#linkInput').value; this.closeModals(); $('#linkInput').value = ''; this.openLink(v); };
    $('#linkGo').addEventListener('click', go);
    $('#linkInput').addEventListener('keydown', (e) => e.key === 'Enter' && go());
    $('#catSearch').addEventListener('input', () => this.renderCats());
    $('#itemSearch').addEventListener('input', () => this.renderItems());
    document.addEventListener('keydown', (e) => e.key === 'Escape' && this.closeModals());
  },
};

App.init();
