package app.sahra.watchtogether;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.util.Base64;

import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;

/**
 * Song covers for the car. Android Auto shows pictures only from the phone's own content addresses, so each
 * cover's web address is wrapped in one of these, and the picture is downloaded (once, then kept for a while)
 * when the car asks for it. Only YouTube's picture servers are fetched; any other address gives nothing.
 */
public class SahraArtProvider extends ContentProvider {
    /** The apps that show the pictures: Android Auto, a car's own screen, Android's media controls. */
    private static final String[] READERS = { "com.google.android.projection.gearhead", "com.android.car.media", "com.android.systemui" };

    static Uri uri(Context c, String url) {
        if (url == null || !allowed(url)) return null;
        String enc = Base64.encodeToString(url.getBytes(StandardCharsets.UTF_8), Base64.URL_SAFE | Base64.NO_WRAP | Base64.NO_PADDING);
        return covers(c).buildUpon().appendPath(enc).build();
    }

    private static Uri covers(Context c) {
        return new Uri.Builder().scheme("content").authority(c.getPackageName() + ".art").appendPath("a").build();
    }

    /**
     * Lets the car read the covers: one permission for every cover address, given again before each list or song
     * goes to the car (a car app installed or connected since the last time gets it too). Asking once per song
     * held the app for over a second on a long playlist.
     */
    static void grant(Context c) {
        for (String pkg : READERS) {
            try { c.grantUriPermission(pkg, covers(c), Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_PREFIX_URI_PERMISSION); } catch (Exception ignored) {}
        }
    }

    static boolean allowed(String url) {
        try {
            Uri u = Uri.parse(url);
            String h = u.getHost();
            if (!"https".equals(u.getScheme()) || h == null) return false;
            return h.equals("i.ytimg.com") || h.endsWith(".googleusercontent.com") || h.endsWith(".ggpht.com") || h.equals("yt3.ggpht.com");
        } catch (Exception e) { return false; }
    }

    @Override
    public ParcelFileDescriptor openFile(Uri uri, String mode) throws java.io.FileNotFoundException {
        String url;
        try { url = new String(Base64.decode(uri.getLastPathSegment(), Base64.URL_SAFE), StandardCharsets.UTF_8); }
        catch (Exception e) { throw new java.io.FileNotFoundException(); }
        File f = ensure(getContext(), url);
        if (f == null) throw new java.io.FileNotFoundException();
        return ParcelFileDescriptor.open(f, ParcelFileDescriptor.MODE_READ_ONLY);
    }

    /** Where a cover is kept on the phone (it may not be there yet). */
    static File file(Context c, String url) {
        File dir = new File(c.getCacheDir(), "car-art");
        return new File(dir, Integer.toHexString(url.hashCode()) + "-" + url.length() + ".jpg");
    }

    /** The cover already on the phone, or null. Reading it takes no network. */
    static File cached(Context c, String url) {
        if (url == null || !allowed(url)) return null;
        File f = file(c, url);
        return f.exists() && f.length() > 0 ? f : null;
    }

    private static final java.util.concurrent.ConcurrentHashMap<String, Object> busy = new java.util.concurrent.ConcurrentHashMap<>();

    /**
     * The cover on the phone, downloaded first if it isn't there yet (the car, the notification and the
     * prefetch all use this one copy, and the same picture is never downloaded twice at the same time).
     */
    static File ensure(Context c, String url) {
        if (url == null || !allowed(url)) return null;
        File f = cached(c, url);
        if (f != null) return f;
        Object lock = busy.computeIfAbsent(url, k -> new Object());
        synchronized (lock) {
            try {
                f = cached(c, url);
                if (f != null) return f;
                f = file(c, url);
                File dir = f.getParentFile();
                if (dir != null && !dir.exists()) dir.mkdirs();
                Bitmap b = null;
                for (String u : MusicService.artCandidates(url)) {
                    b = MusicService.fetch(u);
                    if (b != null && (b.getWidth() >= 300 || !u.contains("i.ytimg.com"))) { b = MusicService.square(b, u.contains("i.ytimg.com")); break; }
                    b = null;
                }
                if (b == null) return null;
                File tmp = new File(dir, f.getName() + ".tmp");
                try (FileOutputStream o = new FileOutputStream(tmp)) { b.compress(Bitmap.CompressFormat.JPEG, 88, o); }
                catch (Exception e) { return null; }
                if (!tmp.renameTo(f)) return null;
                if (dir != null) trim(dir);
                return f;
            } finally {
                busy.remove(url);
            }
        }
    }

    private static final java.util.concurrent.ExecutorService ahead = java.util.concurrent.Executors.newFixedThreadPool(2);

    /**
     * Downloads the covers of the songs about to play (this one and the next few in the queue) while the music
     * plays, so the car shows each new song's picture at once instead of waiting for it when the song starts.
     */
    static void prefetch(Context c, java.util.List<String> urls) {
        Context app = c.getApplicationContext();
        for (String u : urls) {
            if (u == null || u.isEmpty() || !allowed(u) || cached(app, u) != null) continue;
            ahead.execute(() -> { try { ensure(app, u); } catch (Exception ignored) {} });
        }
    }

    /** Keeps the newest 400 pictures. */
    private static void trim(File dir) {
        File[] all = dir.listFiles();
        if (all == null || all.length <= 400) return;
        java.util.Arrays.sort(all, (a, b) -> Long.compare(a.lastModified(), b.lastModified()));
        for (int i = 0; i < all.length - 400; i++) all[i].delete();
    }

    @Override public boolean onCreate() { return true; }
    @Override public String getType(Uri uri) { return "image/jpeg"; }
    @Override public Cursor query(Uri uri, String[] p, String s, String[] a, String o) { return null; }
    @Override public Uri insert(Uri uri, ContentValues v) { return null; }
    @Override public int delete(Uri uri, String s, String[] a) { return 0; }
    @Override public int update(Uri uri, ContentValues v, String s, String[] a) { return 0; }
}
