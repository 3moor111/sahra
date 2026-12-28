const HISTORY_PAGE = 1000; // watch history is kept for good and read whole, this many rows per request (the server's own limit)
const HISTORY_DELETE = 40; // rows deleted per request: the keys travel in the address, which has a length limit
/* Online accounts (Supabase): sign in, profile, friends, who is online, invites, watch history.
 * Without a configured project, or with "continue without an account", everything
 * falls back to a local profile and local history. */
const USER_EMAIL_DOMAIN = 'users.sahra.app'; // usernames are mapped to emails Supabase Auth requires

const Account = {
  sb: null,
  user: null, // supabase auth user
  profile: null, // { id, username, display_name, color }
  local: false, // using the app without an account
  friends: [], // { id, username, display_name, color, state: 'accepted'|'incoming'|'outgoing' }
  online: new Map(), // userId -> { status, room }
  history: [],
  listeners: new Set(),

  get configured() { return !!(window.SAHRA_CONFIG?.supabaseUrl && window.SAHRA_CONFIG?.supabaseAnonKey && window.supabase); },
  get signedIn() { return !!this.user; },
  get me() {
    if (this.profile) return { id: this.profile.id, name: this.profile.display_name || this.profile.username, username: this.profile.username, color: this.profile.color };
    const s = settings.get();
    return { id: null, name: s.name, username: null, color: s.color };
  },
  on(fn) { this.listeners.add(fn); },
  emit() { for (const fn of this.listeners) try { fn(); } catch (e) { console.error(e); } },

  async init() {
    if (!this.configured) { this.local = true; this.loadLocalHistory(); return 'local'; }
    this.sb = window.supabase.createClient(SAHRA_CONFIG.supabaseUrl, SAHRA_CONFIG.supabaseAnonKey, {
      auth: { persistSession: true, autoRefreshToken: true, storageKey: 'sahra.auth', flowType: 'pkce', detectSessionInUrl: false, storage: this.authStorage() },
    });
    let { data, error } = await this.sb.auth.getSession();
    // No connection yet (just woke up, Wi-Fi still joining): the saved sign-in is still good, so wait
    // for the network instead of showing the sign-in screen.
    for (let i = 0; !data.session && error && /RetryableFetch|fetch|network/i.test(`${error.name} ${error.message}`) && i < 4; i++) {
      await new Promise((r) => setTimeout(r, 2000));
      ({ data, error } = await this.sb.auth.getSession());
    }
    if (data.session) { await this.afterSignIn(data.session.user); return 'signed-in'; }
    if (localStorage.getItem('sahra.local') === '1') { this.local = true; this.loadLocalHistory(); return 'local'; }
    return 'signed-out';
  },

  // In the desktop app the sign-in is saved by the main process, written to disk at once (see main.js);
  // a sign-in saved in localStorage by an older version is moved over the first time it is read.
  authStorage() {
    const store = window.sahra?.authStore;
    if (!store) return undefined; // Android and the browser keep using localStorage
    return {
      async getItem(k) {
        const v = await store.get(k);
        if (v != null) return v;
        const old = localStorage.getItem(k);
        if (old != null) { await store.set(k, old); localStorage.removeItem(k); }
        return old;
      },
      async setItem(k, v) { await store.set(k, v); localStorage.removeItem(k); },
      async removeItem(k) { await store.remove(k); localStorage.removeItem(k); },
    };
  },

  emailFor(username) { return `${username.trim().toLowerCase()}@${USER_EMAIL_DOMAIN}`; },

  async signUp(username, password, displayName) {
    const uname = username.trim().toLowerCase();
    // Profiles are private to signed-in people; this one question is answered for anyone (supabase/schema.sql).
    let { data: taken, error: rpcErr } = await this.sb.rpc('username_taken', { u: uname });
    if (rpcErr) ({ data: taken } = await this.sb.from('profiles').select('id').eq('username', uname).maybeSingle()); // database not updated yet
    if (taken) throw new Error('That username is taken. Try another one.');
    const { data, error } = await this.sb.auth.signUp({
      email: this.emailFor(uname), password,
      options: { data: { username: uname, display_name: displayName || username, color: settings.get().color } },
    });
    if (error) throw new Error(this.friendlyError(error));
    if (!data.session) throw new Error('Account created, but sign-in needs email confirmation turned off in Supabase.');
    await this.afterSignIn(data.user);
  },

  async signIn(username, password) {
    const { data, error } = await this.sb.auth.signInWithPassword({ email: this.emailFor(username), password });
    if (error) throw new Error(this.friendlyError(error));
    await this.afterSignIn(data.user);
  },

  /** A one-time sign-in token from the tv-login helper (QR sign-in, qr-login.js): this device's own session. */
  async signInWithToken(tokenHash) {
    let r = await this.sb.auth.verifyOtp({ token_hash: tokenHash, type: 'email' });
    if (r.error) r = await this.sb.auth.verifyOtp({ token_hash: tokenHash, type: 'magiclink' });
    if (r.error || !(r.data?.user || r.data?.session?.user)) throw new Error(this.friendlyError(r.error || 'Sign-in failed'));
    localStorage.removeItem('sahra.local');
    await this.afterSignIn(r.data.user || r.data.session.user);
  },

  async signInWithGoogle() {
    const redirectTo = await window.sahra.authRedirect();
    const { data, error } = await this.sb.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo, skipBrowserRedirect: true, queryParams: { prompt: 'select_account' } },
    });
    if (error) throw new Error(this.friendlyError(error));
    const code = await window.sahra.googleAuth(data.url);
    const res = await this.sb.auth.exchangeCodeForSession(code);
    if (res.error) throw new Error(this.friendlyError(res.error));
    await this.afterSignIn(res.data.session.user);
  },

  friendlyError(e) {
    const m = String(e.message || e);
    if (/invalid login/i.test(m)) return 'Wrong username or password.';
    if (/already registered/i.test(m)) return 'That username is taken. Try another one.';
    if (/password/i.test(m) && /6/.test(m)) return 'Use at least 6 characters for the password.';
    return m;
  },

  /** A username account has a password; one made with Google does not. */
  get hasPassword() {
    const ids = this.user?.identities;
    return !!this.user && (ids?.length ? ids.some((i) => i.provider === 'email') : this.user.app_metadata?.provider === 'email');
  },

  /** New password for a username account. The current one is checked first, so a device left
   *  signed in cannot be used to take the account over. */
  async changePassword(current, next) {
    if (!this.sb || !this.user) throw new Error(t('acc.deleteNoAccount'));
    const check = await this.sb.auth.signInWithPassword({ email: this.user.email, password: current });
    if (check.error) throw new Error(/invalid login/i.test(check.error.message) ? t('acc.passWrong') : this.friendlyError(check.error));
    const { error } = await this.sb.auth.updateUser({ password: next });
    if (error) throw new Error(/same|different/i.test(error.message) ? t('acc.passSame') : this.friendlyError(error));
  },

  // ---------- Recovery email and "Forgot password?" (supabase/migration-2026-12-recovery-email.sql) ----------
  /** The recovery email of the signed-in account: a string, '' (none), or null (not set up on the server). */
  async recoveryEmail() {
    if (!this.sb || !this.user) return null;
    const { data, error } = await this.sb.from('recovery_emails').select('email').eq('user_id', this.user.id).maybeSingle();
    if (error) return null;
    return data?.email || '';
  },
  async setRecoveryEmail(email) {
    const e = String(email || '').trim();
    if (!/^[^@\s]{1,64}@[^@\s]{1,190}\.[^@\s]{2,24}$/.test(e)) throw new Error(t('rec.bad'));
    const { error } = await this.sb.from('recovery_emails').upsert({ user_id: this.user.id, email: e, updated_at: new Date().toISOString() });
    if (error) throw new Error(t('rec.notReady'));
  },
  async removeRecoveryEmail() {
    const { error } = await this.sb.from('recovery_emails').delete().eq('user_id', this.user.id);
    if (error) throw new Error(error.message);
  },
  /** Ask for a code (the answer is the same whether or not the account has a recovery email). */
  async requestPasswordCode(username) {
    if (!this.sb) throw new Error(t('rec.notReady'));
    const { data, error } = await this.sb.functions.invoke('password-reset', { body: { action: 'send', username: username.trim().toLowerCase(), lang: settings.get().lang } });
    if (error || !data?.ok) throw new Error(t('rec.notReady'));
  },
  async resetPasswordWithCode(username, code, password) {
    if (!this.sb) throw new Error(t('rec.notReady'));
    const { data, error } = await this.sb.functions.invoke('password-reset', { body: { action: 'reset', username: username.trim().toLowerCase(), code: String(code).trim(), password } });
    if (error) throw new Error(t('rec.notReady'));
    if (!data?.ok) throw new Error(t({ short: 'acc.passShort', expired: 'rec.expired', code: 'rec.wrongCode' }[data?.error] || 'rec.notReady'));
  },

  /** Sign out here, or (everywhere) on every device signed in to this account. */
  async signOut({ everywhere } = {}) {
    await Promise.resolve(this.beforeSignOut?.()).catch(() => {}); // e.g. a saved-links change still waiting to go up
    await this.setPresence(null);
    this.channels?.forEach((c) => this.sb.removeChannel(c));
    this.channels = [];
    if (this.sb) {
      if (everywhere) { const { error } = await this.sb.auth.signOut({ scope: 'global' }); if (error) throw new Error(error.message); }
      else await this.sb.auth.signOut();
    }
    localStorage.removeItem('sahra.local');
    const wasId = this.user?.id;
    Object.assign(this, { user: null, profile: null, friends: [], history: [], local: false });
    this.online.clear();
    this.onSignedOut?.(wasId);
    this.emit();
  },

  /** Erase the account for good: profile, friendships, watch history and the sign-in itself
   *  (supabase/migration-2026-12-delete-account.sql). Then forget it on this device too. */
  async deleteAccount() {
    if (!this.sb || !this.user) throw new Error(t('acc.deleteNoAccount'));
    const { error } = await this.sb.rpc('delete_my_account');
    if (error) throw new Error(/function .*delete_my_account|PGRST202/i.test(error.message + error.code) ? t('acc.deleteUnavailable') : error.message);
    await this.setPresence(null).catch(() => {});
    this.channels?.forEach((c) => this.sb.removeChannel(c));
    this.channels = [];
    await this.sb.auth.signOut({ scope: 'local' }).catch(() => {}); // the session is gone on the server already
    localStorage.removeItem('sahra.local');
    localStorage.removeItem('sahra.history');
    const wasId = this.user?.id;
    Object.assign(this, { user: null, profile: null, friends: [], history: [], local: false });
    this.onSignedOut?.(wasId);
    this.online.clear();
    this.emit();
  },

  useLocal() { this.local = true; localStorage.setItem('sahra.local', '1'); this.loadLocalHistory(); this.emit(); },

  async afterSignIn(user) {
    this.user = user;
    this.local = false;
    localStorage.removeItem('sahra.local');
    // On a weak connection a request can hang with no answer at all, and the app would stay on its
    // opening screen. Wait a few seconds at most: what arrives later fills in then.
    const late = (p, ms) => Promise.race([p, new Promise((r) => setTimeout(() => r(LATE), ms))]);
    const LATE = {};
    const profileReq = this.sb.from('profiles').select('*').eq('id', user.id).maybeSingle();
    const fallback = { id: user.id, username: user.user_metadata?.username, display_name: user.user_metadata?.display_name || user.user_metadata?.full_name, color: USER_COLORS[0] };
    const applyProfile = (p) => {
      this.profile = p || fallback;
      settings.set({ name: this.profile.display_name || this.profile.username, color: this.profile.color || settings.get().color });
    };
    const res = await late(profileReq, 6000);
    if (res === LATE) {
      applyProfile(null);
      profileReq.then(({ data }) => { if (data && this.user?.id === user.id) { applyProfile(data); this.emit(); } }, () => {});
    } else applyProfile(res.data);
    const lists = Promise.all([this.loadFriends(), this.loadHistory()]);
    if (await late(lists, 6000) === LATE) lists.then(() => { if (this.user?.id === user.id) this.emit(); }, () => {});
    this.listen();
    this.emit();
  },

  async updateProfile(patch) {
    if (this.profile && this.sb) {
      const { data, error } = await this.sb.from('profiles').update(patch).eq('id', this.profile.id).select().single();
      if (error) throw error;
      this.profile = data;
    }
    settings.set({ name: patch.display_name ?? settings.get().name, color: patch.color ?? settings.get().color });
    this.emit();
  },

  // ---------- Friends ----------
  async loadFriends() {
    const me = this.user.id;
    const { data, error } = await this.sb.from('friendships')
      .select('user_id, friend_id, status, a:profiles!friendships_user_id_fkey(id,username,display_name,color), b:profiles!friendships_friend_id_fkey(id,username,display_name,color)')
      .or(`user_id.eq.${me},friend_id.eq.${me}`);
    if (error) { console.warn(error); return; }
    this.friends = (data || []).map((r) => {
      const other = r.user_id === me ? r.b : r.a;
      const state = r.status === 'accepted' ? 'accepted' : r.user_id === me ? 'outgoing' : 'incoming';
      return { ...other, state };
    });
  },

  async addFriend(username) {
    const uname = username.trim().toLowerCase().replace(/^@/, '');
    if (uname === this.profile?.username) throw new Error("That's you.");
    const { data: other } = await this.sb.from('profiles').select('id,username').eq('username', uname).maybeSingle();
    if (!other) throw new Error(`No one is called @${uname}.`);
    const existing = this.friends.find((f) => f.id === other.id);
    if (existing?.state === 'incoming') return this.acceptFriend(other.id);
    if (existing) throw new Error(`@${uname} is already on your list.`);
    const { error } = await this.sb.from('friendships').insert({ user_id: this.user.id, friend_id: other.id, status: 'pending' });
    if (error) throw error;
    this.ping(other.id, 'friend-request', {});
    await this.loadFriends();
    this.emit();
  },

  async acceptFriend(id) {
    const { error } = await this.sb.from('friendships').update({ status: 'accepted' }).eq('user_id', id).eq('friend_id', this.user.id);
    if (error) throw error;
    this.ping(id, 'friend-accepted', {});
    await this.loadFriends();
    this.emit();
  },

  async declineFriend(id) { return this.removeFriend(id); },

  /** Remove a friend, cancel your request, or decline theirs. */
  async removeFriend(id) {
    const me = this.user.id;
    const { error } = await this.sb.from('friendships').delete().or(`and(user_id.eq.${me},friend_id.eq.${id}),and(user_id.eq.${id},friend_id.eq.${me})`);
    if (error) throw error;
    await this.loadFriends();
    this.emit();
  },

  isFriend(id) { return this.friends.some((f) => f.id === id && f.state === 'accepted'); },

  statusOf(id) {
    const o = this.online.get(id);
    if (!o) return { key: 'offline', text: t('status.offline') };
    // Presence only says "in a room": the code itself goes to friends privately (askJoin).
    if (o.inRoom || o.room) return { key: 'inroom', text: t('status.inRoom'), inRoom: true };
    return { key: 'online', text: t('status.online') };
  },

  // ---------- Presence & invites (Supabase Realtime) ----------
  listen() {
    if (!this.sb || this.channels?.length) return;
    const me = this.user.id;
    this.lobby = this.sb.channel('sahra-online', { config: { presence: { key: me } } });
    this.lobby.on('presence', { event: 'sync' }, () => {
      this.online.clear();
      for (const [id, metas] of Object.entries(this.lobby.presenceState())) this.online.set(id, metas[metas.length - 1]);
      this.emit();
    });
    this.lobby.subscribe((s) => { if (s === 'SUBSCRIBED') this.setPresence(Room.code || ''); });
    // Invites and friend requests: a private channel only you can read and only people on your
    // friends list can write to (policies in supabase/schema.sql).
    this.inbox = this.sb.channel('sahra-inbox-' + me, { config: { private: true } });
    this.inbox.on('broadcast', { event: '*' }, ({ event, payload }) => this.onPing(event, payload));
    Promise.resolve(this.sb.realtime.setAuth?.()).catch(() => {}).finally(() => this.inbox.subscribe());
    this.channels = [this.lobby, this.inbox];
  },

  async setPresence(room) {
    if (!this.lobby) return;
    if (room === null) return this.lobby.untrack();
    await this.lobby.track({ inRoom: !!room, name: this.me.name, at: Date.now() });
  },

  async ping(userId, event, payload) {
    if (!this.sb) return;
    // Sent over HTTP without joining their channel (so we never need to read it), with a time limit.
    const ch = this.sb.channel('sahra-inbox-' + userId, { config: { private: true } });
    try {
      await ch.httpSend(event, { ...payload, from: this.user.id, name: this.me.name, color: this.me.color }, { timeout: 10000 });
    } catch (e) {
      console.warn('ping failed', e);
      throw new Error(t('friends.sendFailed'));
    } finally { this.sb.removeChannel(ch); }
  },

  invite(userId, code) { return this.ping(userId, 'invite', { code }); },

  /** Ask a friend who is in a room for its code; their app answers with an invite, and we join. */
  askJoin(userId) {
    this.asking = { id: userId, at: Date.now() };
    toast(t('friend.asking'));
    return this.ping(userId, 'ask-join', {}).catch((e) => { this.asking = null; toast(e.message); });
  },

  onPing(event, p) {
    if (!p || typeof p.from !== 'string') return;
    if (event === 'ask-join') {
      // Only friends get the code, and only while we are in a room.
      if (this.isFriend(p.from) && Room.inRoom) this.ping(p.from, 'invite', { code: Room.code }).catch(() => {});
      return;
    }
    if (event === 'invite') {
      if (!this.isFriend(p.from) || typeof p.code !== 'string') return;
      const asked = this.asking && this.asking.id === p.from && Date.now() - this.asking.at < 30000;
      this.asking = null;
      if (p.code === Room.code) return toast(t('friend.sameRoom'));
      return asked ? App.joinRoom(p.code) : App.showInvite(p);
    }
    if (event === 'friend-request') { toast(t('friend.wants', { n: p.name })); this.loadFriends().then(() => this.emit()); }
    if (event === 'friend-accepted') { toast(t('friend.accepted', { n: p.name })); this.loadFriends().then(() => this.emit()); }
  },

  // ---------- Watch history ----------
  /** A plain pasted web page (kind 'web' with no YouTube id, no streaming
   *  platform and no video found on it) belongs to Recent links, never to
   *  Continue watching. Streaming-platform episode pages (source.platform /
   *  source.page, saved by App.saveProgress) and YouTube videos still save. */
  isLinkOnlySource(source) {
    if (!source) return true;
    if (source.platform || source.page) return false;
    return source.kind === 'web' && !source.yt;
  },
  /** A history row of a plain web page: kind 'web' with no YouTube id and no platform. */
  isLinkOnlyRow(row) { return !!row && row.kind === 'web' && !row.source?.yt && !row.source?.platform && !row.source?.page; },

  /** One-time cleanup: plain pasted web pages used to land in Continue
   *  watching; they belong to Recent links. Drops only those rows (local history
   *  and, when signed in, the server rows too); platform episode pages stay. Runs once per device. */
  async cleanWebHistory() {
    try {
      if (localStorage.getItem('sahra.webCleanup.v1') === '1') return;
      localStorage.setItem('sahra.webCleanup.v1', '1');
      const bad = this.history.filter((h) => this.isLinkOnlyRow(h)).map((h) => h.key);
      if (bad.length) await this.removeHistory(bad);
    } catch {}
  },

  keyFor(source) {
    // Every episode of a series shares one entry: Continue watching keeps one place per title.
    const series = typeof HistoryCore !== 'undefined' && HistoryCore.seriesKey(source);
    if (series) return series;
    // A YouTube video has one row, however its player's address was written (it carries the second it started at).
    const yt = typeof HistoryCore !== 'undefined' && HistoryCore.ytKey(source);
    if (yt) return yt;
    // Stardima: every episode of a series shares one row too (the series' address in its episode's page).
    const sd = source.platform === 'stardima' && String(source.url || '').match(/stardima\.com\/tvshow\/([^/?#]+)\/play\//);
    if (sd) return `web:stardima:show:${sd[1]}`;
    // MyCima: an episode's address carries its series (&show=), so its episodes share one row too.
    const mc = source.platform === 'mycima' && String(source.url || '').match(/mycima\.cc\/watch\.php\?vid=[0-9a-z]+&show=([0-9a-z]+)/i);
    if (mc) return `web:mycima:show:${mc[1]}`;
    if (source.kind === 'iptv') return `iptv:${source.host || ''}:${source.streamType}:${source.streamId || source.title}`;
    if (source.kind === 'web' || source.kind === 'media') return `${source.kind}:${source.url}`;
    if (source.kind === 'music') return `music:${source.videoId}`;
    return null; // screen shares and local files are not resumable
  },

  // ---------- Documents that follow the account (sync-core.js) ----------
  // saved_links and music_library: one row per person. user_docs (supabase/migration-2026-12-user-docs.sql):
  // one row per person and kind. Each read gives the row's version (updated_at); a write goes through only
  // if the row still has the version this device read, so two devices never wipe each other's changes.
  docQuery(q, kind) { q = q.eq('user_id', this.user.id); return kind ? q.eq('kind', kind) : q; },
  /** { state, ver }, null when there is no copy yet, undefined when it can't be read (offline, no table). */
  async pullDoc(table, kind) {
    if (!this.sb || !this.user) return undefined;
    const { data, error } = await this.docQuery(this.sb.from(table).select('data,updated_at'), kind).maybeSingle();
    if (error) return undefined;
    return data ? { state: data.data, ver: data.updated_at } : null;
  },
  /** Just the version: a cheap look for news. */
  async peekDoc(table, kind) {
    if (!this.sb || !this.user) return undefined;
    const { data, error } = await this.docQuery(this.sb.from(table).select('updated_at'), kind).maybeSingle();
    if (error) return undefined;
    return data ? data.updated_at : null;
  },
  /** Write the document if nobody wrote since `ver` (null: there was no row). Returns the new version. */
  async pushDoc(table, kind, state, ver) {
    if (!this.sb || !this.user) throw new Error('signed out');
    const at = new Date().toISOString();
    const conflict = () => Object.assign(new Error('changed on another device'), { conflict: true });
    if (ver) {
      const { data, error } = await this.docQuery(this.sb.from(table).update({ data: state, updated_at: at }), kind).eq('updated_at', ver).select('updated_at');
      if (error) throw new Error(error.message);
      if (!data || !data.length) throw conflict();
      return data[0].updated_at;
    }
    const row = { user_id: this.user.id, data: state, updated_at: at, ...(kind ? { kind } : {}) };
    const { data, error } = await this.sb.from(table).insert(row).select('updated_at');
    if (error) { if (error.code === '23505') throw conflict(); throw new Error(error.message); }
    return data && data[0] ? data[0].updated_at : at;
  },
  /** The remote that sync-core.js wants, for one document. */
  docRemote(table, kind) {
    return { pull: () => this.pullDoc(table, kind), peek: () => this.peekDoc(table, kind), push: (st, ver) => this.pushDoc(table, kind, st, ver) };
  },

  async loadHistory() {
    const rows = await this.fetchHistory();
    if (!rows) return; // could not be read: refreshHistory tries again within a minute
    this.history = rows;
    this.cleanWebHistory();
  },
  /** The person's whole watch history, newest first; null when it can't be read. */
  async fetchHistory() {
    const id = this.user.id, rows = new Map();
    for (let from = 0; ; from += HISTORY_PAGE) {
      const { data, error } = await this.sb.from('watch_history').select('*').eq('user_id', id)
        .order('updated_at', { ascending: false }).order('key').range(from, from + HISTORY_PAGE - 1);
      if (error || !data || this.user?.id !== id) return null;
      for (const r of data) if (!rows.has(r.key)) rows.set(r.key, r);
      if (data.length < HISTORY_PAGE) return [...rows.values()];
    }
  },
  /** Delete rows from the server, a few at a time. */
  async deleteHistoryRows(keys) {
    const id = this.user.id;
    for (let i = 0; i < keys.length; i += HISTORY_DELETE) {
      await this.sb.from('watch_history').delete().eq('user_id', id).in('key', keys.slice(i, i + HISTORY_DELETE));
    }
  },
  /** Continue watching from the other devices: read again (every minute while Sahra is open, and on coming
   * back to it), shown only when something changed. */
  async refreshHistory() {
    if (!this.user || !this.sb || this._refreshing) return;
    this._refreshing = true;
    try {
      const before = this.history || [];
      // A cheap look first: the same number of rows and the same newest one means nothing changed.
      const { data: top, count, error } = await this.sb.from('watch_history').select('updated_at', { count: 'exact' }).eq('user_id', this.user.id).order('updated_at', { ascending: false }).limit(1);
      if (error || !top) return;
      const at = (r) => (r ? Date.parse(r.updated_at) : 0);
      if (count === before.length && at(top[0]) === at(before[0])) return;
      const data = await this.fetchHistory();
      if (!data || this.history !== before) return; // changed here meanwhile: the next look settles it
      const sig = (l) => l.map((h) => h.key + '@' + Date.parse(h.updated_at) + ':' + h.position).join('|');
      this.history = data;
      this.cleanWebHistory();
      if (sig(this.history) !== sig(before)) this.emit();
    } catch {} finally { this._refreshing = false; }
  },
  loadLocalHistory() {
    try { this.history = JSON.parse(localStorage.getItem('sahra.history') || '[]'); } catch { this.history = []; }
    this.cleanWebHistory();
  },

  /** Take items off "Continue watching" (one of them, or all). Returns the removed rows, for Undo. */
  async removeHistory(keys) {
    const drop = new Set(keys);
    const removed = this.history.filter((h) => drop.has(h.key));
    this.history = this.history.filter((h) => !drop.has(h.key));
    if (typeof MusicHistory !== 'undefined') MusicHistory.dropped(removed.map((h) => h.key));
    this.emit();
    if (this.user && this.sb) await this.deleteHistoryRows([...drop]);
    else { try { localStorage.setItem('sahra.history', JSON.stringify(this.history)); } catch {} }
    return removed;
  },
  /** Put rows back (or in). True when they are saved. */
  async restoreHistory(rows) {
    if (!rows.length) return true;
    const back = new Set(rows.map((r) => r.key));
    this.history = [...rows, ...this.history.filter((h) => !back.has(h.key))].sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)));
    this.emit();
    if (this.user && this.sb) return !(await this.sb.from('watch_history').upsert(rows.map((r) => ({ key: r.key, kind: r.kind, title: r.title, source: r.source, position: r.position, duration: r.duration, updated_at: r.updated_at, user_id: this.user.id })), { onConflict: 'user_id,key' })).error;
    try { localStorage.setItem('sahra.history', JSON.stringify(this.history)); } catch {}
    return true;
  },

  /** Lengths found later for YouTube rows saved without one: Map video id → seconds. Their place in time stays. */
  setYtDurations(lengths) {
    return this.changeYtRows((h) => (!(h.duration > 0) && lengths.get(h.source.yt) > 0 ? { duration: lengths.get(h.source.yt) } : null));
  },
  /** Places from the person's own YouTube history (yt-sync.js): Map video id → { position, duration, updated_at? }. */
  patchYt(places) {
    const now = HistoryCore.ytPlaces(this.history);
    return this.changeYtRows((h) => (now.get(h.source.yt) === h && places.get(h.source.yt)) || null);
  },
  /** change(row) → what changes in a YouTube row, or null. */
  async changeYtRows(change) {
    const changed = [];
    const rows = this.history.map((h) => {
      const c = HistoryCore.ytKey(h.source) && change(h);
      if (!c) return h;
      const row = { ...h, ...c, position: Math.floor(c.position ?? h.position), duration: Math.floor(c.duration ?? h.duration) || null };
      changed.push(row);
      return row;
    });
    if (!changed.length) return;
    this.history = rows.sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at));
    this.emit();
    if (this.user && this.sb) await this.sb.from('watch_history').upsert(changed.map((r) => ({ key: r.key, kind: r.kind, title: r.title, source: r.source, position: r.position, duration: r.duration, updated_at: r.updated_at, user_id: this.user.id })), { onConflict: 'user_id,key' });
    else { try { localStorage.setItem('sahra.history', JSON.stringify(this.history)); } catch {} }
  },

  async saveProgress(source, position, duration, opts = {}) {
    const key = this.keyFor(source);
    if (!key || !source.title) return;
    // A series keeps how far each of its episodes was watched in its one row (the place to continue from
    // stays the last episode opened).
    if (typeof HistoryCore !== 'undefined' && HistoryCore.seriesKey(source)) {
      const prev = this.history.find((h) => h.key === key) || this.history.find((h) => HistoryCore.sameTitle(h, { key, source, title: source.title }));
      // Episodes saved one per row by older versions: keep their places in this list before those rows go.
      const base = prev?.source?.eps ? [...prev.source.eps] : [];
      for (const h of this.history) {
        const id = h.source?.streamId;
        if (h === prev || id == null || String(id) === String(source.streamId) || !HistoryCore.sameTitle(h, { key, source, title: source.title })) continue;
        if (!base.some((e) => Array.isArray(e) && String(e[0]) === String(id))) base.unshift([String(id), Math.floor(h.position || 0), Number.isFinite(h.duration) ? Math.floor(h.duration) : 0]);
      }
      let eps = HistoryCore.mergeEps(base, source.streamId, position, duration);
      if (opts.finished) eps = HistoryCore.mergeEps(eps, opts.finished.id, opts.finished.dur, opts.finished.dur);
      source = { ...source, eps };
    }
    // Stardima keeps each episode's place in its series' one row too (shown as bars on the episode list).
    const sdEp = source.platform === 'stardima' && typeof HistoryCore !== 'undefined' && String(source.url || '').match(/stardima\.com\/tvshow\/[^/?#]+\/play\/(\d+)/);
    if (sdEp) {
      const prev = this.history.find((h) => h.key === key);
      source = { ...source, eps: HistoryCore.mergeEps(prev?.source?.eps, sdEp[1], position, duration) };
    }
    const mcEp = source.platform === 'mycima' && typeof HistoryCore !== 'undefined' && String(source.url || '').match(/mycima\.cc\/watch\.php\?vid=([0-9a-z]+)&show=/i);
    if (mcEp) {
      const prev = this.history.find((h) => h.key === key);
      source = { ...source, eps: HistoryCore.mergeEps(prev?.source?.eps, mcEp[1], position, duration) };
    }
    if (source.direct) { source = { ...source }; delete source.direct; } // the host's IPTV login stays out of history
    // The length of a YouTube video already known is kept while the player does not say it yet.
    if (!Number.isFinite(duration) && typeof HistoryCore !== 'undefined' && HistoryCore.ytKey(source)) duration = HistoryCore.ytPlaces(this.history).get(source.yt)?.duration ?? undefined;
    const row = { key, kind: source.kind, title: source.title, source, position: Math.floor(position || 0), duration: Number.isFinite(duration) ? Math.floor(duration) : null, updated_at: new Date().toISOString() };
    // Older entries of the same title (saved one per episode before) give way to this one.
    const older = typeof HistoryCore !== 'undefined' ? this.history.filter((h) => h.key !== key && HistoryCore.sameTitle(h, row)).map((h) => h.key) : [];
    this.history = [row, ...this.history.filter((h) => h.key !== key && !older.includes(h.key))];
    if (older.length && this.user && this.sb) this.deleteHistoryRows(older).then(() => {}, () => {});
    if (this.user && this.sb) {
      await this.sb.from('watch_history').upsert({ ...row, user_id: this.user.id }, { onConflict: 'user_id,key' });
    } else {
      try { localStorage.setItem('sahra.history', JSON.stringify(this.history)); } catch {}
    }
    this.emit();
  },
};

if (typeof module !== 'undefined' && module.exports) module.exports = Account;
