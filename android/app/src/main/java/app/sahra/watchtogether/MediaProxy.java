package app.sahra.watchtogether;

import android.webkit.WebResourceResponse;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/** Fetches a request natively and returns it with CORS headers (see SahraWebViewClient). */
final class MediaProxy {
    private MediaProxy() {}

    /** host -> page address, for videos taken from a website (sent as Referer, like the desktop app). */
    static final Map<String, String> referers = new ConcurrentHashMap<>();

    static WebResourceResponse fetch(String url, Map<String, String> reqHeaders) {
        HttpURLConnection c = null;
        try {
            String at = url;
            for (int hop = 0; hop < 6; hop++) {
                c = (HttpURLConnection) new URL(at).openConnection();
                c.setInstanceFollowRedirects(false); // followed by hand, also between http and https
                c.setConnectTimeout(15000);
                c.setReadTimeout(30000);
                for (Map.Entry<String, String> h : reqHeaders.entrySet()) {
                    String k = h.getKey();
                    if (k == null) continue;
                    String lk = k.toLowerCase();
                    // Leave out what would make the server treat this as a cross-site browser request,
                    // and cache checks (the answer must be a full response).
                    if (lk.equals("origin") || lk.equals("referer") || lk.startsWith("sec-") || lk.equals("user-agent")
                        || lk.equals("if-none-match") || lk.equals("if-modified-since") || lk.equals("cookie")
                        || lk.equals("accept-encoding")) continue; // compressed answers are unpacked here instead
                    c.setRequestProperty(k, h.getValue());
                }
                String ref = referers.get(new URL(at).getHost());
                if (ref != null) {
                    c.setRequestProperty("Referer", ref);
                    c.setRequestProperty("User-Agent", "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Mobile Safari/537.36");
                } else {
                    c.setRequestProperty("User-Agent", "IPTVSmartersPlayer");
                }
                int code = c.getResponseCode();
                if (code >= 300 && code < 400 && c.getHeaderField("Location") != null) {
                    at = new URL(new URL(at), c.getHeaderField("Location")).toString();
                    c.disconnect();
                    continue;
                }
                return toResponse(c, code);
            }
            return error(508, "Too many redirects");
        } catch (IOException e) {
            if (c != null) c.disconnect();
            return error(502, "Bad Gateway");
        } catch (RuntimeException e) {
            if (c != null) c.disconnect();
            return null; // let the WebView try it the normal way
        }
    }

    private static WebResourceResponse toResponse(HttpURLConnection c, int code) throws IOException {
        Map<String, String> headers = new HashMap<>();
        boolean hasAcao = false;
        for (Map.Entry<String, List<String>> e : c.getHeaderFields().entrySet()) {
            String k = e.getKey();
            if (k == null || e.getValue().isEmpty()) continue;
            String lk = k.toLowerCase();
            if (lk.equals("access-control-allow-origin")) hasAcao = true;
            if (lk.equals("set-cookie") || lk.equals("content-encoding") || lk.equals("transfer-encoding") || lk.equals("content-length") && c.getContentEncoding() != null) continue;
            headers.put(k, String.join(", ", e.getValue()));
        }
        if (!hasAcao) headers.put("Access-Control-Allow-Origin", "*");
        headers.put("Access-Control-Expose-Headers", "*");
        String type = c.getContentType();
        String mime = "application/octet-stream", enc = null;
        if (type != null) {
            String[] parts = type.split(";");
            mime = parts[0].trim();
            for (String p : parts) if (p.trim().toLowerCase().startsWith("charset=")) enc = p.trim().substring(8);
        }
        InputStream body;
        try { body = c.getInputStream(); } catch (IOException e) { body = c.getErrorStream(); }
        if (body == null) body = new ByteArrayInputStream(new byte[0]);
        String reason = c.getResponseMessage();
        if (reason == null || reason.trim().isEmpty()) reason = code < 400 ? "OK" : "Error";
        if (code < 100 || code > 599 || (code >= 300 && code < 400)) code = 502;
        return new WebResourceResponse(mime, enc, code, reason, headers, body);
    }

    private static WebResourceResponse error(int code, String reason) {
        Map<String, String> h = new HashMap<>();
        h.put("Access-Control-Allow-Origin", "*");
        return new WebResourceResponse("text/plain", "utf-8", code, reason, h, new ByteArrayInputStream(reason.getBytes(StandardCharsets.UTF_8)));
    }
}
