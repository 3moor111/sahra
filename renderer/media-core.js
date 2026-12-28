/* Sahra media core: YouTube Music audio-only streams and synced lyrics (Unison, LRCLIB, NetEase).
 * One copy for both apps: the desktop app loads it with require() in main.js, the Android app as a
 * <script> (window.SahraMediaCore, used by mobile/android.js). It never touches the network itself:
 * each app passes its own `http` (Node fetch on desktop; Android's native HTTP, which can send the
 * User-Agent and Origin these services expect, unlike a page's fetch).
 *   http({ url, method = 'GET', headers, body, timeoutMs }) -> Promise<{ status, text }>
 * Moved here unchanged from main.js (December 2026), apart from that http and a Buffer-free base64. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SahraMediaCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  let http = () => Promise.reject(new Error('SahraMediaCore: no http set'));
  function setHttp(fn) { http = fn; }

  // ---------- Audio-only music (opt-in) ----------
  // FRAGILE: this talks to YouTube's InnerTube /player as the visionOS client,
  // which (as of late 2026) returns plain, unciphered audio stream URLs that need
  // neither signature deobfuscation nor a PO token — the same client definition
  // yt-dlp uses ("visionos"). YouTube can change, throttle or block this client at
  // any time (some networks already cut its progressive URLs off after ~1 MiB);
  // when it breaks, audio mode falls back to the embedded player automatically,
  // and this section needs re-checking against yt-dlp's current visionos client.
  // Re-implemented in JS from the client definition in ytm-rs (innertube.rs);
  // the Rust code was not copied. No visitor data is sent: Sahra stores none.
  const YTM_AUDIO_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 15_7_3) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15';
  const YTM_AUDIO_IOS_PRODUCER_UA = 'com.google.ios.youtubeproducer/0.147.945 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)';
  const YTM_AUDIO_CLIENTS = {
    visionos: { name: 'VISIONOS', id: '101', version: '1.02', ua: YTM_AUDIO_UA, model: 'RealityDevice17,1', os: 'visionOS', osVersion: '26.5.23O471' },
    // Made for Kids songs, which visionOS refuses: direct AAC files, no PO token or cipher.
    iosProducer: { name: 'IOS_PRODUCER', id: '92', version: '0.147.945', ua: YTM_AUDIO_IOS_PRODUCER_UA, model: 'iPhone16,2', os: 'iPhone', osVersion: '18.3.2.22D82' },
  };

  async function ytmAudioPlayer(videoId, client) {
    {
      const res = await http({
        url: 'https://www.youtube.com/youtubei/v1/player?prettyPrint=false',
        method: 'POST',
        timeoutMs: 8000,
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': client.ua,
          'X-YouTube-Client-Name': client.id,
          'X-YouTube-Client-Version': client.version,
          Origin: 'https://www.youtube.com',
        },
        body: JSON.stringify({
          context: { client: { clientName: client.name, clientVersion: client.version, deviceMake: 'Apple', deviceModel: client.model, userAgent: client.ua, osName: client.os, osVersion: client.osVersion, hl: 'en', gl: 'US' } },
          videoId,
          contentCheckOk: true,
          racyCheckOk: true,
        }),
      });
      if (res.status >= 400) throw new Error(`YouTube answered ${res.status}`);
      const resp = JSON.parse(res.text);
      const status = resp.playabilityStatus || {};
      if (status.status !== 'OK') throw new Error(`${status.status || 'UNPLAYABLE'}: ${status.reason || 'no reason given'}`);
      return resp;
    }
  }

  // A format's loudness relative to YouTube's -14 LUFS target (positive = louder),
  // falling back to the track-level figure in playerConfig.audioConfig.
  function ytmAudioLoudness(resp, format) {
    if (Number.isFinite(format?.loudnessDb)) return format.loudnessDb;
    const a = resp?.playerConfig?.audioConfig || {};
    const track = a.trackAbsoluteLoudnessLkfs ?? a.perceptualLoudnessDb;
    if (!Number.isFinite(track)) return null;
    return track - (a.loudnessTargetLkfs ?? -14);
  }

  // `xtags` (URL-safe base64 of a protobuf of key/value pairs) holds
  // `acont=original` for a video's original audio track; a dub says `acont=dubbed`.
  function ytmAudioIsOriginal(xtags) {
    try {
      // Decoded as a "binary string" (one char per byte), so it works the same in Node and in a browser.
      const bytes = atob(String(xtags).replace(/=+$/, '').replace(/-/g, '+').replace(/_/g, '/'));
      return bytes.includes('\x05acont\x12\x08original');
    } catch { return false; }
  }

  // The audio format with `itag`, in the video's own language: the original track
  // first (a dubbed video lists each itag once per language, dubs first), then the
  // default track, then any.
  function ytmAudioFormat(formats, itag) {
    const same = formats.filter((f) => f.itag === itag);
    return same.find((f) => f.xtags && ytmAudioIsOriginal(f.xtags))
      || same.find((f) => f.audioTrack?.audioIsDefault === true)
      || same[0] || null;
  }

  // The HLS audio playlist (itag 234, the AAC-LC of itag 140) out of the master
  // manifest: what plays where YouTube cuts the visionOS progressive URLs off.
  function ytmAudioHlsUrl(master, trackId) {
    if (typeof master !== 'string') return null;
    const group = 'GROUP-ID="234"';
    const renditions = master.split('\n').filter((l) => l.startsWith('#EXT-X-MEDIA:') && l.includes('TYPE=AUDIO') && l.includes(group) && l.includes('URI="'));
    if (!renditions.length) return null;
    const wanted = trackId ? `YT-EXT-AUDIO-CONTENT-ID="${trackId}"` : null;
    const line = (wanted && renditions.find((l) => l.includes(wanted))) || renditions[0];
    const m = /URI="([^"]+)"/.exec(line);
    if (!m) return null;
    try { return new URL(m[1], master).toString(); }
    catch { return m[1]; }
  }

  async function ytmAudioHlsFallback(resp, aacFormat) {
    const manifest = resp?.streamingData?.hlsManifestUrl;
    if (!manifest) return null;
    try {
      const res = await http({ url: manifest, timeoutMs: 8000, headers: { 'User-Agent': YTM_AUDIO_UA } });
      if (res.status >= 400) return null;
      return ytmAudioHlsUrl(res.text, aacFormat?.audioTrack?.id);
    } catch { return null; }
  }

  // Best audio-only format: Opus 251 (~130 kbps free, ~256 kbps Premium) first,
  // then AAC-LC 140, then HE-AAC 139. `want: 'aac'` takes AAC only (downloads).
  function ytmAudioPick(resp, want) {
    const formats = resp?.streamingData?.adaptiveFormats || [];
    // Quality (Settings > the player's Audio row): high = Opus first, normal = AAC 128k first, low = small Opus for slow data.
    const itags = want === 'aac' ? [140, 139] : want === 'normal' ? [140, 251, 139] : want === 'low' ? [249, 250, 139, 140, 251] : [251, 140, 139];
    for (const itag of itags) {
      const f = ytmAudioFormat(formats, itag);
      if (!f?.url) continue;
      const bitrate = f.averageBitrate || f.bitrate || 0;
      const duration = f.approxDurationMs ? Number(f.approxDurationMs) / 1000 : Number(resp?.videoDetails?.lengthSeconds || 0);
      return { url: f.url, itag, mimeType: f.mimeType || '', bitrate, duration, size: Number(f.contentLength) || 0, loudnessDb: ytmAudioLoudness(resp, f), opus: itag === 251 || itag === 250 || itag === 249, aacFormat: itag === 140 ? f : ytmAudioFormat(formats, 140) };
    }
    return null;
  }

  // Where YouTube asks visionOS to sign in ("not a bot") it does so for every song: for a while iOS Producer is asked
  // first, so each song does not wait for that refusal.
  let refusedUntil = 0;
  const REFUSED_MS = 30 * 60000;
  // The HLS copy of the last songs, read only when a song's own file is refused (ytmAudio(id, 'hls')): it took up to
  // a second before every song.
  const hlsOf = new Map();

  // The audio-only stream for a song: { url, itag, mimeType, bitrate, duration, size, loudnessDb, opus, hls, client }
  // (hls: there is an HLS copy too; want 'hls' answers { hlsUrl } for a song asked before)
  // (size: the file's length in bytes when YouTube gives it, else 0; offline downloads use it).
  async function ytmAudio(videoId, want, log = () => {}) {
    if (typeof videoId !== 'string' || !/^[\w-]{6,20}$/.test(videoId)) throw new Error('Bad video id');
    if (want === 'hls') { const h = hlsOf.get(videoId); return { hlsUrl: h ? await ytmAudioHlsFallback(h.resp, h.aacFormat) : null }; }
    let lastErr;
    const clients = Object.entries(YTM_AUDIO_CLIENTS);
    if (Date.now() < refusedUntil) clients.reverse();
    // visionOS first; iOS Producer (AAC only) when it fails — e.g. Made for Kids.
    for (const [key, client] of clients) {
      try {
        const resp = await ytmAudioPlayer(videoId, client);
        const picked = ytmAudioPick(resp, key === 'iosProducer' ? 'aac' : (want === 'aac' || want === 'normal' || want === 'low' ? want : 'play'));
        if (!picked) throw new Error('no audio stream in player response');
        const { aacFormat, ...stream } = picked;
        const manifest = resp.streamingData?.hlsManifestUrl;
        stream.hls = !!manifest;
        hlsOf.delete(videoId);
        if (manifest) hlsOf.set(videoId, { resp: { streamingData: { hlsManifestUrl: manifest } }, aacFormat });
        if (hlsOf.size > 80) hlsOf.delete(hlsOf.keys().next().value);
        stream.client = key;
        return stream;
      } catch (e) {
        lastErr = e;
        if (key === 'visionos' && /^LOGIN_REQUIRED: .*\bbot\b/.test(e?.message || '')) refusedUntil = Date.now() + REFUSED_MS;
        log('ytm:audio', key, 'failed', e?.message || e);
      }
    }
    throw lastErr || new Error('Audio stream unavailable');
  }

  // ---------- Synced lyrics ----------
  // Four sources, best result wins: Better Lyrics v2 (its own TTML and BiniLyrics,
  // behind a Turnstile JWT), Unison (word-timed TTML/LRC when it has it), LRCLIB
  // (free, public lyrics database) and NetEase Cloud Music (word-timed yrc and
  // line-timed lrc, with translation and romanization). All are asked at once; one
  // failing never fails the call.
  const LYRICS_UA = 'Sahra (https://github.com/3moor111/sahra)';

  // The song's title as the lyrics services know it: no "Artist - " prefix, no
  // " - Topic" / "(Official Video)" style suffix, no "(Slowed)" / "(Nightcore)" speed
  // marker. Other qualifiers ("(2022 Remaster)") are kept. The original title is
  // untouched — it is only used for searching, never shown.
  function bareTitle(title, artist) {
    let t = String(title || '').trim();
    const a = String(artist || '').trim();
    if (a && t.toLowerCase().startsWith(a.toLowerCase() + ' - ')) t = t.slice(a.length + 3).trim();
    const suffixes = [
      /\s+-\s+topic$/i,
      /\s*\(\s*official\s+(?:music\s+)?video\s*\)$/i,
      /\s*\(\s*official\s+audio\s*\)$/i,
      /\s*\(\s*official\s+lyric\s+video\s*\)$/i,
      /\s*\(\s*official\s+visualizer\s*\)$/i,
      /\s*\[\s*official\s+video\s*\]$/i,
      /\s*\[\s*official\s+audio\s*\]$/i,
      /\s+-\s*official\s+video$/i,
      /\s+-\s*official\s+audio$/i,
      /\s*[\(\[]\s*(?:super\s+slowed|slowed\s+down|slowed|sped\s+up|speed\s+up|nightcore|daycore)(?:\s*\+\s*reverb)?\s*[\)\]]$/i,
    ];
    for (;;) {
      const before = t;
      for (const re of suffixes) t = t.replace(re, '').trim();
      if (t === before) break;
    }
    return t;
  }

  // The first artist only: "A, B" / "A & B" / "A feat. B" all search as "A".
  function firstArtist(artist) {
    return String(artist || '').split(/,|&|\bfeat\.?|\bft\.?|\bfeaturing\b/i)[0].trim();
  }

  // fetch with a timeout that never throws: any failure (network, timeout, non-2xx,
  // bad JSON) is just "this source has nothing".
  async function fetchJson(url, { timeoutMs = 10000, headers = {} } = {}) {
    try {
      const res = await http({ url, headers, timeoutMs });
      if (res.status < 200 || res.status >= 300) return null;
      return JSON.parse(res.text);
    } catch { return null; }
  }

  // "[mm:ss.xx]" for an LRC stamp, and "<mm:ss.xx>" for an inline word tag.
  function lrcStamp(ms) {
    const cs = Math.max(0, Math.round(ms / 10));
    return `[${String(Math.floor(cs / 6000)).padStart(2, '0')}:${String(Math.floor(cs / 100) % 60).padStart(2, '0')}.${String(cs % 100).padStart(2, '0')}]`;
  }

  // A TTML time: "0:01.640", "00:01.640", "1.640s", "1640ms", "90s", "1:02.345".
  function ttmlTime(t) {
    const s = String(t || '').trim();
    if (!s) return 0;
    const suf = s.match(/^([\d.]+)\s*(ms|h|m|s)$/i);
    if (suf) return Math.round(parseFloat(suf[1]) * { ms: 1, h: 3600000, m: 60000, s: 1000 }[suf[2].toLowerCase()]);
    const parts = s.split(':').map((p) => parseFloat(p.replace(/[^\d.]/g, '')) || 0);
    if (parts.length === 1) return Math.round(parts[0] * 1000);
    if (parts.length === 2) return Math.round(parts[0] * 60000 + parts[1] * 1000);
    if (parts.length === 3) return Math.round(parts[0] * 3600000 + parts[1] * 60000 + parts[2] * 1000);
    return 0;
  }

  function decodeEntities(s) {
    return String(s || '').replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, (m, e) => {
      if (e === 'amp') return '&';
      if (e === 'lt') return '<';
      if (e === 'gt') return '>';
      if (e === 'quot') return '"';
      if (e === 'apos') return "'";
      if (e[0] === '#') {
        const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        return Number.isFinite(code) ? String.fromCodePoint(code) : m;
      }
      return m;
    });
  }

  function attrVal(attrs, name) {
    const m = String(attrs || '').match(new RegExp(`(?:^|\\s)(?:[A-Za-z][\\w.-]*:)?${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i'));
    return m ? (m[1] ?? m[2]) : null;
  }

  // The timed words inside one <p>: spans (possibly nested, e.g. background vocals
  // wrapped in a role="x-bg" span) and the plain text between them, in document order.
  // A part has { start, dur, text, bg, begin } — begin is null for untimed text.
  function parseTtmlSpans(inner, lineStartMs) {
    const parts = [];
    let wordSynced = false;
    const stack = [];
    const pushText = (raw) => {
      const t = decodeEntities(raw);
      if (!t) return;
      const cur = stack[stack.length - 1];
      if (cur) cur.text += t;
      else parts.push({ start: lineStartMs, dur: 0, text: t, bg: false, begin: null });
    };
    const closeSpan = () => {
      const s = stack.pop();
      if (!s || !s.text) return;
      const begin = s.begin != null ? s.begin : lineStartMs;
      parts.push({ start: begin, dur: s.begin != null && s.end != null ? Math.max(0, s.end - s.begin) : 0, text: s.text, bg: s.bg, begin: s.begin });
      if (s.begin != null) wordSynced = true;
    };
    const tagRe = /<(\/?)(?:[A-Za-z][\w.-]*:)?(span|br)\b([^>]*)>/gi;
    let last = 0, m;
    while ((m = tagRe.exec(inner))) {
      pushText(inner.slice(last, m.index));
      const closing = !!m[1], name = m[2].toLowerCase(), attrs = m[3] || '';
      if (name === 'br') pushText('\n');
      else if (!closing) {
        const begin = attrVal(attrs, 'begin'), end = attrVal(attrs, 'end');
        stack.push({ begin: begin != null ? ttmlTime(begin) : null, end: end != null ? ttmlTime(end) : null, bg: /role\s*=\s*["']x-bg["']/.test(attrs), text: '' });
        if (/\/\s*$/.test(attrs)) closeSpan(); // self-closing <span ... />
      } else if (stack.length) closeSpan();
      last = tagRe.lastIndex;
    }
    pushText(inner.slice(last));
    while (stack.length) closeSpan();
    return { parts, wordSynced };
  }

  // Apple-style TTML (what Unison serves) to enhanced LRC, with no XML library — the
  // main process has no DOM parser, so <p> and <span> are read with regexes.
  // A word-timed line becomes "[mm:ss.xx]word <mm:ss.xx>word ...", a line-timed line
  // "[mm:ss.xx]line". Translations / transliterations in the iTunes metadata are
  // matched to lines by their key and returned as whole tracks when present.
  function parseTtml(ttml) {
    const src = String(ttml || '');
    const langMatch = src.match(/<(?:tt|body)\b[^>]*\b(?:xml:)?lang\s*=\s*"([^"]+)"/i);
    const language = langMatch ? langMatch[1] : null;
    const extras = (tag) => {
      const sec = src.match(new RegExp(`<${tag}[\\s\\S]*?<\\/${tag}>`, 'i'));
      const map = new Map();
      if (!sec) return map;
      const re = /<text\b[^>]*\bfor\s*=\s*"([^"]+)"[^>]*>([\s\S]*?)<\/text>/gi;
      let m;
      while ((m = re.exec(sec[0]))) {
        const text = decodeEntities(m[2].replace(/<[^>]*>/g, '')).trim();
        if (text) map.set(m[1], text);
      }
      return map;
    };
    const translations = extras('translations');
    const transliterations = extras('transliterations');
    const lines = [];
    const pRe = /<(?:[A-Za-z][\w.-]*:)?p\b([^>]*)>([\s\S]*?)<\/(?:[A-Za-z][\w.-]*:)?p\s*>/gi;
    let m;
    while ((m = pRe.exec(src))) {
      const begin = attrVal(m[1], 'begin');
      if (begin == null) continue;
      const start = ttmlTime(begin);
      const { parts, wordSynced } = parseTtmlSpans(m[2], start);
      const text = parts.map((p) => p.text).join('');
      if (!text.trim()) continue;
      let line = lrcStamp(start);
      let lastStamp = start;
      for (const part of parts) {
        if (part.begin != null && part.begin !== lastStamp) {
          line += `<${lrcStamp(part.begin).slice(1, -1)}>`;
          lastStamp = part.begin;
        }
        line += part.text;
      }
      lines.push({ synced: line, text: text.trim(), wordSynced, key: attrVal(m[1], 'key') });
    }
    if (!lines.length) return null;
    const out = {
      synced: lines.map((l) => l.synced).join('\n'),
      plain: lines.map((l) => l.text).join('\n'),
      wordSynced: lines.some((l) => l.wordSynced),
    };
    if (language) out.language = language;
    if (translations.size) {
      const t = lines.map((l) => (l.key && translations.get(l.key)) || '').join('\n').trim();
      if (t) out.translation = t;
    }
    if (transliterations.size) {
      const r = lines.map((l) => (l.key && transliterations.get(l.key)) || '').join('\n').trim();
      if (r) out.romanization = r;
    }
    return out;
  }

  // LRC (timed or enhanced) to plain words: drop line stamps, metadata tags and
  // inline word tags, drop lines left empty.
  function lrcToPlain(text) {
    return String(text || '').split('\n')
      .map((l) => l.replace(/^\s*(?:\[[^\]]*\])+/g, '').replace(/<\d{1,2}:\d{2}[.:]\d{2,3}>/g, '').trim())
      .filter(Boolean).join('\n');
  }

  const hasInlineWordTags = (s) => /<\d{1,2}:\d{2}[.:]\d{2,3}>/.test(s || '');

  function unisonCandidate(data) {
    if (!data || typeof data !== 'object') return null;
    const text = data.lyrics;
    if (typeof text !== 'string' || !text.trim()) return null;
    const language = typeof data.language === 'string' && data.language ? data.language : undefined;
    if (data.format === 'ttml') {
      const parsed = parseTtml(text);
      if (!parsed) return null;
      return { ...parsed, source: 'unison', ...(language ? { language } : {}) };
    }
    if (data.format === 'lrc') {
      if (!/^\s*\[\d{1,2}:\d{2}[.:]\d{2}/m.test(text)) {
        // No time stamps at all: plain text wearing an "lrc" label.
        return { synced: '', plain: lrcToPlain(text) || text.trim(), wordSynced: false, source: 'unison', ...(language ? { language } : {}) };
      }
      return {
        synced: text.trim(),
        plain: lrcToPlain(text),
        wordSynced: data.syncType === 'richsync' || hasInlineWordTags(text),
        source: 'unison',
        ...(language ? { language } : {}),
      };
    }
    if (data.format === 'plain') {
      return { synced: '', plain: text.trim(), wordSynced: false, source: 'unison', ...(language ? { language } : {}) };
    }
    return null;
  }

  async function fetchUnison({ videoId, bare, artist, album, durationSecs }) {
    if (!videoId) return null; // Unison is keyed on the YouTube video id.
    const q = new URLSearchParams({ v: videoId, song: bare, artist });
    if (durationSecs) q.set('duration', String(durationSecs));
    if (album) q.set('album', album);
    const json = await fetchJson('https://unison.betterlyrics.org/lyrics?' + q, { timeoutMs: 10000 });
    if (!json || !json.success || !json.data) return null; // 404 is "no lyrics".
    return unisonCandidate(json.data);
  }

  function lrclibCandidate(hit) {
    if (!hit || typeof hit !== 'object' || hit.instrumental) return null;
    const synced = typeof hit.syncedLyrics === 'string' ? hit.syncedLyrics.trim() : '';
    const plain = typeof hit.plainLyrics === 'string' ? hit.plainLyrics.trim() : '';
    if (!synced && !plain) return null;
    return { synced, plain: plain || lrcToPlain(synced), wordSynced: hasInlineWordTags(synced), source: 'lrclib' };
  }

  // LRCLIB's best search hit, not its first: instrumental hits are out; when the
  // song's length is known, hits within 3 s of it win — and when none is, any hit
  // with synced lyrics wins over any plain one. Then the closest length.
  function pickLrclibHit(hits, durationSecs) {
    const list = (Array.isArray(hits) ? hits : []).filter((h) => h && !h.instrumental && (h.syncedLyrics || h.plainLyrics));
    if (!list.length) return null;
    const delta = (h) => (durationSecs && typeof h.duration === 'number' ? Math.abs(h.duration - durationSecs) : Infinity);
    const inRange = list.filter((h) => delta(h) <= 3);
    const pool = inRange.length ? inRange : list;
    pool.sort((a, b) => ((a.syncedLyrics ? 0 : 1) - (b.syncedLyrics ? 0 : 1)) || (delta(a) - delta(b)));
    return pool[0];
  }

  async function fetchLrclib({ bare, artist, album, durationSecs }) {
    const headers = { 'User-Agent': LYRICS_UA };
    const getQ = new URLSearchParams({ track_name: bare, artist_name: artist });
    if (album) getQ.set('album_name', album);
    if (durationSecs) getQ.set('duration', String(durationSecs));
    const exact = await fetchJson('https://lrclib.net/api/get?' + getQ, { timeoutMs: 10000, headers });
    const fromGet = lrclibCandidate(exact);
    if (fromGet) return fromGet;
    const list = await fetchJson('https://lrclib.net/api/search?' + new URLSearchParams({ track_name: bare, artist_name: artist }), { timeoutMs: 10000, headers });
    return lrclibCandidate(pickLrclibHit(list, durationSecs));
  }

  // ---------- NetEase Cloud Music ----------
  // Search, then the matched recording's lyrics in every timing it has: word-timed
  // `yrc`, line-timed `lrc`, and its translation (`tlyric` / `ytlrc`) and
  // romanization (`romalrc` / `yromalrc`). The matching follows ytm-rs's
  // `netease_matches`: the same title (or the title before its translation, or one
  // of the hit's other names), an artist going by the artist's name, and a length
  // within 4 s. Only synced lyrics count — a plain-only answer is dropped, so
  // NetEase never beats a word-synced result from the other sources, but it does
  // beat plain text. Re-implemented in JS from the idea, not copied from the Rust.
  const NETEASE_API = 'https://music.163.com';
  const NETEASE_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
  const NETEASE_HEADERS = { Referer: NETEASE_API, 'User-Agent': NETEASE_UA };
  const NETEASE_VERSION_WORDS = ['live', 'remix', 'mix', 'edit', 'slowed', 'sped', 'speed', 'nightcore', 'daycore', 'reverb', 'acoustic', 'instrumental', 'inst', 'version', 'ver', 'cover', 'demo', 'karaoke', 'remaster', 'remastered'];

  // A name for comparing: letters and digits only, in one width and case, with
  // "Slowed Down" and "Speed Up" spelt as the shorter forms other releases use.
  function neteaseNorm(name) {
    return String(name || '').normalize('NFKC').replace(/[^\p{L}\p{N}]/gu, '').toLowerCase()
      .replace(/sloweddown/g, 'slowed').replace(/speedup/g, 'spedup');
  }

  // A NetEase song's or artist's name and its other names, for comparing.
  function neteaseNames(v) {
    if (!v || typeof v !== 'object') return [];
    const out = [];
    if (typeof v.name === 'string') out.push(neteaseNorm(v.name));
    for (const k of ['alia', 'alias', 'tns', 'transNames']) {
      const arr = v[k];
      if (Array.isArray(arr)) for (const n of arr) if (typeof n === 'string') out.push(neteaseNorm(n));
    }
    return out.filter(Boolean);
  }

  // Latin letters, accented ones too.
  function isLatinScript(s) {
    return [...String(s || '')].filter((c) => /\p{L}/u.test(c))
      .every((c) => (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= 'À' && c <= 'ɏ') || (c >= 'Ḁ' && c <= 'ỿ'));
  }

  // The title before its translation: "晴天" for "晴天 (Sunny Day)" and for
  // "孤勇者 - Warrior of the Darkness". Only a title in another script has one,
  // and a bracket or dash naming a version ("(Live)", "- Slowed") isn't one.
  function neteaseBase(title) {
    const t = String(title || '').normalize('NFKC').trimEnd();
    if (!t) return null;
    let base = null, extra = null;
    const openIdx = Math.max(t.lastIndexOf('('), t.lastIndexOf('['));
    if (openIdx >= 0 && (t.endsWith(')') || t.endsWith(']'))) {
      base = t.slice(0, openIdx);
      extra = t.slice(openIdx + 1, -1);
    } else {
      for (const dash of [' - ', ' – ', ' — ']) {
        const i = t.lastIndexOf(dash);
        if (i < 0) continue;
        const e = t.slice(i + dash.length);
        if ([...e].some((c) => /\p{L}/u.test(c)) && isLatinScript(e)) { base = t.slice(0, i); extra = e; }
        break;
      }
    }
    if (base == null) return null;
    const ex = extra.toLowerCase();
    const version = ex.split(/[^a-z0-9]+/).some((w) => NETEASE_VERSION_WORDS.includes(w))
      || ['版', '现场', '現場', '伴奏', '翻唱'].some((w) => ex.includes(w));
    if (version) return null;
    if (![...base].some((c) => /\p{L}/u.test(c)) || isLatinScript(base)) return null;
    const b = base.trimEnd();
    return neteaseBase(b) || b;
  }

  // The NetEase recordings that are this song, best first: the same title (or the
  // title before its translation, or one of the hit's other names), an artist going
  // by the artist's name, and a length within 4 s. Slowed and sped-up releases say
  // so in their titles, so they only match their own entry. When the artist is
  // written in another script ("Kenshi Yonezu" for 米津玄師), the title has to
  // match, the length be within a second, and every such hit be by the same
  // artist. After the best come its other releases: the same name by the same
  // artists, within a second of its length.
  function neteaseMatches(hits, title, artist, durationMs) {
    const titles = [title, neteaseBase(title)].map((t) => neteaseNorm(t)).filter(Boolean);
    const artistNorm = neteaseNorm(artist);
    const artistLatin = isLatinScript(artist);
    if (!titles.length || !artistNorm) return [];
    const all = [], named = [], byLength = [];
    for (const song of Array.isArray(hits) ? hits : []) {
      if (!song || typeof song !== 'object') continue;
      const id = song.id;
      const length = typeof song.dt === 'number' ? song.dt : (typeof song.duration === 'number' ? song.duration : null);
      if (typeof id !== 'number' || typeof length !== 'number') continue;
      const delta = durationMs ? Math.abs(length - durationMs) : 0;
      if (durationMs && delta > 4000) continue;
      const artists = Array.isArray(song.ar) ? song.ar : (Array.isArray(song.artists) ? song.artists : []);
      const names = neteaseNames(song);
      if (!names.some((n) => titles.includes(n))) continue;
      const first = (artists[0] && typeof artists[0].name === 'string') ? artists[0].name : '';
      const credits = artists.map((a) => neteaseNorm(a && a.name)).sort();
      const shortened = !names.includes(titles[0]);
      const name = neteaseNorm(song.name);
      const aliased = !titles.includes(name);
      const hit = { shortened, aliased, delta, id, length, name, first, credits };
      if (artists.some((a) => neteaseNames(a).includes(artistNorm))) named.push(all.length);
      else if (first && delta <= 1000 && isLatinScript(first) !== artistLatin) byLength.push(all.length);
      all.push(hit);
    }
    // By length alone, only when every such hit is by one artist.
    const picks = (named.length || byLength.some((_, i, arr) => i > 0 && all[arr[i]].first !== all[arr[i - 1]].first)) ? named : byLength;
    if (!picks.length) return [];
    const cmp = (a, b) => ((a.shortened - b.shortened) || (a.aliased - b.aliased) || (a.delta - b.delta) || (a.id - b.id));
    const best = picks.map((i) => all[i]).reduce((a, b) => (cmp(a, b) <= 0 ? a : b));
    const same = all.filter((h) => h.name === best.name && h.credits.join('\n') === best.credits.join('\n') && Math.abs(h.length - best.length) <= 1000);
    same.sort((a, b) => ((a.id !== best.id) - (b.id !== best.id)) || (a.delta - b.delta) || (a.id - b.id));
    return same.map((h) => h.id);
  }

  // Credit lines ("作词 : …", "Written by: …") that NetEase puts in the lyrics.
  const NETEASE_WRITER_TAGS = ['词', '詞', '作词', '作詞', '曲', '作曲', '词曲', '詞曲', '作词作曲', '作詞作曲', 'writtenby', 'lyricsby', 'composedby', 'lyricist', 'composer'];
  const NETEASE_CREDIT_TAGS = ['编曲', '編曲', '和声', '和聲', '混音', '吉他', '制作人', '製作人', '演唱', '原唱', '翻唱', '后期', '後期', '和音', '录音', '錄音', '策划', '策劃', '伴奏', '美工', '海报', '海報', '旁白', 'producedby', 'arrangedby', 'mixing', 'mastering', 'vocal', 'vocals', 'guitar', 'bass', 'drums', 'producer', 'arranger'];
  const NETEASE_CREDIT_SUFFIXES = ['词', '詞', '曲', '声', '聲', '音'];

  function splitLabel(t) {
    const i = String(t).search(/[:：]/);
    if (i < 0) return null;
    const name = String(t).slice(0, i), rest = String(t).slice(i + 1).trimStart();
    return (name && rest) ? [name, rest] : null;
  }

  function isCreditLabel(t) {
    const n = String(t || '').toLowerCase().replace(/\s+/g, '');
    if (NETEASE_WRITER_TAGS.includes(n) || NETEASE_CREDIT_TAGS.includes(n)) return true;
    const pieces = n.replace(/[a-z]/g, '').split(/[/&、,，・·]/).filter(Boolean);
    if (!pieces.length) return false;
    return pieces.every((p) => NETEASE_WRITER_TAGS.includes(p) || NETEASE_CREDIT_TAGS.includes(p)
      || ([...p].length <= 4 && NETEASE_CREDIT_SUFFIXES.some((s) => p.endsWith(s))));
  }

  // A "Label: names" credit line rather than a lyric.
  function isCreditLine(t) {
    const s = splitLabel(String(t || '').trim());
    return !!s && isCreditLabel(s[0]);
  }

  // Lines of NetEase's own that aren't lyrics: who holds the rights, and "pure
  // music, enjoy" on instrumentals.
  function isNeteaseNotice(t) {
    const s = String(t || '').trim();
    if (s.includes('纯音乐，请欣赏')) return true;
    const l = splitLabel(s);
    return !!l && l[0].includes('版权');
  }

  const LRC_META_TAGS = new Set(['ti', 'ar', 'al', 'au', 'lr', 'length', 'by', 'offset', 're', 'tool', 've', '#']);

  // Plain LRC to [{ start (ms), text }], one entry per row (its earliest stamp).
  // Metadata tags ([ti:…], [by:…]) and empty rows are dropped.
  function parseLrcLines(text) {
    const out = [];
    for (const raw of String(text || '').split('\n')) {
      const a = raw.trim();
      const meta = a.match(/^\[([A-Za-z_#][\w#]*):[^\]]*\]$/);
      if (meta && LRC_META_TAGS.has(meta[1].toLowerCase())) continue;
      const stamps = [...a.matchAll(/\[(\d+:\d+(?:[.:]\d+)?)\]/g)];
      if (!stamps.length) continue;
      const start = Math.min(...stamps.map((m) => ttmlTime(m[1])));
      const line = a.replace(/\[\d+:\d+(?:[.:]\d+)?\]/g, '').trim();
      if (line) out.push({ start, text: line });
    }
    return out;
  }

  // NetEase's word-timed `yrc`: `[start,dur](start,dur,0)word(start,dur,0)word…`
  // a line, in ms. Returns [{ start, dur, text, words: [{ t, dur, text }] }].
  function parseYrc(text) {
    const out = [];
    for (const raw of String(text || '').split('\n')) {
      const line = raw.trim();
      if (!line.startsWith('[')) continue;
      const close = line.indexOf(']');
      if (close < 0) continue;
      const head = line.slice(1, close).split(',');
      const start = Number(head[0]), dur = Number(head[1]);
      if (!Number.isFinite(start) || !Number.isFinite(dur) || start < 0 || start > 86400000 || dur < 0 || dur > 86400000) continue;
      let rest = line.slice(close + 1);
      const words = [];
      let cur = null;
      while (rest.length) {
        const m = rest.match(/^\((\d+),(\d+),\d+\)/);
        if (m) {
          cur = { t: Number(m[1]), dur: Number(m[2]), text: '' };
          words.push(cur);
          rest = rest.slice(m[0].length);
        } else {
          if (cur) cur.text += rest[0];
          rest = rest.slice(1);
        }
      }
      const text = words.map((w) => w.text).join('').trim();
      if (!text || isCreditLine(text) || isNeteaseNotice(text)) continue;
      out.push({ start, dur, text, words: words.filter((w) => w.text) });
    }
    return out;
  }

  // NetEase's lyrics in every timing it has: word-timed (`yrc`), by line (`lrc`),
  // or nothing when its `lrc` has no times — a plain-only answer is dropped, so
  // this returns null unless some line is actually timed.
  function neteaseLyrics(value, songMs) {
    if (!value || typeof value !== 'object') return null;
    const track = (k) => (value[k] && typeof value[k].lyric === 'string' ? value[k].lyric : '');
    // The credit lines are JSON; the rest is LRC.
    const lrcOnly = (t) => String(t || '').split('\n').filter((l) => !l.trimStart().startsWith('{')).join('\n');
    const clean = (lines) => lines.filter((l) => l.text && !isCreditLine(l.text) && !isNeteaseNotice(l.text));
    // One extra track's text per main line: the extra stamped nearest it, within
    // 80 ms. A line takes one.
    const aligned = (main, extras) => {
      const got = main.map(() => '');
      for (const e of extras) {
        let best = -1, bestDelta = 81;
        main.forEach((l, i) => { const d = Math.abs(l.start - e.start); if (d < bestDelta) { bestDelta = d; best = i; } });
        if (best >= 0 && !got[best]) got[best] = e.text;
      }
      return got;
    };
    const joinTrack = (arr) => arr.join('\n').trim();

    const lrcLines = clean(parseLrcLines(lrcOnly(track('lrc'))));
    const yrcLines = parseYrc(track('yrc'));
    const lrcTranslation = aligned(lrcLines, clean(parseLrcLines(lrcOnly(track('tlyric')))));
    const lrcRomanization = aligned(lrcLines, clean(parseLrcLines(lrcOnly(track('romalrc')))));
    // Word lines take their own timed extras first (ytlrc/yromalrc); what they
    // lack comes from the line track's extras for the same words — in order when
    // both have the same lines, else the nearest within a second.
    const fillFromLrc = (wordExtras, lrcExtras) => {
      const inOrder = lrcLines.length === yrcLines.length && lrcLines.every((l, i) => neteaseNorm(l.text) === neteaseNorm(yrcLines[i].text));
      return yrcLines.map((wl, i) => {
        if (wordExtras[i]) return wordExtras[i];
        if (inOrder) return lrcExtras[i] || '';
        const same = lrcLines.map((l, j) => ({ l, extra: lrcExtras[j] }))
          .filter((x) => x.extra && neteaseNorm(x.l.text) === neteaseNorm(wl.text) && Math.abs(x.l.start - wl.start) <= 1000)
          .sort((a, b) => Math.abs(a.l.start - wl.start) - Math.abs(b.l.start - wl.start))[0];
        return same ? same.extra : '';
      });
    };
    const wordTranslation = fillFromLrc(aligned(yrcLines, clean(parseLrcLines(lrcOnly(track('ytlrc'))))), lrcTranslation);
    const wordRomanization = fillFromLrc(aligned(yrcLines, clean(parseLrcLines(lrcOnly(track('yromalrc'))))), lrcRomanization);

    if (yrcLines.length) {
      const synced = yrcLines.map((l) => {
        let line = lrcStamp(l.start);
        for (const w of l.words) line += `<${lrcStamp(w.t).slice(1, -1)}>${w.text}`;
        return line;
      }).join('\n');
      const out = { synced, plain: yrcLines.map((l) => l.text).join('\n'), wordSynced: true, source: 'netease' };
      const tr = joinTrack(wordTranslation);
      const ro = joinTrack(wordRomanization);
      if (tr) out.translation = tr;
      if (ro) out.romanization = ro;
      return out;
    }
    // An untimed `lrc` comes as bare lines, or every line at one time.
    const starts = lrcLines.map((l) => l.start);
    const timed = starts.some((s, i) => i > 0 && s !== starts[0]) || (starts.length === 1 && starts[0] > 0);
    if (!timed) return null;
    const out = {
      synced: lrcLines.map((l) => lrcStamp(l.start) + l.text).join('\n'),
      plain: lrcLines.map((l) => l.text).join('\n'),
      wordSynced: false, source: 'netease',
    };
    const tr = joinTrack(lrcTranslation);
    const ro = joinTrack(lrcRomanization);
    if (tr) out.translation = tr;
    if (ro) out.romanization = ro;
    return out;
  }

  async function fetchNetEase({ bare, artist, durationSecs }) {
    if (!bare || !artist) return null;
    const durationMs = durationSecs ? durationSecs * 1000 : 0;
    // Searched by the title before its translation: "孤勇者 - Warrior of the
    // Darkness" finds nothing.
    const query = `${neteaseBase(bare) || bare} ${artist}`;
    const found = await fetchJson(NETEASE_API + '/api/cloudsearch/pc?' + new URLSearchParams({ s: query, type: '1', limit: '10' }), { timeoutMs: 10000, headers: NETEASE_HEADERS });
    const songs = found && found.result && found.result.songs;
    const ids = neteaseMatches(songs, bare, artist, durationMs);
    if (!ids.length) return null;
    const lyric = (id) => fetchJson(NETEASE_API + '/api/song/lyric/v1?' + new URLSearchParams({ id: String(id), lv: '-1', tv: '-1', rv: '-1', yv: '-1' }), { timeoutMs: 10000, headers: NETEASE_HEADERS });
    const first = await lyric(ids[0]);
    let best = first ? neteaseLyrics(first, durationMs) : null;
    if (best && best.wordSynced) return best;
    // A single can have its lyrics line by line where the album has each word
    // timed ("Lemon"): up to two more releases are asked for those. Only their
    // word timing is taken here — the whole word-timed answer replaces the
    // line-timed one, rather than merging the two releases' extras.
    for (const id of ids.slice(1, 3)) {
      const other = await lyric(id);
      const cand = other ? neteaseLyrics(other, durationMs) : null;
      if (cand && cand.wordSynced) return cand;
    }
    return best;
  }

  // Word-synced beats line-synced beats plain; within the same rank the better
  // source wins: Better Lyrics v2, then Unison, then LRCLib, then NetEase.
  // NetEase only counts when it has synced lyrics, and never beats a word-synced
  // result from the others — but it does beat plain text.
  const LYRICS_SOURCE_ORDER = ['betterlyrics', 'unison', 'lrclib', 'netease'];
  function lyricsRank(c) {
    if (c.source === 'netease') return c.synced ? 1 : 2;
    return c.wordSynced ? 0 : (c.synced ? 1 : 2);
  }

  // The best synced lyrics for a song from every source at once. `more` adds sources only one app has
  // (the desktop's Better Lyrics, which needs a browser window for its challenge): ({ videoId, bare, artist,
  // album, durationSecs }) => Promise<candidate[]>.
  // With `quick`, the first good answer comes at once and says `more: true` while other sources are still
  // looking; asking again without it waits for all of them (the same search, not a new one).
  const LYRICS_GRACE_MS = 600, LYRICS_PLAIN_MS = 2500;
  const lyricsRuns = new Map();
  const bestLyrics = (list) => [...list].sort((a, b) => (lyricsRank(a) - lyricsRank(b)) || (LYRICS_SOURCE_ORDER.indexOf(a.source) - LYRICS_SOURCE_ORDER.indexOf(b.source)))[0] || null;
  function lyricsRun({ title, artist, album, duration, videoId }, more) {
    const main = firstArtist(artist);
    const bare = bareTitle(title, main);
    if (!bare) return null;
    const durationSecs = duration ? Math.round(duration) : 0;
    const key = [videoId || '', bare, main, durationSecs].join('|');
    if (videoId && lyricsRuns.has(key)) return lyricsRuns.get(key);
    const run = { found: [], done: false, wake: new Set() };
    const one = (p) => Promise.resolve(p).then((r) => { run.found.push(...[r].flat().filter(Boolean)); }, () => {}).then(() => { for (const f of [...run.wake]) f(); });
    const ask = { videoId, bare, artist: main, album, durationSecs };
    run.all = Promise.all([fetchUnison(ask), fetchLrclib(ask), ...more.map((f) => f(ask)), fetchNetEase(ask)].map(one)).then(() => { run.done = true; lyricsRuns.delete(key); for (const f of [...run.wake]) f(); });
    lyricsRuns.set(key, run);
    return run;
  }
  async function lyrics(track, more = []) {
    const run = lyricsRun(track, more);
    if (!run) return null;
    if (!track.quick) { await run.all; return bestLyrics(run.found); }
    await new Promise((resolve) => {
      let timer = null;
      const end = () => { run.wake.delete(look); clearTimeout(timer); resolve(); };
      const look = () => {
        const best = bestLyrics(run.found);
        if (run.done || (best && lyricsRank(best) === 0)) return end();
        if (best && best.synced && !look.grace) { look.grace = true; clearTimeout(timer); timer = setTimeout(end, LYRICS_GRACE_MS); } // a moment for word by word
        else if (best && !look.grace && !timer) timer = setTimeout(end, LYRICS_PLAIN_MS);
      };
      run.wake.add(look);
      look();
    });
    const best = bestLyrics(run.found);
    return best && !run.done ? { ...best, more: true } : best;
  }

  // ---------- The person's YouTube home and history with Sahra's Google sign-in ----------
  // YouTube's service takes that sign-in (made in the person's own browser) as a TV app's, for the pages below.
  // Its answers come as "tiles" (yt-parse.js fromTile). Not an official feature: when it stops, the YouTube
  // screen goes back to the suggestions made without an account.
  const TV_PAGES = /^(FE(history|what_to_watch|subscriptions|topics_music)|VLWL)$/;
  /** What a video's own menu on YouTube does, on the person's account: its choices (get_panel), "not interested"
   *  and "remove from history" (feedback), and Watch later. Only with the Google sign-in. */
  const tvOnly = (endpoint, body) => {
    if (endpoint === 'get_panel') return typeof body?.params === 'string';
    if (endpoint === 'feedback') return Array.isArray(body?.feedbackTokens) && body.feedbackTokens.length === 1;
    if (endpoint === 'browse/edit_playlist' && /^PL[\w-]+$/.test(body?.playlistId || '')) { // a playlist of their own (yt-lists.js)
      return Array.isArray(body.actions) && body.actions.length > 0 && body.actions.length <= 50 && body.actions.every((a) => /^ACTION_(ADD_VIDEO|REMOVE_VIDEO|MOVE_VIDEO_BEFORE|SET_PLAYLIST_NAME)$/.test(a?.action || ''));
    }
    return endpoint === 'browse/edit_playlist' && body?.playlistId === 'WL' && Array.isArray(body.actions) && body.actions.length === 1 && /^ACTION_(ADD_VIDEO|REMOVE_VIDEO_BY_VIDEO_ID)$/.test(body.actions[0]?.action || '');
  };
  /** Is this an ask for one of those pages, or (tv: only this way) for more of one, one of the person's playlists or Liked music? */
  const tvWants = (endpoint, body, tv) => tvOnly(endpoint, body) || endpoint === 'browse' && !!body && (tv ? !!body.continuation || /^VL(LM|PL[\w-]+|RDTMAK[\w-]+)$/.test(body.browseId || '') : TV_PAGES.test(body.browseId || ''));
  /** jar: what a change answered with (consistencyTokenJar), so this read shows that change. */
  const tvBody = ({ jar, ...body }, hl, gl) => ({ context: { client: { clientName: 'TVHTML5', clientVersion: '7.20261220.19.00', hl: hl || 'en', gl: gl || 'US' }, ...(jar ? { request: { consistencyTokenJars: [jar] } } : {}) }, ...body });

  // ---------- A play reaches the person's own YouTube / YouTube Music history ----------
  // Sahra plays with its own player, so YouTube never hears of it. As YouTube's own player does (and the
  // ytmusicapi library's add_history_item): ask the signed-in player for the video's playback-tracking address
  // and call it once, with the person's own Google cookies. Not an official YouTube feature: it may stop
  // working if YouTube changes it, and then nothing else in Sahra is affected.
  const PLAYED = {
    music: { host: 'https://music.youtube.com', clientName: 'WEB_REMIX', clientVersion: '1.20251110.01.00' },
    video: { host: 'https://www.youtube.com', clientName: 'WEB', clientVersion: '2.20251110.00.00' },
  };
  const CPN_CHARS = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-_';
  /** A playback id like YouTube's player makes for each play: 16 characters. */
  function playCpn(rand = Math.random) {
    let s = '';
    for (let i = 0; i < 16; i++) s += CPN_CHARS[Math.floor(rand() * 64) & 63];
    return s;
  }
  /** One of the player answer's tracking addresses for this play (cpn), with more details added (more);
   *  '' if it has none or it is not YouTube's. */
  function trackingUrl(player, which, where, cpn, more) {
    const base = player && player.playbackTracking && player.playbackTracking[which] && player.playbackTracking[which].baseUrl;
    if (typeof base !== 'string') return '';
    let u;
    try { u = new URL(base); } catch { return ''; }
    if (u.protocol !== 'https:' || !/(^|\.)(youtube\.com|google\.com)$/.test(u.hostname)) return '';
    u.searchParams.set('ver', '2');
    u.searchParams.set('c', where === 'music' ? 'WEB_REMIX' : 'WEB');
    u.searchParams.set('cpn', cpn);
    for (const k in more || {}) u.searchParams.set(k, String(more[k]));
    return u.toString();
  }
  // The plays going on: `${where}:${videoId}` → { cpn, player, at }, so a play's later places belong to the same play.
  const plays = new Map();
  const PLAY_KEPT = 4 * 60 * 60000;
  /** videoId played: add it to the history of the person signed in. where 'music' (YouTube Music) or 'video'
   *  (YouTube). auth: the signed-in headers for that site ({ Cookie, Authorization, X-Origin, X-Goog-AuthUser }).
   *  place, for a video: { start: true for a new play, from, at, len } in seconds; YouTube then keeps where it
   *  stopped (the red line on its picture), as its own player tells it.
   *  Resolves { ok } or { ok: false, why }; never throws for YouTube's answers. */
  async function ytPlayed({ videoId, where, auth, ua, hl, gl, place } = {}) {
    if (typeof videoId !== 'string' || !/^[\w-]{11}$/.test(videoId)) return { ok: false, why: 'id' };
    if (!auth || !auth.Cookie || !auth.Authorization) return { ok: false, why: 'signed-out' };
    const kind = where === 'music' ? 'music' : 'video';
    const C = PLAYED[kind];
    const base = { Referer: C.host + '/', ...(ua ? { 'User-Agent': ua } : {}) };
    const ping = async (url) => {
      const r = await http({ url, method: 'GET', headers: { ...base, Cookie: auth.Cookie }, timeoutMs: 10000 });
      return r && r.status < 400 ? { ok: true } : { ok: false, why: `ping ${r ? r.status : '?'}` };
    };
    const at = Number(place && place.at), len = Number(place && place.len);
    const tellPlace = (p) => {
      if (!(at > 0) || !(len > 0)) return { ok: true };
      const url = trackingUrl(p.player, 'videostatsWatchtimeUrl', kind, p.cpn, { cmt: at.toFixed(3), st: Math.max(0, Math.min(at, Number(place.from) || 0)).toFixed(3), et: at.toFixed(3), len: len.toFixed(3), el: 'detailpage', state: 'playing' });
      return url ? ping(url) : { ok: false, why: 'no place tracking' };
    };
    const key = `${kind}:${videoId}`, going = plays.get(key);
    if (place && !place.start && going && Date.now() - going.at < PLAY_KEPT) return tellPlace(going);
    const res = await http({
      url: `${C.host}/youtubei/v1/player?prettyPrint=false`, method: 'POST', timeoutMs: 15000,
      headers: { 'Content-Type': 'application/json', Origin: C.host, ...base, ...auth },
      body: JSON.stringify({ context: { client: { clientName: C.clientName, clientVersion: C.clientVersion, hl: hl || 'en', gl: gl || 'US' } }, videoId, racyCheckOk: true, contentCheckOk: true }),
    });
    if (!res || res.status >= 400) return { ok: false, why: `player ${res ? res.status : '?'}` };
    let j;
    try { j = JSON.parse(res.text); } catch { return { ok: false, why: 'player answer' }; }
    if (j && j.responseContext && j.responseContext.mainAppWebResponseContext && j.responseContext.mainAppWebResponseContext.loggedOut === true) return { ok: false, why: 'signed-out' };
    const play = { cpn: playCpn(), player: { playbackTracking: j && j.playbackTracking }, at: Date.now() };
    const url = trackingUrl(j, 'videostatsPlaybackUrl', kind, play.cpn);
    if (!url) return { ok: false, why: 'no tracking' };
    const r = await ping(url);
    if (!r.ok || !place) return r;
    plays.delete(key);
    plays.set(key, play);
    if (plays.size > 10) plays.delete(plays.keys().next().value);
    return tellPlace(play);
  }

  return {
    setHttp, ytmAudio, lyrics, ytPlayed, tvWants, tvOnly, tvBody,
    // Used by the desktop's Better Lyrics source (main.js).
    LYRICS_UA, parseTtml, lrcToPlain, hasInlineWordTags,
    // For tests.
    playCpn, trackingUrl,
    bareTitle, firstArtist, lrcStamp, ttmlTime, parseLrcLines, parseYrc, ytmAudioPick, ytmAudioIsOriginal, ytmAudioHlsUrl, lyricsRank, neteaseMatches, pickLrclibHit,
  };
});
