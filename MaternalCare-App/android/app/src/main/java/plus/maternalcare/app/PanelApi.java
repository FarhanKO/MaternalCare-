package plus.maternalcare.app;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

/**
 * What a press on a notification tells the server while the app is closed.
 *
 * It signs in with the token the app already keeps (lib/native.ts, in
 * Capacitor's Preferences). A press made without a connection waits here and
 * goes with the next one, or when the app opens.
 */
final class PanelApi {
    private PanelApi() { }

    static final int OFFLINE = 0;
    private static final String QUEUE = "queue";

    /** The HTTP status, or OFFLINE. Never on the main thread. */
    static int send(Context c, String method, String path, JSONObject body) {
        String base = Panels.prefs(c).getString("api", null);
        String token = c.getSharedPreferences("CapacitorStorage", Context.MODE_PRIVATE).getString("session.token", null);
        if (base == null || token == null) return 401;
        HttpURLConnection h = null;
        try {
            h = (HttpURLConnection) new URL(base + path).openConnection();
            h.setRequestMethod(method);
            h.setConnectTimeout(7000);
            h.setReadTimeout(7000);
            h.setRequestProperty("X-Client", "android");
            h.setRequestProperty("Authorization", "Bearer " + token);
            h.setRequestProperty("Content-Type", "application/json");
            h.setDoOutput(true);
            try (OutputStream o = h.getOutputStream()) { o.write(body.toString().getBytes(StandardCharsets.UTF_8)); }
            return h.getResponseCode();
        } catch (Exception e) {
            return OFFLINE;
        } finally {
            if (h != null) h.disconnect();
        }
    }

    /** Send it, with whatever was waiting before it; keep it when that did not work. */
    static synchronized void sendOrKeep(Context c, String path, JSONObject body) {
        SharedPreferences p = Panels.prefs(c);
        JSONArray waiting;
        try { waiting = new JSONArray(p.getString(QUEUE, "[]")); } catch (Exception e) { waiting = new JSONArray(); }
        try {
            if (path != null) waiting.put(new JSONObject().put("path", path).put("body", body));
        } catch (Exception ignored) { }
        // written down before it is tried: Android may stop us halfway
        p.edit().putString(QUEUE, waiting.toString()).commit();
        while (waiting.length() > 0) {
            JSONObject next = waiting.optJSONObject(0);
            int status = next == null ? 400 : send(c, "POST", next.optString("path"), next.optJSONObject("body"));
            // no connection, a server in trouble, or signed out: it waits. A refusal would be refused again.
            if (status == OFFLINE || status >= 500 || status == 401) break;
            waiting.remove(0);
            p.edit().putString(QUEUE, waiting.toString()).commit();
        }
        // a phone left offline for weeks need not remember every glass
        while (waiting.length() > 200) waiting.remove(0);
        p.edit().putString(QUEUE, waiting.toString()).commit();
    }
}
