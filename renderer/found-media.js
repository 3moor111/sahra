/* "Play video only": what to play so the picture comes with its sound.
 *
 * Many sites (WATCH IT among them) send the picture and the sound separately:
 * - HLS: a master list names the picture qualities and, beside them, a sound list (EXT-X-MEDIA TYPE=AUDIO).
 *   The page also loads one quality list itself; played alone, that list is picture with no sound. So the
 *   master is played when the page loaded one, and when it did not, a small master is written here that
 *   joins the picture list with the sound list the page loaded.
 * - Files (DASH-style): one file of picture and one file of sound. The sound file is played beside the
 *   picture (MediaAdapter) when the picture turns out to have no sound of its own.
 * Pure functions, so they can be tested without a page. */
const FoundMedia = (() => {
  const isMaster = (text) => /#EXT-X-STREAM-INF/i.test(String(text || ''));
  const isPlaylist = (text) => /^\s*#EXTM3U/.test(String(text || ''));
  const abs = (u, base) => { try { return new URL(u, base).toString(); } catch { return ''; } };
  const bare = (u) => { try { const x = new URL(u); return x.origin + x.pathname; } catch { return String(u || '').split('?')[0]; } };

  /** The addresses a playlist names: its lines that are not tags, and URI="..." in its tags. */
  function refs(text, base) {
    const out = [];
    for (const line of String(text || '').split(/\r?\n/)) {
      const l = line.trim();
      if (!l) continue;
      if (l.startsWith('#')) { const m = /URI="([^"]+)"/i.exec(l); if (m) out.push(abs(m[1], base)); }
      else out.push(abs(l, base));
    }
    return out.filter(Boolean);
  }

  /** A media playlist (one quality) that carries sound only: its parts or its own address say audio, or its
   *  parts are sound files. */
  function isAudioList(text, url) {
    if (!isPlaylist(text) || isMaster(text)) return false;
    const AUDIO = /(^|[/_.=-])(audio|aud|sound|mp4a)([/_.=-]|\d|$)|\.(aac|m4a|mp3|ac3|ec3)(\?|$)/i;
    const parts = refs(text, url);
    if (!parts.length) return AUDIO.test(bare(url));
    const hits = parts.filter((p) => AUDIO.test(bare(p))).length;
    return hits >= Math.ceil(parts.length / 2) || (AUDIO.test(bare(url)) && !/video|vid[_-]/i.test(bare(url)));
  }

  /** What to play for the HLS item `chosen`. lists: [{ url, text }] of every HLS list the page loaded
   *  (text '' when it could not be read). Answers { url } (a list the page loaded) or { master } (the text of a
   *  master written here, to give the player as a file). */
  function pickHls(chosen, lists) {
    const mine = lists.find((x) => x.url === chosen.url) || { url: chosen.url, text: '' };
    if (!mine.text || isMaster(mine.text)) return { url: chosen.url };
    const masters = lists.filter((x) => isMaster(x.text));
    // A master that names this list, else the page's newest master: picture and sound together.
    const named = masters.filter((m) => refs(m.text, m.url).some((r) => bare(r) === bare(mine.url)));
    const master = named[named.length - 1] || masters[masters.length - 1];
    if (master) return { url: master.url };
    if (isAudioList(mine.text, mine.url)) return { url: chosen.url }; // the person picked the sound itself
    // No master: join this picture list with the newest sound list the page loaded.
    const sound = lists.filter((x) => x.url !== mine.url && isAudioList(x.text, x.url)).pop();
    if (!sound) return { url: chosen.url };
    const q = (s) => String(s).replace(/"/g, '%22');
    const master2 = [
      '#EXTM3U',
      `#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="sahra-audio",NAME="Audio",DEFAULT=YES,AUTOSELECT=YES,URI="${q(sound.url)}"`,
      '#EXT-X-STREAM-INF:BANDWIDTH=3000000,AUDIO="sahra-audio"',
      mine.url,
      '',
    ].join('\n');
    return { master: master2, video: mine.url, audio: sound.url };
  }

  /** The sound file to play beside a picture file: the newest sound file from the same page. */
  function soundFor(chosen, audios) {
    const same = (audios || []).filter((x) => !chosen.wcId || !x.wcId || x.wcId === chosen.wcId);
    return same.length ? same[same.length - 1] : null;
  }

  /** Is this file address sound only (a DASH-style sound file)? type: its content type, when known. */
  function isAudioFile(url, type = '') {
    if (/^audio\//i.test(type)) return true;
    const p = bare(url).toLowerCase();
    if (/\.(m4a|weba|opus|mp3|oga)$/.test(p)) return true;
    return /\.(mp4|webm)$/.test(p) && /(^|[/_.=-])(audio|aud|mp4a)([/_.=-]|\d|$)/.test(p) && !/video/.test(p);
  }

  return { isMaster, isAudioList, pickHls, soundFor, isAudioFile, refs };
})();
if (typeof module === 'object' && module.exports) module.exports = FoundMedia;
