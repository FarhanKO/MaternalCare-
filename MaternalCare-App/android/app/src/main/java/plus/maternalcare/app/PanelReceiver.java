package plus.maternalcare.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;

import androidx.core.app.NotificationManagerCompat;
import androidx.core.app.RemoteInput;

import org.json.JSONObject;

/** The alarm, the phone starting up or changing its clock, and every button on a panel. */
public class PanelReceiver extends BroadcastReceiver {

    @Override
    public void onReceive(Context context, Intent intent) {
        Context c = context.getApplicationContext();
        String action = String.valueOf(intent.getAction());
        if (!Panels.PRESS.equals(action)) {
            // started again, updated, or the clock was changed: the alarm is gone or wrong
            Panels.showDue(c);
            return;
        }
        PendingResult finish = goAsync();
        new Thread(() -> {
            try { pressed(c, intent); } catch (Exception ignored) { } finally { finish.finish(); }
        }).start();
    }

    private void pressed(Context c, Intent intent) throws Exception {
        String act = intent.getStringExtra("act");
        if (intent.hasExtra("message")) {
            JSONObject m = new JSONObject(intent.getStringExtra("message"));
            if ("decline".equals(act)) {
                NotificationManagerCompat.from(c).cancel(Panels.callId(m.optString("callId")));
                PanelApi.send(c, "POST", "/calls/" + m.optString("callId") + "/end", new JSONObject());
            } else reply(c, intent, m);
            return;
        }

        JSONObject item = new JSONObject(intent.getStringExtra("item"));
        long due = intent.getLongExtra("due", 0);
        String kind = item.optString("kind");
        if ("water".equals(kind)) {
            int step = "yes".equals(act) ? 1 : -1;
            int had = Panels.logged(c).optInt("glasses");
            int now = Math.max(0, Math.min(8, had + step));
            Panels.log(c, "glasses", now);
            Panels.draw(c, item, due, "ask", true);
            if (now != had) PanelApi.sendOrKeep(c, "/daily-log/quick", new JSONObject().put("date", Panels.today()).put("glasses", step));
        } else if ("mood".equals(kind)) {
            Panels.draw(c, item, due, act, true);
            JSONObject faces = item.optJSONObject("faces");
            JSONObject face = faces == null ? null : faces.optJSONObject(act);
            if (face == null) return;                       // "Change": the faces again
            Panels.log(c, "mood", act);
            PanelApi.sendOrKeep(c, "/daily-log/quick", new JSONObject().put("date", Panels.today()).put("mood", face.optString("mood")));
        } else {
            boolean undo = "undo".equals(act);
            Panels.snooze(c, item, due, "no".equals(act) ? Panels.later(item, due) : 0);
            Panels.draw(c, item, due, undo ? "ask" : act, true);
            // the test panel has no reminder behind it
            if (!"no".equals(act) && item.has("ref")) {
                PanelApi.sendOrKeep(c, "/reminders/" + item.optString("ref") + "/done",
                    new JSONObject().put("at", iso(due)).put("undo", undo));
            }
        }
    }

    private static String iso(long ms) {
        java.text.SimpleDateFormat f = new java.text.SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", java.util.Locale.US);
        f.setTimeZone(java.util.TimeZone.getTimeZone("UTC"));
        return f.format(new java.util.Date(ms));
    }

    private void reply(Context c, Intent intent, JSONObject m) throws Exception {
        Bundle typed = RemoteInput.getResultsFromIntent(intent);
        String text = typed == null ? "" : String.valueOf(typed.getCharSequence(Panels.REPLY)).trim();
        if (text.isEmpty()) { Panels.message(c, m, null, true); return; }
        // a doctor writes from the clinic, a mother to her doctor
        boolean doctor = m.has("patientId");
        String path = doctor ? "/doctors/" + m.optString("doctorId") + "/messages" : "/messages";
        JSONObject body = new JSONObject().put("body", text);
        if (doctor) body.put("patientId", m.optString("patientId")); else body.put("doctorId", m.optString("doctorId"));
        int status = PanelApi.send(c, "POST", path, body);
        if (status >= 200 && status < 300) {
            Panels.message(c, new JSONObject(m.toString()).put("title", Panels.word(c, "reply.sent", "Reply sent")), text, true);
            Thread.sleep(3500);
            NotificationManagerCompat.from(c).cancel(Panels.talkId(m.optString("tag")));
        } else {
            // the words stay on the panel, so they are not lost
            String why = status == PanelApi.OFFLINE
                ? Panels.word(c, "reply.offline", "Not sent, there is no connection. You wrote:")
                : Panels.word(c, "reply.refused", "Not sent. Open the app to reply. You wrote:");
            Panels.message(c, m, why + "\n" + text, false);
        }
    }
}
