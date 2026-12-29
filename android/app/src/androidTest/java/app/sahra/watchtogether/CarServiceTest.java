package app.sahra.watchtogether;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import android.content.ComponentName;
import android.content.Context;
import android.media.session.PlaybackState;
import android.os.Bundle;
import android.os.ParcelFileDescriptor;
import android.os.SystemClock;
import android.support.v4.media.MediaBrowserCompat;
import android.support.v4.media.MediaBrowserCompat.MediaItem;
import android.util.Log;

import androidx.media.MediaBrowserServiceCompat;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;

import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;

import java.io.File;
import java.lang.reflect.Method;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

/**
 * Android Auto: connects to SahraCarService with the same media browser the car uses, against the real service,
 * session and library file. The page is stood in for by a listener, so these tests say nothing about playback.
 */
@RunWith(AndroidJUnit4.class)
public class CarServiceTest {
    private Context app;
    private MediaBrowserCompat browser;
    private byte[] savedLibrary;
    private final List<String[]> sent = new ArrayList<>();

    private static void onMain(Runnable r) { InstrumentationRegistry.getInstrumentation().runOnMainSync(r); }

    @Before
    public void connect() throws Exception {
        app = InstrumentationRegistry.getInstrumentation().getTargetContext();
        File f = new File(app.getFilesDir(), "car-library.json");
        savedLibrary = f.exists() ? java.nio.file.Files.readAllBytes(f.toPath()) : null;
        save(library(3));
        CountDownLatch up = new CountDownLatch(1);
        onMain(() -> {
            browser = new MediaBrowserCompat(app, new ComponentName(app, SahraCarService.class), new MediaBrowserCompat.ConnectionCallback() {
                @Override public void onConnected() { up.countDown(); }
            }, null);
            browser.connect();
        });
        assertTrue("car service did not connect", up.await(10, TimeUnit.SECONDS));
    }

    @After
    public void restore() throws Exception {
        pageGone();
        onMain(() -> browser.disconnect());
        File f = new File(app.getFilesDir(), "car-library.json");
        if (savedLibrary != null) java.nio.file.Files.write(f.toPath(), savedLibrary);
        else f.delete();
    }

    // ---------- helpers ----------

    private static JSONObject song(String vid) throws Exception {
        return new JSONObject().put("videoId", vid).put("title", "Title " + vid).put("artist", "مطرب " + vid)
            .put("art", "https://i.ytimg.com/vi/" + vid + "xxxxxx/hqdefault.jpg");
    }

    private static JSONArray songs(String prefix, int n) throws Exception {
        JSONArray a = new JSONArray();
        for (int i = 0; i < n; i++) a.put(song(prefix + i));
        return a;
    }

    private static JSONObject playlist(String id, int n) throws Exception {
        return new JSONObject().put("id", id).put("name", "List " + id).put("songs", songs(id + "-", n));
    }

    private static JSONObject library(int n) throws Exception {
        return new JSONObject()
            .put("home", new JSONArray().put(new JSONObject().put("title", "Again").put("songs", songs("home", n))))
            .put("liked", songs("liked", n))
            .put("playlists", new JSONArray().put(playlist("a", n)).put(playlist("b", n)))
            .put("recent", songs("recent", n));
    }

    private void save(JSONObject l) { SahraCarService.save(app, l); }

    private List<MediaItem> children(String parent) throws Exception {
        CountDownLatch done = new CountDownLatch(1);
        List<MediaItem> out = new ArrayList<>();
        MediaBrowserCompat.SubscriptionCallback cb = new MediaBrowserCompat.SubscriptionCallback() {
            @Override public void onChildrenLoaded(String id, List<MediaItem> items) { out.addAll(items); done.countDown(); }
            @Override public void onError(String id) { done.countDown(); }
        };
        onMain(() -> browser.subscribe(parent, cb));
        assertTrue("no answer for " + parent, done.await(15, TimeUnit.SECONDS));
        onMain(() -> browser.unsubscribe(parent, cb));
        return out;
    }

    private void pageUp() {
        MusicService.listener = (action, ms, arg) -> sent.add(new String[] { action, arg });
        SahraWake.pageReady = true;
    }

    private void pageGone() {
        MusicService.listener = null;
        SahraWake.pageReady = false;
    }

    /** The videoId a tap on this car item would play now, or null when it plays nothing. */
    private String tapped(String mediaId) throws Exception {
        String r = SahraCarService.resolve(app, mediaId);
        if (r == null) return null;
        JSONObject s = new JSONObject(r).optJSONObject("song");
        return s == null ? null : s.optString("videoId");
    }

    // ---------- browsing ----------

    @Test
    public void rootHasFourBrowsableTabs() throws Exception {
        List<MediaItem> tabs = children(browser.getRoot());
        assertEquals(4, tabs.size());
        for (MediaItem t : tabs) assertTrue(t.isBrowsable());
    }

    @Test
    public void everyTabAndPlaylistListsItsSongs() throws Exception {
        assertEquals(3, children("home").size());
        assertEquals("shuffle row + songs", 4, children("liked").size());
        assertEquals(3, children("recent").size());
        List<MediaItem> pls = children("playlists");
        assertEquals(2, pls.size());
        assertEquals(4, children(pls.get(0).getMediaId()).size());
    }

    @Test
    public void emptyLibraryLoadsWithoutError() throws Exception {
        save(new JSONObject());
        assertEquals(4, children(browser.getRoot()).size());
        for (String p : new String[] { "home", "liked", "playlists", "recent" }) assertTrue(children(p).isEmpty());
    }

    @Test
    public void largeLibraryReachesTheCar() throws Exception {
        save(new JSONObject().put("liked", songs("liked", 300)).put("playlists", new JSONArray().put(playlist("big", 1000))));
        long t = SystemClock.elapsedRealtime();
        assertEquals(301, children("liked").size());
        Log.i("CarPerf", "liked 300: " + (SystemClock.elapsedRealtime() - t) + " ms");
        String big = children("playlists").get(0).getMediaId();
        t = SystemClock.elapsedRealtime();
        assertEquals(1001, children(big).size());
        Log.i("CarPerf", "playlist 1000: " + (SystemClock.elapsedRealtime() - t) + " ms");
    }

    @Test
    public void unknownAppIsRefused() {
        onMain(() -> {
            MediaBrowserServiceCompat.BrowserRoot r = SahraCarService.instance.onGetRoot("com.example.stranger", 10999, new Bundle());
            assertNull("a stranger must get no root, so no session token", r);
        });
    }

    // ---------- a tap plays what the car showed ----------

    @Test
    public void tapAfterPlaylistsMovedPlaysTheShownSong() throws Exception {
        String list = children("playlists").get(0).getMediaId();   // playlist "a"
        String item = children(list).get(2).getMediaId();           // its second song, a-1
        JSONObject l = library(3);
        l.put("playlists", new JSONArray().put(playlist("b", 3)).put(playlist("a", 3)));
        save(l);
        assertEquals("a-1", tapped(item));
    }

    @Test
    public void tapAfterASongWasLikedPlaysTheShownSong() throws Exception {
        String item = children("liked").get(1).getMediaId();        // liked0
        JSONObject l = library(3);
        JSONArray liked = new JSONArray().put(song("fresh"));
        for (int i = 0; i < 3; i++) liked.put(song("liked" + i));
        save(l.put("liked", liked));
        assertEquals("liked0", tapped(item));
    }

    @Test
    public void tapAfterRecentMovedPlaysTheShownSong() throws Exception {
        String item = children("recent").get(1).getMediaId();       // recent1
        save(library(3).put("recent", new JSONArray().put(song("recent2")).put(song("recent0")).put(song("recent1"))));
        assertEquals("recent1", tapped(item));
    }

    @Test
    public void garbageIdsPlayNothing() {
        for (String id : new String[] { "", "liked", "liked|x", "liked|x|99", "pl|nope|x|0", "home|7|x|0", "q|x", "nope|1" }) {
            String r = SahraCarService.resolve(app, id);
            assertNull(id, r);
        }
    }

    @Test
    public void aSongThatLeftTheListPlaysNothingElse() throws Exception {
        String item = children("liked").get(1).getMediaId();
        save(library(3).put("liked", songs("other", 3)));
        assertNull(SahraCarService.resolve(app, item));
    }

    @Test
    public void twoCopiesOfASongKeepTheirPlaces() throws Exception {
        save(new JSONObject().put("liked", new JSONArray().put(song("x")).put(song("y")).put(song("x"))));
        String second = children("liked").get(3).getMediaId(); // after the Shuffle row
        assertEquals(2, new JSONObject(SahraCarService.resolve(app, second)).getInt("index"));
    }

    @Test
    public void voiceSearchThatFindsNothingSaysSo() {
        pageUp();
        onMain(() -> {
            SahraSession.idle();
            SahraSession.get(app).getController().getTransportControls().playFromSearch("zzzz", null);
        });
        SystemClock.sleep(500);
        assertEquals(PlaybackState.STATE_CONNECTING, state().getState());
        onMain(() -> SahraSession.searchOver(true));
        assertEquals(PlaybackState.STATE_ERROR, state().getState());
        assertNotNull(state().getErrorMessage());
    }

    // ---------- search ----------

    private List<MediaItem> answered;

    private CountDownLatch search(String q) {
        CountDownLatch done = new CountDownLatch(1);
        onMain(() -> browser.search(q, null, new MediaBrowserCompat.SearchCallback() {
            @Override public void onSearchResult(String query, Bundle extras, List<MediaItem> items) { answered = items; done.countDown(); }
            @Override public void onError(String query, Bundle extras) { done.countDown(); }
        }));
        return done;
    }

    /** The page's answer, as SahraNative.carSearchResult hands it over. */
    private void pageAnswers(String query, JSONArray found) {
        onMain(() -> {
            try {
                for (Method m : SahraCarService.class.getDeclaredMethods()) {
                    if (!m.getName().equals("answerSearch")) continue;
                    m.setAccessible(true);
                    if (m.getParameterTypes().length == 2) m.invoke(SahraCarService.instance, query, found);
                    else m.invoke(SahraCarService.instance, found);
                    return;
                }
            } catch (Exception e) { throw new AssertionError(e); }
        });
    }

    @Test
    public void searchGivesPlayableResults() throws Exception {
        pageUp();
        CountDownLatch done = search("عمرو دياب mix");
        SystemClock.sleep(500);
        assertEquals("carSearch", sent.get(0)[0]);
        pageAnswers("عمرو دياب mix", songs("s", 2));
        assertTrue(done.await(5, TimeUnit.SECONDS));
        assertEquals(2, answered.size());
        assertTrue(answered.get(0).isPlayable());
    }

    @Test
    public void lateAnswerToAnOldSearchIsNotShownForTheNewOne() throws Exception {
        pageUp();
        search("alpha");
        SystemClock.sleep(300);
        answered = null;
        CountDownLatch beta = search("beta");
        SystemClock.sleep(300);
        pageAnswers("alpha", songs("alpha", 2));
        assertTrue("beta answered with alpha's songs", !beta.await(1, TimeUnit.SECONDS));
        pageAnswers("beta", songs("beta", 1));
        assertTrue(beta.await(5, TimeUnit.SECONDS));
        assertEquals(1, answered.size());
    }

    // ---------- session state ----------

    private PlaybackState state() { return SahraSession.get(app).getController().getPlaybackState(); }

    @Test
    public void pauseWithSahraClosedShowsNoError() {
        pageGone();
        onMain(() -> { SahraSession.idle(); SahraSession.send("pause", -1, null); SahraSession.send("close", -1, null); });
        assertTrue("pause/stop with nothing playing became an error", state().getState() != PlaybackState.STATE_ERROR);
    }

    @Test
    public void idleSessionOffersPlayAndSearch() {
        onMain(SahraSession::idle);
        long a = state().getActions();
        assertTrue((a & PlaybackState.ACTION_PLAY) != 0);
        assertTrue((a & PlaybackState.ACTION_PLAY_FROM_SEARCH) != 0);
        assertTrue((a & PlaybackState.ACTION_PLAY_FROM_MEDIA_ID) != 0);
        assertNotNull(SahraSession.get(app).getSessionToken());
    }

    // ---------- artwork ----------

    @Test
    public void coversAreContentAddressesAndOtherHostsAreRefused() throws Exception {
        assertEquals("content", children("liked").get(1).getDescription().getIconUri().getScheme());
        assertNull(SahraArtProvider.uri(app, "https://evil.example/x.jpg"));
        assertNull(SahraArtProvider.uri(app, "http://i.ytimg.com/vi/aaaaaaaaaaa/hqdefault.jpg"));
        assertNull(SahraArtProvider.uri(app, "file:///data/local/tmp/x.jpg"));
    }
}
