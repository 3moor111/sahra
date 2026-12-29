package app.sahra.watchtogether;

import static org.junit.Assert.assertTrue;

import android.content.Context;
import android.media.session.PlaybackState;
import android.os.SystemClock;
import android.util.Log;

import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;

import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.FixMethodOrder;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.junit.runners.MethodSorters;

/**
 * A tap in the car while Sahra is closed, with the phone's screen off. Run it alone: it needs a process in which
 * the app's screen was never opened. It changes "Display over other apps" for the app under test.
 */
@RunWith(AndroidJUnit4.class)
@FixMethodOrder(MethodSorters.NAME_ASCENDING)
public class CarColdStartTest {
    private final Context app = InstrumentationRegistry.getInstrumentation().getTargetContext();

    private void shell(String cmd) throws Exception {
        android.os.ParcelFileDescriptor f = InstrumentationRegistry.getInstrumentation().getUiAutomation().executeShellCommand(cmd);
        try (java.io.InputStream in = new android.os.ParcelFileDescriptor.AutoCloseInputStream(f)) { while (in.read() >= 0) { /* wait */ } }
    }

    private PlaybackState state() { return SahraSession.get(app).getController().getPlaybackState(); }

    private String tap() throws Exception {
        SahraCarService.save(app, new JSONObject().put("liked", new JSONArray().put(new JSONObject()
            .put("videoId", "dQw4w9WgXcQ").put("title", "One").put("artist", "A").put("art", ""))));
        InstrumentationRegistry.getInstrumentation().runOnMainSync(() ->
            SahraSession.get(app).getController().getTransportControls().playFromMediaId("liked|dQw4w9WgXcQ|0", null));
        return "liked";
    }

    private boolean await(int wanted, long ms) {
        long from = SystemClock.elapsedRealtime();
        while (SystemClock.elapsedRealtime() - from < ms) {
            if (state().getState() == wanted) return true;
            SystemClock.sleep(100);
        }
        return false;
    }

    @Test
    public void a_withoutPermissionTheCarSaysWhatToDo() throws Exception {
        shell("appops set " + app.getPackageName() + " SYSTEM_ALERT_WINDOW deny");
        tap();
        assertTrue("no error state", await(PlaybackState.STATE_ERROR, 8000));
        assertTrue(String.valueOf(state().getErrorMessage()).length() > 10);
    }

    @Test
    public void b_withPermissionTheSongStartsByItself() throws Exception {
        shell("appops set " + app.getPackageName() + " SYSTEM_ALERT_WINDOW allow");
        shell("input keyevent 223"); // screen off
        SystemClock.sleep(2000);
        try {
            long from = SystemClock.elapsedRealtime();
            tap();
            boolean playing = await(PlaybackState.STATE_PLAYING, 45000);
            Log.i("CarE2E", (playing ? "PASS" : "FAIL") + " cold start, screen off (" + (SystemClock.elapsedRealtime() - from) + " ms) state=" + state().getState() + " error=" + state().getErrorMessage());
            assertTrue("state " + state().getState() + " " + state().getErrorMessage(), playing);
            long p = state().getPosition();
            SystemClock.sleep(20000);
            assertTrue("stopped with the screen off", state().getState() == PlaybackState.STATE_PLAYING);
            long[] now = { 0 };
            InstrumentationRegistry.getInstrumentation().runOnMainSync(() -> now[0] = SahraPlayer.positionMs());
            assertTrue("position " + now[0] + " from " + p, now[0] > p + 15000);
        } finally {
            InstrumentationRegistry.getInstrumentation().runOnMainSync(() -> SahraSession.get(app).getController().getTransportControls().stop());
            shell("input keyevent 224");
        }
    }
}
