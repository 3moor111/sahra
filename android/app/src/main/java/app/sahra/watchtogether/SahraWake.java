package app.sahra.watchtogether;

import android.app.Activity;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.PixelFormat;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;

import java.lang.ref.WeakReference;

/**
 * Starting Sahra's music from the car while Sahra is closed on the phone.
 *
 * Sahra's music plays inside its page, so a tap in Android Auto needs the page running. When it is not,
 * the tap is kept here, Sahra is opened on the phone, and the page takes the tap as soon as it is ready
 * (SahraNative.carTake), so the song starts by itself. Android lets an app open itself from the background
 * only with "Display over other apps" allowed (once, in the phone's settings). For the music to keep
 * going with the phone locked (Android 15), Sahra also shows a 1-pixel see-through window for a few
 * seconds while the music starts.
 *
 * Without that permission the car says to open Sahra on the phone (as before), the phone shows a
 * notification that opens the setting, and the app offers it the next time it opens.
 */
final class SahraWake {
    private SahraWake() {}

    static final String ACTION_CAR = "app.sahra.watchtogether.CAR_OPEN";
    private static final String PREFS = "sahra_car";
    private static final String CHANNEL = "car";
    private static final int NOTE_ID = 7302;
    private static final long WAIT_MS = 30000;

    private static final Handler main = new Handler(Looper.getMainLooper());

    // The car's tap waiting for the page.
    private static String pendingAction;
    private static long pendingMs = -1;
    private static String pendingArg;

    /** The page is up and listening for music actions (it asked with carTake). */
    static volatile boolean pageReady;
    /** Sahra was opened by the car: once the music starts it steps back, so the phone shows what it showed. */
    static volatile boolean openedByCar;
    static WeakReference<Activity> activity = new WeakReference<>(null);

    private static View overlay;
    private static final Runnable giveUp = SahraWake::giveUp;
    private static final Runnable letGo = SahraWake::dropOverlay;

    static boolean canOpen(Context c) { return Build.VERSION.SDK_INT < 23 || Settings.canDrawOverlays(c); }

    /** The car pressed something while the page isn't there: keep it and open Sahra. */
    static synchronized void carTap(Context c, String action, long ms, String arg) {
        Context app = c.getApplicationContext();
        pendingAction = action;
        pendingMs = ms;
        pendingArg = arg;
        Diag.log("car wake " + action + " page " + (MusicService.listener != null) + " ready " + pageReady + " allowed " + canOpen(app));
        main.removeCallbacks(giveUp);
        if (MusicService.listener != null && SahraNative.instance != null) {
            // The page is loading right now: it takes the tap when it is ready.
            main.postDelayed(giveUp, WAIT_MS);
            SahraSession.connecting();
            return;
        }
        if (!canOpen(app)) {
            clear();
            app.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putBoolean("askOverlay", true).apply();
            SahraSession.needPermission();
            notifyPermission(app);
            return;
        }
        main.post(() -> {
            showOverlay(app);
            try {
                Intent i = new Intent(app, MainActivity.class).setAction(ACTION_CAR)
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
                app.startActivity(i);
                openedByCar = true;
            } catch (Exception e) { Diag.log("car wake open failed " + e); }
        });
        SahraSession.connecting();
        main.postDelayed(giveUp, WAIT_MS);
    }

    /** The page asks once it listens: the car's waiting tap (or nothing), and whether to offer the setting. */
    static synchronized String[] take(Context c) {
        pageReady = true;
        main.removeCallbacks(giveUp);
        String[] r = pendingAction == null ? null : new String[] { pendingAction, String.valueOf(pendingMs), pendingArg };
        clear();
        if (r == null) dropOverlaySoon();
        return r;
    }

    /** Whether to offer "let Sahra open from the car" in the app (asked once after a tap it couldn't answer). */
    static boolean askOverlay(Context c) {
        SharedPreferences p = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        if (canOpen(c)) { p.edit().remove("askOverlay").apply(); return false; }
        boolean ask = p.getBoolean("askOverlay", false);
        if (ask) p.edit().remove("askOverlay").apply();
        return ask;
    }

    /** The phone's "Display over other apps" page for Sahra. */
    static void openSetting(Context c) {
        try {
            Intent i = new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:" + c.getPackageName()))
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            c.startActivity(i);
        } catch (Exception e) {
            try { c.startActivity(new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); } catch (Exception ignored) {}
        }
    }

    /** The music started (MusicService is up): the see-through window goes, and Sahra steps back if the car opened it. */
    static void musicStarted() {
        main.removeCallbacks(giveUp);
        dropOverlaySoon();
        if (!openedByCar) return;
        openedByCar = false;
        main.postDelayed(() -> {
            Activity a = activity.get();
            if (a != null && !a.isFinishing()) { try { a.moveTaskToBack(true); } catch (Exception ignored) {} }
        }, 1500);
    }

    /** The page is gone (closed or swiped away). */
    static void pageGone() { pageReady = false; }

    private static synchronized void clear() { pendingAction = null; pendingMs = -1; pendingArg = null; }

    private static void giveUp() {
        boolean was;
        synchronized (SahraWake.class) { was = pendingAction != null; clear(); }
        dropOverlay();
        openedByCar = false;
        if (was && MusicService.instance == null) SahraSession.needPhone();
    }

    // ---------- The see-through window (Android 15: a foreground service may start from the background only
    // while an app holding "Display over other apps" shows a window) ----------

    private static void showOverlay(Context app) {
        if (overlay != null || !canOpen(app)) return;
        try {
            WindowManager wm = (WindowManager) app.getSystemService(Context.WINDOW_SERVICE);
            int type = Build.VERSION.SDK_INT >= 26 ? WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY : WindowManager.LayoutParams.TYPE_PHONE;
            WindowManager.LayoutParams lp = new WindowManager.LayoutParams(1, 1, type,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE | WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE | WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL,
                PixelFormat.TRANSLUCENT);
            lp.gravity = Gravity.TOP | Gravity.START;
            View v = new View(app);
            v.setBackgroundColor(0x00000000);
            wm.addView(v, lp);
            overlay = v;
            main.postDelayed(letGo, WAIT_MS + 5000);
        } catch (Exception e) { Diag.log("car overlay failed " + e); overlay = null; }
    }

    private static void dropOverlaySoon() { main.removeCallbacks(letGo); main.postDelayed(letGo, 4000); }

    private static void dropOverlay() {
        main.removeCallbacks(letGo);
        View v = overlay;
        overlay = null;
        if (v == null) return;
        try { ((WindowManager) v.getContext().getSystemService(Context.WINDOW_SERVICE)).removeView(v); } catch (Exception ignored) {}
    }

    /** True while the see-through window shows (MusicService may start from the background then). */
    static boolean holding() { return overlay != null && overlay.getWindowVisibility() == View.VISIBLE; }

    // ---------- The notification that opens the setting ----------

    private static void notifyPermission(Context app) {
        SharedPreferences p = app.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        long last = p.getLong("notified", 0);
        if (System.currentTimeMillis() - last < 6 * 3600 * 1000L) return; // not again for a few hours
        p.edit().putLong("notified", System.currentTimeMillis()).apply();
        try {
            NotificationManager nm = (NotificationManager) app.getSystemService(Context.NOTIFICATION_SERVICE);
            if (Build.VERSION.SDK_INT >= 26 && nm.getNotificationChannel(CHANNEL) == null) {
                nm.createNotificationChannel(new NotificationChannel(CHANNEL, SahraCarService.label(app, "carChannel", "Android Auto"), NotificationManager.IMPORTANCE_DEFAULT));
            }
            Intent i = new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:" + app.getPackageName()));
            PendingIntent pi = PendingIntent.getActivity(app, 31, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
            Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(app, CHANNEL) : new Notification.Builder(app);
            b.setSmallIcon(R.mipmap.ic_launcher_foreground)
                .setContentTitle(SahraCarService.label(app, "allowTitle", "Let Sahra play from the car"))
                .setContentText(SahraCarService.label(app, "allowText", "Tap, then allow Sahra to display over other apps"))
                .setStyle(new Notification.BigTextStyle().bigText(SahraCarService.label(app, "allowText", "Tap, then allow Sahra to display over other apps")))
                .setContentIntent(pi)
                .setAutoCancel(true);
            nm.notify(NOTE_ID, b.build());
        } catch (Exception e) { Diag.log("car notify failed " + e); }
    }
}
