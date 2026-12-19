package app.sahra.watchtogether;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;

import androidx.core.app.NotificationCompat;

/**
 * A playlist import running in the background (renderer/playlist-import.js): its progress in the notification
 * shade, and Sahra kept running until it finishes. When it ends, the shade shows the result instead.
 */
public class ImportService extends Service {
    static final String CHANNEL = "playlist_import";
    static final int ID = 7302, DONE_ID = 7303;

    static void channel(android.content.Context c) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        if (nm != null && nm.getNotificationChannel(CHANNEL) == null) nm.createNotificationChannel(new NotificationChannel(CHANNEL, "Playlist import", NotificationManager.IMPORTANCE_LOW));
    }

    static PendingIntent open(android.content.Context c) {
        return PendingIntent.getActivity(c, 0, new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP).putExtra("sahraImport", true), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        channel(this);
        String title = intent != null && intent.getStringExtra("title") != null ? intent.getStringExtra("title") : "Importing a playlist";
        String text = intent != null && intent.getStringExtra("text") != null ? intent.getStringExtra("text") : "";
        int done = intent != null ? intent.getIntExtra("done", 0) : 0, total = intent != null ? intent.getIntExtra("total", 0) : 0;
        Notification n = new NotificationCompat.Builder(this, CHANNEL)
            .setContentTitle(title)
            .setContentText(text)
            .setSmallIcon(R.mipmap.ic_launcher_foreground)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setProgress(Math.max(total, 0), Math.max(0, Math.min(done, total)), total <= 0)
            .setContentIntent(open(this))
            .build();
        if (Build.VERSION.SDK_INT >= 34) startForeground(ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC);
        else startForeground(ID, n);
        return START_NOT_STICKY;
    }

    @Override
    public IBinder onBind(Intent intent) { return null; }
}
