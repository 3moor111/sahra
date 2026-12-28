package app.sahra.watchtogether;

import android.app.UiModeManager;
import android.content.Context;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.os.Bundle;
import android.view.View;
import android.view.ViewGroup;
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
        if (isTvApp(this)) { tv(wv); if (tooOld()) return; }
        immersive();
    }

    // ---------- Sahra TV only ----------

    /** Why the page was started again: "memory" or "crash"; "" for a normal start. The page asks once (tv/tv.js). */
    private static String restarted = "";
    private static final java.util.ArrayDeque<Long> restarts = new java.util.ArrayDeque<>();

    private static final class TvHost {
        @android.webkit.JavascriptInterface
        public String takeRestart() { String r = restarted; restarted = ""; return r; }
    }

    private void tv(WebView wv) {
        wv.addJavascriptInterface(new TvHost(), "SahraTVHost");
        // A TV box has little memory, and Android closes the process that draws web pages when it runs short.
        // Unanswered, that closes Sahra with no message. Instead the screen is made again and the page says why.
        getBridge().addWebViewListener(new com.getcapacitor.WebViewListener() {
            @Override
            public boolean onRenderProcessGone(WebView view, android.webkit.RenderProcessGoneDetail d) {
                Diag.log("Sahra's page " + (d.didCrash() ? "crashed" : "was closed by Android to free memory"));
                long now = android.os.SystemClock.elapsedRealtime();
                while (!restarts.isEmpty() && now - restarts.peek() > 120000) restarts.poll();
                if (restarts.size() >= 3) return false; // it cannot stay up: let Android close the app, not loop for ever
                restarts.add(now);
                restarted = d.didCrash() ? "crash" : "memory";
                if (!isFinishing() && !isDestroyed()) new android.os.Handler(android.os.Looper.getMainLooper()).post(MainActivity.this::recreate);
                return true;
            }
        });
    }

    /** The oldest web view Sahra's screens can run on (they need Chrome 88). */
    private static final int OLDEST_WEBVIEW = 88;

    /** A TV whose web view was never updated cannot read Sahra's page at all and showed an empty screen. Say what
     *  to do instead, with a button that opens the store on the right page. */
    private boolean tooOld() {
        java.util.regex.Matcher m = java.util.regex.Pattern.compile("Chrome/(\\d+)").matcher(WebSettings.getDefaultUserAgent(this));
        int have = m.find() ? Integer.parseInt(m.group(1)) : OLDEST_WEBVIEW;
        if (have >= OLDEST_WEBVIEW) return false;
        Diag.log("web view too old: " + have);
        float d = getResources().getDisplayMetrics().density;
        android.widget.LinearLayout box = new android.widget.LinearLayout(this);
        box.setOrientation(android.widget.LinearLayout.VERTICAL);
        box.setGravity(android.view.Gravity.CENTER);
        box.setBackgroundColor(0xFF121216);
        box.setPadding((int) (60 * d), (int) (30 * d), (int) (60 * d), (int) (30 * d));
        android.widget.TextView text = new android.widget.TextView(this);
        text.setText(getString(R.string.webview_too_old, have));
        text.setTextColor(0xFFFFFFFF);
        text.setTextSize(20);
        text.setGravity(android.view.Gravity.CENTER);
        text.setLineSpacing(0, 1.3f);
        box.addView(text);
        android.widget.Button go = new android.widget.Button(this);
        go.setText(R.string.webview_update);
        go.setOnClickListener((v) -> {
            try { startActivity(new android.content.Intent(android.content.Intent.ACTION_VIEW, android.net.Uri.parse("market://details?id=com.google.android.webview"))); }
            catch (Exception e) { android.widget.Toast.makeText(this, R.string.webview_no_store, android.widget.Toast.LENGTH_LONG).show(); }
        });
        android.widget.LinearLayout.LayoutParams lp = new android.widget.LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.topMargin = (int) (24 * d);
        box.addView(go, lp);
        setContentView(box);
        go.requestFocus();
        return true;
    }

    /** Keys go to the view that has the focus. When a website's view closes, or a system window was in front, it can
     *  be that none has it: then Android uses up the next press only to choose one, and OK does nothing at all. */
    private void keepFocus() {
        if (!isTvApp(this) || getBridge() == null) return;
        View f = getCurrentFocus();
        WebView wv = getBridge().getWebView();
        if (wv != null && wv.isShown() && (f == null || !f.isShown())) wv.requestFocus();
    }

    @Override
    public boolean dispatchKeyEvent(android.view.KeyEvent e) {
        if (isTvApp(this) && SahraWeb.fullKey(e)) return true;
        if (e.getAction() == android.view.KeyEvent.ACTION_DOWN) keepFocus();
        return super.dispatchKeyEvent(e);
    }

    @Override
    protected void onNewIntent(android.content.Intent intent) {
        super.onNewIntent(intent);
        if (SahraWidgets.takeIntent(intent) && SahraNative.instance != null) SahraNative.instance.widgetTapped();
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) { immersive(); keepFocus(); }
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
