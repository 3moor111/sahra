package app.sahra.watchtogether;

import android.content.Context;
import android.media.audiofx.Equalizer;
import android.media.audiofx.LoudnessEnhancer;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;

import androidx.annotation.NonNull;
import androidx.annotation.OptIn;
import androidx.media3.common.AudioAttributes;
import androidx.media3.common.C;
import androidx.media3.common.MediaItem;
import androidx.media3.common.MimeTypes;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.Player;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.datasource.DataSource;
import androidx.media3.datasource.DataSourceException;
import androidx.media3.datasource.DataSpec;
import androidx.media3.datasource.DefaultDataSource;
import androidx.media3.datasource.TransferListener;
import androidx.media3.datasource.DefaultHttpDataSource;
import androidx.media3.datasource.HttpDataSource;
import androidx.media3.exoplayer.DefaultLoadControl;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory;
import androidx.media3.exoplayer.upstream.DefaultLoadErrorHandlingPolicy;
import androidx.media3.exoplayer.upstream.LoadErrorHandlingPolicy;

import com.getcapacitor.JSObject;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.IOException;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Sahra's songs play here on Android: in Android's own music player (Media3 ExoPlayer), the player YouTube Music,
 * NewPipe and most music apps use, instead of an audio element inside the page's web view. The page still
 * owns the queue, the screen and the room; it tells this player what to play (and the song after it) and hears
 * back where the song is.
 *
 * What this fixes, compared with the web view's player:
 * - Audio focus is held by one player for the whole listening session, as Android expects: a call or a voice
 *   assistant pauses the song and it comes back by itself afterwards (the web view's sound never came back
 *   after a call: its audio output was cut off and only a new song made a new one).
 * - The next song is queued in the same player and starts gapless by itself, even with the phone locked in the
 *   car, without the page having to wake up, build a new player and press play between two songs.
 * - A skip far into a song is a new byte range asked from YouTube's server, as in any download, with retries
 *   when the connection drops; a refused address goes back to the page, which asks YouTube for a new one.
 * - No Web Audio graph between the song and the speakers: nothing can leave a song playing in silence.
 */
@OptIn(markerClass = UnstableApi.class)
final class SahraPlayer implements Player.Listener {
    /** Where the player's news goes (the page, through SahraNative). */
    interface Sink { void send(JSObject e); }
    static volatile Sink sink;

    private static SahraPlayer instance;
    private final Context app;
    private final Handler main = new Handler(Looper.getMainLooper());
    private ExoPlayer p;
    private String curId = "";
    /** The page's volume (its slider, voice ducking): 0..1. */
    private float vol = 1f;
    /** Loudness normalisation per song (YouTube's figure, as on the desktop): a factor around 1. */
    private final Map<String, Float> norm = new HashMap<>();
    private double[] eqDb;
    private Equalizer eq;
    private LoudnessEnhancer boost;
    private int fxSession = C.AUDIO_SESSION_ID_UNSET;

    private final Runnable stopper = this::stop;
    private final Runnable pauser = () -> { if (p != null) p.pause(); };
    private final Runnable ticker = new Runnable() {
        @Override public void run() {
            if (p == null) return;
            sendState();
            if (p.isPlaying() || p.getPlaybackState() == Player.STATE_BUFFERING) main.postDelayed(this, 1000);
        }
    };

    private SahraPlayer(Context c) { app = c.getApplicationContext(); }

    static synchronized SahraPlayer get(Context c) {
        if (instance == null) instance = new SahraPlayer(c);
        return instance;
    }

    /** A song is loaded in Android's player (the car, the lock screen and the notification show its real state). */
    static boolean active() {
        SahraPlayer s = instance;
        return s != null && s.p != null && s.p.getMediaItemCount() > 0;
    }

    /** The song should be playing now (or is about to: loading, or held for a moment by a call). */
    static boolean wants() { SahraPlayer s = instance; return s != null && s.p != null && s.p.getPlayWhenReady() && s.p.getPlaybackState() != Player.STATE_ENDED; }

    /** Sound is coming out right now. */
    static boolean playingNow() { SahraPlayer s = instance; return s != null && s.p != null && s.p.isPlaying(); }

    static boolean buffering() { SahraPlayer s = instance; return s != null && s.p != null && s.p.getPlayWhenReady() && s.p.getPlaybackState() == Player.STATE_BUFFERING; }

    static long positionMs() { SahraPlayer s = instance; return s != null && s.p != null ? Math.max(0, s.p.getCurrentPosition()) : 0; }

    /** Sahra was swiped away or the page is gone: nobody can control the music any more. */
    static void stopNow() { SahraPlayer s = instance; if (s != null) s.main.post(s::stop); }

    /** A command from the page; always run on the main thread, where the player lives. */
    void command(String op, JSONObject d) { main.post(() -> run(op, d)); }

    private void run(String op, JSONObject d) {
        try {
            switch (op) {
                case "load": load(d.optJSONObject("item"), d.optLong("at", 0), d.optBoolean("play", true)); break;
                case "next": setNext(d.optJSONObject("item")); break;
                case "play": if (p != null) { if (p.getPlaybackState() == Player.STATE_IDLE) p.prepare(); p.play(); } break;
                case "pause": if (p != null) p.pause(); break;
                case "seek": if (p != null) { if (p.getPlaybackState() == Player.STATE_IDLE) p.prepare(); p.seekTo(Math.max(0, d.optLong("ms", 0))); } break;
                case "volume": vol = (float) Math.max(0, Math.min(1, d.optDouble("v", 1))); applyVolume(); break;
                case "rate": if (p != null) p.setPlaybackSpeed((float) Math.max(0.5, Math.min(2, d.optDouble("v", 1)))); break;
                case "eq": setEq(d.optJSONArray("db")); break;
                case "detach":
                    // The song's screen closed (Next, another song, or the music stopped). The next song's screen
                    // usually loads its song within a moment: until then this one plays on (no paused flash in the car)
                    // and the player, with Android's audio focus, is kept; only with no new song does it pause, then stop.
                    setNext(null);
                    main.removeCallbacks(pauser);
                    main.removeCallbacks(stopper);
                    main.postDelayed(pauser, 700);
                    main.postDelayed(stopper, Math.max(1000, d.optLong("ms", 4000)));
                    break;
                case "stop": stop(); break;
                default: break;
            }
        } catch (RuntimeException e) {
            Diag.log("player " + op + " failed: " + e);
        }
    }

    private ExoPlayer player() {
        if (p != null) return p;
        // The same request YouTube's song servers already answer for Sahra (MediaProxy's), here straight from the player.
        DefaultHttpDataSource.Factory http = new DefaultHttpDataSource.Factory()
            .setUserAgent("IPTVSmartersPlayer")
            .setConnectTimeoutMs(15000)
            .setReadTimeoutMs(20000)
            .setAllowCrossProtocolRedirects(true);
        DefaultDataSource.Factory files = new DefaultDataSource.Factory(app, http);
        DefaultMediaSourceFactory sources = new DefaultMediaSourceFactory(() -> new Chunked(files.createDataSource()))
            .setLoadErrorHandlingPolicy(new Retries());
        // Music is small: keep up to 10 minutes ahead, so a signal drop in the car is ridden out from memory.
        DefaultLoadControl load = new DefaultLoadControl.Builder()
            .setBufferDurationsMs(30_000, 600_000, 1_000, 2_500)
            .build();
        p = new ExoPlayer.Builder(app)
            .setMediaSourceFactory(sources)
            .setLoadControl(load)
            // Music: Android's audio focus is taken and given back by the player itself (a call pauses it, and it
            // plays again after the call; a navigation voice lowers it for a moment).
            .setAudioAttributes(new AudioAttributes.Builder().setUsage(C.USAGE_MEDIA).setContentType(C.AUDIO_CONTENT_TYPE_MUSIC).build(), true)
            // Headphones pulled out or a Bluetooth speaker gone: pause, as every music app does.
            .setHandleAudioBecomingNoisy(true)
            .setWakeMode(C.WAKE_MODE_NETWORK)
            .build();
        p.addListener(this);
        Diag.log("player ready (Media3)");
        return p;
    }

    /** Takes a song to play from `at` ms. Keeps the player (and the audio focus) when one is already there. */
    private void load(JSONObject it, long at, boolean play) {
        main.removeCallbacks(stopper);
        main.removeCallbacks(pauser);
        MediaItem m = item(it);
        if (m == null) return;
        ExoPlayer x = player();
        curId = m.mediaId;
        x.setMediaItem(m, Math.max(0, at));
        x.prepare();
        x.setPlayWhenReady(play);
        applyVolume();
        applyEq();
        main.removeCallbacks(ticker);
        main.post(ticker);
    }

    /** The song after this one, queued for a gapless start; null takes it away (repeat one, the end of the list). */
    private void setNext(JSONObject it) {
        if (p == null) return;
        int cur = p.getCurrentMediaItemIndex(), n = p.getMediaItemCount();
        if (n > cur + 1) p.removeMediaItems(cur + 1, n);
        MediaItem m = it != null ? item(it) : null;
        if (m != null) p.addMediaItem(m);
    }

    private MediaItem item(JSONObject it) {
        if (it == null) return null;
        String id = it.optString("id", ""), url = it.optString("url", "");
        Uri u = resolve(url);
        if (u == null) { send("error", new JSObject().put("id", id).put("code", "BAD_ADDRESS")); return null; }
        double ldb = it.optDouble("ldb", Double.NaN);
        float g = 1f;
        if (!Double.isNaN(ldb)) g = (float) Math.pow(10, Math.max(-10, Math.min(6, -ldb)) / 20.0);
        norm.put(id, g);
        MediaItem.Builder b = new MediaItem.Builder().setUri(u).setMediaId(id);
        if (it.optBoolean("hls", false)) b.setMimeType(MimeTypes.APPLICATION_M3U8);
        return b.build();
    }

    /** A song saved for offline play is its file; anything else is a web address. */
    private Uri resolve(String url) {
        if (url == null || url.isEmpty()) return null;
        String path = url.startsWith("http://localhost/") ? url.substring("http://localhost".length()) : url;
        if (path.startsWith(OfflineStore.PREFIX)) {
            try {
                String name = java.net.URLDecoder.decode(path.substring(OfflineStore.PREFIX.length()), "UTF-8");
                File f = OfflineStore.file(app, name);
                return f.exists() ? Uri.fromFile(f) : null;
            } catch (Exception e) { return null; }
        }
        return url.startsWith("https://") || url.startsWith("http://") ? Uri.parse(url) : null;
    }

    /** The page's volume times the song's loudness correction; a quiet song is raised past full volume gently. */
    private void applyVolume() {
        if (p == null) return;
        Float g = norm.get(curId);
        float want = vol * (g == null ? 1f : g);
        p.setVolume(Math.min(1f, want));
        int mB = want > 1.01f ? (int) Math.round(2000 * Math.log10(Math.min(2f, want))) : 0;
        try {
            if (mB > 0) {
                if (boost == null || fxSession != p.getAudioSessionId()) fx();
                if (boost != null) { boost.setTargetGain(mB); boost.setEnabled(true); }
            } else if (boost != null) boost.setEnabled(false);
        } catch (RuntimeException e) { boost = null; }
    }

    private void setEq(JSONArray db) {
        if (db == null || db.length() == 0) { eqDb = null; } else {
            eqDb = new double[db.length()];
            for (int i = 0; i < db.length(); i++) eqDb[i] = db.optDouble(i, 0);
        }
        applyEq();
    }

    /** Sahra's ten-band presets on the phone's equaliser (usually five bands): each band takes the preset's gain at its own frequency. */
    private void applyEq() {
        if (p == null) return;
        boolean on = false;
        if (eqDb != null) for (double v : eqDb) if (Math.abs(v) > 0.01) on = true;
        try {
            if (!on) { if (eq != null) eq.setEnabled(false); return; }
            if (eq == null || fxSession != p.getAudioSessionId()) fx();
            if (eq == null) return;
            short[] range = eq.getBandLevelRange();
            final double[] F = { 31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000 };
            for (short b = 0; b < eq.getNumberOfBands(); b++) {
                double f = eq.getCenterFreq(b) / 1000.0, g;
                if (f <= F[0]) g = eqDb[0];
                else if (f >= F[F.length - 1]) g = eqDb[Math.min(eqDb.length, F.length) - 1];
                else {
                    int k = 0;
                    while (k < F.length - 2 && f > F[k + 1]) k++;
                    double t = (Math.log(f) - Math.log(F[k])) / (Math.log(F[k + 1]) - Math.log(F[k]));
                    g = eqDb[Math.min(k, eqDb.length - 1)] * (1 - t) + eqDb[Math.min(k + 1, eqDb.length - 1)] * t;
                }
                eq.setBandLevel(b, (short) Math.max(range[0], Math.min(range[1], Math.round(g * 100))));
            }
            eq.setEnabled(true);
        } catch (RuntimeException e) { Diag.log("player eq " + e); eq = null; }
    }

    /** The sound effects on this player's audio session (made again if the session changed). */
    private void fx() {
        releaseFx();
        int s = p.getAudioSessionId();
        if (s == C.AUDIO_SESSION_ID_UNSET) return;
        fxSession = s;
        try { eq = new Equalizer(0, s); } catch (RuntimeException e) { eq = null; }
        try { boost = new LoudnessEnhancer(s); } catch (RuntimeException e) { boost = null; }
    }

    private void releaseFx() {
        try { if (eq != null) eq.release(); } catch (RuntimeException ignored) {}
        try { if (boost != null) boost.release(); } catch (RuntimeException ignored) {}
        eq = null; boost = null; fxSession = C.AUDIO_SESSION_ID_UNSET;
    }

    private void stop() {
        main.removeCallbacks(stopper);
        main.removeCallbacks(pauser);
        main.removeCallbacks(ticker);
        if (p == null) return;
        Diag.log("player stopped");
        releaseFx();
        p.removeListener(this);
        p.release(); // gives the audio focus back
        p = null;
        curId = "";
        refreshCard();
    }

    // ---------- What the player says ----------

    private void sendState() {
        if (p == null) return;
        long dur = p.getDuration();
        JSObject e = new JSObject()
            .put("id", curId)
            .put("pos", Math.max(0, p.getCurrentPosition()))
            .put("dur", dur == C.TIME_UNSET ? -1 : dur)
            .put("playing", p.isPlaying())
            .put("want", p.getPlayWhenReady())
            .put("buffering", p.getPlaybackState() == Player.STATE_BUFFERING)
            .put("ended", p.getPlaybackState() == Player.STATE_ENDED)
            .put("suppressed", p.getPlaybackSuppressionReason() != Player.PLAYBACK_SUPPRESSION_REASON_NONE);
        send("state", e);
    }

    private void send(String type, JSObject e) {
        e.put("type", type);
        Sink s = sink;
        if (s != null) s.send(e);
    }

    /** The car, the lock screen and the notification show what the player really does, at once. */
    private void refreshCard() {
        MusicService m = MusicService.instance;
        if (m != null) m.refresh();
    }

    @Override public void onIsPlayingChanged(boolean isPlaying) {
        sendState();
        refreshCard();
        if (isPlaying) { main.removeCallbacks(ticker); main.postDelayed(ticker, 1000); }
    }

    @Override public void onPlaybackStateChanged(int state) {
        sendState();
        if (state == Player.STATE_BUFFERING) { main.removeCallbacks(ticker); main.postDelayed(ticker, 1000); }
        if (state == Player.STATE_ENDED) send("ended", new JSObject().put("id", curId));
        refreshCard();
    }

    @Override public void onPlayWhenReadyChanged(boolean playWhenReady, int reason) {
        String why;
        switch (reason) {
            case Player.PLAY_WHEN_READY_CHANGE_REASON_AUDIO_FOCUS_LOSS: why = "focus"; break;
            case Player.PLAY_WHEN_READY_CHANGE_REASON_AUDIO_BECOMING_NOISY: why = "noisy"; break;
            case Player.PLAY_WHEN_READY_CHANGE_REASON_REMOTE: why = "remote"; break;
            case Player.PLAY_WHEN_READY_CHANGE_REASON_END_OF_MEDIA_ITEM: why = "end"; break;
            case Player.PLAY_WHEN_READY_CHANGE_REASON_SUPPRESSED_TOO_LONG: why = "suppressed"; break;
            default: why = "user"; break;
        }
        if (!"user".equals(why)) Diag.log("player " + (playWhenReady ? "play" : "pause") + " by " + why);
        send("pwr", new JSObject().put("id", curId).put("want", playWhenReady).put("reason", why).put("pos", Math.max(0, p.getCurrentPosition())));
        refreshCard();
    }

    @Override public void onPlaybackSuppressionReasonChanged(int reason) {
        Diag.log("player " + (reason == Player.PLAYBACK_SUPPRESSION_REASON_NONE ? "sound back" : "held, reason " + reason + " (a call or another app)"));
        sendState();
        refreshCard();
    }

    @Override public void onMediaItemTransition(MediaItem item, int reason) {
        if (item == null || p == null) return;
        if (reason == Player.MEDIA_ITEM_TRANSITION_REASON_AUTO || reason == Player.MEDIA_ITEM_TRANSITION_REASON_REPEAT) {
            String was = curId;
            curId = item.mediaId;
            applyVolume();
            Diag.log("player next song by itself " + was + " -> " + curId);
            send("advanced", new JSObject().put("id", curId).put("from", was));
            // The song that ended leaves the player's list (only this song and the next stay in it).
            main.post(() -> { if (p != null && p.getCurrentMediaItemIndex() > 0) p.removeMediaItems(0, p.getCurrentMediaItemIndex()); });
        }
        sendState();
        refreshCard();
    }

    @Override public void onPositionDiscontinuity(@NonNull Player.PositionInfo oldPosition, @NonNull Player.PositionInfo newPosition, int reason) {
        sendState();
        if (reason == Player.DISCONTINUITY_REASON_SEEK) refreshCard();
    }

    @Override public void onPlayerError(@NonNull PlaybackException error) {
        int http = 0;
        for (Throwable t = error.getCause(); t != null; t = t.getCause()) {
            if (t instanceof HttpDataSource.InvalidResponseCodeException) { http = ((HttpDataSource.InvalidResponseCodeException) t).responseCode; break; }
        }
        long pos = p != null ? Math.max(0, p.getCurrentPosition()) : 0;
        String id = curId;
        if (p != null && p.getCurrentMediaItem() != null) id = p.getCurrentMediaItem().mediaId;
        Diag.log("player error " + error.getErrorCodeName() + (http > 0 ? " http " + http : "") + " " + id + " at " + pos / 1000);
        send("error", new JSObject().put("id", id).put("code", error.getErrorCodeName()).put("http", http).put("pos", pos));
    }

    /**
     * YouTube's song files are read in pieces of under 1 MB, each its own request with YouTube's own `range`
     * parameter, as YouTube's web player, NewPipe and yt-dlp read them. Some networks cut one long download of
     * these files off after about 1 MB, and YouTube slows long ones down; short pieces avoid both, and a far skip
     * is simply a piece from further on. Anything else (a saved file, another server) is read as it is.
     */
    static final class Chunked implements DataSource {
        static final long PIECE = 1_000_000;
        private final DataSource up;
        private DataSpec spec;
        private boolean chunked, open;
        private long pos, last, pieceEnd;

        Chunked(DataSource up) { this.up = up; }

        @Override public void addTransferListener(@NonNull TransferListener t) { up.addTransferListener(t); }

        @Override public long open(@NonNull DataSpec d) throws IOException {
            Uri u = d.uri;
            String host = u.getHost(), scheme = u.getScheme();
            chunked = ("https".equals(scheme) || "http".equals(scheme)) && u.getQueryParameter("range") == null
                && ((host != null && host.endsWith(".googlevideo.com") && u.getQueryParameter("itag") != null) || "1".equals(u.getQueryParameter("chunked")));
            if (!chunked) return up.open(d);
            spec = d;
            pos = d.position;
            long clen = -1;
            try { clen = Long.parseLong(String.valueOf(u.getQueryParameter("clen"))); } catch (NumberFormatException ignored) {}
            if (d.length != C.LENGTH_UNSET) last = pos + d.length - 1;
            else last = clen > 0 ? clen - 1 : Long.MAX_VALUE;
            if (clen > 0 && pos >= clen) throw new DataSourceException(PlaybackException.ERROR_CODE_IO_READ_POSITION_OUT_OF_RANGE);
            piece();
            return last == Long.MAX_VALUE ? C.LENGTH_UNSET : last - d.position + 1;
        }

        private void piece() throws IOException {
            long end = Math.min(last, pos + PIECE - 1);
            Uri cu = spec.uri.buildUpon().appendQueryParameter("range", pos + "-" + end).build();
            up.open(spec.buildUpon().setUri(cu).setPosition(0).setLength(C.LENGTH_UNSET).build());
            pieceEnd = end;
            open = true;
        }

        @Override public int read(@NonNull byte[] b, int off, int len) throws IOException {
            if (!chunked) return up.read(b, off, len);
            if (len == 0) return 0;
            while (true) {
                if (pos > last) return C.RESULT_END_OF_INPUT;
                if (!open) piece();
                int r = up.read(b, off, (int) Math.min(len, pieceEnd - pos + 1));
                if (r == C.RESULT_END_OF_INPUT) {
                    up.close();
                    open = false;
                    if (pos <= pieceEnd) {
                        // Less than asked for: the file ends here (or the server stopped; the player asks again from here).
                        if (last == Long.MAX_VALUE) return C.RESULT_END_OF_INPUT;
                        throw new IOException("piece ended early at byte " + pos);
                    }
                    continue;
                }
                pos += r;
                if (pos > pieceEnd) { up.close(); open = false; }
                return r;
            }
        }

        @Override public Uri getUri() { return chunked ? (spec != null ? spec.uri : null) : up.getUri(); }

        @NonNull @Override public Map<String, List<String>> getResponseHeaders() { return up.getResponseHeaders(); }

        @Override public void close() throws IOException {
            if (!chunked || open) up.close();
            open = false;
        }
    }

    /**
     * Retries when the connection drops (in the car the signal comes and goes): many tries, waiting longer each
     * time. A refused address (403, 404, 410) is not tried again here: YouTube's addresses run out, so the page
     * asks YouTube for a new one at once and plays on from the same second.
     */
    private static final class Retries extends DefaultLoadErrorHandlingPolicy {
        Retries() { super(12); }
        @Override public long getRetryDelayMsFor(@NonNull LoadErrorHandlingPolicy.LoadErrorInfo info) {
            Throwable e = info.exception;
            if (e instanceof HttpDataSource.InvalidResponseCodeException) {
                int code = ((HttpDataSource.InvalidResponseCodeException) e).responseCode;
                if (code == 403 || code == 404 || code == 410 || code == 416) return C.TIME_UNSET;
            }
            long d = super.getRetryDelayMsFor(info);
            return d == C.TIME_UNSET ? d : Math.min(6000, 700L * info.errorCount);
        }
    }
}
