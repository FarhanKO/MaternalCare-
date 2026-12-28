package plus.maternalcare.app;

import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;

import androidx.core.app.NotificationManagerCompat;

import org.json.JSONObject;

/** What the server sends to a closed app (config/fcm.js): a call, a message, or a word from the care team. */
public class PanelPushService extends FirebaseMessagingService {

    @Override
    public void onMessageReceived(RemoteMessage message) {
        JSONObject m = new JSONObject(message.getData());
        switch (m.optString("kind")) {
            case "call":
                // the open app rings by itself
                if (!MainActivity.visible) Panels.call(this, m);
                break;
            case "call-end":
                NotificationManagerCompat.from(this).cancel(Panels.callId(m.optString("callId")));
                break;
            case "message":
                Panels.message(this, m, null, false);
                break;
            default:
                Panels.plain(this, m);
        }
    }

    /** Firebase changed this phone's address: tell the server, or it writes to the old one. */
    @Override
    public void onNewToken(String token) {
        try {
            if (Panels.prefs(this).getBoolean("phone", false)) PanelApi.send(this, "POST", "/push/phones", new JSONObject().put("token", token));
        } catch (Exception ignored) { }
    }
}
