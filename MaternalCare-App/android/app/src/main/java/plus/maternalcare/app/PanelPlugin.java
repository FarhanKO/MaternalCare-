package plus.maternalcare.app;

import android.content.Intent;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.firebase.messaging.FirebaseMessaging;

/**
 * What the web layer can ask of the notification panels (src/lib/panels.ts).
 *
 *   sync    the whole list, her words, and what she has logged today
 *   flush   send what was pressed without a connection, and wait for it
 *   show    one panel now, for "Send a test"
 *   phone   this phone's Firebase address, or null when the app was built without Firebase
 *   forget  signed out: no panels, no alarms, no address
 *
 * and "open" is sent the other way, when a panel was pressed that leads somewhere.
 */
@CapacitorPlugin(name = "Panels")
public class PanelPlugin extends Plugin {

    @Override
    public void load() {
        Panels.channels(getContext());
        opened(getActivity().getIntent());
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        opened(intent);
    }

    @Override
    protected void handleOnResume() {
        super.handleOnResume();
        Panels.quietCalls(getContext());
    }

    private void opened(Intent intent) {
        String url = intent == null ? null : intent.getStringExtra(Panels.URL);
        // ours are paths in the app; anything else did not come from a panel
        if (url == null || !url.startsWith("/") || url.startsWith("//")) return;
        intent.removeExtra(Panels.URL);
        // pressing a panel's own button does not take it away, unlike pressing the panel
        androidx.core.app.NotificationManagerCompat.from(getContext()).cancel(intent.getIntExtra("panel_id", 0));
        JSObject out = new JSObject();
        out.put("url", url);
        notifyListeners("open", out, true);
    }

    @PluginMethod
    public void sync(PluginCall call) {
        android.content.Context c = getContext();
        JSArray items = call.getArray("items");
        JSObject logged = call.getObject("logged");
        JSObject words = call.getObject("words");
        android.content.SharedPreferences.Editor e = Panels.prefs(c).edit();
        String user = call.getString("user", "");
        // somebody else signed in: what the last one pressed is not theirs
        if (!user.equals(Panels.prefs(c).getString("user", user))) e.remove("queue").remove("logged").remove("items").remove("snoozed");
        e.putString("user", user);
        if (call.getString("api") != null) e.putString("api", call.getString("api"));
        if (words != null) e.putString("words", words.toString());
        if (items != null) {
            e.putString("items", items.toString());
            if (items.length() == 0) e.remove("snoozed");       // she turned them off
            // a first list starts now; it does not bring up what was due this morning
            if (!Panels.prefs(c).contains("shown")) e.putLong("shown", System.currentTimeMillis());
        }
        if (logged != null) e.putString("logged", logged.toString());
        e.commit();
        Panels.channels(c);
        Panels.arm(c);
        call.resolve();
    }

    @PluginMethod
    public void flush(PluginCall call) {
        new Thread(() -> { PanelApi.sendOrKeep(getContext(), null, null); call.resolve(); }).start();
    }

    @PluginMethod
    public void show(PluginCall call) {
        JSObject item = call.getObject("item");
        String kind = item.getString("kind", "");
        if ("call".equals(kind)) Panels.call(getContext(), item);
        else if ("message".equals(kind)) Panels.message(getContext(), item, null, false);
        else Panels.draw(getContext(), item, System.currentTimeMillis(), "ask", false);
        call.resolve();
    }

    @PluginMethod
    public void phone(PluginCall call) {
        JSObject none = new JSObject();
        none.put("token", null);
        try {
            FirebaseMessaging.getInstance().getToken().addOnCompleteListener((t) -> {
                if (!t.isSuccessful()) { call.resolve(none); return; }
                Panels.prefs(getContext()).edit().putBoolean("phone", true).apply();
                JSObject out = new JSObject();
                out.put("token", t.getResult());
                call.resolve(out);
            });
        } catch (IllegalStateException e) {
            call.resolve(none);                  // built without google-services.json
        }
    }

    @PluginMethod
    public void forget(PluginCall call) {
        Panels.forget(getContext());
        try { FirebaseMessaging.getInstance().deleteToken(); } catch (IllegalStateException ignored) { }
        call.resolve();
    }
}
