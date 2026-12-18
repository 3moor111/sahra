package app.sahra.watchtogether;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.BitmapShader;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.RectF;
import android.graphics.Shader;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.view.View;
import android.widget.RemoteViews;

import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;

/**
 * Sahra's two home screen widgets, "Continue watching" and "Now playing" (ContinueWidget, MusicWidget).
 *
 * What they show is kept in Sahra's private storage, so they still show it after the phone restarts or
 * Android closes Sahra: the page sends the last thing watched (SahraNative.widgetContinue), and the song
 * comes from what the page already tells the music notification (SahraNative.musicShow). Pictures are
 * fetched once and kept as small files next to that.
 *
 * A tap that needs the page (carry on watching, or play a song while Sahra is closed) opens Sahra with
 * ACTION_OPEN; the page then asks for it (SahraNative.widgetTake), so a tap that started Sahra is not lost
 * while the page is still loading. While a song is loaded, the music buttons go straight to the music
 * service, exactly like the notification's buttons, so Sahra stays in the background.
 */
final class SahraWidgets {
    private SahraWidgets() {}

    static final String ACTION_OPEN = "app.sahra.watchtogether.WIDGET_OPEN";
    static final String ACTION_MUSIC = "app.sahra.watchtogether.WIDGET_MUSIC";
    static final String EXTRA_WHAT = "widget";
    static final String EXTRA_KEY = "key";
    private static final String PREFS = "sahra_widgets";

    /** A tap that opened Sahra, waiting for the page: {"what":"continue","key":"…"}, or null. */
    static volatile String pendingOpen;

    private static final Handler main = new Handler(Looper.getMainLooper());

    private static SharedPreferences prefs(Context c) { return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE); }

    // ---------- Opening Sahra from a widget ----------

    /** Keeps the widget tap from Sahra's launch (or a new intent while it runs). True if it was one. */
    static boolean takeIntent(Intent i) {
        if (i == null || !ACTION_OPEN.equals(i.getAction())) return false;
        String what = i.getStringExtra(EXTRA_WHAT);
        if (!"continue".equals(what) && !"music".equals(what) && !"music-play".equals(what) && !"music-open".equals(what)) return false;
        String key = i.getStringExtra(EXTRA_KEY);
        try {
            JSONObject o = new JSONObject().put("what", what);
            if (key != null && key.length() < 1000) o.put("key", key);
            pendingOpen = o.toString();
        } catch (Exception ignored) {}
        return true;
    }

    private static PendingIntent open(Context c, String what, String key, int code) {
        Intent i = new Intent(c, MainActivity.class).setAction(ACTION_OPEN)
            .putExtra(EXTRA_WHAT, what)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        if (key != null) i.putExtra(EXTRA_KEY, key);
        return PendingIntent.getActivity(c, code, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    private static PendingIntent musicButton(Context c, String action, int code) {
        Intent i = new Intent(c, MusicWidget.class).setAction(ACTION_MUSIC).putExtra(MusicService.EXTRA_ACTION, action);
        return PendingIntent.getBroadcast(c, code, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    // ---------- Continue watching ----------

    /** From the page: { key, title, sub, left, pct (0-1), image, label, empty }. An empty key: nothing to continue. */
    static void saveContinue(Context c, JSONObject d) {
        Context app = c.getApplicationContext();
        SharedPreferences p = prefs(app);
        String img = d.optString("image", "");
        if (!img.startsWith("https://") && !img.startsWith("http://")) img = "";
        String before = p.getString("cwImage", "");
        p.edit().putString("cw", d.toString()).putString("cwImage", img).apply();
        if (img.equals(before) && (img.isEmpty() || picture(app, "cw").exists())) { drawContinue(app); return; }
        picture(app, "cw").delete();
        drawContinue(app);
        if (img.isEmpty()) return;
        String url = img;
        new Thread(() -> {
            Bitmap b = load(MusicService.artCandidates(url), false);
            if (b == null) return;
            if (!url.equals(prefs(app).getString("cwImage", ""))) return; // a newer title came meanwhile
            save(app, "cw", round(posterCut(b), 0.06f));
            main.post(() -> drawContinue(app));
        }).start();
    }

    static void drawContinue(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        int[] ids = m.getAppWidgetIds(new ComponentName(c, ContinueWidget.class));
        if (ids.length == 0) return;
        for (int id : ids) {
            try { m.updateAppWidget(id, continueViews(c, m.getAppWidgetOptions(id))); } catch (Exception ignored) {}
        }
    }

    private static RemoteViews continueViews(Context c, Bundle opts) {
        int size = size(opts), w = width(opts);
        RemoteViews v = new RemoteViews(c.getPackageName(),
            size == ROW ? R.layout.widget_continue_row : size == SQUARE ? R.layout.widget_continue_square : R.layout.widget_continue);
        JSONObject d;
        try { d = new JSONObject(prefs(c).getString("cw", "{}")); } catch (Exception e) { d = new JSONObject(); }
        String key = d.optString("key", "");
        boolean has = !key.isEmpty();
        v.setViewVisibility(R.id.cw_full, has ? View.VISIBLE : View.GONE);
        v.setViewVisibility(R.id.cw_empty, has ? View.GONE : View.VISIBLE);
        if (!d.optString("empty", "").isEmpty()) v.setTextViewText(R.id.cw_empty_text, d.optString("empty"));
        if (!has) { v.setOnClickPendingIntent(R.id.w_root, open(c, "continue", null, 10)); return v; }
        boolean small = height(opts) < 190;
        String label = d.optString("label", "");
        if (!label.isEmpty()) v.setTextViewText(R.id.cw_label, label.toUpperCase(java.util.Locale.ROOT));
        v.setViewVisibility(R.id.cw_label, small ? View.GONE : View.VISIBLE);
        v.setTextViewText(R.id.cw_title, d.optString("title", ""));
        String sub = d.optString("sub", ""), left = d.optString("left", "");
        v.setTextViewText(R.id.cw_sub, sub);
        v.setViewVisibility(R.id.cw_sub, sub.isEmpty() ? View.GONE : View.VISIBLE);
        v.setTextViewText(R.id.cw_left, left);
        v.setViewVisibility(R.id.cw_left, left.isEmpty() || small ? View.GONE : View.VISIBLE);
        if (size == ROW) {
            v.setViewVisibility(R.id.cw_poster, w >= WIDE_ROW ? View.VISIBLE : View.GONE);
            v.setViewVisibility(R.id.cw_sub, sub.isEmpty() || height(opts) < 64 ? View.GONE : View.VISIBLE);
        }
        double pct = d.optDouble("pct", 0);
        v.setProgressBar(R.id.cw_bar, 1000, (int) Math.round(Math.max(0, Math.min(1, pct)) * 1000), false);
        v.setViewVisibility(R.id.cw_bar, pct > 0 ? View.VISIBLE : View.GONE);
        Bitmap b = picture(c, "cw").exists() ? BitmapFactory.decodeFile(picture(c, "cw").getPath()) : null;
        if (b != null) v.setImageViewBitmap(R.id.cw_poster, b); else v.setImageViewResource(R.id.cw_poster, R.drawable.widget_poster_bg);
        v.setContentDescription(R.id.cw_play, d.optString("play", "Continue") + ": " + d.optString("title", ""));
        PendingIntent go = open(c, "continue", key, 11);
        v.setOnClickPendingIntent(R.id.w_root, go);
        v.setOnClickPendingIntent(R.id.cw_play, go);
        return v;
    }

    // ---------- Now playing ----------

    private static long stateAt; // SystemClock.elapsedRealtime() when the page last told the position
    private static boolean ticking;

    /** The page told the music service about the song (SahraNative.musicShow): redraw, and keep the last song. */
    static void musicChanged(Context c) {
        Context app = c.getApplicationContext();
        stateAt = SystemClock.elapsedRealtime();
        SharedPreferences p = prefs(app);
        String art = MusicService.art;
        String before = p.getString("npArt", "");
        p.edit().putString("npTitle", MusicService.title).putString("npArtist", MusicService.artist)
            .putString("npArt", art).putBoolean("npLiked", MusicService.liked).putLong("npDur", MusicService.durationMs).apply();
        if (!art.equals(before) || (!art.isEmpty() && !picture(app, "np").exists())) {
            picture(app, "np").delete();
            if (!art.isEmpty()) new Thread(() -> {
                Bitmap b = load(MusicService.artCandidates(art), true);
                if (b == null || !art.equals(prefs(app).getString("npArt", ""))) return;
                save(app, "np", round(b, 0.06f));
                main.post(() -> drawMusic(app));
            }).start();
        }
        drawMusic(app);
    }

    /** While a song plays, the bar moves along every few seconds (the time beside it counts by itself). */
    private static void tick(Context app) {
        boolean want = MusicService.instance != null && MusicService.playing
            && AppWidgetManager.getInstance(app).getAppWidgetIds(new ComponentName(app, MusicWidget.class)).length > 0;
        if (!want || ticking) return;
        ticking = true;
        main.postDelayed(() -> { ticking = false; drawMusic(app); }, 5000);
    }

    static void drawMusic(Context c) {
        Context app = c.getApplicationContext();
        AppWidgetManager m = AppWidgetManager.getInstance(app);
        int[] ids = m.getAppWidgetIds(new ComponentName(app, MusicWidget.class));
        if (ids.length == 0) return;
        for (int id : ids) {
            try { m.updateAppWidget(id, musicViews(app, m.getAppWidgetOptions(id))); } catch (Exception ignored) {}
        }
        tick(app);
    }

    private static RemoteViews musicViews(Context c, Bundle opts) {
        int size = size(opts), w = width(opts);
        RemoteViews v = new RemoteViews(c.getPackageName(),
            size == ROW ? R.layout.widget_music_row : size == SQUARE ? R.layout.widget_music_square : R.layout.widget_music);
        SharedPreferences p = prefs(c);
        boolean live = MusicService.instance != null; // a song is loaded in Sahra right now
        String title = live ? MusicService.title : p.getString("npTitle", "");
        String artist = live ? MusicService.artist : p.getString("npArtist", "");
        boolean liked = live ? MusicService.liked : p.getBoolean("npLiked", false);
        boolean playing = live && MusicService.playing;
        boolean small = height(opts) < 190;
        String label = p.getString("npLabel", "");
        if (!label.isEmpty()) v.setTextViewText(R.id.np_label, label.toUpperCase(java.util.Locale.ROOT));
        v.setViewVisibility(R.id.np_label, small ? View.GONE : View.VISIBLE);
        v.setTextViewText(R.id.np_title, title.isEmpty() ? p.getString("npEmpty", "Play something in Sahra's music") : title);
        v.setTextViewText(R.id.np_artist, artist);
        v.setViewVisibility(R.id.np_artist, artist.isEmpty() ? View.GONE : View.VISIBLE);

        Bitmap b = picture(c, "np").exists() && !title.isEmpty() ? BitmapFactory.decodeFile(picture(c, "np").getPath()) : null;
        if (b != null) v.setImageViewBitmap(R.id.np_cover, b); else v.setImageViewResource(R.id.np_cover, R.drawable.widget_poster_bg);
        v.setViewVisibility(R.id.np_note, b != null ? View.GONE : View.VISIBLE);

        long dur = live ? MusicService.durationMs : 0;
        if (live && dur > 0) {
            long pos = MusicService.positionMs + (playing ? SystemClock.elapsedRealtime() - stateAt : 0);
            pos = Math.max(0, Math.min(dur, pos));
            v.setProgressBar(R.id.np_bar, 1000, (int) (pos * 1000 / dur), false);
            v.setChronometer(R.id.np_pos, SystemClock.elapsedRealtime() - pos, null, playing);
            v.setTextViewText(R.id.np_dur, clock(dur));
            v.setViewVisibility(R.id.np_bar, View.VISIBLE);
            v.setViewVisibility(R.id.np_times, small ? View.GONE : View.VISIBLE);
        } else {
            v.setViewVisibility(R.id.np_bar, View.GONE);
            v.setViewVisibility(R.id.np_times, View.GONE);
        }

        if (size == ROW) {
            // One row: the narrower it is, the fewer things it shows (play and next always stay).
            v.setViewVisibility(R.id.np_art, w >= WIDE_ROW ? View.VISIBLE : View.GONE);
            v.setViewVisibility(R.id.np_prev, w >= 300 ? View.VISIBLE : View.GONE);
            v.setViewVisibility(R.id.np_like, w >= 340 ? View.VISIBLE : View.GONE);
            v.setViewVisibility(R.id.np_artist, artist.isEmpty() || height(opts) < 64 ? View.GONE : View.VISIBLE);
        }
        v.setImageViewResource(R.id.np_like, liked ? R.drawable.ic_w_heart_on : R.drawable.ic_w_heart);
        v.setImageViewResource(R.id.np_play, playing ? R.drawable.ic_w_pause : R.drawable.ic_w_play);
        v.setContentDescription(R.id.np_play, playing ? "Pause" : "Play");
        v.setContentDescription(R.id.np_like, liked ? "Unlike" : "Like");
        // A tap on the widget opens the song screen: the song playing now, or the last one, started again.
        v.setOnClickPendingIntent(R.id.w_root, open(c, live ? "music-open" : title.isEmpty() ? "music" : "music-play", null, 20));
        if (live) {
            v.setOnClickPendingIntent(R.id.np_play, musicButton(c, playing ? "pause" : "play", 21));
            v.setOnClickPendingIntent(R.id.np_prev, musicButton(c, "prev", 22));
            v.setOnClickPendingIntent(R.id.np_next, musicButton(c, "next", 23));
            v.setOnClickPendingIntent(R.id.np_like, musicButton(c, "like", 24));
        } else {
            // Nothing loaded: Sahra opens and plays the last song again (or opens its music with none yet).
            PendingIntent play = open(c, title.isEmpty() ? "music" : "music-play", null, 25);
            v.setOnClickPendingIntent(R.id.np_play, play);
            v.setOnClickPendingIntent(R.id.np_prev, play);
            v.setOnClickPendingIntent(R.id.np_next, play);
            v.setOnClickPendingIntent(R.id.np_like, open(c, "music", null, 26));
        }
        return v;
    }

    /** A music button on the widget (only set while a song is loaded): the same as the notification's. */
    static void musicPress(Context c, String action) {
        MusicService s = MusicService.instance;
        if (s != null && MusicService.listener != null) { s.press(action); return; }
        // Sahra was closed meanwhile (the widget still showed the song's buttons): open it and play the
        // last song, rather than a press that does nothing. Then show the play button that opens it.
        if ("play".equals(action) || "next".equals(action) || "prev".equals(action)) {
            try {
                c.startActivity(new Intent(c, MainActivity.class).setAction(ACTION_OPEN).putExtra(EXTRA_WHAT, "music-play")
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP));
            } catch (Exception e) { Diag.log("widget open failed " + e); }
        }
        drawMusic(c);
    }

    /** Labels in the app's own language (the page sends them; the phone's language may differ). */
    static void saveLabels(Context c, String nowPlaying, String empty) {
        SharedPreferences.Editor e = prefs(c).edit();
        if (nowPlaying != null && !nowPlaying.isEmpty()) e.putString("npLabel", nowPlaying);
        if (empty != null && !empty.isEmpty()) e.putString("npEmpty", empty);
        e.apply();
    }

    // ---------- Pictures ----------

    private static File picture(Context c, String name) { return new File(new File(c.getFilesDir(), "widgets"), name + ".png"); }

    private static void save(Context c, String name, Bitmap b) {
        File f = picture(c, name);
        f.getParentFile().mkdirs();
        try (FileOutputStream out = new FileOutputStream(f)) { b.compress(Bitmap.CompressFormat.PNG, 100, out); } catch (Exception ignored) {}
    }

    private static Bitmap load(java.util.List<String> urls, boolean square) {
        for (String u : urls) {
            Bitmap b = MusicService.fetch(u);
            if (b == null) continue;
            if (u.contains("i.ytimg.com") && b.getWidth() < 300 && urls.indexOf(u) < urls.size() - 1) continue; // YouTube's grey stand-in
            if (square) return MusicService.square(b, u.contains("i.ytimg.com"));
            return b;
        }
        return null;
    }

    /** A poster keeps its shape (at most 2:3 tall); a wide picture (a YouTube video's) is cut to a square. */
    static Bitmap posterCut(Bitmap b) {
        int w = b.getWidth(), h = b.getHeight();
        Bitmap out = b;
        if (w > h) { int s = h; out = Bitmap.createBitmap(b, (w - s) / 2, 0, s, s); }
        else if (h > w * 1.5f) { int nh = Math.round(w * 1.5f); out = Bitmap.createBitmap(b, 0, (h - nh) / 2, w, nh); }
        int max = 480;
        if (out.getHeight() > max) out = Bitmap.createScaledBitmap(out, Math.round(out.getWidth() * (max / (float) out.getHeight())), max, true);
        return out;
    }

    /** Round corners drawn into the picture, so they show on every Android version. */
    static Bitmap round(Bitmap b, float radius) {
        if (b.getWidth() > 480) b = Bitmap.createScaledBitmap(b, 480, Math.round(b.getHeight() * 480f / b.getWidth()), true);
        Bitmap out = Bitmap.createBitmap(b.getWidth(), b.getHeight(), Bitmap.Config.ARGB_8888);
        Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
        paint.setShader(new BitmapShader(b, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP));
        float r = Math.min(b.getWidth(), b.getHeight()) * radius * 2;
        new Canvas(out).drawRoundRect(new RectF(0, 0, b.getWidth(), b.getHeight()), r, r, paint);
        return out;
    }

    // ---------- Helpers ----------

    // The look each widget takes for the size it was given on the home screen.
    private static final int FULL = 0, ROW = 1, SQUARE = 2;
    /** Below this width (dp) a one-row widget leaves out the picture so the name still fits. */
    private static final int WIDE_ROW = 230;

    /** One row tall: a line; two cells wide and taller: picture on top; anything bigger: the full card. */
    private static int size(Bundle opts) {
        if (height(opts) < 150) return ROW;
        if (width(opts) < 250) return SQUARE;
        return FULL;
    }

    /** The widget's width in dp as placed (portrait phones use the smaller of the two Android reports). */
    private static int width(Bundle opts) {
        if (opts == null) return 320;
        int w = opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 0);
        if (w <= 0) w = opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH, 0);
        return w > 0 ? w : 320;
    }

    /** The widget's height in dp as placed (portrait phones use the larger of the two Android reports). */
    private static int height(Bundle opts) {
        if (opts == null) return 200;
        int h = Math.max(opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 0), opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 0));
        return h > 0 ? h : 200;
    }

    private static String clock(long ms) {
        long s = ms / 1000;
        return s >= 3600 ? String.format(java.util.Locale.ROOT, "%d:%02d:%02d", s / 3600, (s / 60) % 60, s % 60)
            : String.format(java.util.Locale.ROOT, "%d:%02d", s / 60, s % 60);
    }
}
