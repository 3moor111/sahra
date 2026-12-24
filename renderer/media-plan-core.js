/* What to do with a stream before the player sees it: play it as it is, put it in a box Chromium can open
 * without touching the picture (remux), or say plainly that it cannot be played.
 *
 * Chromium plays MP4/MOV/WebM with H.264, VP8/VP9 or AV1 and AAC/MP3/Opus/Vorbis/FLAC. It cannot open an MKV
 * at all, cannot decode AC-3, E-AC-3 or DTS, and does not decode HEVC in software. An MKV with H.264 and AC-3
 * therefore needs no re-encoding of the picture: the same video and audio tracks go into an MP4, and only the
 * audio is re-encoded when the audio itself is the blocker. That is what this decides.
 *
 * No sockets, no processes: main.js probes with ffprobe and runs ffmpeg with the arguments made here. */
const MediaPlan = (() => {
  const str = (v, n = 60) => (typeof v === 'string' ? v.slice(0, n).toLowerCase() : '');
  // Containers Chromium opens by itself.
  const OK_CONTAINER = /(^|,)(mp4|mov|m4a|m4v|webm)($|,)/;
  // Video it decodes. HEVC is not in the list: Chromium only plays it with hardware support, so Sahra does not
  // promise it (an honest "cannot play this" beats a black screen).
  const OK_VIDEO = new Set(['h264', 'avc1', 'vp8', 'vp9', 'av1']);
  const OK_AUDIO = new Set(['aac', 'mp3', 'opus', 'vorbis', 'flac']);
  // What the file's own name says, for the streams that never reach a probe.
  const BY_NAME = /\.(mkv|avi|flv|wmv|mpg|mpeg|m2ts|vob|divx|rmvb)$/i;

  /** Looks like a container Chromium cannot open, from the address alone. */
  const byName = (url) => BY_NAME.test(String(url || '').split('?')[0]);

  /**
   * probe: { container, video, audio } as ffprobe reports them (format_name, codec_name).
   * -> { action: 'direct' | 'remux' | 'unsupported', copyAudio, why }
   * why is what the person is told when it cannot be played: 'video' (the picture's format) or 'nothing'.
   */
  function plan(probe) {
    const p = probe && typeof probe === 'object' ? probe : {};
    const container = str(p.container, 120);
    const video = str(p.video);
    const audio = str(p.audio);
    const videoOk = !video || OK_VIDEO.has(video);
    if (!videoOk) return { action: 'unsupported', copyAudio: true, why: 'video', video };
    const audioOk = !audio || OK_AUDIO.has(audio);
    // ffprobe names Matroska "matroska,webm", which would otherwise pass for WebM.
    const containerOk = !/matroska/.test(container) && OK_CONTAINER.test(container);
    if (containerOk && audioOk) return { action: 'direct', copyAudio: true, why: '' };
    // The picture is fine: same tracks, new box; the audio is re-encoded only when it has to be.
    return { action: 'remux', copyAudio: audioOk, why: '' };
  }

  /** The header string ffmpeg wants for its own requests ("Name: value\r\n" each), or ''. */
  function headerArg(headers) {
    const lines = Object.entries(headers && typeof headers === 'object' ? headers : {})
      .filter(([k, v]) => k && typeof v === 'string' && v && !/[\r\n]/.test(k + v))
      .slice(0, 12)
      .map(([k, v]) => `${k}: ${v}`);
    return lines.length ? lines.join('\r\n') + '\r\n' : '';
  }

  /**
   * The ffmpeg arguments that produce a playable MP4 on stdout.
   * start: seconds to begin at (a seek in a stream that cannot be ranged), 0 for the beginning.
   */
  function ffmpegArgs({ input, action, copyAudio, start = 0, headers }) {
    const args = ['-hide_banner', '-loglevel', 'error', '-nostdin'];
    const h = headerArg(headers);
    if (h) args.push('-headers', h);
    if (Number(start) > 0) args.push('-ss', String(Math.round(Number(start) * 1000) / 1000));
    args.push('-i', String(input || ''));
    args.push('-map', '0:v:0', '-map', '0:a:0?', '-c:v', 'copy');
    if (action === 'remux' && !copyAudio) args.push('-c:a', 'aac', '-b:a', '192k', '-ac', '2');
    else args.push('-c:a', 'copy');
    // Fragmented, so the player can start on the first bytes instead of waiting for the whole film.
    args.push('-movflags', '+frag_keyframe+empty_moov+default_base_moof', '-f', 'mp4', 'pipe:1');
    return args;
  }

  /** ffprobe's JSON -> what plan() wants. */
  function readProbe(json) {
    const streams = Array.isArray(json && json.streams) ? json.streams : [];
    const v = streams.find((s) => s && s.codec_type === 'video' && !(s.disposition && s.disposition.attached_pic));
    const a = streams.find((s) => s && s.codec_type === 'audio');
    return {
      container: str(json && json.format && json.format.format_name, 120),
      video: v ? str(v.codec_name) : '',
      audio: a ? str(a.codec_name) : '',
    };
  }

  const api = { plan, ffmpegArgs, headerArg, readProbe, byName, OK_VIDEO, OK_AUDIO };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  return api;
})();
