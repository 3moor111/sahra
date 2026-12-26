package app.sahra.watchtogether;

import android.app.UiModeManager;
import android.content.Context;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.os.Bundle;
import android.view.View;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.WebSettings;
import android.webkit.WebView;

import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    /** True in Sahra TV, the separate Android TV app (app.sahra.watchtogether.tv, and .tv.test for testing). */
    static boolean isTvApp(Context c) {
        String p = c.getPackageName();
        return p.endsWith(".tv") || p.contains(".tv.");
    }

    /** True on Android TV / Google TV (and TV boxes that declare leanback), and always in Sahra TV. */
    static boolean isTv(Context c) {
        if (isTvApp(c)) return true;
        UiModeManager ui = (UiModeManager) c.getSystemService(Context.UI_MODE_SERVICE);
        if (ui != null && ui.getCurrentModeType() == Configuration.UI_MODE_TYPE_TELEVISION) return true;
        PackageManager pm = c.getPackageManager();
        return pm.hasSystemFeature(PackageManager.FEATURE_LEANBACK) || !pm.hasSystemFeature(PackageManager.FEATURE_TOUCHSCREEN);
    }

    @Override
    public void onCreate(Bundle savedInstanceState) {
        Diag.init(this);
        SahraWidgets.takeIntent(getIntent()); // opened from a home screen widget: the page asks for it once loaded
        SahraWake.activity = new java.lang.ref.WeakReference<>(this); // the car may open Sahra, then send it back
        registerPlugin(SahraNative.class);
        registerPlugin(SahraWeb.class);
        registerPlugin(SahraScreen.class);
        registerPlugin(SahraOffline.class);
        super.onCreate(savedInstanceState);

        WebView wv = getBridge().getWebView();
        WebSettings s = wv.getSettings();
        // The page reads this before anything else loads, to pick the TV or touch layout.
        s.setUserAgentString(s.getUserAgentString() + (isTv(this) ? " SahraAndroid SahraTV" : " SahraAndroid") + (isTvApp(this) ? " SahraTVApp" : ""));
        if (isTvApp(this)) {
            // Sahra TV lays its screens out on a 1280x720 canvas (tv/tv.js sets the page's width) and the web
            // view scales that canvas to the real screen, whatever its resolution and density.
            s.setUseWideViewPort(true);
            s.setLoadWithOverviewMode(true);
            s.setSupportZoom(false);
            s.setBuiltInZoomControls(false);
        }
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setTextZoom(100); // Sahra scales its own text; the system font size would break the layout
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        CookieManager.getInstance().setAcceptThirdPartyCookies(wv, true);
        // IPTV servers rarely allow other sites to read their streams: fetch them natively (see MediaProxy).
        getBridge().setWebViewClient(new SahraWebViewClient(getBridge()));
        wv.setBackgroundColor(0xFF121216);
        if (isTv(this)) { wv.setFocusable(true); wv.setFocusableInTouchMode(true); wv.requestFocus(); }
        immersive();
    }

    @Override
    protected void onNewIntent(android.content.Intent intent) {
        super.onNewIntent(intent);
        if (SahraWidgets.takeIntent(intent) && SahraNative.instance != null) SahraNative.instance.widgetTapped();
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) immersive();
    }

    @Override
    public void onPause() {
        super.onPause();
        CookieManager.getInstance().flush(); // keep website logins
    }

    /** Full screen like a video app: the status and navigation bars slide in on a swipe and hide again. */
    void immersive() {
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        WindowInsetsControllerCompat c = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        c.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        c.hide(WindowInsetsCompat.Type.systemBars());
        if (android.os.Build.VERSION.SDK_INT >= 28) {
            getWindow().getAttributes().layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
        }
    }
}
