package app.sahra.watchtogether;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.view.WindowManager;

import androidx.core.content.FileProvider;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/** Small native pieces Sahra's page needs on Android. */
@CapacitorPlugin(name = "SahraNative")
public class SahraNative extends Plugin {

    @PluginMethod
    public void info(PluginCall call) {
        JSObject r = new JSObject();
        r.put("tv", MainActivity.isTv(getContext()));
        r.put("sdk", Build.VERSION.SDK_INT);
        r.put("model", Build.MODEL);
        try { r.put("version", getContext().getPackageManager().getPackageInfo(getContext().getPackageName(), 0).versionName); } catch (Exception e) { r.put("version", ""); }
        call.resolve(r);
    }

    /** Keep the screen on while something plays. */
    @PluginMethod
    public void keepAwake(PluginCall call) {
        boolean on = Boolean.TRUE.equals(call.getBoolean("on", false));
        getActivity().runOnUiThread(() -> {
            if (on) getActivity().getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            else getActivity().getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        });
        call.resolve();
    }

    @PluginMethod
    public void minimize(PluginCall call) {
        getActivity().runOnUiThread(() -> getActivity().moveTaskToBack(true));
        call.resolve();
    }

    /** Opens a web address in the person's browser (also works on TVs without Chrome custom tabs). */
    @PluginMethod
    public void openExternal(PluginCall call) {
        String url = call.getString("url", "");
        if (!url.startsWith("http://") && !url.startsWith("https://")) { call.reject("Bad address"); return; }
        try {
            getActivity().startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            call.resolve();
        } catch (ActivityNotFoundException e) {
            call.reject("No browser on this device");
        }
    }

    /** A video taken from a website: its servers expect the page as Referer. */
    @PluginMethod
    public void mediaPrepare(PluginCall call) {
        String url = call.getString("url", ""), ref = call.getString("referer", url);
        try { MediaProxy.referers.put(new URL(url).getHost(), ref); } catch (Exception ignored) {}
        call.resolve();
    }

    // ---------- Updates: download the new APK from the GitHub release, then hand it to Android's installer ----------
    private volatile boolean downloading = false;

    @PluginMethod
    public void downloadUpdate(PluginCall call) {
        String url = call.getString("url", "");
        if (!url.startsWith("https://")) { call.reject("Bad address"); return; }
        if (downloading) { call.reject("Already downloading"); return; }
        downloading = true;
        call.resolve();
        new Thread(() -> {
            File dir = new File(getContext().getCacheDir(), "updates");
            File out = new File(dir, "Sahra.apk");
            try {
                dir.mkdirs();
                HttpURLConnection c = null;
                String at = url;
                for (int hop = 0; hop < 6; hop++) {
                    c = (HttpURLConnection) new URL(at).openConnection();
                    c.setInstanceFollowRedirects(false);
                    c.setRequestProperty("User-Agent", "Sahra-Android");
                    int code = c.getResponseCode();
                    if (code >= 300 && code < 400) { at = new URL(new URL(at), c.getHeaderField("Location")).toString(); c.disconnect(); continue; }
                    if (code != 200) throw new Exception("Download failed (" + code + ")");
                    break;
                }
                long total = c.getContentLengthLong(), got = 0;
                int last = -1;
                try (InputStream in = c.getInputStream(); OutputStream o = new FileOutputStream(out)) {
                    byte[] buf = new byte[64 * 1024];
                    for (int n; (n = in.read(buf)) > 0; ) {
                        o.write(buf, 0, n);
                        got += n;
                        int p = total > 0 ? (int) (got * 100 / total) : 0;
                        if (p != last) { last = p; JSObject e = new JSObject(); e.put("state", "downloading"); e.put("percent", p); notifyListeners("update", e); }
                    }
                }
                JSObject e = new JSObject(); e.put("state", "ready"); notifyListeners("update", e);
            } catch (Exception ex) {
                JSObject e = new JSObject(); e.put("state", "error"); e.put("error", String.valueOf(ex.getMessage())); notifyListeners("update", e);
            } finally {
                downloading = false;
            }
        }).start();
    }

    @PluginMethod
    public void installUpdate(PluginCall call) {
        File apk = new File(new File(getContext().getCacheDir(), "updates"), "Sahra.apk");
        if (!apk.exists()) { call.reject("No update downloaded"); return; }
        if (Build.VERSION.SDK_INT >= 26 && !getContext().getPackageManager().canRequestPackageInstalls()) {
            // Android asks once: "Allow Sahra to install apps". After that, updates install directly.
            getActivity().startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getContext().getPackageName())));
            JSObject r = new JSObject(); r.put("needsPermission", true); call.resolve(r);
            return;
        }
        Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", apk);
        Intent i = new Intent(Intent.ACTION_VIEW).setDataAndType(uri, "application/vnd.android.package-archive")
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
        getActivity().startActivity(i);
        call.resolve();
    }
}
