package app.sahra.watchtogether;

import android.webkit.WebResourceResponse;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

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
                c = open(at, reqHeaders, null, 15000, 30000);
                int code = c.getResponseCode();
                if (code >= 300 && code < 400 && c.getHeaderField("Location") != null) {
                    at = new URL(new URL(at), c.getHeaderField("Location")).toString();
                    c.disconnect();
                    continue;
                }
                return toResponse(c, code, url, at, reqHeaders);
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


    /** One request, with the page's headers minus what would make the server treat it as a cross-site browser
     * request. range: a byte range to ask for in place of the page's own (a stream picked up again), or null. */
    static HttpURLConnection open(String at, Map<String, String> reqHeaders, String range, int connectMs, int readMs) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(at).openConnection();
        c.setInstanceFollowRedirects(false); // followed by hand, also between http and https
        c.setConnectTimeout(connectMs);
        c.setReadTimeout(readMs);
        for (Map.Entry<String, String> h : reqHeaders.entrySet()) {
            String k = h.getKey();
            if (k == null) continue;
            String lk = k.toLowerCase();
            // Leave out what would make the server treat this as a cross-site browser request,
            // and cache checks (the answer must be a full response).
            if (lk.equals("origin") || lk.equals("referer") || lk.startsWith("sec-") || lk.equals("user-agent")
                || lk.equals("if-none-match") || lk.equals("if-modified-since") || lk.equals("cookie")
                || lk.equals("accept-encoding")) continue; // compressed answers are unpacked here instead
            if (range != null && lk.equals("range")) continue;
            c.setRequestProperty(k, h.getValue());
        }
        if (range != null) c.setRequestProperty("Range", range);
        String ref = referers.get(new URL(at).getHost());
        if (ref != null) {
            c.setRequestProperty("Referer", ref);
            c.setRequestProperty("User-Agent", "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Mobile Safari/537.36");
        } else {
            c.setRequestProperty("User-Agent", "IPTVSmartersPlayer");
        }
        return c;
    }

    /** "bytes=A-" or "bytes=A-B" from the page's Range header: {A, B or -1}, or null. */
    static long[] askedRange(Map<String, String> reqHeaders) {
        for (Map.Entry<String, String> h : reqHeaders.entrySet()) {
            if (h.getKey() == null || !h.getKey().equalsIgnoreCase("range") || h.getValue() == null) continue;
            Matcher m = Pattern.compile("^\\s*bytes=(\\d+)-(\\d*)\\s*$").matcher(h.getValue());
            if (!m.find()) return null;
            return new long[] { Long.parseLong(m.group(1)), m.group(2).isEmpty() ? -1 : Long.parseLong(m.group(2)) };
        }
        return null;
    }

    /** "bytes A-B/T" from a Content-Range header: {A, B}, or null. */
    static long[] gotRange(String contentRange) {
        if (contentRange == null) return null;
        Matcher m = Pattern.compile("bytes\\s+(\\d+)-(\\d+)").matcher(contentRange);
        return m.find() ? new long[] { Long.parseLong(m.group(1)), Long.parseLong(m.group(2)) } : null;
    }

    private static WebResourceResponse toResponse(HttpURLConnection c, int code, String askedUrl, String at, Map<String, String> reqHeaders) throws IOException {
        Map<String, String> headers = new HashMap<>();
        boolean hasAcao = false;
        for (Map.Entry<String, List<String>> e : c.getHeaderFields().entrySet()) {
            String k = e.getKey();
            if (k == null || e.getValue().isEmpty()) continue;
            String lk = k.toLowerCase();
            if (lk.equals("access-control-allow-origin")) hasAcao = true;
            if (lk.equals("set-cookie") || lk.equals("content-encoding") || lk.equals("transfer-encoding") || lk.equals("content-length") && c.getContentEncoding() != null) continue;
            headers.put(k, android.text.TextUtils.join(", ", e.getValue()));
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
        else if (code == 200 && !at.equals(askedUrl) && HlsPlaylist.is(askedUrl, at, type)) {
            // Redirected: the pieces belong to the server the list came from, not to the address the page knows.
            String list = HlsPlaylist.absolute(new String(readAll(body), StandardCharsets.UTF_8), at);
            c.disconnect();
            body = new ByteArrayInputStream(list.getBytes(StandardCharsets.UTF_8));
            enc = "utf-8";
            java.util.Iterator<String> names = headers.keySet().iterator();
            while (names.hasNext()) if (names.next().equalsIgnoreCase("content-length")) names.remove();
        }
        else if (code == 200 || code == 206) body = ResumingStream.wrap(body, c, code, askedUrl, reqHeaders);
        long[] asked = askedRange(reqHeaders);
        // Also a server that ignores ranges and sends the whole file (200): the web view would skip the asked bytes
        // there too, and the player, told it gets the file from its start, could not read it.
        if (code == 206 || code == 200 && asked != null) {
            long[] got = gotRange(c.getHeaderField("Content-Range"));
            body = new RangeBody(body, got != null ? got[0] : asked != null ? asked[0] : 0);
        }
        String reason = c.getResponseMessage();
        if (reason == null || reason.trim().isEmpty()) reason = code < 400 ? "OK" : "Error";
        if (code < 100 || code > 599 || (code >= 300 && code < 400)) code = 502;
        return new WebResourceResponse(mime, enc, code, reason, headers, body);
    }

    /** The whole body (InputStream.readAllBytes is missing before Android 13). */
    private static byte[] readAll(InputStream in) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buf = new byte[16384];
        try { for (int n; (n = in.read(buf)) > 0; ) out.write(buf, 0, n); } finally { in.close(); }
        return out.toByteArray();
    }

    private static WebResourceResponse error(int code, String reason) {
        Map<String, String> h = new HashMap<>();
        h.put("Access-Control-Allow-Origin", "*");
        return new WebResourceResponse("text/plain", "utf-8", code, reason, h, new ByteArrayInputStream(reason.getBytes(StandardCharsets.UTF_8)));
    }
}
