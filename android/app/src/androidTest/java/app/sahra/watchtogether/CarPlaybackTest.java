package app.sahra.watchtogether;

import static org.junit.Assert.assertTrue;

import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.os.SystemClock;
import android.support.v4.media.MediaBrowserCompat;
import android.support.v4.media.MediaMetadataCompat;
import android.support.v4.media.session.MediaControllerCompat;
import android.support.v4.media.session.PlaybackStateCompat;
import android.util.Log;

import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;

import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;
import org.junit.runner.RunWith;

import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.function.BooleanSupplier;

/**
 * Android Auto, end to end: the running app (page and Android's player), driven only through the media session
 * the car drives. Songs come from YouTube, so it needs the internet; run it on a test device or emulator.
 * One journey, because each step starts where the last one left the player.
 */
@RunWith(AndroidJUnit4.class)
public class CarPlaybackTest {
    private static final String TAG = "CarE2E";
    private MediaControllerCompat car;
    private final StringBuilder failures = new StringBuilder();

    private static void onMain(Runnable r) { InstrumentationRegistry.getInstrumentation().runOnMainSync(r); }

    private long step(String name, long timeoutMs, BooleanSupplier ok) {
        long from = SystemClock.elapsedRealtime();
        boolean passed = false;
        while (!passed && SystemClock.elapsedRealtime() - from < timeoutMs) {
            passed = ok.getAsBoolean();
            if (!passed) SystemClock.sleep(100);
        }
        long took = SystemClock.elapsedRealtime() - from;
        Log.i(TAG, (passed ? "PASS " : "FAIL ") + name + " (" + took + " ms) " + describe());
        if (!passed) failures.append(name).append(" [").append(describe()).append("]; ");
        return took;
    }

    private String describe() {
        PlaybackStateCompat s = car.getPlaybackState();
        return "state=" + (s == null ? "none" : s.getState()) + " pos=" + position() + " title=" + title()
            + (s != null && s.getErrorMessage() != null ? " error=" + s.getErrorMessage() : "");
    }

    private int state() { PlaybackStateCompat s = car.getPlaybackState(); return s == null ? 0 : s.getState(); }
    private boolean playing() { return state() == PlaybackStateCompat.STATE_PLAYING; }
    private boolean paused() { return state() == PlaybackStateCompat.STATE_PAUSED; }

    private long position() {
        PlaybackStateCompat s = car.getPlaybackState();
        if (s == null) return -1;
        long p = s.getPosition();
        if (s.getState() == PlaybackStateCompat.STATE_PLAYING) p += (long) ((SystemClock.elapsedRealtime() - s.getLastPositionUpdateTime()) * s.getPlaybackSpeed());
        return p;
    }

    private String title() {
        MediaMetadataCompat m = car.getMetadata();
        return m == null ? "" : String.valueOf(m.getString(MediaMetadataCompat.METADATA_KEY_TITLE));
    }

    private static JSONObject song(String vid, String title) throws Exception {
        return new JSONObject().put("videoId", vid).put("title", title).put("artist", "Artist " + title)
            .put("art", "https://i.ytimg.com/vi/" + vid + "/hqdefault.jpg");
    }

    @Test
    public void drive() throws Exception {
        Context app = InstrumentationRegistry.getInstrumentation().getTargetContext();
        long launched = SystemClock.elapsedRealtime();
        app.startActivity(new Intent(app, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        while (!SahraSession.pageAlive() && SystemClock.elapsedRealtime() - launched < 90000) SystemClock.sleep(200);
        assertTrue("the page never listened for the car", SahraSession.pageAlive());
        Log.i(TAG, "page ready for the car after " + (SystemClock.elapsedRealtime() - launched) + " ms");
        SystemClock.sleep(9000); // the page sends its own library once after starting

        JSONArray liked = new JSONArray().put(song("dQw4w9WgXcQ", "One")).put(song("9bZkp7q19f0", "Two")).put(song("kJQP7kiw5Fk", "Three"));
        SahraCarService.save(app, new JSONObject().put("liked", liked));
        CountDownLatch up = new CountDownLatch(1);
        final MediaBrowserCompat[] b = new MediaBrowserCompat[1];
        onMain(() -> {
            b[0] = new MediaBrowserCompat(app, new ComponentName(app, SahraCarService.class), new MediaBrowserCompat.ConnectionCallback() {
                @Override public void onConnected() { up.countDown(); }
            }, null);
            b[0].connect();
        });
        assertTrue(up.await(10, TimeUnit.SECONDS));
        car = new MediaControllerCompat(app, b[0].getSessionToken());
        MediaControllerCompat.TransportControls t = car.getTransportControls();

        t.playFromMediaId(mediaId(b[0], "liked", 1), null);
        step("tap a liked song: it plays", 40000, () -> playing() && title().equals("One") && position() > 1500);
        step("metadata has artist, duration, art and source", 10000, () -> {
            MediaMetadataCompat m = car.getMetadata();
            return m != null && m.getString(MediaMetadataCompat.METADATA_KEY_ARTIST).contains("Artist One")
                && m.getLong(MediaMetadataCompat.METADATA_KEY_DURATION) > 100000
                && m.getString(MediaMetadataCompat.METADATA_KEY_ALBUM_ART_URI) != null
                && m.getString(MediaMetadataCompat.METADATA_KEY_ALBUM) != null;
        });
        step("up next shows the rest of the list", 10000, () -> car.getQueue() != null && car.getQueue().size() == 3);

        t.pause();
        step("pause", 3000, this::paused);
        long held = position();
        SystemClock.sleep(2000);
        step("position holds while paused", 1000, () -> Math.abs(position() - held) < 1000);
        t.play();
        step("play resumes where it was", 5000, () -> playing() && position() >= held - 1000 && position() < held + 6000);

        t.seekTo(60000);
        step("seek forward", 10000, () -> playing() && position() >= 60000 && position() < 72000);
        t.seekTo(10000);
        step("seek back", 10000, () -> playing() && position() >= 10000 && position() < 22000);

        t.skipToNext();
        step("next", 30000, () -> playing() && title().equals("Two") && position() < 20000);
        t.skipToNext();
        step("next again", 30000, () -> playing() && title().equals("Three"));
        SystemClock.sleep(5000);
        t.skipToPrevious();
        step("previous after 4 s restarts the song", 10000, () -> title().equals("Three") && position() < 4000);
        t.skipToPrevious();
        step("previous at the start goes to the song before", 30000, () -> playing() && title().equals("Two"));

        // rapid presses: the last one wins and the title matches what plays
        t.skipToNext(); SystemClock.sleep(150); t.skipToPrevious(); SystemClock.sleep(150); t.skipToNext();
        step("rapid next/previous/next settles", 30000, () -> playing() && title().equals("Three"));
        SystemClock.sleep(3000);
        step("still the same song 3 s later", 1000, () -> playing() && title().equals("Three"));

        t.skipToQueueItem(queueId("One"));
        step("jump from up next", 30000, () -> playing() && title().equals("One"));

        t.sendCustomAction("repeat", null);
        step("repeat button changes its state", 5000, () -> label("repeat").toLowerCase().contains("all") || label("repeat").contains("الكل"));
        t.sendCustomAction("repeat", null);
        SystemClock.sleep(500);
        t.seekTo(Math.max(0, car.getMetadata().getLong(MediaMetadataCompat.METADATA_KEY_DURATION) - 4000));
        SystemClock.sleep(1500);
        step("repeat one: the song starts over at its end", 30000, () -> playing() && title().equals("One") && position() < 30000);
        t.sendCustomAction("repeat", null); // off
        SystemClock.sleep(1000);
        t.seekTo(Math.max(0, car.getMetadata().getLong(MediaMetadataCompat.METADATA_KEY_DURATION) - 4000));
        step("end of a song: the next one starts by itself", 40000, () -> playing() && !title().equals("One") && position() < 30000);
        String after = title();

        // another app takes the sound for a moment (a navigation prompt, a call)
        AudioManager am = app.getSystemService(AudioManager.class);
        AudioFocusRequest short_ = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT)
            .setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_VOICE_COMMUNICATION).build())
            .setOnAudioFocusChangeListener(c -> {}).build();
        am.requestAudioFocus(short_);
        step("short interruption: not playing over it", 5000, () -> !playing());
        SystemClock.sleep(3000);
        am.abandonAudioFocusRequest(short_);
        step("short interruption over: plays again by itself", 8000, () -> playing() && title().equals(after));

        // pause pressed during an interruption must stick
        am.requestAudioFocus(short_);
        SystemClock.sleep(1500);
        t.pause();
        SystemClock.sleep(1500);
        am.abandonAudioFocusRequest(short_);
        SystemClock.sleep(3000);
        step("paused during an interruption stays paused", 1000, this::paused);
        t.play();
        step("play after that", 8000, this::playing);

        AudioFocusRequest forGood = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
            .setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).build())
            .setOnAudioFocusChangeListener(c -> {}).build();
        am.requestAudioFocus(forGood);
        step("another player takes over: paused", 5000, this::paused);
        am.abandonAudioFocusRequest(forGood);
        SystemClock.sleep(3000);
        step("and stays paused", 1000, this::paused);

        t.playFromSearch("Amr Diab Tamally Maak", null);
        step("voice: play by name", 40000, () -> playing() && !title().equals(after) && position() > 500);
        String found = title();
        t.playFromSearch("", null);
        step("voice: play music (no name) keeps playing", 8000, () -> playing() && title().equals(found));

        t.stop();
        step("stop: not playing, session says stopped", 8000, () -> state() == PlaybackStateCompat.STATE_STOPPED);
        t.play();
        step("play after stop starts the last song", 40000, () -> playing() && position() > 500);

        t.stop();
        SystemClock.sleep(1000);
        onMain(() -> b[0].disconnect());
        assertTrue(failures.toString(), failures.length() == 0);
    }

    private long queueId(String title) {
        if (car.getQueue() != null) for (android.support.v4.media.session.MediaSessionCompat.QueueItem q : car.getQueue())
            if (title.contentEquals(String.valueOf(q.getDescription().getTitle()))) return q.getQueueId();
        return 0;
    }

    private String label(String action) {
        PlaybackStateCompat s = car.getPlaybackState();
        if (s != null) for (PlaybackStateCompat.CustomAction a : s.getCustomActions()) if (a.getAction().equals(action)) return String.valueOf(a.getName());
        return "";
    }

    /** The id the car would tap: child number i of a tab (0 is the Shuffle row). */
    private static String mediaId(MediaBrowserCompat browser, String parent, int i) throws Exception {
        CountDownLatch done = new CountDownLatch(1);
        final String[] id = { null };
        onMain(() -> browser.subscribe(parent, new MediaBrowserCompat.SubscriptionCallback() {
            @Override public void onChildrenLoaded(String p, java.util.List<MediaBrowserCompat.MediaItem> items) {
                if (items.size() > i) id[0] = items.get(i).getMediaId();
                done.countDown();
            }
        }));
        assertTrue(done.await(10, TimeUnit.SECONDS));
        return id[0];
    }
}
