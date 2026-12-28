/* Sahra on Android (phones, tablets and Android TV).
 * Loaded before the app's own scripts. It provides window.sahra (what Electron's preload gives the
 * desktop app), a <webview> stand-in backed by native Android web views, the Back button, the TV
 * remote (D-pad) and touch behaviour for the player. The desktop app never loads this file. */
(() => {
  if (!/SahraAndroid/.test(navigator.userAgent)) return;
  const TV = /SahraTV/.test(navigator.userAgent);
  // Sahra TV, the separate Android TV app: its own screens and remote handling come from tv/tv.js and
  // tv/tv.css, which only the TV app carries (android/app/src/tv). The phone app never has them.
  const TVAPP = /SahraTVApp/.test(navigator.userAgent);
  const root = document.documentElement;
  root.classList.add('android', TV ? 'tv' : 'touch');
  if (TVAPP && document.readyState === 'loading') document.write('<link rel="stylesheet" href="tv/tv.css" /><script src="tv/tv.js"></script>');
  const P = () => (window.Capacitor && window.Capacitor.Plugins) || {};
  const GH = 'https://api.github.com/repos/3moor111/sahra/releases/latest';
  // Sahra TV has releases of its own (tag tv-v1.2.3), never marked as the latest: every phone app up to 1.6.0 takes the
  // first .apk of the latest release, so a TV app in there could be put on phones.
  const GH_ALL = 'https://api.github.com/repos/3moor111/sahra/releases?per_page=30';
  const AUTH_REDIRECT = 'app.sahra.watchtogether://auth/callback';
  const VERSION = window.SAHRA_VERSION || '0.0.0';
  const isPhone = () => Math.min(screen.width, screen.height) < 600;
  // The app's objects are declared with const in its own scripts, so they are not on window.
  // eslint-disable-next-line no-undef
  const thePlayer = () => (typeof Player !== 'undefined' ? Player : null);

  const withTimeout = async (ms, fn) => {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), ms);
    try { return await fn(ctrl.signal); } finally { clearTimeout(t); }
  };
  // Requests to IPTV servers go through Android natively (see MediaProxy.java), so plain fetch works.
  const fetchText = (url, ms = 20000) => withTimeout(ms, async (signal) => {
    const res = await fetch(url, { signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.text();
  });
  // Services that check the page's origin (YouTube Music, LRCLIB) are asked natively.
  const nativeHttp = async (opts) => {
    const r = await P().CapacitorHttp.request({ connectTimeout: 20000, readTimeout: 20000, ...opts });
    if (r.status >= 400) throw new Error(`HTTP ${r.status}`);
    return typeof r.data === 'string' ? (() => { try { return JSON.parse(r.data); } catch { return r.data; } })() : r.data;
  };

  // Lyrics and audio-only music: the same code as the desktop app (media-core.js), asked through Android's
  // native HTTP so it can send the User-Agent and Origin those services expect.
  const core = window.SahraMediaCore;
  if (core) core.setHttp(async ({ url, method = 'GET', headers = {}, body, timeoutMs = 10000 }) => {
    let data = body;
    if (typeof body === 'string' && /json/i.test(headers['Content-Type'] || headers['content-type'] || '')) { try { data = JSON.parse(body); } catch {} }
    const r = await P().CapacitorHttp.request({ url, method, headers, data, responseType: 'text', connectTimeout: timeoutMs, readTimeout: timeoutMs });
    return { status: r.status, text: typeof r.data === 'string' ? r.data : JSON.stringify(r.data ?? '') };
  });

  // ---------- Updates: new APKs come from the GitHub release ----------
  const upd = { state: 'idle', version: VERSION };
  const updListeners = [];
  const setUpd = (patch) => { Object.assign(upd, patch); updListeners.forEach((fn) => fn({ ...upd })); };
  const newer = (a, b) => { const x = a.split(/[-+]/)[0].split('.').map(Number), y = b.split(/[-+]/)[0].split('.').map(Number); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); } return false; };
  let updAsset = null;
  async function checkUpdate() {
    if (upd.state === 'downloading' || upd.state === 'ready') return { ...upd };
    setUpd({ state: 'checking' });
    try {
      let rel = await withTimeout(20000, (signal) => fetch(TVAPP ? GH_ALL : GH, { signal }).then((r) => r.json()));
      const isTv = (a) => /-tv\.apk$/i.test(a.name), num = (r) => String(r.tag_name || '').replace(/^(tv-)?v/, '');
      // Sahra TV: the newest of its own releases. The phone app takes the phone APK, never a "-tv.apk".
      if (TVAPP) rel = (Array.isArray(rel) ? rel : []).filter((r) => !r.draft && !r.prerelease && /^tv-v\d/.test(r.tag_name) && (r.assets || []).some(isTv)).reduce((a, b) => (!a || newer(num(b), num(a)) ? b : a), null) || {};
      const next = num(rel);
      updAsset = (rel.assets || []).find((a) => (TVAPP ? /-tv\.apk$/i.test(a.name) : /\.apk$/i.test(a.name) && !/-tv\.apk$/i.test(a.name)));
      if (!next || !newer(next, VERSION) || !updAsset) setUpd({ state: 'latest' });
      else {
        setUpd({ state: 'downloading', next, percent: 0 });
        await P().SahraNative.downloadUpdate({ url: updAsset.browser_download_url });
      }
    } catch (e) { setUpd({ state: 'error', error: String(e.message || e) }); }
    return { ...upd };
  }

  // ---------- Google sign-in: the person's browser, then back to Sahra through a link ----------
  let authWait = null;
  // A room link (sahra://room/CODE or https://<room server>/r/CODE) that opened Sahra: join that room.
  let lastRoomLink = '';
  function roomLink(url) {
    if (!url || url === lastRoomLink || !/^(sahra:\/\/room\/|https:\/\/[^/]+\/r\/)/i.test(url)) return false;
    lastRoomLink = url;
    const go = () => (typeof App !== 'undefined' && App.openRoomLink ? App.openRoomLink(url) : setTimeout(go, 500)); // App: app.js, a script of the same page
    go();
    return true;
  }
  // A TV sign-in code (sahra://tv/CODE, from the TV's QR code through the phone's camera app): ask to sign that TV in.
  let lastTvLink = '';
  function tvLink(url) {
    if (!url || url === lastTvLink || !/^sahra:\/\/tv\//i.test(url)) return false;
    lastTvLink = url;
    let tries = 0;
    const go = () => {
      const ready = typeof App !== 'undefined' && typeof QrLogin !== 'undefined' && App.screen && App.screen !== 'auth' && Account.signedIn;
      if (ready) QrLogin.scan(QrLogin.codeFrom(url));
      else if (++tries < 240) setTimeout(go, 500);
    };
    go();
    return true;
  }
  function onAppUrl({ url }) {
    if (roomLink(url) || tvLink(url)) return;
    if (!url || !url.startsWith(AUTH_REDIRECT) || !authWait) return;
    const u = new URL(url.replace(/^[^:]+:\/\//, 'https://x/'));
    const code = u.searchParams.get('code'), err = u.searchParams.get('error_description') || u.searchParams.get('error');
    const w = authWait; authWait = null;
    P().Browser?.close?.().catch(() => {});
    code ? w.resolve(code) : w.reject(new Error(err || 'Sign-in was cancelled.'));
  }

  // ---------- YouTube account: Google's sign-in for TVs and phones (a code entered at google.com/device) ----------
  // Only the refresh token is kept (Sahra's private storage), so the person signs in once.
  // Full YouTube scope: reading, plus liking songs and keeping playlists on the person's own account (see main.js).
  const YT_SCOPE = 'https://www.googleapis.com/auth/youtube';
  const ytCanEdit = (scope) => String(scope || '').split(/\s+/).includes(YT_SCOPE);
  let ytAccess = null;
  const ytStore = {
    load: async () => { try { const { value } = await P().Preferences.get({ key: 'youtube' }); return value ? JSON.parse(value) : null; } catch { return null; } },
    save: (d) => P().Preferences.set({ key: 'youtube', value: JSON.stringify(d) }),
    clear: () => P().Preferences.remove({ key: 'youtube' }),
  };
  const form = (o) => Object.entries(o).map(([k, v]) => encodeURIComponent(k) + '=' + encodeURIComponent(v)).join('&');
  async function ytPost(url, params) {
    const r = await P().CapacitorHttp.request({ url, method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, data: form(params), connectTimeout: 20000, readTimeout: 20000 });
    const j = typeof r.data === 'string' ? (() => { try { return JSON.parse(r.data); } catch { return {}; } })() : (r.data || {});
    return { status: r.status, j };
  }
  async function ytAccessToken(client) {
    if (ytAccess && ytAccess.expires > Date.now() + 60000) return ytAccess.token;
    const saved = await ytStore.load();
    if (!saved?.refresh_token) throw new Error('signed-out');
    const { status, j } = await ytPost('https://oauth2.googleapis.com/token', { client_id: client.clientId, client_secret: client.clientSecret, refresh_token: saved.refresh_token, grant_type: 'refresh_token' });
    if (status >= 400) { if (j.error === 'invalid_grant') { await ytStore.clear(); throw new Error('signed-out'); } throw new Error(j.error_description || j.error || 'Google answered ' + status); }
    ytAccess = { token: j.access_token, expires: Date.now() + (j.expires_in || 3600) * 1000 };
    if (j.scope && j.scope !== saved.scope) await ytStore.save({ ...saved, scope: j.scope });
    return ytAccess.token;
  }
  // The changes Sahra makes on the person's YouTube account: like or dislike a song, and their own playlists.
  const YT_EDITS = { 'videos/rate': ['POST'], playlists: ['POST', 'PUT', 'DELETE'], playlistItems: ['POST', 'PUT', 'DELETE'], subscriptions: ['POST', 'DELETE'] };
  // e.message starts with the kind, as on the desktop: "[scope] …" (the sign-in can only read), "[quota] …", "[gone] …".
  function ytError(status, j) {
    const reason = j?.error?.errors?.[0]?.reason || j?.error?.details?.[0]?.reason || '';
    const msg = j?.error?.message || 'YouTube answered ' + status;
    let code = '';
    if (/insufficientPermissions|ACCESS_TOKEN_SCOPE_INSUFFICIENT/i.test(reason) || (status === 403 && /insufficient.*scope/i.test(msg))) code = 'scope';
    else if (/quotaExceeded|dailyLimitExceeded|rateLimitExceeded/i.test(reason)) code = 'quota';
    else if (status === 404) code = 'gone';
    else if (/manualSortRequired/i.test(reason)) code = 'sort';
    else if (status === 400) code = 'refused';
    return new Error((code ? `[${code}] ` : '') + msg);
  }
  async function ytApi(resource, params, client, method = 'GET', body = null) {
    if (method === 'GET' ? !/^([a-zA-Z]+|videos\/getRating)$/.test(resource) : !YT_EDITS[resource]?.includes(method)) throw new Error('Bad YouTube request');
    const url = `https://www.googleapis.com/youtube/v3/${resource}?` + new URLSearchParams(params || {});
    for (let attempt = 0; attempt < 2; attempt++) {
      const headers = { Authorization: 'Bearer ' + (await ytAccessToken(client)) };
      if (body) headers['Content-Type'] = 'application/json';
      const r = await P().CapacitorHttp.request({ url, method, headers, ...(body ? { data: body } : {}), connectTimeout: 20000, readTimeout: 20000 });
      if (r.status === 401 && attempt === 0) { ytAccess = null; continue; }
      let j = r.data;
      if (typeof j === 'string') { try { j = JSON.parse(j || '{}'); } catch { j = {}; } }
      if (r.status >= 400) throw ytError(r.status, j);
      return j || {};
    }
  }
  let ytCancel = null;
  // The code being entered at google.com/device is kept, so if Android closes Sahra while the person is in the
  // browser, Sahra shows the same code again on return and keeps waiting for it.
  const ytPending = {
    load: async () => { try { const { value } = await P().Preferences.get({ key: 'ytPending' }); const d = value ? JSON.parse(value) : null; return d && d.until > Date.now() + 30000 ? d : null; } catch { return null; } },
    save: (d) => P().Preferences.set({ key: 'ytPending', value: JSON.stringify(d) }),
    clear: () => P().Preferences.remove({ key: 'ytPending' }).catch(() => {}),
  };
  // Coming back to Sahra from the browser checks at once instead of at the next poll.
  let ytWake = null;
  const ytSleep = (ms) => new Promise((r) => { const t = setTimeout(() => { ytWake = null; r(); }, ms); ytWake = () => { clearTimeout(t); ytWake = null; setTimeout(r, 600); }; });
  const youtube = {
    status: async () => { const s = await ytStore.load(); return s?.refresh_token ? { signedIn: true, profile: s.profile || null, canEdit: ytCanEdit(s.scope) } : { signedIn: false }; },
    pending: async () => !!(await ytPending.load()),
    api: (resource, params, client) => ytApi(resource, params, client),
    edit: (method, resource, params, body, client) => ytApi(resource, params, client, method, body),
    signOut: async () => {
      const s = await ytStore.load();
      ytAccess = null;
      await ytStore.clear();
      if (s?.refresh_token) ytPost('https://oauth2.googleapis.com/revoke', { token: s.refresh_token }).catch(() => {});
      return true;
    },
    cancel: () => { if (ytCancel) ytCancel(); },
    // onCode({ code, url }) shows the code; resolves when the person has approved on their other device.
    signIn: async (client, onCode) => {
      if (!client?.clientId) throw new Error('YouTube sign-in is not set up yet.');
      let d = await ytPending.load();
      if (!d || d.client !== client.clientId || d.scope !== YT_SCOPE) {
        const start = await ytPost('https://oauth2.googleapis.com/device/code', { client_id: client.clientId, scope: YT_SCOPE });
        if (start.status >= 400) throw new Error(start.j.error_description || start.j.error || 'Google answered ' + start.status);
        d = { ...start.j, client: client.clientId, scope: YT_SCOPE, until: Date.now() + (start.j.expires_in || 1800) * 1000 };
        await ytPending.save(d);
      }
      onCode && onCode({ code: d.user_code, url: d.verification_url || 'https://www.google.com/device' });
      let interval = (d.interval || 5) * 1000, cancelled = false;
      ytCancel = () => { cancelled = true; ytPending.clear(); if (ytWake) ytWake(); };
      const until = d.until;
      const stop = (msg) => { ytPending.clear(); ytCancel = null; throw new Error(msg); };
      while (Date.now() < until) {
        await ytSleep(interval);
        if (cancelled) stop('Sign-in was cancelled.');
        let status, j;
        try { ({ status, j } = await ytPost('https://oauth2.googleapis.com/token', { client_id: client.clientId, client_secret: client.clientSecret, device_code: d.device_code, grant_type: 'urn:ietf:params:oauth:grant-type:device_code' })); }
        catch { continue; } // no network for a moment (the phone was switching apps): ask again
        if (cancelled) stop('Sign-in was cancelled.');
        if (status < 400 && j.refresh_token) {
          ytPending.clear();
          ytAccess = { token: j.access_token, expires: Date.now() + (j.expires_in || 3600) * 1000 };
          await ytStore.save({ refresh_token: j.refresh_token, scope: j.scope || '' });
          let profile = null;
          try { const me = await ytApi('channels', { part: 'snippet', mine: 'true' }, client); const sn = me.items?.[0]?.snippet; if (sn) profile = { name: sn.title, avatar: sn.thumbnails?.default?.url || '', channelId: me.items[0].id || '' }; } catch {}
          await ytStore.save({ refresh_token: j.refresh_token, scope: j.scope || '', profile });
          ytCancel = null;
          return { signedIn: true, profile, canEdit: ytCanEdit(j.scope) };
        }
        if (j.error === 'slow_down') interval += 5000;
        else if (j.error === 'access_denied') stop('Sign-in was cancelled.');
        else if (j.error === 'expired_token') stop('The code ran out. Try again.');
        else if (j.error && j.error !== 'authorization_pending') stop(j.error_description || j.error);
      }
      stop('The code ran out. Try again.');
    },
  };

  let ytSaidOut = false;
  window.sahra = {
    youtube,
    // Sahra's problem log (Diag.java, files/diagnostics.log): why a song went quiet and what was tried.
    diag: (...parts) => { try { P().SahraNative.diag({ line: parts.slice(0, 10).map((x) => String(x ?? '').slice(0, 200)).join(' ') }); } catch {} },
    diagText: async () => { try { return (await P().SahraNative.diagText())?.text || ''; } catch { return ''; } },
    // The yearly recap's picture (wrapped.js): Android's share sheet (WhatsApp, Instagram, save to gallery...).
    saveImage: async (data, name) => { await P().SahraNative.shareImage({ data: String(data || '').replace(/^data:image\/png;base64,/, ''), name: name || 'Sahra.png' }); return { ok: true, shared: true }; },
    ytWeb: async (endpoint, body, hl, gl, opts) => {
      const own = !!core?.tvOnly(endpoint, body); // a change on the person's account: only with their Google sign-in
      if (!own && !/^(search|browse|next|reel\/reel_watch_sequence)$/.test(endpoint)) throw new Error('Unsupported YouTube request');
      // auth (the YouTube home's suggestions): as the person signed in to youtube.com in Sahra's website views.
      let signed = null;
      if (opts && opts.auth && !opts.tv && !own && P().SahraWeb && P().SahraWeb.ytAuth) {
        try { const a = await P().SahraWeb.ytAuth(); if (a && a.authorization) signed = { Cookie: a.cookie, Authorization: a.authorization, 'X-Origin': 'https://www.youtube.com', 'X-Goog-AuthUser': '0' }; } catch {}
      }
      // Not signed in there: the Google sign-in gives the same pages (media-core.js).
      if (opts && opts.auth && !signed && core && opts.client?.clientId && core.tvWants(endpoint, body, opts.tv) && (await ytStore.load())?.refresh_token) {
        try {
          const j = await nativeHttp({ url: `https://www.youtube.com/youtubei/v1/${endpoint}?prettyPrint=false`, method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (await ytAccessToken(opts.client)) },
            data: core.tvBody(body, hl, gl) });
          return { ...j, sahraSignedIn: true, sahraTv: true };
        } catch (e) {
          if (/HTTP 401/.test(String(e && e.message))) ytAccess = null; // asked for again next time
          window.sahra.diag('yt account page', body.browseId || 'more', e && e.message);
          if (opts.tv || own) throw e;
        }
      }
      if (own) throw new Error('signed-out');
      // Signed in: YouTube's own language for them (its PREF cookie, else the phone's), so Arabic videos keep
      // their Arabic titles instead of YouTube's machine translation into the app's language.
      const hl0 = hl, gl0 = gl;
      if (signed) {
        const pref = /(?:^|;\s*)PREF=([^;]*)/.exec(signed.Cookie || '');
        const q = new URLSearchParams(pref ? pref[1] : '');
        hl = q.get('hl') || navigator.language || hl;
        gl = q.get('gl') || gl;
      }
      // The browser's own User-Agent (as Sahra's website views send it, without "; wv"): YouTube's site answers a
      // signed-in request from the browser that signed in, and Android's bare "Dalvik" one is not a browser.
      const ua = navigator.userAgent.replace('; wv)', ')').replace(/ Version\/[\d.]+/, '').replace(/ Sahra(Android|TVApp|TV)\b/g, '');
      const ask = (who, lang, country) => nativeHttp({
        url: `https://www.youtube.com/youtubei/v1/${endpoint}?prettyPrint=false`, method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: 'https://www.youtube.com', Referer: 'https://www.youtube.com/', 'User-Agent': ua, ...(who || {}) },
        data: { context: { client: { clientName: 'WEB', clientVersion: '2.20251110.00.00', hl: lang || 'en', gl: country || 'US' } }, ...body },
      });
      let j;
      try { j = await ask(signed, hl, gl); } catch (e) {
        if (!signed) throw e;
        // The signed-in ask failed: YouTube's answer for everyone, so the suggestions and Up next still show.
        window.sahra.diag('yt signed-in', endpoint, e && e.message);
        signed = null;
        j = await ask(null, hl0, gl0);
      }
      if (opts && opts.auth && j && typeof j === 'object') {
        j.sahraSignedIn = !!signed && j.responseContext?.mainAppWebResponseContext?.loggedOut === false;
        if (signed && !j.sahraSignedIn && !ytSaidOut) { ytSaidOut = true; window.sahra.diag('yt signed-in', endpoint, 'answered as signed out'); }
      }
      return j;
    },
    // A song or video played in Sahra goes into the person's own YouTube Music / YouTube history (media-core.js),
    // as the person signed in to youtube.com in Sahra's website views. Nothing happens when no one is signed in.
    ytPlayed: async (videoId, where, place) => {
      const music = where === 'music';
      const origin = music ? 'https://music.youtube.com' : 'https://www.youtube.com';
      if (!core || !P().SahraWeb || !P().SahraWeb.ytAuth) return { ok: false, why: 'unavailable' };
      let auth = null;
      try { const a = await P().SahraWeb.ytAuth({ origin }); if (a && a.authorization) auth = { Cookie: a.cookie, Authorization: a.authorization, 'X-Origin': origin, 'X-Goog-AuthUser': '0' }; } catch {}
      if (!auth) return { ok: false, why: 'signed-out' };
      const pref = new URLSearchParams((/(?:^|;\s*)PREF=([^;]*)/.exec(auth.Cookie || '') || [])[1] || '');
      const ua = navigator.userAgent.replace('; wv)', ')').replace(/ Version\/[\d.]+/, '').replace(/ Sahra(Android|TVApp|TV)\b/g, '');
      try {
        const r = await core.ytPlayed({ videoId, where: music ? 'music' : 'video', auth, ua, hl: pref.get('hl') || navigator.language || 'en', gl: pref.get('gl') || 'US', place });
        if (!r.ok) window.sahra.diag('yt history', music ? 'music' : 'video', r.why);
        return r;
      } catch (e) { window.sahra.diag('yt history', music ? 'music' : 'video', e && e.message); return { ok: false, why: 'network' }; }
    },
    ytSuggest: async (q, hl, gl) => {
      const query = String(q || '').slice(0, 120);
      if (!query.trim()) return '';
      const r = await P().CapacitorHttp.request({ url: `https://suggestqueries-clients6.youtube.com/complete/search?client=youtube&ds=yt&oe=utf-8&hl=${encodeURIComponent(hl || 'en')}&gl=${encodeURIComponent((gl || 'US').toLowerCase())}&q=${encodeURIComponent(query)}`, method: 'GET', responseType: 'text', connectTimeout: 8000, readTimeout: 8000 });
      if (r.status >= 400) throw new Error(`HTTP ${r.status}`);
      return typeof r.data === 'string' ? r.data : JSON.stringify(r.data ?? '');
    },
    xtream: async ({ server, username, password, action, params }) => {
      const u = new URL(server.replace(/\/+$/, '') + '/player_api.php');
      u.searchParams.set('username', username);
      u.searchParams.set('password', password);
      if (action) u.searchParams.set('action', action);
      for (const [k, v] of Object.entries(params || {})) u.searchParams.set(k, v);
      const whole = /^get_(vod_streams|series|live_streams)$/.test(action || '') && !(params && params.category_id);
      const text = await fetchText(u.toString(), whole ? 120000 : 20000);
      try { return JSON.parse(text); } catch {}
      // An internet provider's notice page or another web page: IPTV.api turns the code into the message.
      // eslint-disable-next-line no-undef
      const why = typeof IPTV !== 'undefined' ? IPTV.htmlReason(text) : '';
      throw new Error(why || 'Server did not return JSON — check the URL.');
    },
    fetchText: (url) => fetchText(url, 60000),
    // Playlist import: the Paste button (a web view page can't read the clipboard itself), and its progress in the
    // notification shade while it runs in the background (ImportService.java).
    clipboardText: async () => { try { return (await P().SahraNative.clipboardText()).text || ''; } catch { return ''; } },
    importProgress: (p) => P().SahraNative?.importProgress?.(p || {}).catch(() => {}),
    // Playlist import: the music services' public pages, through Android's own HTTP (as the desktop app's playlist:get).
    playlistGet: async (url) => {
      const u = new URL(String(url || ''));
      if (u.protocol !== 'https:' || !/^(open\.spotify\.com|spotify\.link|spotify\.app\.link|api\.deezer\.com|(www\.)?deezer\.com|link\.deezer\.com|deezer\.page\.link)$/i.test(u.hostname)) throw new Error('Not a playlist address Sahra reads');
      const r = await P().CapacitorHttp.request({ url: u.toString(), method: 'GET', responseType: 'text', connectTimeout: 25000, readTimeout: 25000,
        headers: { 'User-Agent': 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36', 'Accept-Language': 'ar,en;q=0.8' } });
      return { status: r.status, url: r.url || u.toString(), text: typeof r.data === 'string' ? r.data : JSON.stringify(r.data ?? '') };
    },
    ytm: async (endpoint, body, hl, gl) => {
      if (!/^(browse|search|next|music\/get_search_suggestions)$/.test(endpoint)) throw new Error('Unsupported YouTube Music request');
      return nativeHttp({
        url: `https://music.youtube.com/youtubei/v1/${endpoint}?prettyPrint=false`, method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: 'https://music.youtube.com', Referer: 'https://music.youtube.com/' },
        data: { context: { client: { clientName: 'WEB_REMIX', clientVersion: '1.20251110.01.00', hl: hl || 'en', gl: gl || 'US' } }, ...body },
      });
    },
    // Unison, LRCLIB and NetEase, best result wins (the desktop app adds Better Lyrics, which needs a
    // Cloudflare challenge in a browser window). Plain LRCLIB below only if media-core.js is missing.
    lyrics: async (track) => {
      if (core) return core.lyrics(track || {});
      const { title, artist, album, duration } = track || {};
      const q = new URLSearchParams({ track_name: title || '', artist_name: artist || '' });
      if (album) q.set('album_name', album);
      if (duration) q.set('duration', String(Math.round(duration)));
      const get = (url) => nativeHttp({ url, method: 'GET', headers: { 'User-Agent': 'Sahra (https://github.com/3moor111/sahra)' } }).catch(() => null);
      let hit = await get('https://lrclib.net/api/get?' + q);
      if (!hit || (!hit.syncedLyrics && !hit.plainLyrics)) {
        const list = await get('https://lrclib.net/api/search?' + new URLSearchParams({ track_name: title || '', artist_name: artist || '' }));
        hit = (Array.isArray(list) ? list : []).find((x) => x.syncedLyrics) || (Array.isArray(list) ? list[0] : null) || null;
      }
      return hit ? { synced: hit.syncedLyrics || '', plain: hit.plainLyrics || '' } : null;
    },
    // Opt-in audio-only music, as on the desktop: { url, itag, mimeType, bitrate, duration, loudnessDb, opus, hlsUrl, client }.
    audio: async (videoId, want) => {
      if (!core) throw new Error('Audio-only playback is not available');
      if (typeof videoId !== 'string' || !/^[\w-]{6,20}$/.test(videoId)) throw new Error('Bad video id');
      return core.ytmAudio(videoId, want);
    },
    // Songs saved for offline play, in Sahra's private storage (SahraOffline.java / OfflineStore.java). The page plays
    // them from http://localhost/_offline/<name>, which Android answers from the file itself (no network needed).
    offline: {
      download: (job) => P().SahraOffline.download(job),
      abort: async (name) => (await P().SahraOffline.abort({ name }))?.value || false,
      remove: (names) => P().SahraOffline.remove({ names: [].concat(names || []) }),
      list: async () => (await P().SahraOffline.list())?.files || [],
      read: async (name) => { const r = await P().SahraOffline.read({ name }); return typeof r?.text === 'string' ? r.text : null; },
      write: (name, text) => P().SahraOffline.write({ name, text: String(text) }),
      space: () => P().SahraOffline.space(),
      network: async () => { try { return await P().SahraOffline.network(); } catch { return { online: navigator.onLine, metered: false }; } },
      url: (name) => '/_offline/' + encodeURIComponent(name),
      onProgress: (fn) => { P().SahraOffline?.addListener('progress', (p) => { try { fn(p); } catch {} }); },
    },
    // Saved IPTV logins stay on this device, in Sahra's private storage.
    loadAccounts: async () => { try { const { value } = await P().Preferences.get({ key: 'accounts' }); return value ? JSON.parse(value) : []; } catch { return []; } },
    saveAccounts: async (list) => { await P().Preferences.set({ key: 'accounts', value: JSON.stringify(list || []) }); return true; },
    screenSources: async () => (TV ? [] : [{ id: 'screen', name: 'Your screen', thumb: 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 180"><rect width="320" height="180" rx="14" fill="#1d1d24"/><rect x="118" y="34" width="84" height="112" rx="12" fill="none" stroke="#e8b931" stroke-width="6"/><circle cx="160" cy="132" r="5" fill="#e8b931"/></svg>') }]),
    selectScreen: async () => true,
    googleAuth: (url) => new Promise((resolve, reject) => {
      if (!/^https:\/\//.test(url)) return reject(new Error('Bad sign-in address'));
      authWait = { resolve, reject };
      const open = P().Browser ? P().Browser.open({ url }) : P().SahraNative.openExternal({ url });
      Promise.resolve(open).catch(() => { authWait = null; reject(new Error(TV ? 'Google sign-in needs a browser. Sign in with a Sahra username instead.' : 'Could not open the browser.')); });
      setTimeout(() => { if (authWait) { authWait = null; reject(new Error('Sign-in timed out. Try again.')); } }, 5 * 60 * 1000);
    }),
    authRedirect: async () => AUTH_REDIRECT,
    updates: {
      get: async () => ({ ...upd }),
      check: checkUpdate,
      install: async () => { if (upd.state === 'ready') await P().SahraNative.installUpdate(); },
      on: (fn) => updListeners.push(fn),
    },
    fullscreen: async () => true,
    onFullscreen: () => {},
    // "Play video only": the native website view reports plain video streams it loads (SahraWeb.java).
    onMediaFound: (fn) => mediaFound.push(fn),
    // The page goes as Referer to the stream and to every host its pieces came from, like the desktop.
    // Stardima inside Sahra (renderer/stardima.js): the site's pages, its video page and the video servers'
    // pages, asked through Android's native HTTP with the phone's browser name (only these sites, only reading).
    stardimaGet: async (url, { json, referer } = {}) => {
      const u = new URL(url);
      if (u.protocol !== 'https:' || !/(^|\.)(stardima\.com|hyperwatching\.com|uqload\.[a-z]{2,4}|lulustream\.com|luluvdo\.com|luplaylu\.com|tnmr\.org|cdn-tnmr\.org|mixdrop\.[a-z]{2,4}|mxdrop\.[a-z]{2,4}|mxcontent\.net|savefiles\.com|hgcloud\.to|streamhg\.[a-z]{2,4})$/i.test(u.hostname)) throw new Error('not a Stardima address');
      const ua = navigator.userAgent.replace('; wv)', ')').replace(/ Version\/[\d.]+/, '').replace(/ Sahra(Android|TVApp|TV)\b/g, '');
      const headers = { 'User-Agent': ua, 'Accept-Language': 'ar,en;q=0.8', Accept: json ? 'application/json, text/plain, */*' : 'text/html,application/xhtml+xml,*/*;q=0.8' };
      if (json) headers['X-Requested-With'] = 'XMLHttpRequest';
      if (referer && /^https:\/\//.test(referer)) headers.Referer = referer;
      const r = await P().CapacitorHttp.request({ url: u.toString(), method: 'GET', headers, responseType: 'text', connectTimeout: 20000, readTimeout: 25000 });
      return { status: r.status, url: r.url || u.toString(), text: typeof r.data === 'string' ? r.data : JSON.stringify(r.data ?? '') };
    },
    // MyCima (renderer/mycima.js): its pages and its video servers' pages, the same way.
    mycimaGet: async (url, { referer } = {}) => {
      const u = new URL(url);
      if (u.protocol !== 'https:' || !/(^|\.)(mycima\.cc|liiivideo\.com|visitmycityfor365days\.cc|mixdrop\.[a-z]{2,4}|mxdrop\.[a-z]{2,4}|mxcontent\.net)$/i.test(u.hostname)) throw new Error('not a MyCima address');
      const ua = navigator.userAgent.replace('; wv)', ')').replace(/ Version\/[\d.]+/, '').replace(/ Sahra(Android|TVApp|TV)\b/g, '');
      const headers = { 'User-Agent': ua, 'Accept-Language': 'ar,en;q=0.8', Accept: 'text/html,application/xhtml+xml,*/*;q=0.8' };
      if (referer && /^https:\/\//.test(referer)) headers.Referer = referer;
      const r = await P().CapacitorHttp.request({ url: u.toString(), method: 'GET', headers, responseType: 'text', connectTimeout: 20000, readTimeout: 25000 });
      return { status: r.status, url: r.url || u.toString(), text: typeof r.data === 'string' ? r.data : JSON.stringify(r.data ?? '') };
    },
    mediaPrepare: async (info) => {
      await P().SahraNative.mediaPrepare(info);
      for (const h of lastMediaHosts) await P().SahraNative.mediaPrepare({ url: 'https://' + h + '/', referer: info.referer || info.url });
    },
    // A TV has no browser to hand the address to (the button did nothing): show it as a code for a phone instead.
    openExternal: (url) => (TVAPP && window.SahraTV ? window.SahraTV.showLink(url) : P().SahraNative.openExternal({ url })),
    // Music in the background: Android keeps Sahra running while a song is loaded and shows it with its
    // controls in the notification shade, on the lock screen and on headphones (MusicService.java).
    music: {
      show: (d) => P().SahraNative.musicShow(d),
      hide: () => P().SahraNative.musicHide().catch(() => {}),
      openNotifySettings: () => P().SahraNative.openNotifySettings().catch(() => {}),
      // Voice: Android's "Speak now" box. Resolves with what was said ('' when nothing).
      listen: async (lang, prompt) => (await P().SahraNative.listen({ lang: lang || '', prompt: prompt || '' }))?.text || '',
      // The first listener also takes the car's tap that opened Sahra (SahraWake.java), so that song starts now.
      onAction: (fn) => { musicActions.push(fn); takeCar(); },
      openOverlaySettings: () => P().SahraNative.openOverlaySettings().catch(() => {}),
    },
    // Platforms whose web player refuses phones (Netflix's licence server rejects Android's protection when the
    // page presents as a computer): on phones their links open in the platform's own app instead.
    platformApp: async (id, url) => {
      const pkg = { netflix: 'com.netflix.mediaclient' }[id];
      if (!pkg || TV || !isPhone()) return null;
      const r = await P().SahraNative.openApp({ pkg, url }).catch(() => null);
      return r?.opened || null;
    },
    platform: async () => 'android',
    // Sahra TV: Android closed the page (little memory) or it crashed, and MainActivity opened it again: app.js carries on
    // with what was playing.
    recovered: async () => { try { return !!(TVAPP && window.SahraTVHost && window.SahraTVHost.takeRestart()); } catch { return false; } },
    // Home screen widgets (SahraWidgets.java): the page sends what "Continue watching" shows, and hears a widget
    // tap that opened Sahra (or brought it to the front). A tap from before the page listened waits for it.
    widget: {
      update: (d) => P().SahraNative?.widgetContinue?.(d).catch(() => {}),
      onOpen: (fn) => { widgetFns.push(fn); takeWidget(); },
    },
    // Songs play in Android's own music player (SahraPlayer.java, Media3), like YouTube Music: the page sends
    // { op: load|next|play|pause|seek|volume|eq|detach|stop } and hears where the song is.
    player: {
      cmd: (d) => P().SahraNative.player(d).catch(() => {}),
      onEvent: (fn) => {
        playerFns.add(fn);
        if (!playerHooked && P().SahraNative?.addListener) { playerHooked = true; P().SahraNative.addListener('player', (e) => { for (const f of [...playerFns]) { try { f(e); } catch {} } }); }
        return () => playerFns.delete(fn);
      },
    },
    // Android Auto (SahraCarService.java): the library the car shows, and the songs found by the car's search box.
    // The car's taps come back through music.onAction ("carPlay", "carSearch", ...).
    car: {
      library: (d) => P().SahraNative?.carLibrary?.(d).catch(() => {}),
      searchResult: (songs) => P().SahraNative?.carSearchResult?.({ songs }).catch(() => {}),
    },
  };

  // ---------- Screen sharing (phones and tablets): Android's capture, painted on a canvas and sent as a stream ----------
  if (!TV && navigator.mediaDevices) {
    navigator.mediaDevices.getDisplayMedia = async () => {
      const S = P().SahraScreen;
      const info = await S.start({ maxSize: 1280, fps: 12, quality: 65, audio: true });
      const canvas = document.createElement('canvas');
      canvas.width = info.width; canvas.height = info.height;
      const g = canvas.getContext('2d');
      g.fillStyle = '#000'; g.fillRect(0, 0, canvas.width, canvas.height);
      const stream = canvas.captureStream(15);
      const subs = [];
      let busy = false, ended = false, ac = null;
      subs.push(await S.addListener('frame', async ({ data }) => {
        if (busy || ended) return; // drop a frame rather than fall behind
        busy = true;
        try {
          const bin = atob(data), bytes = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
          const bmp = await createImageBitmap(new Blob([bytes], { type: 'image/jpeg' }));
          g.drawImage(bmp, 0, 0, canvas.width, canvas.height);
          bmp.close();
        } catch {}
        busy = false;
      }));
      if (info.audio) {
        ac = new AudioContext({ sampleRate: info.sampleRate || 48000 });
        const dest = ac.createMediaStreamDestination();
        let at = 0;
        subs.push(await S.addListener('audio', ({ pcm }) => {
          if (ended) return;
          const bin = atob(pcm), n = bin.length >> 2;
          const buf = ac.createBuffer(2, n, ac.sampleRate), L = buf.getChannelData(0), R = buf.getChannelData(1);
          for (let i = 0, o = 0; i < n; i++, o += 4) {
            let l = bin.charCodeAt(o) | (bin.charCodeAt(o + 1) << 8), r = bin.charCodeAt(o + 2) | (bin.charCodeAt(o + 3) << 8);
            if (l > 32767) l -= 65536; if (r > 32767) r -= 65536;
            L[i] = l / 32768; R[i] = r / 32768;
          }
          const src = ac.createBufferSource();
          src.buffer = buf; src.connect(dest);
          at = Math.max(at, ac.currentTime + 0.06);
          src.start(at); at += buf.duration;
        }));
        for (const t of dest.stream.getAudioTracks()) stream.addTrack(t);
      }
      const tracks = stream.getTracks();
      const end = () => {
        if (ended) return;
        ended = true;
        subs.forEach((s) => s.remove());
        S.stop().catch(() => {});
        ac?.close().catch(() => {});
        for (const t of tracks) { t._stop(); t.dispatchEvent(new Event('ended')); }
      };
      for (const t of tracks) { t._stop = t.stop.bind(t); t.stop = end; }
      subs.push(await S.addListener('stopped', end)); // stopped from Android's notification or the cast icon
      return stream;
    };
  }

  // ---------- Streaming sign-ins: the mark on each platform's tile (as main.js does on the desktop) ----------
  const STREAM_SITES = { 'netflix.com': 'netflix', 'mbc.net': 'shahid', 'shahid.net': 'shahid', 'osnplus.com': 'osn', 'disneyplus.com': 'disney',
    'primevideo.com': 'prime', 'amazon.com': 'prime', 'watchit.com': 'watchit', 'yango.com': 'yango', 'apple.com': 'apple' };
  const streamIdOf = (u) => { try { return STREAM_SITES[new URL(u).hostname.toLowerCase().split('.').slice(-2).join('.')] || null; } catch { return null; } };
  const LOGIN_COOKIES = {
    netflix: { urls: ['https://www.netflix.com/'], names: ['NetflixId', 'SecureNetflixId'] },
    prime: { urls: ['https://www.primevideo.com/', 'https://www.amazon.com/', 'https://www.amazon.eg/', 'https://www.amazon.ae/', 'https://www.amazon.sa/', 'https://www.amazon.co.uk/'], names: /^(sess-)?at-(main|acb\w*)(-av)?$|^x-(main|acb\w*)(-av)?$/ },
    apple: { urls: ['https://www.apple.com/', 'https://tv.apple.com/'], names: ['myacinfo', 'media-user-token'] },
    yango: { urls: ['https://yango.com/', 'https://play.yango.com/'], names: ['Session_id'] },
  };
  const SIGNED_IN = '*', STREAM_KEY = 'sahra.streamLogins';
  const LOGIN_ID = /^(?:[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,24}|\+?[0-9][0-9 ()-]{6,19})$/;
  const streamFns = [];
  const loadLogins = () => { try { return JSON.parse(localStorage.getItem(STREAM_KEY) || '{}') || {}; } catch { return {}; } };
  const saveLogins = (map) => { try { localStorage.setItem(STREAM_KEY, JSON.stringify(map)); } catch {} for (const fn of streamFns) { try { fn(map); } catch {} } };
  function noteStreamSignIn(url, channel, value) {
    const id = streamIdOf(url);
    if (!id) return;
    const map = loadLogins();
    if (channel === 'stream:email') {
      const email = String(value || '').trim();
      if (!LOGIN_ID.test(email) || map[id] === email) return;
      map[id] = email;
    } else {
      if (map[id]) return;
      map[id] = SIGNED_IN;
    }
    saveLogins(map);
  }
  async function streamLoginsNow() {
    const map = loadLogins();
    const W = P().SahraWeb;
    if (W && W.cookieNames) {
      await Promise.all(Object.entries(LOGIN_COOKIES).map(async ([id, c]) => {
        try {
          const named = (n) => (c.names instanceof RegExp ? c.names.test(n) : c.names.includes(n));
          const lists = await Promise.all(c.urls.map((url) => W.cookieNames({ url }).then((r) => r.names || []).catch(() => [])));
          const has = lists.flat().some(named);
          if (has && !map[id]) map[id] = SIGNED_IN;
          if (!has && map[id] === SIGNED_IN) delete map[id]; // signed out on the site itself
        } catch {}
      }));
      try { localStorage.setItem(STREAM_KEY, JSON.stringify(map)); } catch {}
    }
    return map;
  }
  window.sahra.streamLogins = {
    get: () => streamLoginsNow(),
    forget: async (id) => { const map = loadLogins(); delete map[id]; saveLogins(map); return map; },
    on: (fn) => { streamFns.push(fn); },
  };
  // A link a site opens as a new tab or window (after a tap): Sahra shows it as a tab, as on the desktop.
  const openTabFns = [];
  window.sahra.onOpenTab = (fn) => { openTabFns.push(fn); };

  // ---------- <webview>: a native Android web view laid over the page where the element sits ----------
  const views = new Map();
  let seq = 0;
  class SahraWebview extends HTMLElement {
    constructor() { super(); this._id = 'w' + (++seq) + '_' + Date.now().toString(36); this._url = ''; }
    connectedCallback() {
      if (this._made) return;
      this._url = this.getAttribute('src') || 'about:blank';
      this._create();
    }
    _create() {
      this._made = true;
      views.set(this._id, this);
      P().SahraWeb.create({ id: this._id, url: this._url, referer: this.getAttribute('httpreferrer') || undefined, desktop: this.hasAttribute('data-desktop') }).then(() => { this._key = ''; place(); });
    }
    disconnectedCallback() {
      queueMicrotask(() => {
        if (this.isConnected || !this._made) return;
        this._made = false;
        views.delete(this._id);
        P().SahraWeb.destroy({ id: this._id });
      });
    }
    // Its page is gone (Sahra TV: Android closed the process that draws it): the native view went with it, and the
    // next address opens in a new one.
    _lost() { this._made = false; views.delete(this._id); this._id = 'w' + (++seq) + '_' + Date.now().toString(36); }
    loadURL(url, opts) { this._url = url; if (!this._made && this.isConnected) { this._create(); return Promise.resolve(); } return P().SahraWeb.loadURL({ id: this._id, url, referer: opts && opts.httpReferrer }); }
    getURL() { return this._url; }
    // Back and forward inside an extra tab (player.js): the pages it went through in this view. The main
    // website view keeps its own trail in player.js.
    _noteNav(url, inPage) {
      if (this._moving) { this._moving = false; return; }
      if (!this._hist) { this._hist = []; this._at = -1; }
      if (this._hist[this._at] === url) return;
      this._hist = this._hist.slice(0, this._at + 1).concat(url).slice(-50);
      this._at = this._hist.length - 1;
    }
    tabCanGoBack() { return !!this._hist && this._at > 0; }
    tabCanGoForward() { return !!this._hist && this._at < this._hist.length - 1; }
    tabGoBack() { if (!this.tabCanGoBack()) return; this._at--; this._moving = true; this.executeJavaScript('history.back()').catch(() => { this._moving = false; }); }
    tabGoForward() { if (!this.tabCanGoForward()) return; this._at++; this._moving = true; this.executeJavaScript('history.forward()').catch(() => { this._moving = false; }); }
    getWebContentsId() { return this._id; }
    async executeJavaScript(code, gesture) { const r = await P().SahraWeb.executeJavaScript({ id: this._id, code: String(code), gesture: !!gesture }); try { return JSON.parse(r.json); } catch { return r.json; } }
    send(channel, ...args) { P().SahraWeb.send({ id: this._id, channel, args }); }
  }
  customElements.define('sahra-webview', SahraWebview);
  const create = document.createElement.bind(document);
  document.createElement = (tag, opts) => create(String(tag).toLowerCase() === 'webview' ? 'sahra-webview' : tag, opts);

  // Keep each native view on top of its element: position, size, and hidden when the element is.
  function place() {
    for (const v of views.values()) {
      const r = v.getBoundingClientRect();
      let shown = v.isConnected && r.width > 2 && r.height > 2 && v.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true, opacityProperty: true, visibilityProperty: true });
      // The room panel opens over the video: let it show.
      const drawer = document.getElementById('roomDrawer');
      // A YouTube video whose page has not come yet: the loading picture under it shows meanwhile.
      if (shown && !v._came && v.parentElement?.querySelector(':scope > .yt-load')) shown = false;
      if (shown && drawer && !drawer.classList.contains('hidden') && drawer.checkVisibility()) shown = false;
      // The list of videos found on the page opens over it too.
      if (shown && document.querySelector('.found-menu')) shown = false;
      const inPlayer = TV && shown && !!v.closest('#s-player.web-mode');
      // A YouTube video has its page of buttons beside it: the remote is for them until the video fills the screen.
      const beside = inPlayer && !!v.closest('#s-player.yt-watch:not(.site-full)');
      const focus = inPlayer && !beside, leave = beside;
      const key = [r.left, r.top, r.width, r.height, shown, focus, leave].map((n) => (typeof n === 'number' ? Math.round(n) : n)).join(',');
      if (key === v._key) continue;
      v._key = key;
      // Sahra TV draws on a 1280x720 canvas that the web view scales to the screen: native views need screen units.
      const k = TVAPP ? (window.visualViewport?.scale || 1) : 1;
      P().SahraWeb.setBounds({ id: v._id, x: r.left * k, y: r.top * k, w: r.width * k, h: r.height * k, visible: shown, focus, leave });
    }
  }
  setInterval(place, 150);
  addEventListener('resize', place);

  // ---------- Native events ----------
  const mediaFound = [];
  const musicActions = [];
  const playerFns = new Set();
  let playerHooked = false;
  const widgetFns = [];
  let carTaken = false;
  async function takeCar() {
    if (carTaken) return;
    carTaken = true;
    const d = await P().SahraNative?.carTake?.().catch(() => null);
    if (!d) return;
    const send = (e) => { for (const fn of musicActions) { try { fn(e); } catch {} } };
    if (d.action) send({ action: d.action, ms: d.ms, arg: d.arg });
    if (d.askOverlay) send({ action: 'carAskOverlay' });
  }
  async function takeWidget() {
    if (!widgetFns.length) return; // the app isn't listening yet: the tap waits in Android until it is
    const d = await P().SahraNative?.widgetTake?.().catch(() => null);
    if (!d || !d.what) return;
    for (const fn of widgetFns) { try { fn(d); } catch {} }
  }
  let lastMediaHosts = [];
  function hookNative() {
    const p = P();
    if (!p.SahraWeb || hookNative.done) return;
    hookNative.done = true;
    p.SahraWeb.addListener('event', (d) => {
      const v = views.get(d.id);
      if (!v) return;
      if (d.type === 'media-found') {
        lastMediaHosts = Array.isArray(d.hosts) ? d.hosts : [];
        for (const fn of mediaFound) { try { fn({ url: d.url, kind: d.kind, page: d.page, referer: d.referer, wcId: d.id, size: d.size || undefined }); } catch {} }
        return;
      }
      if (d.type === 'open-tab') { for (const fn of openTabFns) { try { fn({ url: d.url, from: d.id }); } catch {} } return; }
      if (d.type === 'ipc-message' && (d.channel === 'stream:email' || d.channel === 'stream:signedin')) { noteStreamSignIn(v._url, d.channel, (d.args || [])[0]); return; }
      if (d.url) v._url = d.url;
      if (d.type === 'did-navigate') v._came = true;
      if (d.url && (d.type === 'did-navigate' || d.type === 'did-navigate-in-page')) v._noteNav(d.url);
      if (d.type === 'render-process-gone') v._lost();
      const ev = new Event(d.type);
      Object.assign(ev, { channel: d.channel, args: d.args || [], url: d.url, isMainFrame: d.isMainFrame !== false });
      v.dispatchEvent(ev);
    });
    p.SahraNative?.addListener('musicAction', (d) => { for (const fn of musicActions) { try { fn(d); } catch {} } });
    p.SahraNative?.addListener('widgetOpen', () => takeWidget());
    p.SahraNative?.addListener('update', (s) => {
      if (s.state === 'downloading') setUpd({ state: 'downloading', percent: s.percent });
      else if (s.state === 'ready') setUpd({ state: 'ready' });
      else if (s.state === 'error') setUpd({ state: 'error', error: s.error });
    });
    p.App?.addListener('appUrlOpen', onAppUrl);
    p.App?.getLaunchUrl?.().then((r) => roomLink(r?.url) || tvLink(r?.url)).catch(() => {}); // Sahra was started by a room link
    p.App?.addListener('resume', () => { if (ytWake) ytWake(); });
    // Back (phone gesture or the remote's Back): the same as Escape in the desktop app; on the start screen, leave.
    p.App?.addListener('backButton', async () => {
      // A website's fullscreen video: Back leaves fullscreen first, as in Chrome.
      const full = await p.SahraWeb?.exitFullscreen?.().catch(() => null);
      if (full?.left) return;
      // Sahra TV: menus, dialogs and the player's controls close first (tv/tv.js).
      if (TVAPP && window.SahraTV?.back?.()) return;
      const screenName = document.getElementById('app')?.dataset.screen;
      const drawerOpen = !document.getElementById('roomDrawer')?.classList.contains('hidden');
      const openMenu = document.querySelector('.vp .vp-menu:not(.hidden)');
      if (openMenu) return openMenu.classList.add('hidden');
      if (document.querySelector('.wrap-ov') && typeof Wrapped !== 'undefined') return Wrapped.close(); // the yearly recap
      if (!drawerOpen && (screenName === 'menu' || screenName === 'auth')) return p.SahraNative.minimize();
      const esc = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true });
      esc.sahraBack = true; // the phone's Back, not a key: on a website it goes to the previous page first
      document.dispatchEvent(esc);
    });
    setTimeout(checkUpdate, 8000);
    setInterval(checkUpdate, 6 * 3600 * 1000);
  }
  hookNative();
  addEventListener('DOMContentLoaded', hookNative);
  // A YouTube sign-in that was waiting when Android closed Sahra picks up again by itself.
  // eslint-disable-next-line no-undef
  addEventListener('DOMContentLoaded', () => setTimeout(() => { try { if (typeof YouTube !== 'undefined') YouTube.loadStatus(); } catch {} }, 2500));

  // ---------- Words for a phone, tablet or TV instead of a computer ----------
  addEventListener('DOMContentLoaded', () => {
    // eslint-disable-next-line no-undef
    const dict = typeof I18N !== 'undefined' ? I18N : null;
    if (!dict) return;
    const en = {
      'card.file': 'From this device', 'card.screen': 'Your screen, with sound',
      'theme.system': 'Same as this device',
      'acc.lede': 'Your IPTV logins are stored on this device and never sent to a room.',
      'iptv.emptyS': 'Your server address, username and password, or an M3U link. It stays on this device.',
      'file.drop': 'Choose a video', 'file.or': 'Tap to pick one from this device. MP4, WebM and most MKV files work.',
    };
    const ar = {
      'card.file': 'من هذا الجهاز', 'card.screen': 'شاشتك مع الصوت',
      'theme.system': 'مثل الجهاز',
      'iptv.emptyS': 'عنوان السيرفر واسم المستخدم وكلمة المرور، أو رابط M3U. يبقى على هذا الجهاز.',
      'file.drop': 'اختر فيديو', 'file.or': 'اضغط لاختيار فيديو من هذا الجهاز. يعمل MP4 و WebM ومعظم ملفات MKV.',
    };
    if (TVAPP) { // a remote has no tap
      en['file.or'] = 'Press OK to pick one from this device. MP4, WebM and most MKV files work.';
      ar['file.or'] = 'اضغط OK لاختيار فيديو من هذا الجهاز. يعمل MP4 و WebM ومعظم ملفات MKV.';
    }
    Object.assign(dict.en || (dict.en = {}), en);
    // The page may have noted its computer words already (applyI18n): they came back at the next language change.
    // eslint-disable-next-line no-undef
    if (typeof EN_FROM_HTML !== 'undefined') Object.assign(EN_FROM_HTML, en);
    Object.assign(dict.ar || (dict.ar = {}), ar);
    const keys = Object.keys(en).map((k) => `[data-i18n="${k}"]`).join(', ');
    for (const n of document.querySelectorAll(keys)) {
      n.textContent = (dict[document.documentElement.lang] || dict.en)[n.dataset.i18n] || dict.en[n.dataset.i18n];
    }
  });

  // ---------- Player: keep the screen on, and landscape on phones while a video plays ----------
  let lastScreen = '';
  function onScreen() {
    const screenName = document.getElementById('app')?.dataset.screen || '';
    if (screenName === lastScreen) return;
    lastScreen = screenName;
    const inPlayer = screenName === 'player';
    P().SahraNative?.keepAwake({ on: inPlayer });
    if (!TV && isPhone()) {
      const kind = thePlayer()?.kind;
      if (inPlayer && kind && kind !== 'music' && kind !== 'web' && kind !== 'preview') P().ScreenOrientation?.lock({ orientation: 'landscape' }).catch(() => {});
      else P().ScreenOrientation?.unlock().catch(() => {});
    }
  }
  addEventListener('DOMContentLoaded', () => {
    const app = document.getElementById('app');
    if (app) new MutationObserver(onScreen).observe(app, { attributes: true, attributeFilter: ['data-screen'] });
  });

  // ---------- Touch: tap shows or hides the controls, double tap on a side skips 10 seconds ----------
  if (!TV) {
    let lastTap = { t: 0, side: '' }, single = null, ptr = '', idleAtDown = false;
    // Runs before the app's own listener wakes the controls, so it sees whether they were hidden.
    addEventListener('pointerdown', (e) => { ptr = e.pointerType; idleAtDown = !!document.querySelector('.player.idle'); }, true);
    const onSurface = (e) => ptr !== 'mouse' && e.target.closest?.('.vp') && !e.target.closest('.vp-bottom, .vp-bigplay, .vp-pop, button, input, .player-top');
    addEventListener('dblclick', (e) => { if (onSurface(e)) { e.stopPropagation(); e.preventDefault(); } }, true);
    addEventListener('click', (e) => {
      if (!onSurface(e)) return;
      e.stopPropagation(); e.preventDefault();
      const player = document.querySelector('.player');
      const vp = e.target.closest('.vp');
      const x = e.clientX / innerWidth, side = x < 0.35 ? 'back' : x > 0.65 ? 'fwd' : 'mid';
      const now = Date.now();
      if (side !== 'mid' && lastTap.side === side && now - lastTap.t < 320) {
        clearTimeout(single);
        const c = thePlayer()?.adapter?.controls;
        c?.skip?.(side === 'back' ? -10 : 10);
        vp.dataset.skip = side; setTimeout(() => delete vp.dataset.skip, 450);
        lastTap = { t: now, side };
        return;
      }
      lastTap = { t: now, side };
      clearTimeout(single);
      const wasIdle = idleAtDown;
      single = setTimeout(() => {
        if (wasIdle) player.dispatchEvent(new Event('mousemove')); // the app's wake already showed them; keep the timer fresh
        else player.classList.add('idle');
      }, side === 'mid' ? 0 : 230);
    }, true);
  }

  // ---------- TV remote: arrows move between things on screen, OK presses, the player gets its own keys ----------
  // (Sahra TV, the separate TV app, has its own remote handling in tv/tv.js instead of this.)
  if (TV && !TVAPP) {
    const FOCUSABLE = 'button:not([disabled]), a[href], input:not([type=hidden]):not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"]), label.tick, label.switch';
    const activeScreen = () => document.querySelector('.screen.active');
    const visible = (n) => n.checkVisibility({ checkOpacity: false, checkVisibilityCSS: true }) && n.getClientRects().length;
    function candidates() {
      const scope = [];
      const drawer = document.getElementById('roomDrawer');
      const pop = document.querySelector('.vp-pop:not(.hidden)');
      const modal = document.querySelector('.modal:not(.hidden), dialog[open], #detail:not(.hidden)');
      if (pop) scope.push(pop);
      else if (drawer && !drawer.classList.contains('hidden')) scope.push(drawer);
      else if (modal) scope.push(modal);
      else { const s = activeScreen(); if (s) scope.push(s); for (const id of ['updateCard', 'nowPlaying', 'roomPill', 'profileBtn']) { const n = document.getElementById(id); if (n) scope.push(n); } }
      const out = [];
      for (const s of scope) {
        if (s.matches(FOCUSABLE)) out.push(s);
        out.push(...s.querySelectorAll(FOCUSABLE));
      }
      return out.filter((n) => {
        if (n.matches('input[type=checkbox], input[type=radio]') && n.closest('label')) return false; // the label stands for it
        if (n.closest('.player.idle .vp-bottom')) return false;
        return visible(n);
      });
    }
    function move(dir) {
      const list = candidates();
      const cur = document.activeElement && document.activeElement !== document.body && list.includes(document.activeElement) ? document.activeElement : null;
      if (!cur) { const first = list.find((n) => n.matches('.card, .stream-tile, .channel-card, .tile, button.btn-primary')) || list[0]; return first && focus(first); }
      const a = cur.getBoundingClientRect();
      const ax = a.left + a.width / 2, ay = a.top + a.height / 2;
      let best = null, bestScore = Infinity;
      for (const n of list) {
        if (n === cur || cur.contains(n) || n.contains(cur)) continue;
        const b = n.getBoundingClientRect();
        const bx = b.left + b.width / 2, by = b.top + b.height / 2;
        // Compare centres with some slack: a focused card is drawn a little raised and larger.
        const dx = bx - ax, dy = by - ay;
        // Left and right stay on the same row.
        if ((dir === 'left' || dir === 'right') && (b.bottom <= a.top + 2 || b.top >= a.bottom - 2)) continue;
        let main, cross;
        if (dir === 'right') { if (dx <= a.width * 0.3) continue; main = Math.max(0, b.left - a.right); cross = Math.abs(dy); }
        else if (dir === 'left') { if (dx >= -a.width * 0.3) continue; main = Math.max(0, a.left - b.right); cross = Math.abs(dy); }
        else if (dir === 'down') { if (dy <= a.height * 0.3) continue; main = Math.max(0, b.top - a.bottom); cross = Math.abs(dx); }
        else { if (dy >= -a.height * 0.3) continue; main = Math.max(0, a.top - b.bottom); cross = Math.abs(dx); }
        const score = main + cross * 2.5;
        if (score < bestScore) { bestScore = score; best = n; }
      }
      if (best) focus(best);
      else if (dir === 'up' || dir === 'down') {
        // Nothing further that way: scroll the screen so more comes into view.
        const sc = activeScreen(); sc && sc.scrollBy({ top: dir === 'down' ? 300 : -300, behavior: 'smooth' });
      }
    }
    // Text boxes are only highlighted while passing over them (read-only, so the TV keyboard stays
    // closed and the arrows keep moving); OK opens the keyboard to type.
    const isText = (n) => n && (n.tagName === 'TEXTAREA' || (n.tagName === 'INPUT' && !/^(checkbox|radio|range|button|submit|file)$/.test(n.type)));
    function focus(n) {
      if (isText(n) && !n.readOnly) { n.readOnly = true; n.dataset.tvLocked = '1'; }
      n.focus({ preventScroll: true });
      n.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
      // A row that scrolls sideways: keep the focused item well inside.
      const row = n.closest('.cw-row, .rail, .row-scroll, .channel-row');
      if (row) n.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
    }
    const DIRS = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };
    addEventListener('focusout', (e) => { const n = e.target; if (isText(n) && n.dataset.tvLocked) { n.readOnly = false; delete n.dataset.tvLocked; } }, true);
    addEventListener('keydown', (e) => {
      if (document.querySelector('.wrap-ov')) return; // the yearly recap turns its own pages with the remote
      const screenName = document.getElementById('app')?.dataset.screen;
      const ae = document.activeElement;
      const typing = ae && (ae.tagName === 'TEXTAREA' || (ae.tagName === 'INPUT' && !/^(checkbox|radio|range|button|submit)$/.test(ae.type)));
      const c = thePlayer()?.adapter?.controls;
      const player = document.querySelector('.player');
      // Media keys on the remote.
      if (c && screenName === 'player') {
        if (e.key === 'MediaPlayPause' || e.keyCode === 85) { e.preventDefault(); c.toggle?.(true); return; }
        if (e.key === 'MediaPlay' || e.keyCode === 126) { e.preventDefault(); c.v?.play?.(); return; }
        if (e.key === 'MediaPause' || e.keyCode === 127) { e.preventDefault(); c.v?.pause?.(); return; }
        if (e.key === 'MediaFastForward' || e.keyCode === 90) { e.preventDefault(); c.skip?.(30); return; }
        if (e.key === 'MediaRewind' || e.keyCode === 89) { e.preventDefault(); c.skip?.(-30); return; }
      }
      // Video player with the controls hidden: left/right skip, OK plays or pauses, up/down bring the controls.
      if (screenName === 'player' && c && player && (player.classList.contains('idle') || !ae || ae === document.body || !ae.closest('.player'))) {
        const k = e.key;
        if (k === 'Enter' || k === ' ') { e.preventDefault(); e.stopImmediatePropagation(); c.toggle?.(true); player.dispatchEvent(new Event('mousemove')); return; }
        if (k === 'ArrowLeft' || k === 'ArrowRight') { e.preventDefault(); e.stopImmediatePropagation(); if (!c.v || Number.isFinite(c.v.duration)) c.skip?.(k === 'ArrowLeft' ? -10 : 10); player.dispatchEvent(new Event('mousemove')); return; }
        if (k === 'ArrowUp' || k === 'ArrowDown') {
          e.preventDefault(); e.stopImmediatePropagation();
          player.dispatchEvent(new Event('mousemove'));
          const play = player.querySelector('.vp-bottom .vp-btn');
          if (play) focus(play);
          return;
        }
      }
      if (screenName === 'player') player?.dispatchEvent(new Event('mousemove')); // any key keeps the controls up
      const dir = DIRS[e.key];
      if (!dir) {
        if ((e.key === 'Enter') && ae && ae.matches('label.tick, label.switch')) { e.preventDefault(); ae.click(); }
        if (e.key === 'Enter' && ae && ae.dataset.tvLocked) { // open the keyboard
          e.preventDefault();
          ae.readOnly = false; delete ae.dataset.tvLocked;
          ae.blur(); ae.focus(); ae.click();
        }
        return;
      }
      if (typing && !ae.readOnly && (dir === 'left' || dir === 'right')) return; // moving the cursor while typing
      if (ae && ae.type === 'range' && (dir === 'left' || dir === 'right')) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      move(dir);
    }, true);
    // A new screen: select its first card or button, so the first press of the remote does something.
    addEventListener('DOMContentLoaded', () => {
      const app = document.getElementById('app');
      if (!app) return;
      new MutationObserver(() => setTimeout(() => {
        if (app.dataset.screen === 'player') return;
        const ae = document.activeElement;
        if (ae && ae !== document.body && ae.closest('.screen.active')) return;
        const list = candidates();
        const first = list.find((n) => n.matches('.card, .stream-tile, .channel-card, .poster, .cw-card, .tile')) || list.find((n) => n.matches('.btn-primary')) || list[0];
        if (first) focus(first);
      }, 350)).observe(app, { attributes: true, attributeFilter: ['data-screen'] });
    });
    // When the player's controls hide, let go of the focused button so the arrows skip again.
    setInterval(() => {
      const ae = document.activeElement;
      if (ae && ae.closest && ae.closest('.player.idle .vp-bottom')) ae.blur();
    }, 400);
    addEventListener('DOMContentLoaded', () => {
      for (const l of document.querySelectorAll('label.tick, label.switch')) l.tabIndex = 0;
      new MutationObserver(() => { for (const l of document.querySelectorAll('label.tick:not([tabindex]), label.switch:not([tabindex])')) l.tabIndex = 0; }).observe(document.body, { childList: true, subtree: true });
    });
  }
})();
