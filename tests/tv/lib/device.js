// One Android TV (emulator or device) driven like a person with a remote: key presses go through ADB as
// real Android key events (D-pad, OK, Back, Home, media keys), exactly what a TV remote sends.
// The app's web view is only *watched* through its debugging socket (Chrome DevTools Protocol, the same
// channel Appium's WebView context uses), to check where focus is and what plays.
const { execFileSync, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const WebSocket = require('ws');

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const KEYS = {
  UP: 'KEYCODE_DPAD_UP', DOWN: 'KEYCODE_DPAD_DOWN', LEFT: 'KEYCODE_DPAD_LEFT', RIGHT: 'KEYCODE_DPAD_RIGHT',
  OK: 'KEYCODE_DPAD_CENTER', ENTER: 'KEYCODE_ENTER', BACK: 'KEYCODE_BACK', HOME: 'KEYCODE_HOME',
  PLAY_PAUSE: 'KEYCODE_MEDIA_PLAY_PAUSE', PLAY: 'KEYCODE_MEDIA_PLAY', PAUSE: 'KEYCODE_MEDIA_PAUSE',
  FF: 'KEYCODE_MEDIA_FAST_FORWARD', RW: 'KEYCODE_MEDIA_REWIND', NEXT: 'KEYCODE_MEDIA_NEXT', PREV: 'KEYCODE_MEDIA_PREVIOUS',
  DEL: 'KEYCODE_DEL', CH_UP: 'KEYCODE_CHANNEL_UP', CH_DOWN: 'KEYCODE_CHANNEL_DOWN', VOL_UP: 'KEYCODE_VOLUME_UP', VOL_DOWN: 'KEYCODE_VOLUME_DOWN',
};

function httpJson(url) {
  return new Promise((resolve, reject) => {
    http.get(url, (res) => { let b = ''; res.on('data', (d) => (b += d)); res.on('end', () => { try { resolve(JSON.parse(b)); } catch (e) { reject(e); } }); }).on('error', reject);
  });
}

class Device {
  constructor({ pkg, serial = process.env.ANDROID_SERIAL || '', outDir, port = 9333 }) {
    this.pkg = pkg;
    this.serial = serial;
    this.outDir = outDir;
    this.port = port;
    this.keyLog = [];
    fs.mkdirSync(outDir, { recursive: true });
  }

  adb(args, { input, timeout = 25000, binary = false } = {}) {
    const full = (this.serial ? ['-s', this.serial] : []).concat(args);
    let r = spawnSync('adb', full, { input, timeout, maxBuffer: 64 * 1024 * 1024, encoding: binary ? 'buffer' : 'utf8' });
    if (r.error && r.error.code === 'ETIMEDOUT') {
      // adb lost the emulator for a moment: reconnect once and try again.
      console.log(`  adb did not answer (${args.slice(0, 2).join(' ')}): reconnecting`);
      spawnSync('adb', ['reconnect'], { timeout: 15000 });
      spawnSync('adb', ['wait-for-device'], { timeout: 30000 });
      this.relink = true; // the forwarded port to the page went with the connection
      r = spawnSync('adb', full, { input, timeout, maxBuffer: 64 * 1024 * 1024, encoding: binary ? 'buffer' : 'utf8' });
    }
    if (r.error) throw r.error;
    return binary ? r.stdout : String(r.stdout || '') + String(r.stderr || '');
  }
  sh(cmd, opts) { return this.adb(['shell', cmd], opts); }

  // ---------- The remote ----------
  /** Presses a remote key like a person: one press, then a pause for the screen to follow. */
  async key(name, { times = 1, gap = 380, long = false } = {}) {
    const code = KEYS[name] || name;
    for (let i = 0; i < times; i++) {
      this.sh(`input keyevent ${long ? '--longpress ' : ''}${code}`);
      this.keyLog.push(name + (long ? '(long)' : ''));
      await wait(gap);
    }
  }
  /** Holds a key down for about `ms` (Android sends repeats, like a held remote button). */
  async hold(name, ms = 1500) {
    const code = KEYS[name] || name;
    // `input keyevent --longpress` repeats once; a held button repeats many times: send a burst of repeats.
    const n = Math.max(2, Math.round(ms / 100));
    this.sh(`for i in $(seq 1 ${n}); do input keyevent ${code}; done`, { timeout: ms + 30000 });
    this.keyLog.push(`${name}(held ${n})`);
    await wait(400);
  }
  /** Types text into the box that has the keyboard (Android's input, as the TV keyboard would). */
  async type(text, { slow = false } = {}) {
    // On the Android TV 14 emulator image, `adb shell input text` silently drops the letters u, y and z (seen in
    // CI runs: "playlist" arrived as "plalist"), and mixing the two ways loses letters still being composed. So a
    // text with u, y or z is committed whole as keyboard text through the web view's debugging socket
    // (Input.insertText, what an on-screen keyboard does); any other text goes through Android's input like the
    // TV keyboard.
    text = String(text);
    if (/[uyzUYZ]/.test(text)) {
      await wait(600); // the box takes a moment to accept typing after OK (its first letter was lost otherwise)
      // With the on-screen keyboard open, its half-typed word swallows text put in this way: close it first
      // (Back closes only the keyboard; the box keeps focus).
      if (this.imeShown()) { await this.key('BACK', { gap: 700 }); this.keyLog.push('(keyboard closed before keyboard text)'); }
      for (const ch of text) { await this.send('Input.insertText', { text: ch }); await wait(slow ? 250 : 40); }
      this.keyLog.push(`type(${text.length} chars as keyboard text${slow ? ', slowly' : ''})`);
      await wait(400);
      return;
    }
    if (slow) { // one character at a time, like a person on the TV keyboard (boxes that reformat as you type)
      for (const ch of text) { this.sh(`input text ${/[A-Za-z0-9]/.test(ch) ? ch : '\\' + ch}`); await wait(250); }
    } else {
      const esc = text.replace(/([\\'"`$&|;<>()*?!#~ ])/g, (m) => (m === ' ' ? '%s' : '\\' + m));
      this.sh(`input text ${esc}`);
    }
    this.keyLog.push(`type(${text.length} chars${slow ? ', slowly' : ''})`);
    await wait(slow ? 400 : 500);
  }

  /** True while Android's on-screen keyboard is showing. */
  imeShown() { return /mInputShown=true|isInputViewShown=true/.test(this.sh('dumpsys input_method')); }
  /** Closes the TV keyboard with Back if it is showing (a TV with a keyboard attached shows none). */
  async closeKeyboard() { if (this.imeShown()) { this.keyLog.push('(keyboard showing)'); await this.key('BACK', { gap: 700 }); return true; } return false; }

  // ---------- Screens ----------
  async screenshot(name) {
    const png = this.adb(['exec-out', 'screencap', '-p'], { binary: true, timeout: 30000 });
    const file = path.join(this.outDir, `${name}.png`);
    fs.writeFileSync(file, png);
    return file;
  }

  // ---------- The app ----------
  installed() { return this.sh(`pm list packages ${this.pkg}`).includes(this.pkg); }
  pid() { return this.sh(`pidof ${this.pkg}`).trim().split(/\s+/)[0] || ''; }
  async launch({ clear = false } = {}) {
    this.sh(`am force-stop ${this.pkg}`);
    if (clear) this.sh(`pm clear ${this.pkg}`);
    this.closeCdp();
    this.sh(`am start -W -n ${this.pkg}/app.sahra.watchtogether.MainActivity`);
    await this.toFront();
    await this.connect();
  }
  inFront() { return this.sh('dumpsys activity activities | grep -m1 -E "topResumedActivity|mResumedActivity"').includes(this.pkg); }
  /** Right after Android starts, the TV launcher can come up over the app: bring the app back in front. */
  async toFront() {
    for (let i = 0; i < 5; i++) {
      await wait(2500);
      if (this.inFront()) return;
      this.sh(`am start -W -n ${this.pkg}/app.sahra.watchtogether.MainActivity`);
    }
    if (!this.inFront()) throw new Error('Sahra TV did not stay in front after opening it');
  }
  async resume() {
    this.sh(`am start -W -n ${this.pkg}/app.sahra.watchtogether.MainActivity`);
    await wait(1500);
    if (!this.ws || this.ws.readyState !== 1) await this.connect();
  }
  /** Reloads the page in the running app (keeps what the page saved, unlike stopping the app). */
  async reload() {
    await this.send('Page.reload', { ignoreCache: false });
    await wait(1500);
    await this.waitFor('!!window.SahraTV && !!document.getElementById("app")', { timeout: 30000, what: 'the page after reloading' });
  }
  crashed() {
    const log = this.adb(['logcat', '-d', '-b', 'crash']);
    return log.includes(this.pkg) ? log.slice(-4000) : '';
  }

  // ---------- Watching the web view ----------
  async connect(timeout = 60000) {
    const end = Date.now() + timeout;
    let sock = '';
    while (Date.now() < end) {
      const pid = this.pid();
      if (pid) {
        const unix = this.sh('cat /proc/net/unix');
        const m = unix.match(new RegExp(`@(webview_devtools_remote_${pid})\\b`));
        if (m) { sock = m[1]; break; }
      }
      await wait(1000);
    }
    if (!sock) throw new Error('The app\'s web view debugging socket never appeared (is the app running?)');
    this.adb(['forward', '--remove-all']);
    this.adb(['forward', `tcp:${this.port}`, `localabstract:${sock}`]);
    let page = null;
    while (Date.now() < end && !page) {
      try {
        const list = await httpJson(`http://127.0.0.1:${this.port}/json`);
        page = list.find((p) => p.type === 'page' && /^https?:\/\/localhost\//.test(p.url));
      } catch {}
      if (!page) await wait(1000);
    }
    if (!page) throw new Error('Sahra\'s page was not found in the web view');
    this.ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    this.msgId = 0;
    this.pending = new Map();
    await new Promise((resolve, reject) => { this.ws.once('open', resolve); this.ws.once('error', reject); });
    this.ws.on('message', (m) => {
      const d = JSON.parse(m);
      if (d.id && this.pending.has(d.id)) { this.pending.get(d.id)(d); this.pending.delete(d.id); }
    });
    // Wait for the TV layer to be there.
    await this.waitFor('!!window.SahraTV', { timeout: 30000, what: 'the Sahra TV layer (tv.js)' });
  }
  closeCdp() { try { this.ws?.close(); } catch {} this.ws = null; }
  send(method, params = {}) {
    const id = ++this.msgId;
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => { this.pending.delete(id); reject(new Error('DevTools timed out: ' + method)); }, 20000);
      this.pending.set(id, (d) => { clearTimeout(t); resolve(d); });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  /** Evaluates an expression in the app's page and returns its value (read-only checks). */
  async eval(expr) {
    if (this.relink && !this.linking) {
      // Without this every later question went unanswered, which looked like a frozen page.
      this.linking = true;
      try { this.closeCdp(); await this.connect(); this.relink = false; console.log('  opened the line to the page again'); } finally { this.linking = false; }
    }
    const d = await this.send('Runtime.evaluate', { expression: `(async () => (${expr}))()`, awaitPromise: true, returnByValue: true });
    if (d.result?.exceptionDetails) throw new Error('In page: ' + (d.result.exceptionDetails.exception?.description || d.result.exceptionDetails.text));
    return d.result?.result?.value;
  }
  /** Evaluates in a website's own view (its address matches `match`), or null when there is none. */
  async site(match, expr) {
    const p = (await httpJson(`http://127.0.0.1:${this.port}/json`)).find((x) => match.test(x.url));
    if (!p) return null;
    const ws = new WebSocket(p.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((resolve, reject) => { ws.once('open', resolve); ws.once('error', reject); });
    try {
      return await new Promise((resolve, reject) => {
        const t = setTimeout(() => reject(new Error('The website\'s view did not answer')), 10000);
        ws.on('message', (m) => { const d = JSON.parse(m); if (d.id !== 1) return; clearTimeout(t); if (d.result?.exceptionDetails) reject(new Error('In the website: ' + d.result.exceptionDetails.exception?.description)); else resolve(d.result?.result?.value); });
        ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: expr, returnByValue: true } }));
      });
    } finally { ws.close(); }
  }
  state() { return this.eval('window.SahraTV ? SahraTV.state() : null'); }
  async waitFor(expr, { timeout = 15000, every = 300, what = expr } = {}) {
    const end = Date.now() + timeout;
    let last;
    while (Date.now() < end) {
      try { last = await this.eval(expr); if (last) return last; } catch (e) { last = e.message; }
      await wait(every);
    }
    throw new Error(`Timed out waiting for ${what} (last: ${JSON.stringify(last)})`);
  }
  /** True when the focused element matches the CSS selector. */
  focusIs(sel) { return this.eval(`!!document.activeElement && document.activeElement.matches(${JSON.stringify(sel)})`); }

  /**
   * Walks focus to the element matching `sel` with D-pad presses only, the way a person would: each press
   * goes in the direction of the target from where focus is now. Fails if focus gets stuck (a press that
   * moves nothing twice in a row) or it takes more than `max` presses. Returns the number of presses.
   */
  async reach(sel, { max = 25, gap = 380 } = {}) {
    let stuck = 0, last = '';
    for (let i = 0; i <= max; i++) {
      const s = await this.eval(`(() => {
        const t = [...document.querySelectorAll(${JSON.stringify(sel)})].find((n) => n.getClientRects().length && (n.checkVisibility ? n.checkVisibility() : getComputedStyle(n).visibility !== 'hidden'));
        const f = document.activeElement;
        if (!t) return { missing: true };
        if (f === t || (f && t.contains(f) && f.matches('label *'))) return { done: true };
        const a = f && f !== document.body ? f.getBoundingClientRect() : { left: 0, top: 0, width: 0, height: 0 };
        const b = t.getBoundingClientRect();
        return { done: false, dx: (b.left + b.width / 2) - (a.left + a.width / 2), dy: (b.top + b.height / 2) - (a.top + a.height / 2),
          ov: Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top), slack: Math.min(8, Math.min(a.height || 99, b.height) * 0.25), at: f ? (f.id || f.className || f.tagName) + '@' + Math.round(a.left) + ',' + Math.round(a.top) : '' };
      })()`);
      if (s.missing) throw new Error(`Nothing on screen matches ${sel}`);
      if (s.done) return i;
      if (s.at === last) { if (++stuck >= 2) throw new Error(`Focus is stuck at ${s.at} on the way to ${sel}`); } else stuck = 0;
      last = s.at;
      // The focused thing grows a little (tv.css), so a row right above or below can overlap it by a few pixels:
      // that is still the next row, as for the TV script's own Up and Down.
      const key = Math.abs(s.dy) > 6 && s.ov <= s.slack ? (s.dy > 0 ? 'DOWN' : 'UP') : (s.dx > 0 ? 'RIGHT' : 'LEFT');
      await this.key(key, { gap });
    }
    throw new Error(`Could not reach ${sel} in ${max} presses`);
  }
}

module.exports = { Device, KEYS, wait };
