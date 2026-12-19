package app.sahra.watchtogether;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.media.session.MediaSession;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;

import java.io.File;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * Music in the background on phones, as in the desktop app: while a song is loaded, Sahra keeps running
 * with the screen off or another app in front. Android shows the song with its controls in the
 * notification shade and on the lock screen; headphone and Bluetooth buttons work too. Every button
 * is handed back to the page (see SahraNative "musicAction"), which plays, pauses or skips as if its
 * own button had been pressed, so a room hears the same.
 */
public class MusicService extends Service {
    private static final String CHANNEL = "music";
    private static final int NOTE_ID = 3;
    static final String EXTRA_ACTION = "musicAction";

    /**
     * Receives the buttons: "play", "pause", "next", "prev", "close", "like", "seek" with a position in ms, and from
     * the car "shuffle", "repeat", "jump" (a queue index in ms), "carPlay" (a song from the car's library in arg),
     * "carSearchPlay" (a spoken search in arg), "carSearch" (the car's search box in arg) and "carResume".
     */
    interface Listener { void onAction(String action, long ms, String arg); }

    static volatile Listener listener;
    static MusicService instance;

    /** What the page last said: kept so the service can draw itself as soon as it starts. */
    static String title = "", artist = "", art = "";
    static boolean playing;
    /** The song is in the person's liked songs: the heart in the notification is filled. */
    static boolean liked;
    static long positionMs, durationMs;
    /** For the car (player B): shuffle and repeat ("off", "all", "one"), where the song plays from, and "Up next". */
    static boolean shuffle;
    static String repeat = "off", from = "", queue = "";
    static long queueNow = -1;
    /** The song should be playing (a new song starting, not one the person paused): see watchStart. */
    static boolean wantPlay;

    private MediaSession session;
    private PowerManager.WakeLock wake;
    private WifiManager.WifiLock wifi;
    private String artShown;
    private Bitmap artBitmap;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final Runnable letGo = () -> {
        if (isOn()) return;
        if (wake != null && wake.isHeld()) wake.release();
        if (wifi != null && wifi.isHeld()) wifi.release();
    };

    /** Starts the service (the app is in front: the person just pressed play) or redraws it. */
    /** Music is on: Android's player wants to play (a song Sahra plays itself), or the page said so (the video player). */
    static boolean isOn() { return SahraPlayer.active() ? SahraPlayer.wants() : playing; }

    static void show(Context c) {
        if (instance != null) { instance.refresh(); return; }
        Intent i = new Intent(c, MusicService.class);
        try {
            if (Build.VERSION.SDK_INT >= 26) c.startForegroundService(i); else c.startService(i);
        } catch (Exception e) {
            // Android refused to start it from the background (Sahra opened by the car on a locked phone
            // without its see-through window): the song still plays while the page lives.
            Diag.log("music service refused " + e + " holding " + SahraWake.holding());
        }
    }

    static void hide(Context c) {
        c.stopService(new Intent(c, MusicService.class));
    }

    @Override
    public void onCreate() {
        super.onCreate();
        instance = this;
        session = SahraSession.get(this); // shared with the car (Android Auto)
        PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
        wake = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "Sahra:music");
        wake.setReferenceCounted(false);
        WifiManager wm = (WifiManager) getApplicationContext().getSystemService(Context.WIFI_SERVICE);
        if (wm != null) {
            wifi = wm.createWifiLock(Build.VERSION.SDK_INT >= 29 ? WifiManager.WIFI_MODE_FULL_LOW_LATENCY : WifiManager.WIFI_MODE_FULL_HIGH_PERF, "Sahra:music");
            wifi.setReferenceCounted(false);
        }
        SahraWidgets.drawMusic(this); // the widget's buttons now go straight to this service
        SahraWake.musicStarted(); // opened by the car: the see-through window goes and Sahra steps back
        SahraMainWebView.musicChanged(); // the page keeps running at full speed while music plays, phone locked or not
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent != null ? intent.getStringExtra(EXTRA_ACTION) : null;
        // Android insists on the notification within seconds of starting, every time.
        Notification n = build();
        if (Build.VERSION.SDK_INT >= 29) startForeground(NOTE_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
        else startForeground(NOTE_ID, n);
        if (action != null) send(action, -1); // a button in the notification
        refresh();
        return START_NOT_STICKY;
    }

    /** A button on the "Now playing" home screen widget: the same as the notification's. */
    void press(String action) { send(action, -1); }

    private void send(String action, long ms) {
        Listener l = listener;
        if (l != null) l.onAction(action, ms, null);
    }

    /** Redraws the notification and the lock-screen card from the last state the page gave. */
    void refresh() {
        if (session == null) return;
        // A new song: its picture is usually on the phone already (fetched ahead while the last song played),
        // so it goes to the car with the song's name, not seconds later.
        if (!art.isEmpty() && !art.equals(artShown)) loadArt(art);
        // The song, its buttons and "Up next", for the lock screen, the notification and the car.
        SahraSession.publish(this, artBitmap, art.equals(artShown));
        // Awake (and on Wi-Fi) only while a song plays: a paused song costs no battery.
        // A song that stops for a moment (its stream picked up again after a drop, the next song loading) keeps
        // them for a minute: let go at once, the phone could sleep and cut the network the song is waiting on.
        main.removeCallbacks(letGo);
        if (isOn()) { if (!wake.isHeld()) wake.acquire(); if (wifi != null && !wifi.isHeld()) wifi.acquire(); }
        else main.postDelayed(letGo, 60000);
        NotificationManager nm = getSystemService(NotificationManager.class);
        nm.notify(NOTE_ID, build());
        watchStart();
    }

    /**
     * The next song should start on its own (the page says so with wantPlay) but hasn't yet. With the phone
     * locked in the car, the page can be slowed down by Android between two songs and the new song then waited,
     * paused, until Play was pressed. So this presses Play for it, as the person had to: after 3 seconds, then
     * every 4 seconds, at most 5 times for one song. A song the person paused (wantPlay false) is left alone.
     */
    private String kickFor = "";
    private int kicks;
    private final Runnable kick = this::kickNow;

    private void kickNow() {
        if (SahraPlayer.active() || playing || !wantPlay || listener == null || kicks >= 5) return;
        kicks++;
        Diag.log("music kick " + kicks + " " + title);
        listener.onAction("kick", -1, null);
        main.postDelayed(kick, 4000);
    }

    private void watchStart() {
        String key = title + "|" + art;
        if (!key.equals(kickFor)) { kickFor = key; kicks = 0; }
        main.removeCallbacks(kick);
        // Android's own player (SahraPlayer) starts the next song by itself: nothing to press for it.
        if (SahraPlayer.active()) return;
        if (!playing && wantPlay) main.postDelayed(kick, 3000);
    }

    /**
     * The song's picture for the car, the lock screen and the notification, sharp and square: the largest one
     * there is (a YouTube video's 1280 x 720 picture when it has one, else the smaller ones), cut to the square in
     * its middle without the black bars YouTube adds above and below, at most 720 pixels a side. It is the same
     * copy the car reads (SahraArtProvider), usually downloaded already while the song before played, so it shows
     * with the song's name at once; only a picture not on the phone yet is downloaded now.
     */
    private void loadArt(String url) {
        artShown = url;
        artBitmap = null;
        File have = SahraArtProvider.cached(this, url);
        Bitmap now = have != null ? BitmapFactory.decodeFile(have.getAbsolutePath()) : null;
        if (now != null) { artBitmap = now; return; }
        new Thread(() -> {
            File f = SahraArtProvider.ensure(getApplicationContext(), url);
            Bitmap b = f != null ? BitmapFactory.decodeFile(f.getAbsolutePath()) : null;
            if (b == null && !SahraArtProvider.allowed(url)) {
                // Not one of YouTube's picture servers (the car can't show it either): the notification still can.
                for (String u : artCandidates(url)) { b = fetch(u); if (b != null) { b = square(b, false); break; } }
            }
            Bitmap done = b;
            main.post(() -> { if (url.equals(artShown) && done != null) { artBitmap = done; refresh(); } });
        }).start();
    }

    static java.util.List<String> artCandidates(String url) {
        java.util.List<String> out = new java.util.ArrayList<>();
        java.util.regex.Matcher yt = java.util.regex.Pattern.compile("^https://i\\.ytimg\\.com/vi(?:_webp)?/([A-Za-z0-9_-]{6,})/").matcher(url);
        if (yt.find()) {
            for (String n : new String[] { "maxresdefault.jpg", "sddefault.jpg", "hqdefault.jpg" }) out.add("https://i.ytimg.com/vi/" + yt.group(1) + "/" + n);
        } else if (url.matches("^https://(lh\\d|yt\\d)\\.(googleusercontent|ggpht)\\.com/.*=w\\d+-h\\d+.*")) {
            out.add(url.replaceFirst("=w\\d+-h\\d+", "=w720-h720"));
        }
        out.add(url);
        return out;
    }

    static Bitmap fetch(String u) {
        try {
            HttpURLConnection c = (HttpURLConnection) new URL(u).openConnection();
            c.setConnectTimeout(8000);
            c.setReadTimeout(8000);
            if (c.getResponseCode() >= 400) return null;
            try (InputStream in = c.getInputStream()) { return BitmapFactory.decodeStream(in); }
        } catch (Exception e) { return null; }
    }

    /** The square in the middle; for a YouTube video picture, the square in the 16:9 picture inside the bars. */
    static Bitmap square(Bitmap b, boolean video) {
        int w = b.getWidth(), h = b.getHeight();
        int contentH = video ? Math.min(h, Math.round(w * 9f / 16f)) : h;
        int side = Math.min(w, contentH);
        int x = (w - side) / 2, y = (h - side) / 2;
        Bitmap sq = (side == w && side == h) ? b : Bitmap.createBitmap(b, x, y, side, side);
        return side > 720 ? Bitmap.createScaledBitmap(sq, 720, 720, true) : sq;
    }

    private PendingIntent button(String action, int code) {
        Intent i = new Intent(this, MusicService.class).putExtra(EXTRA_ACTION, action);
        return PendingIntent.getService(this, code, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    private Notification build() {
        NotificationManager nm = getSystemService(NotificationManager.class);
        if (Build.VERSION.SDK_INT >= 26 && nm.getNotificationChannel(CHANNEL) == null) {
            NotificationChannel ch = new NotificationChannel(CHANNEL, "Music", NotificationManager.IMPORTANCE_LOW);
            ch.setShowBadge(false);
            nm.createNotificationChannel(ch);
        }
        Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(this, CHANNEL) : new Notification.Builder(this);
        b.setSmallIcon(R.mipmap.ic_launcher_foreground)
            .setContentTitle(title.isEmpty() ? "Sahra" : title)
            .setContentText(artist)
            .setContentIntent(session.getController().getSessionActivity())
            .setOngoing(true)
            .setShowWhen(false)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .addAction(new Notification.Action.Builder(liked ? R.drawable.ic_music_liked : R.drawable.ic_music_like, liked ? "Unlike" : "Like", button("like", 6)).build())
            .addAction(new Notification.Action.Builder(android.R.drawable.ic_media_previous, "Previous", button("prev", 1)).build())
            .addAction(isOn()
                ? new Notification.Action.Builder(android.R.drawable.ic_media_pause, "Pause", button("pause", 2)).build()
                : new Notification.Action.Builder(android.R.drawable.ic_media_play, "Play", button("play", 3)).build())
            .addAction(new Notification.Action.Builder(android.R.drawable.ic_media_next, "Next", button("next", 4)).build())
            .addAction(new Notification.Action.Builder(android.R.drawable.ic_menu_close_clear_cancel, "Stop", button("close", 5)).build())
            .setStyle(new Notification.MediaStyle().setMediaSession(session.getSessionToken()).setShowActionsInCompactView(1, 2, 3));
        if (artBitmap != null && art.equals(artShown)) b.setLargeIcon(artBitmap);
        return b.build();
    }

    @Override
    public void onDestroy() {
        instance = null;
        main.removeCallbacks(letGo);
        main.removeCallbacks(kick);
        if (wake != null && wake.isHeld()) wake.release();
        if (wifi != null && wifi.isHeld()) wifi.release();
        // The session stays (the car keeps Sahra's library and a Play button); only this song's state goes.
        session = null;
        SahraSession.stopped();
        if (Build.VERSION.SDK_INT >= 24) stopForeground(STOP_FOREGROUND_REMOVE); else stopForeground(true);
        super.onDestroy();
        SahraMainWebView.musicChanged(); // no music: the page may rest again while Sahra is hidden
        SahraWidgets.drawMusic(this); // the widget keeps the last song, with a play button that opens Sahra
    }

    @Override
    public void onTaskRemoved(Intent rootIntent) {
        // Sahra swiped away from recent apps: the page is gone, so the music stops with it.
        SahraPlayer.stopNow();
        stopSelf();
        super.onTaskRemoved(rootIntent);
    }

    @Override
    public IBinder onBind(Intent intent) { return null; }
}
