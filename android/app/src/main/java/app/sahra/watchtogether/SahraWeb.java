package app.sahra.watchtogether;

import android.annotation.SuppressLint;
import android.content.Context;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.Message;
import android.view.KeyEvent;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import androidx.webkit.WebViewCompat;
import androidx.webkit.WebSettingsCompat;
import androidx.webkit.WebViewFeature;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONArray;

import java.io.ByteArrayInputStream;
import java.util.Collections;
import java.util.HashMap;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Pattern;

/**
 * Websites (YouTube, Netflix, any link) and YouTube's embedded player for Music, shown in native
 * Android WebViews laid over Sahra's page where the page's <webview> element sits. This stands in for
 * Electron's <webview>: the same sync script runs inside each site and talks to Sahra.
 */
@CapacitorPlugin(name = "SahraWeb")
public class SahraWeb extends Plugin {
    private final Map<String, Site> views = new HashMap<>();
    private FrameLayout layer;
    // A website's own fullscreen video (its player's fullscreen button): Android hands over a view to show full screen.
    private View fullView;
    private WebChromeClient.CustomViewCallback fullDone;
    private Integer turned; // how the screen was held before a full screen video turned it
    private String fullId;

    // A small built-in list of ad and tracking servers (the desktop app uses the full EasyList engine).
    private static final Pattern ADS = Pattern.compile("(^|\\.)(doubleclick\\.net|googlesyndication\\.com|googleadservices\\.com|adservice\\.google\\.com|"
        + "google-analytics\\.com|googletagservices\\.com|adnxs\\.com|adsrvr\\.org|amazon-adsystem\\.com|taboola\\.com|outbrain\\.com|criteo\\.com|criteo\\.net|"
        + "popads\\.net|popcash\\.net|propellerads\\.com|adsterra\\.com|exoclick\\.com|juicyads\\.com|trafficjunky\\.net|onclickads\\.net|clickadu\\.com|"
        + "hilltopads\\.net|a-ads\\.com|mgid\\.com|revcontent\\.com|zedo\\.com|pubmatic\\.com|rubiconproject\\.com|openx\\.net|smartadserver\\.com|"
        + "scorecardresearch\\.com|quantserve\\.com|moatads\\.com|adform\\.net|yieldmo\\.com|media\\.net|bidswitch\\.net|casalemedia\\.com|"
        + "sharethrough\\.com|teads\\.tv|33across\\.com|adcash\\.com|admaven\\.com|realsrv\\.com|tsyndicate\\.com|whos\\.amung\\.us)$");
    // "Play video only": plain video streams a page loads (not YouTube or the DRM services, which cannot play outside
    // their page), like the desktop app's sniffer in main.js.
    private static final Pattern YT = Pattern.compile("(^|[.])(youtube[.]com|youtube-nocookie[.]com)$");
    private static final Pattern NO_SNIFF = Pattern.compile("(^|[.])(googlevideo[.]com|youtube[.]com|ytimg[.]com|nflxvideo[.]net|netflix[.]com|primevideo[.]com|aiv-cdn[.]net|media-amazon[.]com|disneyplus[.]com|bamgrid[.]com|dssott[.]com|shahid[.]net|mbc[.]net)$");
    // The streaming platforms of the Streaming tab (and the sign-in site Prime Video uses).
    private static final Pattern STREAM = Pattern.compile("(^|[.])(netflix[.]com|mbc[.]net|shahid[.]net|osnplus[.]com|disneyplus[.]com|primevideo[.]com|amazon[.]com|watchit[.]com|yango[.]com|apple[.]com)$");
    private static final Pattern HLS =Pattern.compile("[.]m3u8$"), SEG = Pattern.compile("[.](ts|m4s|aac|key)$"), FILE = Pattern.compile("[.](mp4|webm|mkv)$");
    // A sound-only file (a site that sends picture and sound separately): played beside the picture.
    private static final Pattern AUDIO = Pattern.compile("[.](m4a|weba|opus|mp3|oga)$"), AUDIO_PART = Pattern.compile("(^|[/_.=-])(audio|aud|mp4a)([/_.=-]|[0-9]|$)");
    private static final Pattern AUTH = Pattern.compile("(^|\\.)(accounts\\.google\\.com|accounts\\.youtube\\.com|appleid\\.apple\\.com|facebook\\.com|login\\.live\\.com)$");

    private String script;
    // The desktop app's ad and adult-site rules (popup-policy.js), written by mobile/build-web.js.
    private Pattern adHosts;
    private String[] adultWords = new String[0];
    // Ready sites (Any link > Ready sites, popup-policy.js READY_SITES): { the site's own pages, its players and file hosts }.
    private final java.util.List<Pattern[]> readySites = new java.util.ArrayList<>();

    /** A whole file as text. Not InputStream.readAllBytes(): Android has it only since 13, and on an older TV the
     *  missing method is an Error, not an Exception, so it closed the app as it started. */
    private static String readText(java.io.InputStream in) throws java.io.IOException {
        java.io.ByteArrayOutputStream out = new java.io.ByteArrayOutputStream();
        byte[] b = new byte[16384];
        for (int n; (n = in.read(b)) > 0; ) out.write(b, 0, n);
        return out.toString("UTF-8");
    }

    /** The view that hands keys to the site: Android wraps it in a plain frame, and keys given to the frame go nowhere. */
    private static View inside(View v) {
        while (v instanceof ViewGroup && ((ViewGroup) v).getChildCount() > 0 && ((ViewGroup) v).getChildAt(0) instanceof ViewGroup) v = ((ViewGroup) v).getChildAt(0);
        return v;
    }

    private static java.lang.ref.WeakReference<SahraWeb> self = new java.lang.ref.WeakReference<>(null);

    /** Sahra TV, a YouTube video in full screen: OK pauses and plays, left and right move ten seconds. Done here because
     *  the keys do not reach YouTube's page while its picture is in a view of its own. Back is not taken. */
    static boolean fullKey(KeyEvent e) {
        SahraWeb me = self.get();
        if (me == null || me.fullView == null || me.fullId == null) return false;
        Site w = me.views.get(me.fullId);
        String h = w == null || w.url == null ? null : Uri.parse(w.url).getHost();
        if (h == null || !YT.matcher(h).find()) return false;
        String js;
        switch (e.getKeyCode()) {
            case KeyEvent.KEYCODE_DPAD_CENTER: case KeyEvent.KEYCODE_ENTER: case KeyEvent.KEYCODE_NUMPAD_ENTER: case KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE:
                js = "if (v.paused) v.play(); else v.pause();"; break;
            case KeyEvent.KEYCODE_MEDIA_PLAY: js = "v.play();"; break;
            case KeyEvent.KEYCODE_MEDIA_PAUSE: js = "v.pause();"; break;
            case KeyEvent.KEYCODE_DPAD_LEFT: case KeyEvent.KEYCODE_MEDIA_REWIND: js = "if (!ad) v.currentTime = Math.max(0, v.currentTime - 10);"; break;
            case KeyEvent.KEYCODE_DPAD_RIGHT: case KeyEvent.KEYCODE_MEDIA_FAST_FORWARD: js = "if (!ad) v.currentTime += 10;"; break;
            default: return false;
        }
        boolean moves = js.startsWith("if (!ad)");
        // A held OK is one press; a held arrow goes on, a step at a time.
        if (e.getAction() == KeyEvent.ACTION_DOWN && (e.getRepeatCount() == 0 || (moves && e.getRepeatCount() % 6 == 0)))
            w.evaluateJavascript("(() => { const v = document.querySelector('#movie_player video, video'), ad = !!document.querySelector('.ad-showing'); if (v) { " + js + " } })()", null);
        return true;
    }

    @Override
    public void load() {
        self = new java.lang.ref.WeakReference<>(this);
        try (java.io.InputStream in = getContext().getAssets().open("public/webview-inject.js")) {
            script = readText(in);
        } catch (Exception e) { script = ""; }
        try (java.io.InputStream in = getContext().getAssets().open("public/sahra-adrules.json")) {
            org.json.JSONObject r = new org.json.JSONObject(readText(in));
            adHosts = Pattern.compile(r.getString("ad"), Pattern.CASE_INSENSITIVE);
            JSONArray a = r.getJSONArray("adult");
            adultWords = new String[a.length()];
            for (int i = 0; i < a.length(); i++) adultWords[i] = a.getString(i);
            JSONArray rs = r.optJSONArray("ready");
            if (rs != null) for (int i = 0; i < rs.length(); i++) {
                org.json.JSONObject o = rs.getJSONObject(i);
                readySites.add(new Pattern[] { Pattern.compile(o.getString("site"), Pattern.CASE_INSENSITIVE), Pattern.compile(o.getString("extra"), Pattern.CASE_INSENSITIVE) });
            }
        } catch (Exception e) { adHosts = null; }
    }

    private boolean isAd(String host) { return host != null && (ADS.matcher(host).find() || (adHosts != null && adHosts.matcher(host).find())); }
    private Pattern[] readyOf(String host) {
        if (host == null) return null;
        for (Pattern[] r : readySites) if (r[0].matcher(host).find() || r[1].matcher(host).find()) return r;
        return null;
    }
    private static boolean inFamily(Pattern[] r, String host) { return host != null && (r[0].matcher(host).find() || r[1].matcher(host).find()); }
    /** Ready sites (popup-policy.js readyNav): may this view's page move to `to`? Other sites' pages always may. */
    private boolean readyMove(String fromUrl, Uri to, boolean asked) {
        String fh = Uri.parse(fromUrl == null ? "" : fromUrl).getHost();
        Pattern[] r = readyOf(fh);
        if (r == null) return true;
        String th = to.getHost();
        if (th == null || isAd(th) || isAdult(th)) return false;
        if (inFamily(r, th)) return true;
        if (r[0].matcher(fh).find()) return false; // from the site's own pages: never to another site
        return asked; // from a player or file host: a tapped link or its server's redirect
    }

    private boolean isAdult(String host) {
        if (host == null) return false;
        String h = host.toLowerCase();
        for (String w : adultWords) if (h.contains(w)) return true;
        return false;
    }

    /** The names (never the values) of the cookies a site has in Sahra's website views: for the signed-in marks. */
    @PluginMethod
    public void cookieNames(PluginCall call) {
        String url = call.getString("url", "");
        JSONArray names = new JSONArray();
        try {
            String all = CookieManager.getInstance().getCookie(url);
            if (all != null) for (String c : all.split(";")) { int i = c.indexOf('='); String n = (i < 0 ? c : c.substring(0, i)).trim(); String v = i < 0 ? "" : c.substring(i + 1).trim(); if (!n.isEmpty() && !v.isEmpty()) names.put(n); }
        } catch (Exception e) { /* no cookies yet */ }
        JSObject r = new JSObject();
        r.put("names", names);
        call.resolve(r);
    }

    /** For the YouTube home's suggestions: the headers YouTube's own site sends when someone is signed in to
     *  youtube.com in Sahra's website views (their cookies and the SAPISIDHASH made from them). Empty when no
     *  one is signed in there. origin "https://music.youtube.com" makes the hash for YouTube Music (the same
     *  Google sign-in), for adding a song played in Sahra to their YouTube Music history. */
    @PluginMethod
    public void ytAuth(PluginCall call) {
        JSObject r = new JSObject();
        String origin = "https://music.youtube.com".equals(call.getString("origin")) ? "https://music.youtube.com" : "https://www.youtube.com";
        try {
            String all = CookieManager.getInstance().getCookie("https://www.youtube.com");
            String sid = null, sid3 = null;
            if (all != null) for (String c : all.split(";")) {
                int i = c.indexOf('='); if (i < 0) continue;
                String n = c.substring(0, i).trim(), v = c.substring(i + 1).trim();
                if (n.equals("SAPISID")) sid = v; else if (n.equals("__Secure-3PAPISID")) sid3 = v;
            }
            if (sid == null) sid = sid3;
            if (sid != null && !sid.isEmpty()) {
                long ts = System.currentTimeMillis() / 1000;
                java.security.MessageDigest md = java.security.MessageDigest.getInstance("SHA-1");
                byte[] d = md.digest((ts + " " + sid + " " + origin).getBytes("UTF-8"));
                StringBuilder hex = new StringBuilder();
                for (byte b : d) hex.append(String.format("%02x", b));
                r.put("cookie", all);
                r.put("authorization", "SAPISIDHASH " + ts + "_" + hex);
            }
        } catch (Exception e) { /* signed out */ }
        call.resolve(r);
    }

    private FrameLayout layer() {
        if (layer == null) {
            ViewGroup root = getActivity().findViewById(android.R.id.content);
            layer = new FrameLayout(getContext());
            root.addView(layer, new ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        }
        return layer;
    }

    private void emit(String id, String type, JSObject extra) {
        JSObject e = extra == null ? new JSObject() : extra;
        e.put("id", id);
        e.put("type", type);
        notifyListeners("event", e);
    }

    private static String site(String host) {
        if (host == null) return "";
        String[] p = host.split("\\.");
        return p.length < 2 ? host : p[p.length - 2] + "." + p[p.length - 1];
    }

    /** One website view. Back goes back inside the site first, then to Sahra. */
    class Site extends WebView {
        final String id;
        String url = "";
        String startUrl = ""; // what create() loads: known before the page itself is
        final Set<String> mediaHosts = ConcurrentHashMap.newKeySet(), found = ConcurrentHashMap.newKeySet();
        Site(Context c, String id) { super(c); this.id = id; }

        // Sahra TV only: the page a Back left, and when. A site that sends you straight back where you were
        // (a sign-in page that redirects) would otherwise keep every Back inside it.
        String backFrom = "";
        long backAt = 0;

        @Override
        public boolean dispatchKeyEvent(KeyEvent ev) {
            if (ev.getKeyCode() == KeyEvent.KEYCODE_BACK && canGoBack()) {
                if (MainActivity.isTvApp(getContext())) {
                    String now = getUrl() == null ? "" : getUrl();
                    // Back again within a few seconds on the same page it just left: the site bounced it, so this
                    // Back goes to Sahra (it leaves the site) instead of looping inside the site.
                    if (now.equals(backFrom) && android.os.SystemClock.uptimeMillis() - backAt < 6000) return super.dispatchKeyEvent(ev);
                    if (ev.getAction() == KeyEvent.ACTION_UP) { backFrom = now; backAt = android.os.SystemClock.uptimeMillis(); goBack(); }
                    return true;
                }
                if (ev.getAction() == KeyEvent.ACTION_UP) goBack();
                return true;
            }
            return super.dispatchKeyEvent(ev);
        }

        // Music's YouTube player keeps playing while Sahra is in the background (screen off, another app in
        // front), as in the desktop app: Chromium pauses a video once its window is hidden, so while the music
        // service runs this view is told its window is still showing. Every other site pauses as before.
        @Override
        protected void onWindowVisibilityChanged(int visibility) {
            if (visibility != View.VISIBLE && isMusicPlayer()) { super.onWindowVisibilityChanged(View.VISIBLE); return; }
            super.onWindowVisibilityChanged(visibility);
        }

        // The next song's player is made while Sahra is hidden: Android then skips the callback above, and
        // Chromium asks the window's visibility itself when the view is attached.
        @Override
        public int getWindowVisibility() {
            int v = super.getWindowVisibility();
            return v != View.VISIBLE && isMusicPlayer() ? View.VISIBLE : v;
        }

        boolean isMusicPlayer() {
            // Stored addresses only: Chromium asks during the view's own construction, before getUrl() works
            // (and before these fields are set).
            String u = url != null && !url.isEmpty() && !url.equals("about:blank") ? url : startUrl;
            return MusicService.instance != null && u != null && u.matches("https://www\\.youtube(-nocookie)?\\.com/embed/.*");
        }
    }

    class Host {
        final String id;
        Host(String id) { this.id = id; }
        @JavascriptInterface
        public void post(String channel, String json) {
            JSObject x = new JSObject();
            x.put("channel", channel);
            try { x.put("args", new JSONArray("[" + json + "]")); } catch (Exception e) { x.put("args", new JSONArray()); }
            emit(id, "ipc-message", x);
        }
    }

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    @PluginMethod
    public void create(PluginCall call) {
        String id = call.getString("id"), url = call.getString("url", "about:blank"), referer = call.getString("referer");
        // A page Sahra reads by itself (playlist import) asks for the computer version of the site: phone sites
        // such as Anghami's show "Get the app" instead of the list.
        boolean desktop = Boolean.TRUE.equals(call.getBoolean("desktop", false));
        getActivity().runOnUiThread(() -> {
            Site w = new Site(getContext(), id);
            WebSettings s = w.getSettings();
            s.setJavaScriptEnabled(true);
            s.setDomStorageEnabled(true);
            s.setMediaPlaybackRequiresUserGesture(false);
            s.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);
            s.setSupportMultipleWindows(true);
            s.setJavaScriptCanOpenWindowsAutomatically(false);
            s.setLoadWithOverviewMode(true);
            s.setUseWideViewPort(true);
            s.setTextZoom(100);
            // Zoom stays available to the code (not to fingers) so a turned phone can fit the page again, below.
            s.setSupportZoom(true);
            // Streaming sites refuse to play in a page that calls itself an embedded web view ("; wv" and
            // "Version/4.0"): present as Chrome for Android, which the view is.
            String ua = s.getUserAgentString().replace("; wv)", ")").replaceAll(" Version/[0-9.]+", "");
            // Tablets and TVs get the desktop version of sites, as Chrome does on large screens. Phones get it too for
            // the streaming platforms only: their phone sites (Yango Play, Netflix, Disney+, Prime Video) have no
            // player and send people to their app instead. Other sites keep their phone version on phones.
            boolean large = getContext().getResources().getConfiguration().smallestScreenWidthDp >= 600;
            Uri start = Uri.parse(url);
            boolean platform = start.getHost() != null && STREAM.matcher(start.getHost()).find();
            if (platform && !large) {
                // A computer page on a phone screen: let people pinch to zoom.
                s.setSupportZoom(true);
                s.setBuiltInZoomControls(true);
                s.setDisplayZoomControls(false);
            }
            if (large || platform || desktop) {
                java.util.regex.Matcher m = Pattern.compile("Chrome/[0-9.]+").matcher(ua);
                ua = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) " + (m.find() ? m.group() : "Chrome/130.0.0.0") + " Safari/537.36";
            }
            s.setUserAgentString(ua);
            CookieManager.getInstance().setAcceptThirdPartyCookies(w, true);
            // An Android web view tells every site the app's name in an extra header (X-Requested-With). Chrome
            // sends none, and "I'm not a robot" checks such as Cloudflare's read it as a sign of a bot. Send none.
            if (WebViewFeature.isFeatureSupported(WebViewFeature.REQUESTED_WITH_HEADER_ALLOW_LIST)) {
                try { WebSettingsCompat.setRequestedWithHeaderOriginAllowList(s, Collections.emptySet()); } catch (Throwable ignored) {}
            }
            w.setBackgroundColor(0xFF000000);
            w.addJavascriptInterface(new Host(id), "SahraHost");
            boolean early = !script.isEmpty() && WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT);
            if (early) WebViewCompat.addDocumentStartJavaScript(w, script, Collections.singleton("*"));
            w.setWebViewClient(new WebViewClient() {
                @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
                    if (!MainActivity.isTvApp(getContext())) return super.onRenderProcessGone(v, d);
                    lost(id, d);
                    return true;
                }
                @Override public void onPageStarted(WebView v, String u, Bitmap f) {
                    w.url = u;
                    w.found.clear();
                    w.mediaHosts.clear();
                    JSObject x = new JSObject(); x.put("url", u); emit(id, "did-navigate", x);
                }
                @Override public void onPageFinished(WebView v, String u) {
                    w.url = u;
                    if (!early && !script.isEmpty()) v.evaluateJavascript(script, null);
                    emit(id, "dom-ready", null);
                }
                @Override public void doUpdateVisitedHistory(WebView v, String u, boolean reload) {
                    if (u == null || u.equals(w.url)) return;
                    w.url = u;
                    JSObject x = new JSObject(); x.put("url", u); x.put("isMainFrame", true); emit(id, "did-navigate-in-page", x);
                }
                @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                    String h = r.getUrl().getHost();
                    String pageHost = Uri.parse(w.url == null ? "" : w.url).getHost();
                    // YouTube's pages keep all their requests: with its ad requests blocked, YouTube's player
                    // plays about a minute and then stops for good. The page script mutes and skips its ads.
                    boolean onYouTube = pageHost != null && YT.matcher(pageHost).find();
                    boolean blocked = h != null && !onYouTube && (r.isForMainFrame() ? ADS.matcher(h).find() : isAd(h) || (isAdult(h) && !isAdult(pageHost)));
                    if (blocked) return new WebResourceResponse("text/plain", "utf-8", 204, "No Content", new HashMap<>(), new ByteArrayInputStream(new byte[0]));
                    String path = r.getUrl().getPath() == null ? "" : r.getUrl().getPath().toLowerCase();
                    if (h != null && !r.isForMainFrame() && !NO_SNIFF.matcher(h).find()) {
                        boolean hls = HLS.matcher(path).find(), seg = SEG.matcher(path).find(), file = FILE.matcher(path).find();
                        boolean audio = !hls && !seg && (AUDIO.matcher(path).find() || (file && AUDIO_PART.matcher(path).find() && !path.contains("video")));
                        if (audio) file = false;
                        if (hls || seg || file || audio) w.mediaHosts.add(h);
                        if ((hls || file || audio) && w.found.add(r.getUrl().toString())) {
                            JSObject x = new JSObject();
                            x.put("url", r.getUrl().toString());
                            x.put("kind", hls ? "hls" : audio ? "audio" : "file");
                            x.put("page", w.url);
                            x.put("referer", w.url);
                            x.put("hosts", new JSONArray(w.mediaHosts));
                            emit(id, "media-found", x);
                        }
                    }
                    return null;
                }
                @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                    String sch = r.getUrl().getScheme();
                    if (sch != null && !sch.startsWith("http") && !sch.equals("about") && !sch.equals("data") && !sch.equals("blob")) return true; // app links (intent:, market:) stay out
                    // A ready site's page never moves to an ad page or another site (popup-policy.js readyNav).
                    if (r.isForMainFrame() && sch != null && sch.startsWith("http") && !readyMove(w.url, r.getUrl(), r.isRedirect() || r.hasGesture())) return true;
                    return false;
                }
            });
            w.setWebChromeClient(new WebChromeClient() {
                // Before a video's first picture Android draws a big grey play sign: nothing instead.
                @Override public Bitmap getDefaultVideoPoster() { return Bitmap.createBitmap(1, 1, Bitmap.Config.ARGB_8888); }
                // Protected video (Widevine): Netflix, Shahid, OSN+, Disney+… ask for it; Android refuses unless
                // the app approves. Only that permission, only for secure pages; camera, microphone and the rest stay off.
                @Override public void onShowCustomView(View view, CustomViewCallback done) {
                    if (fullView != null) { done.onCustomViewHidden(); return; }
                    fullView = view; fullDone = done; fullId = id;
                    view.setBackgroundColor(0xFF000000);
                    ((ViewGroup) getActivity().getWindow().getDecorView()).addView(view, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
                    if (MainActivity.isTv(getContext())) { View in = inside(view); in.setFocusable(true); in.requestFocus(); } // a remote's keys go to what has the focus
                    emit(id, "enter-html-full-screen", null);
                    // YouTube on a phone: a wide video turns the screen on its side, as in YouTube's own app.
                    String h = w.url == null ? null : Uri.parse(w.url).getHost();
                    boolean phone = getContext().getResources().getConfiguration().smallestScreenWidthDp < 600;
                    if (phone && h != null && YT.matcher(h).find()) w.evaluateJavascript("(() => { const v = document.querySelector('video'); return !!v && v.videoWidth > v.videoHeight; })()", (wide) -> {
                        if (fullView != view || !"true".equals(wide)) return;
                        turned = getActivity().getRequestedOrientation();
                        getActivity().setRequestedOrientation(android.content.pm.ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
                    });
                }
                @Override public void onHideCustomView() { leaveFull(); }
                @Override public void onPermissionRequest(PermissionRequest r) {
                    boolean secure = "https".equals(r.getOrigin().getScheme());
                    boolean onlyMedia = r.getResources().length > 0;
                    for (String res : r.getResources()) if (!PermissionRequest.RESOURCE_PROTECTED_MEDIA_ID.equals(res)) onlyMedia = false;
                    if (secure && onlyMedia) r.grant(new String[] { PermissionRequest.RESOURCE_PROTECTED_MEDIA_ID });
                    else r.deny();
                }
                // Pop-ups: a sign-in window opens in the same view, a tapped link opens as a tab, ads and adult pages are dropped.
                @Override public boolean onCreateWindow(WebView v, boolean dialog, boolean user, Message msg) {
                    WebView probe = new WebView(getContext());
                    probe.setWebViewClient(new WebViewClient() {
                        @Override public boolean onRenderProcessGone(WebView p, RenderProcessGoneDetail d) {
                            if (!MainActivity.isTvApp(getContext())) return super.onRenderProcessGone(p, d);
                            p.destroy();
                            return true;
                        }
                        @Override public boolean shouldOverrideUrlLoading(WebView p, WebResourceRequest r) {
                            Uri to = r.getUrl();
                            Uri from = Uri.parse(w.url == null ? "" : w.url);
                            String th = to.getHost();
                            boolean bad = th == null || isAd(th) || (isAdult(th) && !isAdult(from.getHost()));
                            if (bad) { /* an ad or adult page: dropped */ }
                            else if (AUTH.matcher(th).find()) w.loadUrl(to.toString()); // sign-in windows stay in the same view
                            else if (readyOf(from.getHost()) != null && !inFamily(readyOf(from.getHost()), th)
                                && (readyOf(from.getHost())[0].matcher(from.getHost()).find() || !user)) { /* a ready site opens only its own pages, players and file hosts */ }
                            else if (user) { JSObject x = new JSObject(); x.put("url", to.toString()); emit(id, "open-tab", x); } // a tapped link: a tab, as in a browser
                            else if (site(th).equals(site(from.getHost()))) w.loadUrl(to.toString());
                            p.destroy();
                            return true;
                        }
                    });
                    ((WebView.WebViewTransport) msg.obj).setWebView(probe);
                    msg.sendToTarget();
                    return true;
                }
            });
            w.startUrl = url;
            w.setVisibility(View.INVISIBLE);
            layer().addView(w, new FrameLayout.LayoutParams(1, 1));
            // The next song's player, made while Sahra is in the background: Android tells a view nothing about
            // its window when that window is hidden, so tell this one it shows (see Site.onWindowVisibilityChanged).
            // It also gets a real size at once: YouTube's player won't start in a 1 x 1 view, and the page only
            // sets the view's true place on its next layout pass. Sahra is hidden, so nobody sees it.
            if (w.isMusicPlayer() && w.getRootView().getWindowVisibility() != View.VISIBLE) {
                w.setLayoutParams(new FrameLayout.LayoutParams(480, 480));
                w.setVisibility(View.VISIBLE);
                w.onWindowVisibilityChanged(View.VISIBLE);
            }
            views.put(id, w);
            if (referer != null && !referer.isEmpty()) {
                Map<String, String> h = new HashMap<>();
                h.put("Referer", referer);
                w.loadUrl(url, h);
            } else w.loadUrl(url);
            call.resolve();
        });
    }

    /** Sahra TV: Android closed the process that draws web pages (a TV box short of memory does this). Without an
     *  answer here Android closes the whole app. The dead view is taken away and the page is told, so the person
     *  gets a message and the remote back. */
    private void lost(String id, RenderProcessGoneDetail d) {
        Diag.log("website view " + (d.didCrash() ? "crashed" : "closed by Android to free memory"));
        if (id != null && id.equals(fullId)) leaveFull();
        Site w = views.remove(id);
        if (w == null) return;
        layer().removeView(w);
        w.destroy();
        WebView page = getBridge() == null ? null : getBridge().getWebView();
        if (page != null) page.requestFocus();
        JSObject x = new JSObject();
        x.put("crashed", d.didCrash());
        emit(id, "render-process-gone", x);
    }

    /** The activity is made again (Sahra TV after its page was lost): the old website views go with it. */
    @Override
    protected void handleOnDestroy() {
        if (getContext() != null && MainActivity.isTvApp(getContext())) {
            for (Site w : new java.util.ArrayList<>(views.values())) { if (layer != null) layer.removeView(w); w.destroy(); }
            views.clear();
        }
        super.handleOnDestroy();
    }

    /** Where the page's element is (CSS pixels of Sahra's page) and whether it shows. */
    private void leaveFull() {
        if (fullView == null) return;
        ((ViewGroup) getActivity().getWindow().getDecorView()).removeView(fullView);
        WebChromeClient.CustomViewCallback done = fullDone;
        String id = fullId;
        fullView = null; fullDone = null; fullId = null;
        if (turned != null) { getActivity().setRequestedOrientation(turned); turned = null; }
        if (done != null) done.onCustomViewHidden();
        emit(id, "leave-html-full-screen", null);
    }

    /** Leave a website's fullscreen video (Android's Back button). Resolves { left: true } if one was showing. */
    @PluginMethod
    public void exitFullscreen(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            JSObject r = new JSObject();
            r.put("left", fullView != null);
            leaveFull();
            call.resolve(r);
        });
    }

    @PluginMethod
    public void setBounds(PluginCall call) {
        String id = call.getString("id");
        double x = call.getDouble("x", 0d), y = call.getDouble("y", 0d), wd = call.getDouble("w", 0d), ht = call.getDouble("h", 0d);
        boolean visible = Boolean.TRUE.equals(call.getBoolean("visible", false));
        boolean focus = Boolean.TRUE.equals(call.getBoolean("focus", false));
        boolean leave = Boolean.TRUE.equals(call.getBoolean("leave", false));
        getActivity().runOnUiThread(() -> {
            Site w = views.get(id);
            if (w == null) { call.resolve(); return; }
            WebView page = getBridge().getWebView();
            int[] a = new int[2], b = new int[2];
            page.getLocationInWindow(a);
            layer().getLocationInWindow(b);
            float d = getContext().getResources().getDisplayMetrics().density;
            FrameLayout.LayoutParams lp = (FrameLayout.LayoutParams) w.getLayoutParams();
            int oldW = lp.width;
            lp.width = Math.max(1, (int) Math.round(wd * d));
            lp.height = Math.max(1, (int) Math.round(ht * d));
            lp.leftMargin = (int) Math.round(x * d) + a[0] - b[0];
            lp.topMargin = (int) Math.round(y * d) + a[1] - b[1];
            w.setLayoutParams(lp);
            // Turning the phone: Android's web view keeps the old zoom, so a page drawn for the narrow screen
            // spills over the wide one. Zoom back out to the page's own fit once the new size is laid out.
            if (oldW > 1 && Math.abs(oldW - lp.width) > 8) w.postDelayed(() -> { for (int i = 0; i < 30 && w.zoomOut(); i++) { } }, 300);
            boolean show = visible && wd > 2 && ht > 2;
            // Asked before hiding: a view that is hidden loses the focus at once, and Android (from 9) then gives it
            // to nobody. The remote's next presses went nowhere until something else took the focus.
            boolean had = w.hasFocus();
            w.setVisibility(show ? View.VISIBLE : View.INVISIBLE);
            // In full screen the picture and the keys are the full view's; the site's own view is an empty shell meanwhile,
            // and OK pressed on it did nothing.
            View keys = fullView != null && id != null && id.equals(fullId) ? inside(fullView) : w;
            if (show && focus && !keys.hasFocus()) keys.requestFocus();
            // leave: on a TV, a YouTube video beside its own page of buttons: the remote belongs to the page.
            if (had && (!show || (leave && fullView == null))) page.requestFocus();
            call.resolve();
        });
    }

    @PluginMethod
    public void loadURL(PluginCall call) {
        String id = call.getString("id"), url = call.getString("url", ""), referer = call.getString("referer");
        getActivity().runOnUiThread(() -> {
            Site w = views.get(id);
            if (w != null) {
                if (referer != null && !referer.isEmpty()) { Map<String, String> h = new HashMap<>(); h.put("Referer", referer); w.loadUrl(url, h); }
                else w.loadUrl(url);
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void executeJavaScript(PluginCall call) {
        String id = call.getString("id"), code = call.getString("code", "");
        getActivity().runOnUiThread(() -> {
            Site w = views.get(id);
            if (w == null) { call.reject("gone"); return; }
            Runnable run = () -> w.evaluateJavascript(code, (res) -> { JSObject r = new JSObject(); r.put("json", res); call.resolve(r); });
            // Asked for as the person's own press (full screen needs one): the press was on Sahra's page, not on
            // this view, so a key YouTube's player has no use for tells the view that somebody is there.
            String h = w.url == null ? null : Uri.parse(w.url).getHost();
            if (Boolean.TRUE.equals(call.getBoolean("gesture", false)) && h != null && YT.matcher(h).find()) {
                w.requestFocus();
                w.dispatchKeyEvent(new android.view.KeyEvent(android.view.KeyEvent.ACTION_DOWN, android.view.KeyEvent.KEYCODE_Q));
                w.dispatchKeyEvent(new android.view.KeyEvent(android.view.KeyEvent.ACTION_UP, android.view.KeyEvent.KEYCODE_Q));
                w.postDelayed(run, 80);
            } else run.run();
        });
    }

    /** Like Electron's webview.send(channel, ...args): delivered to the sync script inside the site. */
    @PluginMethod
    public void send(PluginCall call) {
        String id = call.getString("id"), channel = call.getString("channel", "");
        JSONArray args = call.getArray("args", new com.getcapacitor.JSArray());
        // Like ipcRenderer.on(channel, (event, ...args)): each argument passed separately.
        String js = "window.__sahraRecv && window.__sahraRecv.apply(null, [" + org.json.JSONObject.quote(channel) + "].concat(" + args.toString() + "))";
        getActivity().runOnUiThread(() -> { Site w = views.get(id); if (w != null) w.evaluateJavascript(js, null); call.resolve(); });
    }

    @PluginMethod
    public void destroy(PluginCall call) {
        String id = call.getString("id");
        getActivity().runOnUiThread(() -> {
            Site w = views.remove(id);
            if (w != null) {
                boolean had = w.hasFocus();
                layer().removeView(w);
                if (had) getBridge().getWebView().requestFocus();
                w.stopLoading();
                w.loadUrl("about:blank");
                w.destroy();
            }
            CookieManager.getInstance().flush();
            call.resolve();
        });
    }
}
