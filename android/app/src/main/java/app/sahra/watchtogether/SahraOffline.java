package app.sahra.watchtogether;

import android.content.Context;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.os.StatFs;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;


import java.io.File;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** The page's side of offline music on Android (mobile/android.js -> window.sahra.offline). See OfflineStore. */
@CapacitorPlugin(name = "SahraOffline")
public class SahraOffline extends Plugin {
    private final ExecutorService pool = Executors.newCachedThreadPool();

    @PluginMethod
    public void download(PluginCall call) {
        String name = call.getString("name", ""), url = call.getString("url", "");
        long size = call.getData().optLong("size", 0L);
        boolean chunked = call.getData().optBoolean("chunked", true);
        Context ctx = getContext();
        pool.execute(() -> {
            try {
                final long[] last = { -1 };
                long bytes = OfflineStore.download(ctx, name, url, size, chunked, (n, got, total) -> {
                    long now = System.currentTimeMillis();
                    if (got < total && now - last[0] < 250) return; // a few progress events a second is plenty
                    last[0] = now;
                    JSObject e = new JSObject();
                    e.put("name", n); e.put("got", got); e.put("total", total);
                    notifyListeners("progress", e);
                });
                JSObject r = new JSObject(); r.put("name", name); r.put("bytes", bytes); call.resolve(r);
            } catch (Exception e) {
                call.reject(String.valueOf(e.getMessage()));
            }
        });
    }

    @PluginMethod
    public void abort(PluginCall call) { JSObject r = new JSObject(); r.put("value", OfflineStore.abort(call.getString("name", ""))); call.resolve(r); }

    @PluginMethod
    public void remove(PluginCall call) {
        JSArray names = call.getArray("names", new JSArray());
        Context ctx = getContext();
        pool.execute(() -> {
            for (int i = 0; i < names.length(); i++) {
                try {
                    File f = OfflineStore.file(ctx, names.optString(i));
                    f.delete();
                    new File(f.getPath() + ".part").delete();
                } catch (Exception ignored) {}
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void list(PluginCall call) {
        Context ctx = getContext();
        pool.execute(() -> {
            JSArray out = new JSArray();
            File[] files = OfflineStore.dir(ctx).listFiles();
            if (files != null) for (File f : files) {
                if (!OfflineStore.NAME.matcher(f.getName()).matches()) continue;
                JSObject o = new JSObject(); o.put("name", f.getName()); o.put("bytes", f.length()); out.put(o);
            }
            JSObject r = new JSObject(); r.put("files", out); call.resolve(r);
        });
    }

    @PluginMethod
    public void read(PluginCall call) {
        Context ctx = getContext();
        String name = call.getString("name", "");
        pool.execute(() -> { JSObject r = new JSObject(); r.put("text", OfflineStore.read(ctx, name)); call.resolve(r); });
    }

    @PluginMethod
    public void write(PluginCall call) {
        Context ctx = getContext();
        String name = call.getString("name", ""), text = call.getString("text", "");
        pool.execute(() -> {
            try { OfflineStore.write(ctx, name, text); call.resolve(); }
            catch (Exception e) { call.reject(String.valueOf(e.getMessage())); }
        });
    }

    @PluginMethod
    public void space(PluginCall call) {
        Context ctx = getContext();
        pool.execute(() -> {
            File d = OfflineStore.dir(ctx);
            d.mkdirs();
            long used = 0;
            File[] files = d.listFiles();
            if (files != null) for (File f : files) used += f.length();
            StatFs s = new StatFs(d.getPath());
            JSObject r = new JSObject();
            r.put("free", s.getAvailableBytes()); r.put("total", s.getTotalBytes()); r.put("used", used);
            call.resolve(r);
        });
    }

    /** Is there internet, and is it mobile data (or another connection that counts what you use)? */
    @PluginMethod
    public void network(PluginCall call) {
        ConnectivityManager cm = (ConnectivityManager) getContext().getSystemService(Context.CONNECTIVITY_SERVICE);
        JSObject r = new JSObject();
        boolean online = false, metered = false;
        if (cm != null) {
            Network n = cm.getActiveNetwork();
            NetworkCapabilities caps = n == null ? null : cm.getNetworkCapabilities(n);
            online = caps != null && caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET);
            metered = online && cm.isActiveNetworkMetered();
        }
        r.put("online", online); r.put("metered", metered);
        call.resolve(r);
    }
}
