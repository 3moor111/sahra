package app.sahra.watchtogether;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;

/** Home screen widget "Now playing" (see SahraWidgets). Its buttons come here while a song is loaded. */
public class MusicWidget extends AppWidgetProvider {
    @Override
    public void onReceive(Context c, Intent i) {
        if (SahraWidgets.ACTION_MUSIC.equals(i.getAction())) {
            String a = i.getStringExtra(MusicService.EXTRA_ACTION);
            if ("play".equals(a) || "pause".equals(a) || "next".equals(a) || "prev".equals(a) || "like".equals(a)) SahraWidgets.musicPress(c, a);
            return;
        }
        super.onReceive(c, i);
    }

    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) { SahraWidgets.drawMusic(c); }

    @Override
    public void onAppWidgetOptionsChanged(Context c, AppWidgetManager m, int id, Bundle opts) { SahraWidgets.drawMusic(c); }
}
