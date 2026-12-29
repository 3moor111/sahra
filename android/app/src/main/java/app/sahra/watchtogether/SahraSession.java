package app.sahra.watchtogether;

import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.media.MediaDescription;
import android.media.MediaMetadata;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;

/**
 * The one media session of Sahra's music, shared by the notification (MusicService) and the car
 * (SahraCarService, Android Auto). It lives as long as the app does, so the car can connect to it before a
 * song plays. Every button, in the car or on the lock screen, goes back to the page, which acts as if its own
 * button had been pressed. The page has to be running for that: when it is not, a tap that starts music opens
 * Sahra on the phone first (SahraWake, with "Display over other apps" allowed); without that permission the car
 * says how to allow it.
 */
final class SahraSession {
    private SahraSession() {}

    private static MediaSession session;
    private static Context app;
    private static String queueSig = "";

    static synchronized MediaSession get(Context c) {
        if (session != null) return session;
        app = c.getApplicationContext();
        session = new MediaSession(app, "SahraMusic");
        session.setCallback(new MediaSession.Callback() {
            /** Who pressed (the car, a Bluetooth device, the lock screen), for the problem log. */
            private String who() {
                try { return android.os.Build.VERSION.SDK_INT >= 28 && session != null ? session.getCurrentControllerInfo().getPackageName() : "?"; } catch (RuntimeException e) { return "?"; }
            }
            private void log(String what) { Diag.log("music " + what + " from " + who()); }
            @Override public void onPlay() {
                log("play");
                // Nothing loaded yet (a press of Play in the car before any song): the page plays the last song.
                send(MusicService.instance == null ? "carResume" : "play", -1, null);
            }
            @Override public void onPause() { log("pause"); send("pause", -1, null); }
            @Override public void onSkipToNext() { log("next"); send("next", -1, null); }
            @Override public void onSkipToPrevious() { send("prev", -1, null); }
            @Override public void onStop() { send("close", -1, null); }
            @Override public void onSeekTo(long pos) { send("seek", pos, null); }
            @Override public void onSkipToQueueItem(long id) { send("jump", id, null); }
            @Override public void onPlayFromMediaId(String mediaId, Bundle extras) {
                String song = SahraCarService.resolve(app, mediaId);
                if (song != null) send("carPlay", -1, song);
            }
            @Override public void onPlayFromSearch(String query, Bundle extras) {
                // "Play Amr Diab on Sahra": an empty query means "play something", so the last song.
                if (query == null || query.trim().isEmpty()) send("carResume", -1, null);
                else {
                    if (pageAlive()) searching(); // the car shows it is looking while YouTube answers
                    send("carSearchPlay", -1, query.trim());
                }
            }
            @Override public void onCustomAction(String action, Bundle extras) {
                if ("like".equals(action) || "shuffle".equals(action) || "repeat".equals(action)) send(action, -1, null);
            }
        });
        Intent open = new Intent(app, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_NEW_TASK);
        session.setSessionActivity(PendingIntent.getActivity(app, 0, open, PendingIntent.FLAG_IMMUTABLE));
        session.setActive(true);
        idle();
        return session;
    }

    /** The page is running and listening: a button can do something. */
    static boolean pageAlive() { return MusicService.listener != null && SahraWake.pageReady; }

    static void send(String action, long ms, String arg) {
        MusicService.Listener l = MusicService.listener;
        if (l != null && SahraWake.pageReady) { l.onAction(action, ms, arg); return; }
        // Sahra isn't open on the phone (or is still opening): a tap that starts music opens it and the
        // song starts by itself once the page is ready (SahraWake). Anything else has nothing to act on.
        if ("play".equals(action) || "carResume".equals(action) || "carPlay".equals(action) || "carSearchPlay".equals(action)) {
            SahraWake.carTap(app, "play".equals(action) ? "carResume" : action, ms, arg);
            return;
        }
        // Pause or Stop with Sahra closed: nothing is playing, so there is nothing to tell the driver.
        if (!"pause".equals(action) && !"close".equals(action)) needPhone();
    }

    static final long ACTIONS = PlaybackState.ACTION_PLAY | PlaybackState.ACTION_PAUSE | PlaybackState.ACTION_PLAY_PAUSE
        | PlaybackState.ACTION_SKIP_TO_NEXT | PlaybackState.ACTION_SKIP_TO_PREVIOUS | PlaybackState.ACTION_SEEK_TO
        | PlaybackState.ACTION_STOP | PlaybackState.ACTION_SKIP_TO_QUEUE_ITEM
        | PlaybackState.ACTION_PLAY_FROM_MEDIA_ID | PlaybackState.ACTION_PLAY_FROM_SEARCH;

    /** No song loaded: the car still offers Play (the last song) and its library. */
    static void idle() {
        if (session == null) return;
        session.setPlaybackState(new PlaybackState.Builder()
            .setActions(PlaybackState.ACTION_PLAY | PlaybackState.ACTION_PLAY_FROM_MEDIA_ID | PlaybackState.ACTION_PLAY_FROM_SEARCH)
            .setState(PlaybackState.STATE_STOPPED, 0, 0f, SystemClock.elapsedRealtime())
            .build());
    }

    /** Sahra isn't open on the phone: say so in the car instead of doing nothing. */
    static void needPhone() {
        if (session == null) return;
        session.setPlaybackState(new PlaybackState.Builder()
            .setActions(PlaybackState.ACTION_PLAY | PlaybackState.ACTION_PLAY_FROM_MEDIA_ID | PlaybackState.ACTION_PLAY_FROM_SEARCH)
            .setState(PlaybackState.STATE_ERROR, 0, 0f, SystemClock.elapsedRealtime())
            .setErrorMessage(SahraCarService.label(app, "openPhone", "Open Sahra on your phone, then play from here"))
            .build());
    }

    private static final Handler main = new Handler(Looper.getMainLooper());
    private static final Runnable stopSearching = () -> searchOver(true);

    /** A song asked for by voice is being looked for. A song already playing goes on until the new one is found. */
    private static void searching() {
        if (MusicService.instance != null && MusicService.isOn()) return;
        connecting();
        main.removeCallbacks(stopSearching);
        main.postDelayed(stopSearching, 30000);
    }

    /** The voice search ended with no song to play (nothing found, or no internet): say so, or show the last song again. */
    static void searchOver(boolean failed) {
        main.removeCallbacks(stopSearching);
        if (session == null || !failed) return;
        if (MusicService.instance != null) { MusicService.instance.refresh(); if (MusicService.isOn()) return; }
        session.setPlaybackState(new PlaybackState.Builder()
            .setActions(PlaybackState.ACTION_PLAY | PlaybackState.ACTION_PLAY_FROM_MEDIA_ID | PlaybackState.ACTION_PLAY_FROM_SEARCH)
            .setState(PlaybackState.STATE_ERROR, 0, 0f, SystemClock.elapsedRealtime())
            .setErrorMessage(SahraCarService.label(app, "notFound", "No songs found. Check the connection and try again."))
            .build());
    }

    /** Sahra is opening on the phone for the car: the car shows it is loading. */
    static void connecting() {
        if (session == null) return;
        session.setPlaybackState(new PlaybackState.Builder()
            .setActions(PlaybackState.ACTION_PLAY | PlaybackState.ACTION_PLAY_FROM_MEDIA_ID | PlaybackState.ACTION_PLAY_FROM_SEARCH)
            .setState(PlaybackState.STATE_CONNECTING, 0, 0f, SystemClock.elapsedRealtime())
            .build());
    }

    /** Sahra may not open itself from the car yet: the car says how to allow it (once, on the phone). */
    static void needPermission() {
        if (session == null) return;
        session.setPlaybackState(new PlaybackState.Builder()
            .setActions(PlaybackState.ACTION_PLAY | PlaybackState.ACTION_PLAY_FROM_MEDIA_ID | PlaybackState.ACTION_PLAY_FROM_SEARCH)
            .setState(PlaybackState.STATE_ERROR, 0, 0f, SystemClock.elapsedRealtime())
            .setErrorMessage(SahraCarService.label(app, "allowCar", "Open Sahra on your phone once and allow it to open from the car"))
            .build());
    }

    /** The song now, from what the page last sent (MusicService's fields). */
    static void publish(Context c, android.graphics.Bitmap art, boolean artReady) {
        MediaSession s = get(c);
        main.removeCallbacks(stopSearching); // a song is here: the search is over
        SahraArtProvider.grant(c);
        MediaMetadata.Builder m = new MediaMetadata.Builder()
            .putString(MediaMetadata.METADATA_KEY_TITLE, MusicService.title)
            .putString(MediaMetadata.METADATA_KEY_ARTIST, MusicService.artist)
            .putString(MediaMetadata.METADATA_KEY_DISPLAY_TITLE, MusicService.title)
            .putString(MediaMetadata.METADATA_KEY_DISPLAY_SUBTITLE, MusicService.artist);
        if (!MusicService.from.isEmpty()) {
            m.putString(MediaMetadata.METADATA_KEY_ALBUM, MusicService.from);
            m.putString(MediaMetadata.METADATA_KEY_DISPLAY_DESCRIPTION, MusicService.from);
        }
        if (MusicService.durationMs > 0) m.putLong(MediaMetadata.METADATA_KEY_DURATION, MusicService.durationMs);
        Uri artUri = SahraArtProvider.uri(c, MusicService.art);
        if (artUri != null) {
            m.putString(MediaMetadata.METADATA_KEY_ALBUM_ART_URI, artUri.toString());
            m.putString(MediaMetadata.METADATA_KEY_DISPLAY_ICON_URI, artUri.toString());
        }
        if (art != null && artReady) m.putBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART, art);
        s.setMetadata(m.build());

        // A song Sahra plays itself (SahraPlayer): the car shows what Android's player really does, loading and the
        // moment a call holds the song included, not what the page last said.
        boolean nat = SahraPlayer.active();
        int state = nat
            ? (SahraPlayer.buffering() ? PlaybackState.STATE_BUFFERING : SahraPlayer.playingNow() ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED)
            : (MusicService.playing ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED);
        long position = nat ? SahraPlayer.positionMs() : MusicService.positionMs;
        boolean shuffle = MusicService.shuffle;
        String repeat = MusicService.repeat;
        PlaybackState.Builder p = new PlaybackState.Builder()
            .setActions(ACTIONS)
            .setState(state, position, state == PlaybackState.STATE_PLAYING ? 1f : 0f, SystemClock.elapsedRealtime())
            .setActiveQueueItemId(MusicService.queueNow)
            // Player B in the car: shuffle and repeat first, then the heart. Android 13 and later draw the
            // phone's media controls from these too.
            .addCustomAction(new PlaybackState.CustomAction.Builder("shuffle", SahraCarService.label(c, shuffle ? "shuffleOn" : "shuffleOff", shuffle ? "Shuffle on" : "Shuffle off"), shuffle ? R.drawable.ic_car_shuffle_on : R.drawable.ic_car_shuffle).build())
            .addCustomAction(new PlaybackState.CustomAction.Builder("repeat", SahraCarService.label(c, "all".equals(repeat) ? "repeatAll" : "one".equals(repeat) ? "repeatOne" : "repeatOff", "Repeat"),
                "all".equals(repeat) ? R.drawable.ic_car_repeat_on : "one".equals(repeat) ? R.drawable.ic_car_repeat_one : R.drawable.ic_car_repeat).build())
            .addCustomAction(new PlaybackState.CustomAction.Builder("like", SahraCarService.label(c, MusicService.liked ? "unlike" : "like", MusicService.liked ? "Unlike" : "Like"), MusicService.liked ? R.drawable.ic_music_liked : R.drawable.ic_music_like).build());
        s.setPlaybackState(p.build());
        publishQueue(c, s);
    }

    /** "Up next" in the car: the songs after this one, as the page's queue has them. */
    private static void publishQueue(Context c, MediaSession s) {
        String sig = MusicService.queue + "|" + MusicService.from;
        if (sig.equals(queueSig)) return;
        queueSig = sig;
        List<MediaSession.QueueItem> items = new ArrayList<>();
        // The covers of this song and the next few, downloaded now while the music plays: when the next song
        // starts, the car finds its picture on the phone and shows it at once.
        List<String> ahead = new ArrayList<>();
        ahead.add(MusicService.art);
        try {
            JSONArray q = new JSONArray(MusicService.queue.isEmpty() ? "[]" : MusicService.queue);
            for (int i = 0; i < q.length() && items.size() < 60; i++) {
                JSONObject o = q.optJSONObject(i);
                if (o == null) continue;
                MediaDescription.Builder d = new MediaDescription.Builder()
                    .setMediaId("q|" + o.optLong("i"))
                    .setTitle(o.optString("title"))
                    .setSubtitle(o.optString("artist"));
                Uri u = SahraArtProvider.uri(c, o.optString("art"));
                if (u != null) d.setIconUri(u);
                items.add(new MediaSession.QueueItem(d.build(), o.optLong("i")));
                if (ahead.size() < 5) ahead.add(o.optString("art"));
            }
        } catch (Exception ignored) {}
        SahraArtProvider.prefetch(c, ahead);
        s.setQueue(items.isEmpty() ? null : items);
        s.setQueueTitle(MusicService.from.isEmpty() ? SahraCarService.label(c, "upNext", "Up next") : MusicService.from);
    }

    /** Music closed: keep the last song showing in the car, paused, with Play to start it again. */
    static void stopped() {
        queueSig = "";
        if (session == null) return;
        session.setQueue(null);
        idle();
    }
}
