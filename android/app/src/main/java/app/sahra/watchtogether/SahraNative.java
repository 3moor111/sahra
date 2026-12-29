package app.sahra.watchtogether;

import android.content.ActivityNotFoundException;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.media.MediaMetadata;
import android.media.session.MediaController;
import android.media.session.MediaSessionManager;
import android.media.session.PlaybackState;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.view.WindowManager;

import androidx.core.app.ActivityCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import android.content.pm.PackageManager;
import androidx.core.content.FileProvider;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import androidx.activity.result.ActivityResult;
import android.speech.RecognizerIntent;
import java.util.ArrayList;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.List;

/** Small native pieces Sahra's page needs on Android. */
@CapacitorPlugin(name = "SahraNative")
public class SahraNative extends Plugin {

    @PluginMethod
    public void info(PluginCall call) {
        JSObject r = new JSObject();
        r.put("tv", MainActivity.isTv(getContext()));
        r.put("sdk", Build.VERSION.SDK_INT);
        r.put("model", Build.MODEL);
        try { r.put("version", getContext().getPackageManager().getPackageInfo(getContext().getPackageName(), 0).versionName); } catch (Exception e) { r.put("version", ""); }
        call.resolve(r);
    }

    /** The text on the clipboard (the Paste button of playlist import): a page in Android's web view can't read it. */
    @PluginMethod
    public void clipboardText(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            JSObject r = new JSObject();
            String text = "";
            try {
                android.content.ClipboardManager cm = (android.content.ClipboardManager) getContext().getSystemService(Context.CLIPBOARD_SERVICE);
                if (cm != null && cm.hasPrimaryClip() && cm.getPrimaryClip() != null && cm.getPrimaryClip().getItemCount() > 0) {
                    CharSequence t = cm.getPrimaryClip().getItemAt(0).coerceToText(getContext());
                    if (t != null) text = t.toString();
                }
            } catch (Exception ignored) {}
            r.put("text", text);
            call.resolve(r);
        });
    }

    /**
     * A playlist import in the background: state "running" shows (or updates) its progress in the notification
     * shade and keeps Sahra running (ImportService); "done" or "failed" ends that and shows the result; "stop"
     * just ends it.
     */
    @PluginMethod
    public void importProgress(PluginCall call) {
        Context c = getContext();
        String state = call.getString("state", "running"), title = call.getString("title", ""), text = call.getString("text", "");
        int done = call.getInt("done", 0), total = call.getInt("total", 0);
        try {
            if ("running".equals(state)) {
                askNotify();
                Intent i = new Intent(c, ImportService.class).putExtra("title", title).putExtra("text", text).putExtra("done", done).putExtra("total", total);
                if (Build.VERSION.SDK_INT >= 26) c.startForegroundService(i); else c.startService(i);
            } else {
                c.stopService(new Intent(c, ImportService.class));
                if (!"stop".equals(state)) {
                    ImportService.channel(c);
                    android.app.Notification n = new androidx.core.app.NotificationCompat.Builder(c, ImportService.CHANNEL)
                        .setContentTitle(title).setContentText(text)
                        .setStyle(new androidx.core.app.NotificationCompat.BigTextStyle().bigText(text))
                        .setSmallIcon(R.mipmap.ic_launcher_foreground)
                        .setAutoCancel(true)
                        .setContentIntent(ImportService.open(c))
                        .build();
                    if (Build.VERSION.SDK_INT < 33 || ContextCompat.checkSelfPermission(c, "android.permission.POST_NOTIFICATIONS") == PackageManager.PERMISSION_GRANTED)
                        NotificationManagerCompat.from(c).notify(ImportService.DONE_ID, n);
                }
            }
        } catch (Exception e) {
            Diag.init(c);
        }
        call.resolve();
    }

    /** A line for Sahra's problem log (Diag), from the page: why a song went quiet and what was tried. */
    @PluginMethod
    public void diag(PluginCall call) {
        Diag.init(getContext());
        String line = call.getString("line", "");
        if (line != null && !line.isEmpty()) Diag.log(line.length() > 600 ? line.substring(0, 600) : line);
        call.resolve();
    }

    /** The problem log's last part, for the person to copy and send. */
    @PluginMethod
    public void diagText(PluginCall call) {
        Diag.init(getContext());
        JSObject r = new JSObject();
        r.put("text", Diag.tail(40 * 1024));
        call.resolve(r);
    }

    /** Keep the screen on while something plays. */
    /** The yearly recap's picture: written to the app's cache and offered to the share sheet. */
    @PluginMethod
    public void shareImage(PluginCall call) {
        String data = call.getString("data", "");
        String name = call.getString("name", "Sahra.png").replaceAll("[^A-Za-z0-9 ._-]", "");
        if (name.isEmpty()) name = "Sahra.png";
        if (!name.endsWith(".png")) name = name + ".png";
        if (data == null || data.isEmpty() || data.length() > 20 * 1024 * 1024) { call.reject("No picture"); return; }
        try {
            byte[] png = android.util.Base64.decode(data, android.util.Base64.DEFAULT);
            File dir = new File(getContext().getCacheDir(), "share");
            dir.mkdirs();
            File f = new File(dir, name);
            try (OutputStream o = new FileOutputStream(f)) { o.write(png); }
            Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", f);
            Intent send = new Intent(Intent.ACTION_SEND);
            send.setType("image/png");
            send.putExtra(Intent.EXTRA_STREAM, uri);
            send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            Intent chooser = Intent.createChooser(send, null);
            chooser.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            getActivity().startActivity(chooser);
            call.resolve();
        } catch (Exception e) {
            call.reject("Could not share the picture");
        }
    }

    @PluginMethod
    public void keepAwake(PluginCall call) {
        boolean on = Boolean.TRUE.equals(call.getBoolean("on", false));
        getActivity().runOnUiThread(() -> {
            if (on) getActivity().getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            else getActivity().getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        });
        call.resolve();
    }

    /** The plugin of the running page, to tell it about a widget tap while Sahra is open. */
    static SahraNative instance;

    @Override
    public void load() {
        instance = this;
        // Buttons in the music notification, on the lock screen or on headphones come back to the page.
        MusicService.listener = (action, ms, arg) -> {
            JSObject e = new JSObject();
            e.put("action", action);
            if (ms >= 0) e.put("ms", ms);
            if (arg != null) e.put("arg", arg);
            notifyListeners("musicAction", e);
        };
        // Android's own music player (SahraPlayer) tells the page where the song is.
        SahraPlayer.sink = (e) -> notifyListeners("player", e);
    }

    /** The page's commands for Android's music player: { op: load|next|play|pause|seek|volume|eq|detach|stop, ... }. */
    @PluginMethod
    public void player(PluginCall call) {
        SahraPlayer.get(getContext()).command(call.getString("op", ""), call.getData());
        call.resolve();
    }

    @Override
    protected void handleOnDestroy() {
        // The page is gone: the car now says to open Sahra on the phone instead of pressing into nothing.
        if (instance == this) { instance = null; MusicService.listener = null; SahraPlayer.sink = null; SahraPlayer.stopNow(); SahraWake.pageGone(); }
        super.handleOnDestroy();
    }

    /**
     * Android Auto: the library the car shows ({ home: [{ title, songs }], liked, playlists: [{ id, name, songs }],
     * recent, labels }), kept on the phone so the car can browse it while Sahra is closed.
     */
    @PluginMethod
    public void carLibrary(PluginCall call) {
        org.json.JSONObject d = call.getData();
        new Thread(() -> { SahraCarService.save(getContext(), d); call.resolve(); }).start();
    }

    /** The songs found for the car's search box (or none). */
    @PluginMethod
    public void carSearchResult(PluginCall call) {
        org.json.JSONArray songs = call.getData().optJSONArray("songs");
        String query = call.getString("query", "");
        getActivity().runOnUiThread(() -> { SahraCarService s = SahraCarService.instance; if (s != null) s.answerSearch(query, songs); });
        call.resolve();
    }

    /** A song asked for by voice in the car could not be found. */
    @PluginMethod
    public void carSearchFailed(PluginCall call) {
        getActivity().runOnUiThread(() -> { SahraSession.searchOver(true); call.resolve(); });
    }

    /** The song that plays now (title, artist, art, playing, positionMs, durationMs): keeps music going in the background. */
    @PluginMethod
    public void musicShow(PluginCall call) {
        MusicService.title = call.getString("title", "");
        MusicService.artist = call.getString("artist", "");
        String art = call.getString("art", "");
        MusicService.art = art.startsWith("https://") || art.startsWith("http://") ? art : "";
        MusicService.playing = Boolean.TRUE.equals(call.getBoolean("playing", false));
        MusicService.liked = Boolean.TRUE.equals(call.getBoolean("liked", false));
        MusicService.positionMs = Math.max(0L, call.getData().optLong("positionMs", 0L)); // getLong() drops values JSON reads as Integer
        MusicService.durationMs = Math.max(0L, call.getData().optLong("durationMs", 0L));
        MusicService.shuffle = Boolean.TRUE.equals(call.getBoolean("shuffle", false));
        MusicService.repeat = call.getString("repeat", "off");
        MusicService.from = call.getString("from", "");
        org.json.JSONArray q = call.getData().optJSONArray("queue");
        MusicService.queue = q != null ? q.toString() : "";
        MusicService.queueNow = call.getData().optLong("queueNow", -1L);
        MusicService.wantPlay = Boolean.TRUE.equals(call.getBoolean("wantPlay", false));
        getActivity().runOnUiThread(() -> {
            SahraWidgets.musicChanged(getContext());
            askNotify();
            JSObject r = new JSObject();
            r.put("notify", notifyOn());
            try { MusicService.show(getContext()); call.resolve(r); }
            catch (Exception e) { call.reject(String.valueOf(e.getMessage())); } // started from the background: Android refuses
        });
    }

    /**
     * Home screen widgets: the last thing watched for "Continue watching" ({ key, title, sub, left, pct, image,
     * label, play, empty }; no key when there is nothing), and the labels of "Now playing" in the app's language.
     */
    @PluginMethod
    public void widgetContinue(PluginCall call) {
        org.json.JSONObject d = call.getData();
        SahraWidgets.saveLabels(getContext(), d.optString("nowPlaying", ""), d.optString("musicEmpty", ""));
        SahraWidgets.saveContinue(getContext(), d);
        call.resolve();
    }

    /** A widget tap that opened Sahra or brought it to the front: { what, key } once, then nothing. */
    @PluginMethod
    public void widgetTake(PluginCall call) {
        String p = SahraWidgets.pendingOpen;
        SahraWidgets.pendingOpen = null;
        JSObject r = new JSObject();
        if (p != null) {
            try {
                org.json.JSONObject o = new org.json.JSONObject(p);
                r.put("what", o.optString("what", ""));
                if (o.has("key")) r.put("key", o.optString("key"));
            } catch (Exception ignored) {}
        }
        call.resolve(r);
    }

    /**
     * The page listens for music actions now: the car's tap that opened Sahra (SahraWake), if any, as
     * { action, ms, arg }, and askOverlay when the car couldn't open Sahra and the app should offer the setting.
     */
    @PluginMethod
    public void carTake(PluginCall call) {
        String[] t = SahraWake.take(getContext());
        JSObject r = new JSObject();
        if (t != null) {
            r.put("action", t[0]);
            try { long ms = Long.parseLong(t[1]); if (ms >= 0) r.put("ms", ms); } catch (Exception ignored) {}
            if (t[2] != null) r.put("arg", t[2]);
        }
        r.put("askOverlay", SahraWake.askOverlay(getContext()));
        r.put("canOpen", SahraWake.canOpen(getContext()));
        call.resolve(r);
    }

    /** The phone's "Display over other apps" page for Sahra (so the car can open it). */
    @PluginMethod
    public void openOverlaySettings(PluginCall call) {
        SahraWake.openSetting(getContext());
        call.resolve();
    }

    /** Sahra was already open when a widget was tapped: the page asks for it with widgetTake. */
    void widgetTapped() { notifyListeners("widgetOpen", new JSObject()); }

    /** Voice: Android's own "Speak now" box (Google's speech recognition on the phone). Answers { text } or { text: "" }. */
    @PluginMethod
    public void listen(PluginCall call) {
        Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            .putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
        String lang = call.getString("lang", "");
        if (lang != null && !lang.isEmpty()) i.putExtra(RecognizerIntent.EXTRA_LANGUAGE, lang);
        String prompt = call.getString("prompt", "");
        if (prompt != null && !prompt.isEmpty()) i.putExtra(RecognizerIntent.EXTRA_PROMPT, prompt);
        try { startActivityForResult(call, i, "listenResult"); }
        catch (ActivityNotFoundException e) { call.reject("no-speech"); }
    }

    @ActivityCallback
    private void listenResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        JSObject r = new JSObject();
        String text = "";
        Intent data = result.getData();
        if (result.getResultCode() == android.app.Activity.RESULT_OK && data != null) {
            ArrayList<String> list = data.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS);
            if (list != null && !list.isEmpty() && list.get(0) != null) text = list.get(0);
        }
        r.put("text", text);
        call.resolve(r);
    }

    private static boolean notifyAsked = false;

    /** Android 13 and later show the song in the notification shade only once the person allows notifications. Asks once per launch. */
    private void askNotify() {
        if (Build.VERSION.SDK_INT < 33 || notifyAsked) return;
        notifyAsked = true;
        if (ContextCompat.checkSelfPermission(getContext(), "android.permission.POST_NOTIFICATIONS") == PackageManager.PERMISSION_GRANTED) return;
        try { ActivityCompat.requestPermissions(getActivity(), new String[] { "android.permission.POST_NOTIFICATIONS" }, 7301); } catch (Exception ignored) {}
    }

    /** Whether Sahra's music notification can show: notifications on for the app and the music channel not silenced. */
    private boolean notifyOn() {
        Context c = getContext();
        if (!NotificationManagerCompat.from(c).areNotificationsEnabled()) return false;
        if (Build.VERSION.SDK_INT >= 26) {
            android.app.NotificationManager nm = (android.app.NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
            android.app.NotificationChannel ch = nm != null ? nm.getNotificationChannel("music") : null;
            if (ch != null && ch.getImportance() == android.app.NotificationManager.IMPORTANCE_NONE) return false;
        }
        return true;
    }

    /** Opens Sahra's notification settings, where the person can turn them on. */
    @PluginMethod
    public void openNotifySettings(PluginCall call) {
        Context c = getContext();
        Intent i;
        if (Build.VERSION.SDK_INT >= 26) i = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, c.getPackageName());
        else i = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + c.getPackageName()));
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try { c.startActivity(i); call.resolve(); } catch (Exception e) { call.reject(String.valueOf(e.getMessage())); }
    }

    @PluginMethod
    public void musicHide(PluginCall call) {
        getActivity().runOnUiThread(() -> { MusicService.hide(getContext()); call.resolve(); });
    }

    @PluginMethod
    public void minimize(PluginCall call) {
        getActivity().runOnUiThread(() -> getActivity().moveTaskToBack(true));
        call.resolve();
    }

    /** Opens a web address in the person's browser (also works on TVs without Chrome custom tabs). */
    @PluginMethod
    public void openExternal(PluginCall call) {
        String url = call.getString("url", "");
        if (!url.startsWith("http://") && !url.startsWith("https://")) { call.reject("Bad address"); return; }
        try {
            getActivity().startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            call.resolve();
        } catch (ActivityNotFoundException e) {
            call.reject("No browser on this device");
        }
    }

    /** Opens an address in a platform's own app (Netflix on phones); without the app, its Play Store page. */
    @PluginMethod
    public void openApp(PluginCall call) {
        String pkg = call.getString("pkg", ""), url = call.getString("url", "");
        if (!pkg.matches("[a-zA-Z0-9_.]+") || !url.startsWith("https://")) { call.reject("Bad address"); return; }
        JSObject r = new JSObject();
        try {
            getActivity().startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)).setPackage(pkg).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            r.put("opened", "app");
        } catch (ActivityNotFoundException e) {
            try {
                getActivity().startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=" + pkg)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
                r.put("opened", "store");
            } catch (ActivityNotFoundException e2) {
                r.put("opened", "none");
            }
        }
        call.resolve(r);
    }

    // ---------- Another app's player (Netflix on phones) as the room's player ----------
    // Android's media controls of that app: its play, pause and position, read and pressed through the
    // "Notification access" the person allows (see SahraMediaListener). State changes arrive as "appMedia" events.
    private String watchPkg;
    private MediaController watched;
    private MediaSessionManager.OnActiveSessionsChangedListener sessionsListener;
    private final MediaController.Callback watchCb = new MediaController.Callback() {
        @Override public void onPlaybackStateChanged(PlaybackState st) { emitMedia(); }
        @Override public void onMetadataChanged(MediaMetadata m) { emitMedia(); }
        @Override public void onSessionDestroyed() { pickSession(); }
    };

    private boolean mediaAllowed() {
        return NotificationManagerCompat.getEnabledListenerPackages(getContext()).contains(getContext().getPackageName());
    }

    /** The app's session that plays (Netflix keeps a second, idle one). */
    private void pickSession() {
        if (watchPkg == null || !mediaAllowed()) return;
        MediaSessionManager m = (MediaSessionManager) getContext().getSystemService(Context.MEDIA_SESSION_SERVICE);
        List<MediaController> list;
        try { list = m.getActiveSessions(new ComponentName(getContext(), SahraMediaListener.class)); } catch (SecurityException e) { return; }
        MediaController best = null;
        for (MediaController c : list) {
            if (!watchPkg.equals(c.getPackageName())) continue;
            PlaybackState st = c.getPlaybackState();
            int s = st == null ? 0 : st.getState();
            if (best == null || s == PlaybackState.STATE_PLAYING || s == PlaybackState.STATE_PAUSED || s == PlaybackState.STATE_BUFFERING) best = c;
            if (s == PlaybackState.STATE_PLAYING) break;
        }
        if (best != null && watched != null && best.getSessionToken().equals(watched.getSessionToken())) return;
        if (watched != null) watched.unregisterCallback(watchCb);
        watched = best;
        if (watched != null) watched.registerCallback(watchCb, new Handler(Looper.getMainLooper()));
        emitMedia();
    }

    private JSObject mediaState() {
        JSObject r = new JSObject();
        r.put("allowed", mediaAllowed());
        MediaController c = watched;
        PlaybackState st = c == null ? null : c.getPlaybackState();
        r.put("found", st != null);
        if (st == null) return r;
        int s = st.getState();
        r.put("state", s == PlaybackState.STATE_PLAYING ? "playing" : s == PlaybackState.STATE_PAUSED ? "paused"
            : s == PlaybackState.STATE_BUFFERING ? "buffering" : s == PlaybackState.STATE_STOPPED || s == PlaybackState.STATE_NONE ? "stopped" : "other");
        long pos = st.getPosition();
        float speed = st.getPlaybackSpeed();
        // Android gives the position at the last change: carry it to now while it plays.
        if (s == PlaybackState.STATE_PLAYING && pos >= 0) pos += (long) ((SystemClock.elapsedRealtime() - st.getLastPositionUpdateTime()) * (speed == 0 ? 1 : speed));
        r.put("position", pos);
        r.put("speed", speed);
        r.put("actions", st.getActions());
        MediaMetadata md = c.getMetadata();
        if (md != null) {
            CharSequence title = md.getText(MediaMetadata.METADATA_KEY_TITLE);
            if (title == null) title = md.getDescription() == null ? null : md.getDescription().getTitle();
            if (title != null) r.put("title", title.toString());
            long dur = md.getLong(MediaMetadata.METADATA_KEY_DURATION);
            if (dur > 0) r.put("duration", dur);
        }
        return r;
    }

    private void emitMedia() { notifyListeners("appMedia", mediaState()); }

    @PluginMethod
    public void appMediaAccess(PluginCall call) { JSObject r = new JSObject(); r.put("allowed", mediaAllowed()); call.resolve(r); }

    /** Opens Android's page where the person allows Sahra to see other apps' media controls. */
    @PluginMethod
    public void appMediaAllow(PluginCall call) {
        Intent i;
        if (Build.VERSION.SDK_INT >= 30) {
            i = new Intent(Settings.ACTION_NOTIFICATION_LISTENER_DETAIL_SETTINGS)
                .putExtra(Settings.EXTRA_NOTIFICATION_LISTENER_COMPONENT_NAME, new ComponentName(getContext(), SahraMediaListener.class).flattenToString());
        } else i = new Intent("android.settings.ACTION_NOTIFICATION_LISTENER_SETTINGS");
        try { getActivity().startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); }
        catch (ActivityNotFoundException e) { getActivity().startActivity(new Intent("android.settings.ACTION_NOTIFICATION_LISTENER_SETTINGS").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); }
        call.resolve();
    }

    /** Starts following an app's player: its changes come as "appMedia" events; Sahra stays running meanwhile. */
    @PluginMethod
    public void appMediaWatch(PluginCall call) {
        String pkg = call.getString("pkg", ""), name = call.getString("name", "the app");
        if (!pkg.matches("[a-zA-Z0-9_.]+")) { call.reject("Bad app"); return; }
        getActivity().runOnUiThread(() -> {
            watchPkg = pkg;
            if (mediaAllowed()) {
                MediaSessionManager m = (MediaSessionManager) getContext().getSystemService(Context.MEDIA_SESSION_SERVICE);
                if (sessionsListener == null) {
                    sessionsListener = (list) -> pickSession();
                    try { m.addOnActiveSessionsChangedListener(sessionsListener, new ComponentName(getContext(), SahraMediaListener.class)); } catch (SecurityException ignored) { sessionsListener = null; }
                }
                pickSession();
            }
            try {
                Intent svc = new Intent(getContext(), AppSyncService.class).putExtra("app", name);
                if (Build.VERSION.SDK_INT >= 26) getContext().startForegroundService(svc); else getContext().startService(svc);
            } catch (Exception ignored) {}
            call.resolve(mediaState());
        });
    }

    @PluginMethod
    public void appMediaUnwatch(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            if (watched != null) watched.unregisterCallback(watchCb);
            watched = null;
            watchPkg = null;
            if (sessionsListener != null) {
                MediaSessionManager m = (MediaSessionManager) getContext().getSystemService(Context.MEDIA_SESSION_SERVICE);
                m.removeOnActiveSessionsChangedListener(sessionsListener);
                sessionsListener = null;
            }
            getContext().stopService(new Intent(getContext(), AppSyncService.class));
            call.resolve();
        });
    }

    @PluginMethod
    public void appMediaState(PluginCall call) { getActivity().runOnUiThread(() -> { if (watched == null) pickSession(); call.resolve(mediaState()); }); }

    /** Presses the app's play, pause, or moves it to a minute (ms). */
    @PluginMethod
    public void appMediaControl(PluginCall call) {
        String action = call.getString("action", "");
        long ms = call.getData().optLong("ms", -1L);
        getActivity().runOnUiThread(() -> {
            if (watched == null) pickSession();
            if (watched == null) { call.reject("The app is not playing"); return; }
            MediaController.TransportControls t = watched.getTransportControls();
            switch (action) {
                case "play": t.play(); break;
                case "pause": t.pause(); break;
                case "seek": if (ms >= 0) t.seekTo(ms); break;
                default: call.reject("Bad action"); return;
            }
            call.resolve();
        });
    }

    /** Back to Sahra from the other app (the room panel, the voice call). */
    @PluginMethod
    public void toFront(PluginCall call) {
        getActivity().startActivity(new Intent(getContext(), MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_REORDER_TO_FRONT | Intent.FLAG_ACTIVITY_NEW_TASK));
        call.resolve();
    }

    /** A video taken from a website: its servers expect the page as Referer. */
    @PluginMethod
    public void mediaPrepare(PluginCall call) {
        String url = call.getString("url", ""), ref = call.getString("referer", url);
        try { MediaProxy.referers.put(new URL(url).getHost(), ref); } catch (Exception ignored) {}
        call.resolve();
    }

    // ---------- Updates: download the new APK from the GitHub release, then hand it to Android's installer ----------
    private volatile boolean downloading = false;

    @PluginMethod
    public void downloadUpdate(PluginCall call) {
        String url = call.getString("url", "");
        if (!url.startsWith("https://")) { call.reject("Bad address"); return; }
        if (downloading) { call.reject("Already downloading"); return; }
        downloading = true;
        call.resolve();
        new Thread(() -> {
            File dir = new File(getContext().getCacheDir(), "updates");
            File out = new File(dir, "Sahra.apk");
            try {
                dir.mkdirs();
                HttpURLConnection c = null;
                String at = url;
                for (int hop = 0; hop < 6; hop++) {
                    c = (HttpURLConnection) new URL(at).openConnection();
                    c.setInstanceFollowRedirects(false);
                    c.setRequestProperty("User-Agent", "Sahra-Android");
                    int code = c.getResponseCode();
                    if (code >= 300 && code < 400) { at = new URL(new URL(at), c.getHeaderField("Location")).toString(); c.disconnect(); continue; }
                    if (code != 200) throw new Exception("Download failed (" + code + ")");
                    break;
                }
                long total = c.getContentLengthLong(), got = 0;
                int last = -1;
                try (InputStream in = c.getInputStream(); OutputStream o = new FileOutputStream(out)) {
                    byte[] buf = new byte[64 * 1024];
                    for (int n; (n = in.read(buf)) > 0; ) {
                        o.write(buf, 0, n);
                        got += n;
                        int p = total > 0 ? (int) (got * 100 / total) : 0;
                        if (p != last) { last = p; JSObject e = new JSObject(); e.put("state", "downloading"); e.put("percent", p); notifyListeners("update", e); }
                    }
                }
                JSObject e = new JSObject(); e.put("state", "ready"); notifyListeners("update", e);
            } catch (Exception ex) {
                JSObject e = new JSObject(); e.put("state", "error"); e.put("error", String.valueOf(ex.getMessage())); notifyListeners("update", e);
            } finally {
                downloading = false;
            }
        }).start();
    }

    @PluginMethod
    public void installUpdate(PluginCall call) {
        File apk = new File(new File(getContext().getCacheDir(), "updates"), "Sahra.apk");
        if (!apk.exists()) { call.reject("No update downloaded"); return; }
        if (Build.VERSION.SDK_INT >= 26 && !getContext().getPackageManager().canRequestPackageInstalls()) {
            // Android asks once: "Allow Sahra to install apps". After that, updates install directly.
            getActivity().startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getContext().getPackageName())));
            JSObject r = new JSObject(); r.put("needsPermission", true); call.resolve(r);
            return;
        }
        Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", apk);
        Intent i = new Intent(Intent.ACTION_VIEW).setDataAndType(uri, "application/vnd.android.package-archive")
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
        getActivity().startActivity(i);
        call.resolve();
    }
}
