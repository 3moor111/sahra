/* Sign in with a QR code (made for the TV, where typing a username and password with a remote is slow).
 *
 * 1. A device that is not signed in (the TV) asks the tv-login helper (supabase/functions/tv-login) for a
 *    short code, and shows it as a QR code and as text (ABCD-2345). It keeps a secret only it knows.
 * 2. A phone signed in to Sahra scans it (Settings > Your account > Sign in a TV) or its camera app opens
 *    sahra://tv/CODE, the person confirms, and the phone tells the helper "this code is mine".
 * 3. The TV, asking every 2.5 s with its secret, gets a one-time sign-in token for that account and signs
 *    in with it: a session of its own, so signing out on the phone does not sign the TV out.
 * A code lasts 5 minutes; the TV shows a new one by itself.
 * The pure parts (code, payload, matrix) run in node tests. */
const QrLogin = (() => {
  const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; // no 0/O, 1/I: easy to read and type
  const LEN = 8;
  const POLL_MS = 2500;

  /** The code inside anything scanned or typed: sahra://tv/ABCD2345, a link ending in /tv/ABCD2345, or "abcd-2345". */
  function codeFrom(text) {
    let s = String(text || '').trim();
    const m = /(?:^sahra:\/\/tv\/|\/tv\/)([A-Za-z0-9-\s]+)/i.exec(s);
    if (m) s = m[1];
    else if (/[:/]/.test(s)) return null; // some other link or QR code
    s = s.toUpperCase().replace(/[\s-]/g, '');
    if (s.length !== LEN) return null;
    for (const ch of s) if (!ALPHABET.includes(ch)) return null;
    return s;
  }
  // A web address, so any phone's camera can open it (web/tv.html on the room server): no app needed on the phone.
  // Sahra's own scanner reads the code out of it too.
  const payload = (code) => 'https://sahra-rooms.omarworks83.workers.dev/tv/' + code;
  const pretty = (code) => (code ? code.slice(0, 4) + '-' + code.slice(4) : '');

  /** The QR code as rows of true (dark) / false, from qrcode-generator. */
  function matrix(text, lib) {
    const qrcode = lib || (typeof window !== 'undefined' ? window.qrcode : null);
    if (!qrcode) return null;
    const q = qrcode(0, 'M');
    q.addData(text);
    q.make();
    const n = q.getModuleCount(), rows = [];
    for (let r = 0; r < n; r++) { const row = []; for (let c = 0; c < n; c++) row.push(q.isDark(r, c)); rows.push(row); }
    return rows;
  }
  /** An SVG of the code with a white border (scanners need the quiet zone). */
  function svg(text, lib) {
    const m = matrix(text, lib);
    if (!m) return '';
    const n = m.length, pad = 4, size = n + pad * 2;
    let d = '';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (m[r][c]) d += `M${c + pad} ${r + pad}h1v1h-1z`;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges" role="img"><rect width="${size}" height="${size}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
  }

  /* ---------- Talking to the helper ---------- */
  async function call(body, { auth } = {}) {
    const sb = typeof Account !== 'undefined' ? Account.sb : null;
    if (!sb) throw Object.assign(new Error('no-account'), { code: 'no-account' });
    const { data, error } = await sb.functions.invoke('tv-login', { body });
    if (error) {
      // Not set up on the server yet, or no connection.
      let code = 'failed';
      try { const j = await error.context?.json?.(); code = j?.error || code; } catch {}
      if (/not found|404|FunctionsRelayError|FunctionsFetchError/i.test(`${error.name} ${error.message}`) && code === 'failed') code = 'not-ready';
      throw Object.assign(new Error(code), { code });
    }
    if (data?.error) throw Object.assign(new Error(data.error), { code: data.error });
    return data;
  }
  const deviceName = () => {
    const ua = navigator.userAgent;
    if (/SahraTV/.test(ua)) return 'Android TV';
    if (/SahraAndroid/.test(ua)) return 'Android';
    if (/Windows/.test(ua)) return 'Windows';
    if (/Mac OS X|Macintosh/.test(ua)) return 'Mac';
    return 'Sahra';
  };

  /* ---------- The TV side: show the code, wait for the phone ---------- */
  /** Shows the QR inside box; onSignedIn runs once this device is signed in. Returns a stop function. */
  function show(box, onSignedIn) {
    let stopped = false, timer = null, ticket = null;
    const qr = el('div', { class: 'qr-code', 'aria-hidden': 'true' });
    const codeText = el('b', { class: 'qr-text', dir: 'ltr' });
    const msg = el('p', { class: 'form-msg', role: 'status' });
    const steps = el('ol', { class: 'qr-steps' },
      el('li', {}, t('qr.step1')), el('li', {}, t('qr.step2')), el('li', {}, t('qr.step3')));
    box.replaceChildren(el('div', { class: 'qr-wrap' }, qr, el('div', { class: 'qr-side' }, steps, el('p', { class: 'muted small' }, t('qr.orType')), codeText, msg)));
    const stop = () => { stopped = true; clearTimeout(timer); if (ticket) call({ action: 'cancel', id: ticket.id, secret: ticket.secret }).catch(() => {}); ticket = null; };
    const fail = (e) => {
      msg.className = 'form-msg err';
      msg.textContent = t(e.code === 'not-ready' ? 'qr.notReady' : e.code === 'no-account' ? 'qr.noAccount' : 'qr.failed');
      qr.classList.add('dim');
    };
    async function fresh() {
      if (stopped) return;
      qr.classList.add('dim');
      try { ticket = await call({ action: 'start', device: deviceName() }); } catch (e) { if (!stopped) fail(e); return; }
      if (stopped) return;
      qr.innerHTML = svg(payload(ticket.code));
      qr.classList.remove('dim');
      codeText.textContent = pretty(ticket.code);
      msg.className = 'form-msg'; msg.textContent = t('qr.waiting');
      ticket.until = Date.parse(ticket.expires_at) || Date.now() + 5 * 60000;
      poll();
    }
    async function poll() {
      clearTimeout(timer);
      if (stopped || !ticket) return;
      if (Date.now() > ticket.until - 5000) { ticket = null; return fresh(); }
      let r = null;
      try { r = await call({ action: 'poll', id: ticket.id, secret: ticket.secret }); } catch (e) {
        if (e.code === 'expired') { ticket = null; return fresh(); }
        r = null; // a moment without a connection: keep asking
      }
      if (stopped) return;
      if (r?.token_hash) {
        ticket = null;
        msg.textContent = t('qr.signingIn');
        try { await Account.signInWithToken(r.token_hash); if (!stopped) { stopped = true; onSignedIn?.(); } }
        catch { msg.className = 'form-msg err'; msg.textContent = t('qr.failed'); timer = setTimeout(fresh, 4000); }
        return;
      }
      if (r?.approved === false && r.scanned) msg.textContent = t('qr.scanned');
      timer = setTimeout(poll, POLL_MS);
    }
    // The page the code opens is on the room server, which may be asleep: wake it before the phone gets there.
    if (typeof fetch === 'function') fetch('https://sahra-rooms.omarworks83.workers.dev/', { mode: 'no-cors' }).catch(() => {});
    fresh();
    return stop;
  }

  /* ---------- The phone side: scan (or type) the code, confirm, approve ---------- */
  let modal = null;
  function closeScanner() {
    if (!modal) return;
    modal.stop?.();
    modal.box.remove();
    modal = null;
  }

  /** Opens the scanner. code: a code already known (a sahra://tv/ link the camera app opened). */
  function scan(code) {
    closeScanner();
    const video = el('video', { class: 'qr-video', playsinline: true, muted: true, autoplay: true });
    const note = el('p', { class: 'muted small qr-note' }, t('qr.pointAt'));
    const input = el('input', { class: 'input qr-input', dir: 'ltr', maxlength: '9', autocomplete: 'off', spellcheck: 'false', placeholder: 'ABCD-2345', 'aria-label': t('qr.typeCode') });
    const msg = el('p', { class: 'form-msg', role: 'alert' });
    const cam = el('div', { class: 'qr-cam' }, video, el('span', { class: 'qr-frame', 'aria-hidden': 'true' }));
    const form = el('form', { class: 'qr-type', onsubmit: (e) => { e.preventDefault(); const c = codeFrom(input.value); if (c) confirmCode(c); else { msg.className = 'form-msg err'; msg.textContent = t('qr.badCode'); } } },
      input, el('button', { class: 'btn btn-primary', type: 'submit' }, t('qr.next')));
    const body = el('div', { class: 'qr-body' }, cam, note, el('p', { class: 'small' }, t('qr.orTypeHere')), form, msg);
    const card = el('div', { class: 'yt-modal-card glass qr-modal-card' },
      el('h3', {}, t('qr.scanTitle')), body,
      el('div', { class: 'yt-modal-actions' }, el('button', { class: 'btn btn-ghost', type: 'button', onclick: closeScanner }, t('common.cancel'))));
    const box = el('div', { class: 'yt-modal qr-modal', onkeydown: (e) => { if (e.key === 'Escape') closeScanner(); } }, card);
    document.body.append(box);
    modal = { box, stop: null };

    let stream = null, loop = null, busy = false;
    const stopCam = () => { clearTimeout(loop); loop = null; try { stream?.getTracks().forEach((x) => x.stop()); } catch {} stream = null; };
    modal.stop = stopCam;

    function confirmCode(c) {
      stopCam();
      body.replaceChildren(
        el('p', {}, t('qr.confirmQ')),
        el('b', { class: 'qr-text', dir: 'ltr' }, pretty(c)),
        el('p', { class: 'muted small' }, t('qr.confirmWarn')),
        msg,
      );
      msg.textContent = '';
      const yes = el('button', { class: 'btn btn-primary', type: 'button', onclick: async () => {
        yes.disabled = true;
        msg.className = 'form-msg'; msg.textContent = t('qr.approving');
        try {
          const r = await call({ action: 'approve', code: c });
          body.replaceChildren(el('p', { class: 'qr-done' }, t('qr.done', { device: r?.device || 'TV' })));
          card.querySelector('.yt-modal-actions').replaceChildren(el('button', { class: 'btn btn-primary', type: 'button', onclick: closeScanner }, t('qr.ok')));
        } catch (e) {
          yes.disabled = false;
          msg.className = 'form-msg err';
          msg.textContent = t(e.code === 'code' || e.code === 'expired' ? 'qr.codeGone' : e.code === 'not-ready' ? 'qr.notReady' : e.code === 'signin' ? 'qr.noAccount' : 'qr.failed');
        }
      } }, t('qr.approve'));
      card.querySelector('.yt-modal-actions').replaceChildren(el('button', { class: 'btn btn-ghost', type: 'button', onclick: closeScanner }, t('common.cancel')), yes);
      yes.focus();
    }

    if (!Account.signedIn) { body.replaceChildren(el('p', {}, t('qr.noAccount'))); return; }
    if (code) return confirmCode(code);

    // The camera: the browser's own QR reader where there is one, jsQR otherwise.
    const detector = typeof BarcodeDetector !== 'undefined' ? (() => { try { return new BarcodeDetector({ formats: ['qr_code'] }); } catch { return null; } })() : null;
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    async function look() {
      if (!stream || busy) return;
      busy = true;
      let text = '';
      try {
        if (video.readyState >= 2 && video.videoWidth) {
          if (detector) { const found = await detector.detect(video); text = found?.[0]?.rawValue || ''; }
          else if (window.jsQR) {
            const w = Math.min(640, video.videoWidth), h = Math.round(video.videoHeight * (w / video.videoWidth));
            canvas.width = w; canvas.height = h;
            ctx.drawImage(video, 0, 0, w, h);
            text = window.jsQR(ctx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: 'dontInvert' })?.data || '';
          }
        }
      } catch {}
      busy = false;
      if (!stream) return;
      const c = text && codeFrom(text);
      if (c) { try { navigator.vibrate?.(40); } catch {} return confirmCode(c); }
      if (text) note.textContent = t('qr.notOurs');
      loop = setTimeout(look, 200);
    }
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
        if (!modal || modal.box !== box) return stopCam();
        video.srcObject = stream;
        await video.play().catch(() => {});
        look();
      } catch (e) {
        cam.classList.add('hidden');
        note.textContent = t(e?.name === 'NotAllowedError' || e?.name === 'SecurityError' ? 'qr.camBlocked' : 'qr.noCam');
        input.focus();
      }
    })();
  }

  return { ALPHABET, LEN, codeFrom, payload, pretty, matrix, svg, show, scan, closeScanner, deviceName };
})();
if (typeof module === 'object' && module.exports) module.exports = QrLogin;
