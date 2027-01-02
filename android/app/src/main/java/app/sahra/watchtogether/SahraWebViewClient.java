package app.sahra.watchtogether;

import android.net.Uri;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;

import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeWebViewClient;

import java.util.regex.Pattern;

/**
 * Sahra's page runs at http://localhost. IPTV servers, channel logos and video links almost never
 * send CORS headers, so hls.js / mpegts.js could not read them. Like the desktop app (which adds the
 * header in Electron), plain GET requests to other servers are fetched natively and handed back with
 * Access-Control-Allow-Origin. Services that already answer CORS correctly are left alone.
 */
public class SahraWebViewClient extends BridgeWebViewClient {
    private static final Pattern PASS = Pattern.compile(
        "(^|\\.)(localhost|127\\.0\\.0\\.1|supabase\\.co|supabase\\.in|onrender\\.com|sahra-rooms\\.omarworks83\\.workers\\.dev|youtube\\.com|youtube-nocookie\\.com|youtu\\.be|ytimg\\.com|ggpht\\.com|"
        + "googlevideo\\.com|google\\.com|googleapis\\.com|gstatic\\.com|googleusercontent\\.com|lrclib\\.net|github\\.com|githubusercontent\\.com|"
        + "fonts\\.googleapis\\.com|cdnjs\\.cloudflare\\.com|jsdelivr\\.net|unpkg\\.com)$");

    public SahraWebViewClient(Bridge bridge) { super(bridge); }

    /**
     * Audio-only music (media-core.js) plays YouTube's audio file in an <audio> element that goes through
     * Web Audio (EQ, loudness). Web Audio only gets the sound of a CORS-readable file, and googlevideo
     * answers CORS for YouTube's own pages only, so these files (and only these: the YouTube player's
     * own videos are left alone) come through MediaProxy, which adds the header. They are the streams
     * of the two clients media-core.js asks as: c=VISIONOS or c=IOS_PRODUCER.
     */
    private static boolean isAudioOnlyStream(Uri u) {
        String host = u.getHost();
        if (host == null || !host.endsWith(".googlevideo.com")) return false;
        String c = u.getQueryParameter("c");
        return "VISIONOS".equals(c) || "IOS_PRODUCER".equals(c);
    }

    /**
     * Pictures (channel logos, posters) need no CORS header, so the web view loads them itself. It answers only a
     * few intercepted requests at a time and each one holds its place until the server replies: a screen of logos
     * from a dead server kept the video behind them waiting for a long time. Pictures of a site that wants its own
     * page as Referer still come through MediaProxy.
     */
    private static boolean isPlainPicture(WebResourceRequest req, String host) {
        if (MediaProxy.referers.containsKey(host)) return false;
        for (java.util.Map.Entry<String, String> h : req.getRequestHeaders().entrySet()) {
            if ("accept".equalsIgnoreCase(h.getKey())) return h.getValue() != null && h.getValue().trim().toLowerCase().startsWith("image/");
        }
        return false;
    }

    @Override
    public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
        Uri u = req.getUrl();
        String scheme = u.getScheme(), host = u.getHost();
        // Songs saved for offline play (OfflineStore): served from Sahra's own storage, with no network at all.
        String path = u.getPath();
        if ("localhost".equals(host) && path != null && path.startsWith(OfflineStore.PREFIX) && "GET".equalsIgnoreCase(req.getMethod())) {
            return OfflineStore.serve(view.getContext(), path, req.getRequestHeaders());
        }
        if (host != null && ("http".equals(scheme) || "https".equals(scheme))
            && "GET".equalsIgnoreCase(req.getMethod()) && !req.isForMainFrame() && (!PASS.matcher(host).find() || isAudioOnlyStream(u))
            && !isPlainPicture(req, host)) {
            WebResourceResponse r = MediaProxy.fetch(u.toString(), req.getRequestHeaders());
            if (r != null) return r;
        }
        return super.shouldInterceptRequest(view, req);
    }
}
