package app.sahra.watchtogether;

import android.content.Context;
import android.webkit.WebResourceResponse;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FilterInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.RandomAccessFile;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Songs saved for offline play, on Android: the same job as offline-store.js on the desktop.
 * Files live in Sahra's private storage (files/offline-music): only Sahra can read them, and they are not
 * handed out as MP3s. renderer/offline.js decides what to save; this downloads it in 1 MiB pieces (going on
 * from a stopped download) and serves it to the page at http://localhost/_offline/<name>, with Range,
 * so the song can be sought (SahraWebViewClient).
 */
final class OfflineStore {
    private OfflineStore() {}

    static final int CHUNK = 1024 * 1024;
    static final Pattern NAME = Pattern.compile("^[\\w-]{1,64}(\\.[a-z0-9]{1,8}){1,2}$");
    static final String PREFIX = "/_offline/";
    private static final Map<String, AtomicBoolean> running = new ConcurrentHashMap<>();

    interface Progress { void on(String name, long got, long total); }

    static File dir(Context c) { return new File(c.getFilesDir(), "offline-music"); }

    static File file(Context c, String name) throws IOException {
        if (name == null || !NAME.matcher(name).matches()) throw new IOException("Bad file name");
        return new File(dir(c), name);
    }

    static boolean abort(String name) {
        AtomicBoolean a = running.get(name);
        if (a != null) a.set(true);
        return a != null;
    }

    /** Thrown for a refused address (403/410): the page asks YouTube for a new one and tries again. */
    static final class Expired extends IOException { Expired() { super("expired"); } }

    private static HttpURLConnection open(String url, String rangeHeader) throws IOException {
        String at = url;
        for (int hop = 0; hop < 6; hop++) {
            HttpURLConnection c = (HttpURLConnection) new URL(at).openConnection();
            c.setInstanceFollowRedirects(false);
            c.setConnectTimeout(15000);
            c.setReadTimeout(30000);
            c.setRequestProperty("User-Agent", "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Mobile Safari/537.36");
            if (rangeHeader != null) c.setRequestProperty("Range", rangeHeader);
            int code = c.getResponseCode();
            if (code >= 300 && code < 400 && c.getHeaderField("Location") != null) {
                at = new URL(new URL(at), c.getHeaderField("Location")).toString();
                c.disconnect();
                continue;
            }
            if (code == 403 || code == 410) { c.disconnect(); throw new Expired(); }
            if (code == 404) { c.disconnect(); throw new IOException("gone"); }
            if (code >= 400) { c.disconnect(); throw new IOException("HTTP " + code); }
            return c;
        }
        throw new IOException("Too many redirects");
    }

    /** One piece, with a few tries for a dropped connection; a refused address is not tried again. */
    private static byte[] piece(String url, String rangeHeader, long[] totalOut, AtomicBoolean stop) throws IOException {
        IOException last = null;
        for (int k = 0; k < 4; k++) {
            if (stop.get()) throw new IOException("cancelled");
            HttpURLConnection c = null;
            try {
                c = open(url, rangeHeader);
                if (totalOut != null) {
                    String cr = c.getHeaderField("Content-Range");
                    Matcher m = cr == null ? null : Pattern.compile("/(\\d+)\\s*$").matcher(cr);
                    if (m != null && m.find()) totalOut[0] = Long.parseLong(m.group(1));
                }
                ByteArrayOutputStream out = new ByteArrayOutputStream(CHUNK + 1024);
                try (InputStream in = c.getInputStream()) {
                    byte[] buf = new byte[64 * 1024];
                    for (int n; (n = in.read(buf)) > 0; ) {
                        if (stop.get()) throw new IOException("cancelled");
                        out.write(buf, 0, n);
                    }
                }
                return out.toByteArray();
            } catch (Expired e) {
                throw e;
            } catch (IOException e) {
                if ("gone".equals(e.getMessage()) || "cancelled".equals(e.getMessage()) || stop.get()) throw e;
                last = e;
                try { Thread.sleep(1000L << k); } catch (InterruptedException ie) { throw new IOException("cancelled"); }
            } finally {
                if (c != null) c.disconnect();
            }
        }
        throw last != null ? last : new IOException("Download failed");
    }

    /** Download url into name (via name.part), going on from what a stopped download already saved. */
    static long download(Context ctx, String name, String url, long size, boolean chunked, Progress progress) throws IOException {
        if (url == null || !url.startsWith("https://")) throw new IOException("Bad address");
        File out = file(ctx, name), part = new File(out.getPath() + ".part");
        dir(ctx).mkdirs();
        AtomicBoolean stop = new AtomicBoolean(false);
        if (running.putIfAbsent(name, stop) != null) throw new IOException("busy");
        try {
            long total = size > 0 ? size : 0;
            long got = chunked && part.exists() ? part.length() : 0;
            if (total > 0 && got > total) got = 0;
            try (RandomAccessFile raf = new RandomAccessFile(part, "rw")) {
                raf.setLength(got);
                raf.seek(got);
                if (!chunked) {
                    byte[] b = piece(url, null, null, stop);
                    if (b.length == 0) throw new IOException("empty answer");
                    raf.write(b);
                    got = total = b.length;
                    progress.on(name, got, total);
                } else {
                    // YouTube's range= parameter when the length is known, a Range header otherwise
                    // (and for a server that doesn't know range=).
                    boolean byHeader = total == 0;
                    while (total == 0 || got < total) {
                        long end = total > 0 ? Math.min(total - 1, got + CHUNK - 1) : got + CHUNK - 1;
                        long[] t = new long[] { 0 };
                        byte[] b = byHeader
                            ? piece(url, "bytes=" + got + "-" + end, t, stop)
                            : piece(url + (url.contains("?") ? "&" : "?") + "range=" + got + "-" + end, null, null, stop);
                        if (total == 0 && t[0] > 0) total = t[0];
                        if (b.length == 0) throw new IOException("empty answer");
                        long want = end - got + 1;
                        if (b.length > want) {
                            // The whole file came instead of the piece: keep it from the beginning,
                            // otherwise ask for this piece again with a Range header.
                            if (got != 0) {
                                if (byHeader) throw new IOException("bad range answer");
                                byHeader = true;
                                continue;
                            }
                            raf.setLength(0);
                            raf.seek(0);
                            raf.write(b);
                            got = total = b.length;
                        } else {
                            raf.write(b);
                            got += b.length;
                        }
                        progress.on(name, got, total);
                        if (total == 0) { total = got; break; }
                    }
                }
            }
            if (total > 0 && got != total) throw new IOException("incomplete");
            if (out.exists() && !out.delete()) throw new IOException("Could not replace the old file");
            if (!part.renameTo(out)) throw new IOException("Could not save the file");
            return got;
        } finally {
            running.remove(name);
        }
    }

    static String read(Context ctx, String name) {
        try {
            File f = file(ctx, name);
            if (!f.exists()) return null;
            try (InputStream in = new FileInputStream(f)) {
                ByteArrayOutputStream out = new ByteArrayOutputStream();
                byte[] buf = new byte[64 * 1024];
                for (int n; (n = in.read(buf)) > 0; ) out.write(buf, 0, n);
                return new String(out.toByteArray(), StandardCharsets.UTF_8);
            }
        } catch (IOException e) { return null; }
    }

    static void write(Context ctx, String name, String text) throws IOException {
        File f = file(ctx, name), tmp = new File(f.getPath() + ".tmp");
        dir(ctx).mkdirs();
        try (java.io.FileOutputStream o = new java.io.FileOutputStream(tmp)) {
            o.write((text == null ? "" : text).getBytes(StandardCharsets.UTF_8));
            o.getFD().sync();
        }
        if (f.exists() && !f.delete()) throw new IOException("Could not replace " + name);
        if (!tmp.renameTo(f)) throw new IOException("Could not save " + name);
    }

    private static String typeOf(String name) {
        String ext = name.substring(name.lastIndexOf('.') + 1);
        switch (ext) {
            case "m4a": case "mp4": return "audio/mp4";
            case "webm": return "audio/webm";
            case "mp3": return "audio/mpeg";
            case "ogg": return "audio/ogg";
            case "jpg": return "image/jpeg";
            case "png": return "image/png";
            case "webp": return "image/webp";
            case "json": return "application/json";
            default: return "application/octet-stream";
        }
    }

    /** http://localhost/_offline/<name>: the saved file, with Range (206) so the song can be sought. */
    static WebResourceResponse serve(Context ctx, String path, Map<String, String> reqHeaders) {
        Map<String, String> h = new HashMap<>();
        h.put("Access-Control-Allow-Origin", "*");
        h.put("Accept-Ranges", "bytes");
        h.put("Cache-Control", "no-store");
        try {
            String name = java.net.URLDecoder.decode(path.substring(PREFIX.length()), "UTF-8");
            File f = file(ctx, name);
            if (!f.exists()) return new WebResourceResponse("text/plain", "utf-8", 404, "Not saved", h, new ByteArrayInputStream(new byte[0]));
            long size = f.length();
            String range = null;
            for (Map.Entry<String, String> e : reqHeaders.entrySet()) if (e.getKey() != null && e.getKey().equalsIgnoreCase("range")) range = e.getValue();
            Matcher m = range == null ? null : Pattern.compile("bytes=(\\d*)-(\\d*)").matcher(range);
            if (m != null && m.find() && size > 0) {
                long start, end;
                if (m.group(1).isEmpty()) { start = Math.max(0, size - Long.parseLong(m.group(2).isEmpty() ? "0" : m.group(2))); end = size - 1; }
                else { start = Long.parseLong(m.group(1)); end = m.group(2).isEmpty() ? size - 1 : Math.min(Long.parseLong(m.group(2)), size - 1); }
                if (start >= size || start > end) {
                    h.put("Content-Range", "bytes */" + size);
                    return new WebResourceResponse("text/plain", "utf-8", 416, "Range Not Satisfiable", h, new ByteArrayInputStream(new byte[0]));
                }
                h.put("Content-Range", "bytes " + start + "-" + end + "/" + size);
                h.put("Content-Length", String.valueOf(end - start + 1));
                return new WebResourceResponse(typeOf(name), null, 206, "Partial Content", h, new RangeBody(slice(f, start, end - start + 1), start));
            }
            h.put("Content-Length", String.valueOf(size));
            return new WebResourceResponse(typeOf(name), null, 200, "OK", h, new FileInputStream(f));
        } catch (IOException | RuntimeException e) {
            return new WebResourceResponse("text/plain", "utf-8", 400, "Bad request", h, new ByteArrayInputStream(new byte[0]));
        }
    }

    /** A stream of len bytes of f from start. */
    private static InputStream slice(File f, long start, long len) throws IOException {
        FileInputStream in = new FileInputStream(f);
        long skipped = 0;
        while (skipped < start) { long s = in.skip(start - skipped); if (s <= 0) break; skipped += s; }
        return new FilterInputStream(in) {
            long left = len;
            @Override public int read() throws IOException { if (left <= 0) return -1; int b = super.read(); if (b >= 0) left--; return b; }
            @Override public int read(byte[] b, int off, int n) throws IOException {
                if (left <= 0) return -1;
                int r = super.read(b, off, (int) Math.min(n, left));
                if (r > 0) left -= r;
                return r;
            }
        };
    }
}
