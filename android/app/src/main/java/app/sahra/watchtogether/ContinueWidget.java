package app.sahra.watchtogether;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.os.Bundle;

/** Home screen widget "Continue watching" (see SahraWidgets). */
public class ContinueWidget extends AppWidgetProvider {
    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) { SahraWidgets.drawContinue(c); }

    @Override
    public void onAppWidgetOptionsChanged(Context c, AppWidgetManager m, int id, Bundle opts) { SahraWidgets.drawContinue(c); }
}
