package app.sahra.watchtogether;

import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Map;

/**
 * A song or video read through MediaProxy that picks itself up again when the connection drops. In a car the
 * phone's signal changes all the time; a dropped connection used to end the song's only stream, the player then
 * stopped with an error and the song went quiet. Now the stream asks the server again for the rest, from the
 * very byte where it stopped (a Range request), and the player never sees the drop unless the network stays
 * gone for a long while.
 * Songs only: for a film the web view's own player asks again for the rest, and does it better (an IPTV server's
 * redirected address is good for one connection, so asking it again here was refused until the picture froze).
 */
final class ResumingStream extends InputStream {
    /** Tries for one drop before the error reaches the player (which then tries again in its own way). */
    static final int MAX_TRIES = 8;

    private InputStream in;
    private HttpURLConnection conn;
    private final String url;
    private final Map<String, String> headers;
    private long pos;
    private final long end;
    private int tries;
    private volatile boolean closed;

    private ResumingStream(InputStream in, HttpURLConnection conn, String url, Map<String, String> headers, long start, long end) {
        this.in = in; this.conn = conn; this.url = url; this.headers = headers; this.pos = start; this.end = end;
    }

    /** The same body, made to resume, when the server answers with known byte positions; else the body as it is. */
    static InputStream wrap(InputStream body, HttpURLConnection c, int code, String url, Map<String, String> headers) {
        try {
            if (c.getContentEncoding() != null) return body; // unpacked here: byte positions would not match
            String type = c.getContentType() == null ? "" : c.getContentType().toLowerCase();
            String host = new URL(url).getHost();
            boolean media = type.startsWith("audio/") || (host != null && host.endsWith(".googlevideo.com"));
            if (!media) return body;
            long start, end;
            if (code == 206) {
                long[] r = MediaProxy.gotRange(c.getHeaderField("Content-Range"));
                if (r == null) return body;
                start = r[0]; end = r[1];
            } else {
                long len = c.getContentLengthLong();
                if (len <= 0 || !"bytes".equalsIgnoreCase(String.valueOf(c.getHeaderField("Accept-Ranges")).trim())) return body;
                start = 0; end = len - 1;
            }
            if (end < start) return body;
            return new ResumingStream(body, c, url, headers, start, end);
        } catch (Exception e) {
            return body;
        }
    }

    @Override
    public int read() throws IOException {
        byte[] one = new byte[1];
        int n = read(one, 0, 1);
        return n < 0 ? -1 : one[0] & 0xff;
    }

    @Override
    public int read(byte[] b, int off, int len) throws IOException {
        if (len == 0) return 0;
        if (pos > end) return -1;
        len = (int) Math.min(len, end - pos + 1);
        while (true) {
            if (closed) throw new IOException("closed");
            try {
                int n = in.read(b, off, len);
                if (n < 0) throw new IOException("connection ended " + (end - pos + 1) + " bytes early");
                pos += n;
                if (tries > 0) { Diag.log("stream back after " + tries + " tries at byte " + pos); tries = 0; }
                return n;
            } catch (IOException e) {
                if (closed) throw e;
                if (++tries > MAX_TRIES) { Diag.log("stream gave up at byte " + pos + ": " + e.getMessage()); throw e; }
                if (tries == 1) Diag.log("stream dropped at byte " + pos + " of " + (end + 1) + ": " + e.getMessage());
                reopen();
            }
        }
    }

    /** Asks again for the rest, after a short wait that grows with each try (about 25 seconds in all). */
    private void reopen() {
        drop();
        try { Thread.sleep(Math.min(5000, 500L * tries)); } catch (InterruptedException ie) { Thread.currentThread().interrupt(); }
        if (closed) return;
        HttpURLConnection c = null;
        try {
            String at = url;
            for (int hop = 0; hop < 6; hop++) {
                c = MediaProxy.open(at, headers, "bytes=" + pos + "-" + end, 10000, 15000);
                int code = c.getResponseCode();
                if (code >= 300 && code < 400 && c.getHeaderField("Location") != null) {
                    at = new URL(new URL(at), c.getHeaderField("Location")).toString();
                    c.disconnect();
                    continue;
                }
                long[] r = MediaProxy.gotRange(c.getHeaderField("Content-Range"));
                if (code != 206 || r == null || r[0] != pos) { c.disconnect(); return; } // the next read fails and tries again
                conn = c;
                in = c.getInputStream();
                return;
            }
            c.disconnect();
        } catch (IOException e) {
            if (c != null) c.disconnect();
        }
    }

    private void drop() {
        try { if (in != null) in.close(); } catch (IOException ignored) {}
        if (conn != null) conn.disconnect();
        in = new java.io.ByteArrayInputStream(new byte[0]) {
            @Override public synchronized int read(byte[] b, int off, int len) { return -1; }
        };
        conn = null;
    }

    @Override
    public void close() {
        closed = true;
        drop();
    }
}
