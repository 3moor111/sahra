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
        Uri u = new Uri.Builder().scheme("content").authority(c.getPackageName() + ".art").appendPath("a").appendPath(enc).build();
        for (String pkg : READERS) {
            try { c.grantUriPermission(pkg, u, Intent.FLAG_GRANT_READ_URI_PERMISSION); } catch (Exception ignored) {}
        }
        return u;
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
        if (!allowed(url)) throw new java.io.FileNotFoundException();
        File dir = new File(getContext().getCacheDir(), "car-art");
        if (!dir.exists()) dir.mkdirs();
        File f = new File(dir, Integer.toHexString(url.hashCode()) + "-" + url.length() + ".jpg");
        if (!f.exists() || f.length() == 0) {
            Bitmap b = null;
            for (String u : MusicService.artCandidates(url)) {
                b = MusicService.fetch(u);
                if (b != null && (b.getWidth() >= 300 || !u.contains("i.ytimg.com"))) { b = MusicService.square(b, u.contains("i.ytimg.com")); break; }
                b = null;
            }
            if (b == null) throw new java.io.FileNotFoundException();
            File tmp = new File(dir, f.getName() + ".tmp");
            try (FileOutputStream o = new FileOutputStream(tmp)) { b.compress(Bitmap.CompressFormat.JPEG, 88, o); }
            catch (Exception e) { throw new java.io.FileNotFoundException(); }
            tmp.renameTo(f);
            trim(dir);
        }
        return ParcelFileDescriptor.open(f, ParcelFileDescriptor.MODE_READ_ONLY);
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
