package app.sahra.watchtogether;

import android.content.Context;
import android.util.AttributeSet;
import android.view.View;
import com.getcapacitor.CapacitorWebView;

/**
 * Sahra's own page (the one Capacitor shows), used in place of CapacitorWebView through
 * res/layout/capacitor_bridge_layout_main.xml.
 *
 * While a song is loaded (the music service runs), the page is told its window is still showing when
 * Sahra goes to the background or the screen turns off, exactly as the YouTube player view is in
 * SahraWeb.Site. Without this Chromium treats the page as hidden and slows its timers to once a minute
 * after a few minutes, so Next and Previous on the lock screen or in the notification reached the page
 * but the next song's player was never placed or started until Sahra was opened again.
 */
public class SahraMainWebView extends CapacitorWebView {
    public SahraMainWebView(Context context, AttributeSet attrs) { super(context, attrs); }

    private static boolean keepAwake() { return MusicService.instance != null; }

    @Override
    protected void onWindowVisibilityChanged(int visibility) {
        if (visibility != View.VISIBLE && keepAwake()) { super.onWindowVisibilityChanged(View.VISIBLE); return; }
        super.onWindowVisibilityChanged(visibility);
    }

    @Override
    public int getWindowVisibility() {
        int v = super.getWindowVisibility();
        return v != View.VISIBLE && keepAwake() ? View.VISIBLE : v;
    }
}
