/* Offline music on the desktop: the files of songs saved for playing with no internet.
 * They live in Sahra's own folder (userData/offline-music), never as files for the user to take out.
 * The renderer (renderer/offline.js) decides what to save; this file only downloads, keeps and serves bytes:
 *   download({ name, url, size, chunked })  fetch one file, in 1 MiB pieces, carrying on where a stopped one left off
 *   serve(request)                           answer sahra-song://file/<name>, with Range, so <audio> can seek
 *   list / remove / read / write / space     the folder itself
 * The Android app does the same in OfflineStore.java and SahraOffline.java. Tested in test/offline-store.test.js. */
const fs = require('fs');
const path = require('path');
const { Readable } = require('stream');

const CHUNK = 1024 * 1024;
// A file name the renderer may use: a song id and an extension or two (abc.m4a, abc.lyrics.json, index.json).
const NAME = /^[\w-]{1,64}(\.[a-z0-9]{1,8}){1,2}$/;
const TYPES = { m4a: 'audio/mp4', mp4: 'audio/mp4', webm: 'audio/webm', mp3: 'audio/mpeg', ogg: 'audio/ogg', jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', json: 'application/json' };

function typeOf(name) { return TYPES[name.split('.').pop()] || 'application/octet-stream'; }
// The same kind of browser name the player's own requests carry.
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function createStore(dir, { http = (url, opts) => fetch(url, opts), onProgress = () => {} } = {}) {
  const running = new Map(); // name -> AbortController
  const fileOf = (name) => {
    if (typeof name !== 'string' || !NAME.test(name)) throw new Error('Bad file name');
    return path.join(dir, name);
  };
  const ensure = () => fs.promises.mkdir(dir, { recursive: true });

  /** One request, with a few tries for a dropped connection or a busy server. A refused address (403/410)
   * is not tried again: the renderer asks YouTube for a new one and calls download() again, which goes on
   * from the bytes already saved. */
  async function ask(url, headers, ctrl) {
    let last;
    for (let k = 0; k < 4; k++) {
      if (ctrl.signal.aborted) throw new Error('cancelled');
      try {
        const res = await http(url, { headers: { 'User-Agent': UA, ...headers }, signal: ctrl.signal, redirect: 'follow' });
        if (res.status === 403 || res.status === 410) { const e = new Error('expired'); e.code = 'expired'; throw e; }
        if (res.status === 404) { const e = new Error('gone'); e.code = 'gone'; throw e; }
        if (res.status >= 500 || res.status === 429) throw new Error('HTTP ' + res.status);
        if (res.status >= 400) { const e = new Error('HTTP ' + res.status); e.code = 'http'; throw e; }
        return res;
      } catch (e) {
        last = e;
        if (e.code || ctrl.signal.aborted) throw ctrl.signal.aborted ? new Error('cancelled') : e;
        await wait(1000 * 2 ** k);
      }
    }
    throw last;
  }

  async function download({ name, url, size = 0, chunked = true } = {}) {
    if (typeof url !== 'string' || !/^https:\/\//.test(url)) throw new Error('Bad address');
    const out = fileOf(name), part = out + '.part';
    if (running.has(name)) throw new Error('busy');
    const ctrl = new AbortController();
    running.set(name, ctrl);
    try {
      await ensure();
      let got = 0;
      if (chunked) { try { got = (await fs.promises.stat(part)).size; } catch {} }
      let total = Number(size) > 0 ? Number(size) : 0;
      if (total && got > total) got = 0; // a part from another file: start again
      const fh = await fs.promises.open(part, got ? 'a' : 'w');
      try {
        if (!chunked) {
          const res = await ask(url, {}, ctrl);
          const buf = Buffer.from(await res.arrayBuffer());
          if (!buf.length) throw new Error('empty answer');
          await fh.write(buf);
          got = total = buf.length;
          onProgress({ name, got, total });
        } else {
          // YouTube's own way (the range= parameter) when the length is known; a Range header otherwise,
          // whose answer says the whole length. A server that doesn't know range= gets the header too.
          let byHeader = !total;
          while (!total || got < total) {
            const end = total ? Math.min(total - 1, got + CHUNK - 1) : got + CHUNK - 1;
            const u = byHeader ? url : url + (url.includes('?') ? '&' : '?') + `range=${got}-${end}`;
            const res = await ask(u, byHeader ? { Range: `bytes=${got}-${end}` } : {}, ctrl);
            if (!total) {
              const m = /\/(\d+)\s*$/.exec(res.headers.get('content-range') || '');
              if (m) total = Number(m[1]);
            }
            const buf = Buffer.from(await res.arrayBuffer());
            if (ctrl.signal.aborted) throw new Error('cancelled');
            if (!buf.length) throw new Error('empty answer');
            const want = end - got + 1;
            if (buf.length > want) {
              // The server sent the whole file instead of the piece: keep it if it starts at the beginning,
              // otherwise ask again for this piece with a Range header.
              if (got !== 0) {
                if (byHeader) throw new Error('bad range answer');
                byHeader = true;
                continue;
              }
              await fh.truncate(0);
              await fh.write(buf, 0, buf.length, 0);
              got = total = buf.length;
            } else {
              await fh.write(buf);
              got += buf.length;
            }
            onProgress({ name, got, total });
            if (!total) { total = got; break; } // no length anywhere and the server sent everything at once
          }
        }
      } finally { await fh.close(); }
      if (total && got !== total) throw new Error('incomplete');
      await fs.promises.rename(part, out);
      return { name, bytes: got };
    } finally {
      running.delete(name);
    }
  }

  function abort(name) { const c = running.get(name); if (c) c.abort(); return !!c; }

  async function remove(names = []) {
    for (const n of [].concat(names)) {
      for (const f of [fileOf(n), fileOf(n) + '.part']) { try { await fs.promises.unlink(f); } catch {} }
    }
    return true;
  }

  async function list() {
    let names = [];
    try { names = await fs.promises.readdir(dir); } catch { return []; }
    const out = [];
    for (const n of names) {
      if (!NAME.test(n)) continue;
      try { out.push({ name: n, bytes: (await fs.promises.stat(path.join(dir, n))).size }); } catch {}
    }
    return out;
  }

  async function read(name) { try { return await fs.promises.readFile(fileOf(name), 'utf8'); } catch { return null; } }

  async function write(name, text) {
    await ensure();
    const f = fileOf(name), tmp = f + '.tmp';
    await fs.promises.writeFile(tmp, String(text));
    await fs.promises.rename(tmp, f);
    return true;
  }

  async function space() {
    await ensure();
    let free = 0, total = 0;
    try { const s = await fs.promises.statfs(dir); free = s.bavail * s.bsize; total = s.blocks * s.bsize; } catch {}
    const used = (await list()).reduce((n, f) => n + f.bytes, 0);
    return { free, total, used };
  }

  /** sahra-song://file/<name>: the saved file, with Range (206) so a song can be sought. */
  async function serve(request) {
    const head = { 'Access-Control-Allow-Origin': '*', 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store' };
    let name;
    try { name = decodeURIComponent(new URL(request.url).pathname.replace(/^\/+/, '')); fileOf(name); }
    catch { return new Response('Bad name', { status: 400, headers: head }); }
    const f = path.join(dir, name);
    let st;
    try { st = await fs.promises.stat(f); } catch { return new Response('Not saved', { status: 404, headers: head }); }
    const size = st.size;
    const type = typeOf(name);
    const range = /bytes=(\d*)-(\d*)/.exec(request.headers.get('range') || '');
    if (range && size > 0) {
      let start = range[1] === '' ? Math.max(0, size - Number(range[2] || 0)) : Number(range[1]);
      let end = range[1] !== '' && range[2] !== '' ? Math.min(Number(range[2]), size - 1) : size - 1;
      if (start >= size || start > end) return new Response('', { status: 416, headers: { ...head, 'Content-Range': `bytes */${size}` } });
      return new Response(Readable.toWeb(fs.createReadStream(f, { start, end })), {
        status: 206, headers: { ...head, 'Content-Type': type, 'Content-Length': String(end - start + 1), 'Content-Range': `bytes ${start}-${end}/${size}` },
      });
    }
    return new Response(Readable.toWeb(fs.createReadStream(f)), { status: 200, headers: { ...head, 'Content-Type': type, 'Content-Length': String(size) } });
  }

  return { download, abort, remove, list, read, write, space, serve, dir };
}

module.exports = { createStore, NAME, CHUNK };
