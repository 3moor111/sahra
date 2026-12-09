package app.sahra.watchtogether;

import android.service.notification.NotificationListenerService;

/**
 * Netflix on phones plays in Netflix's own app. Android lets another app see and press that app's
 * play, pause and position (its media controls, the same ones a Bluetooth headset uses) only if the
 * person allows "Notification access" for it. This empty listener is what that permission is given to;
 * Sahra reads no notifications.
 */
public class SahraMediaListener extends NotificationListenerService {
}
