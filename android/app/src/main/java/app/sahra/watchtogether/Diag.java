package app.sahra.watchtogether;

import android.content.Context;
import android.util.Log;

import java.io.File;
import java.io.FileOutputStream;
import java.io.RandomAccessFile;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/**
 * Sahra's problem log on Android (files/diagnostics.log), like the desktop app's: a short trace of why a song
 * went quiet (a dropped stream and its reconnects, a stalled song and its retries). The person copies it from
 * the music player's sound menu to send it. Nothing in it leaves the phone by itself.
 */
final class Diag {
    private Diag() {}

    private static final long MAX = 200 * 1024, KEEP = 100 * 1024;
    private static File file;

    static synchronized void init(Context c) {
        if (file == null && c != null) file = new File(c.getApplicationContext().getFilesDir(), "diagnostics.log");
    }

    static synchronized void log(String line) {
        Log.i("Sahra", line);
        if (file == null) return;
        try {
            if (file.length() > MAX) trim();
            String stamp = new SimpleDateFormat("yyyy-MM-dd HH:mm:ss", Locale.US).format(new Date());
            try (FileOutputStream o = new FileOutputStream(file, true)) {
                o.write((stamp + " " + line.replace('\n', ' ') + "\n").getBytes(StandardCharsets.UTF_8));
            }
        } catch (Exception ignored) {}
    }

    /** The last part of the log, newest at the bottom. */
    static synchronized String tail(int bytes) {
        if (file == null || !file.exists()) return "";
        try (RandomAccessFile f = new RandomAccessFile(file, "r")) {
            long from = Math.max(0, f.length() - bytes);
            byte[] b = new byte[(int) (f.length() - from)];
            f.seek(from);
            f.readFully(b);
            String s = new String(b, StandardCharsets.UTF_8);
            int nl = from > 0 ? s.indexOf('\n') : -1;
            return nl >= 0 ? s.substring(nl + 1) : s;
        } catch (Exception e) { return ""; }
    }

    private static void trim() throws Exception {
        String keep = tail((int) KEEP);
        try (FileOutputStream o = new FileOutputStream(file, false)) { o.write(keep.getBytes(StandardCharsets.UTF_8)); }
    }
}
