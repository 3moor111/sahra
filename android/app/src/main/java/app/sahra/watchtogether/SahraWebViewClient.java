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
        "(^|\\.)(localhost|127\\.0\\.0\\.1|supabase\\.co|supabase\\.in|onrender\\.com|youtube\\.com|youtube-nocookie\\.com|youtu\\.be|ytimg\\.com|ggpht\\.com|"
        + "googlevideo\\.com|google\\.com|googleapis\\.com|gstatic\\.com|googleusercontent\\.com|lrclib\\.net|github\\.com|githubusercontent\\.com|"
        + "fonts\\.googleapis\\.com|cdnjs\\.cloudflare\\.com|jsdelivr\\.net|unpkg\\.com)$");

    public SahraWebViewClient(Bridge bridge) { super(bridge); }

    @Override
    public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
        Uri u = req.getUrl();
        String scheme = u.getScheme(), host = u.getHost();
        if (host != null && ("http".equals(scheme) || "https".equals(scheme))
            && "GET".equalsIgnoreCase(req.getMethod()) && !req.isForMainFrame() && !PASS.matcher(host).find()) {
            WebResourceResponse r = MediaProxy.fetch(u.toString(), req.getRequestHeaders());
            if (r != null) return r;
        }
        return super.shouldInterceptRequest(view, req);
    }
}
