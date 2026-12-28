package plus.maternalcare.app;

import android.Manifest;
import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.os.Build;
import android.view.View;
import android.widget.RemoteViews;

import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.app.RemoteInput;
import androidx.core.content.ContextCompat;

import org.json.JSONArray;
import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Date;
import java.util.Locale;

/**
 * The notification panels: reminders, water, mood, readings, the week, and a
 * doctor's message or call.
 *
 * The app hands over a list (src/lib/panels.ts), each entry with its words
 * and its time. It is kept here, so the panels appear with the app closed and
 * without a network. One alarm is set, for whichever comes next; when it goes
 * off everything due is shown and the next one is set.
 *
 * Pressing a button comes back to PanelReceiver, which tells the server
 * (PanelApi) and draws the same panel again with the answer on it.
 */
final class Panels {
    private Panels() { }

    static final String CARE = "panels";
    static final String TALK = "messages";
    static final String CALLS = "calls";

    static final String SHOW = "plus.maternalcare.app.PANEL_SHOW";
    static final String PRESS = "plus.maternalcare.app.PANEL_PRESS";
    static final String URL = "panel_url";
    static final String REPLY = "reply";

    /** Something due while the phone was off is still shown this long after. */
    private static final long LATE = 2 * 3600_000L;
    private static final long DAY = 86_400_000L;
    static final String[] MOODS = { "happy", "calm", "tired", "sad", "angry" };

    static SharedPreferences prefs(Context c) { return c.getSharedPreferences("panels", Context.MODE_PRIVATE); }

    /* ------------------------------------------------------------ the list */

    static JSONArray list(Context c, String key) {
        try { return new JSONArray(prefs(c).getString(key, "[]")); } catch (Exception e) { return new JSONArray(); }
    }

    /** A word in her language, as the app last gave it. */
    static String word(Context c, String key, String fallback) {
        try { return new JSONObject(prefs(c).getString("words", "{}")).optString(key, fallback); } catch (Exception e) { return fallback; }
    }

    /** A number in her digits. */
    static String num(Context c, String s) {
        String digits = word(c, "digits", "");
        if (digits.length() != 10) return s;
        StringBuilder out = new StringBuilder();
        for (char ch : s.toCharArray()) out.append(ch >= '0' && ch <= '9' ? digits.charAt(ch - '0') : ch);
        return out.toString();
    }

    /** When "In 10 min", "Later today" or "Tomorrow" comes round. Tomorrow is the same time a day on. */
    static long later(JSONObject item, long due) {
        long wait = item.optLong("laterMs", 600_000);
        long now = System.currentTimeMillis();
        return wait >= DAY && due + wait > now ? due + wait : now + wait;
    }

    static String today() { return new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date()); }

    /** What she has already logged today: glasses, mood, readings. Empty on a new day. */
    static JSONObject logged(Context c) {
        try {
            JSONObject s = new JSONObject(prefs(c).getString("logged", "{}"));
            if (today().equals(s.optString("date"))) return s;
        } catch (Exception ignored) { }
        try { return new JSONObject().put("date", today()); } catch (Exception e) { return new JSONObject(); }
    }

    static void log(Context c, String key, Object value) {
        try { prefs(c).edit().putString("logged", logged(c).put(key, value).toString()).commit(); } catch (Exception ignored) { }
    }

    /** The first time after `after` that this entry is due, or 0. A daily one keeps its hour when the clocks change. */
    static long next(JSONObject item, long after) {
        long at = item.optLong("at");
        // the weekly panel stops at the due date
        if (item.has("until") && after > item.optLong("until")) return 0;
        if (at > after) return at;
        String repeat = item.optString("repeat", "once");
        if (!"daily".equals(repeat) && !"weekly".equals(repeat)) return 0;
        int step = "weekly".equals(repeat) ? 7 : 1;
        Calendar k = Calendar.getInstance();
        k.setTimeInMillis(at);
        k.add(Calendar.DAY_OF_YEAR, (int) Math.max(0, (after - at) / DAY / step - 1) * step);
        while (k.getTimeInMillis() <= after) k.add(Calendar.DAY_OF_YEAR, step);
        return k.getTimeInMillis();
    }

    /* ------------------------------------------------------------ the alarm */

    static void arm(Context c) {
        long now = System.currentTimeMillis();
        long soonest = Long.MAX_VALUE;
        for (String key : new String[] { "items", "snoozed" }) {
            JSONArray a = list(c, key);
            for (int i = 0; i < a.length(); i++) {
                long at = next(a.optJSONObject(i), now);
                if (at > 0) soonest = Math.min(soonest, at);
            }
        }
        AlarmManager m = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        PendingIntent p = PendingIntent.getBroadcast(c, 1, new Intent(c, PanelReceiver.class).setAction(SHOW),
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        if (soonest == Long.MAX_VALUE) { m.cancel(p); return; }
        boolean exact = Build.VERSION.SDK_INT < Build.VERSION_CODES.S || m.canScheduleExactAlarms();
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) m.setExact(AlarmManager.RTC_WAKEUP, soonest, p);
        else if (exact) m.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, soonest, p);
        else m.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, soonest, p);
    }

    /** Show everything that fell due since the last look. */
    static synchronized void showDue(Context c) {
        long now = System.currentTimeMillis();
        long since = Math.max(prefs(c).getLong("shown", now - LATE), now - LATE);
        prefs(c).edit().putLong("shown", now).commit();
        JSONObject day = logged(c);
        JSONArray items = list(c, "items");
        for (int i = 0; i < items.length(); i++) {
            JSONObject item = items.optJSONObject(i);
            long at = next(item, since);
            if (at == 0 || at > now) continue;
            String kind = item.optString("kind");
            // already answered today: nothing to ask
            if ("mood".equals(kind) && day.has("mood")) continue;
            if ("readings".equals(kind) && day.optBoolean("readings")) continue;
            if ("water".equals(kind) && day.optInt("glasses") >= 8) continue;
            draw(c, item, at, "ask", false);
        }
        JSONArray snoozed = list(c, "snoozed");
        JSONArray left = new JSONArray();
        for (int i = 0; i < snoozed.length(); i++) {
            JSONObject item = snoozed.optJSONObject(i);
            if (item.optLong("at") > now) left.put(item);
            else if (item.optLong("at") > now - LATE) draw(c, item, item.optLong("due"), "ask", false);
        }
        prefs(c).edit().putString("snoozed", left.toString()).commit();
        arm(c);
    }

    /** Ask again later. `due` stays the time it was first for, which is what "Taken" is about. */
    static synchronized void snooze(Context c, JSONObject item, long due, long at) {
        try {
            JSONArray a = without(list(c, "snoozed"), item.optInt("id"));
            if (at > 0) a.put(new JSONObject(item.toString()).put("at", at).put("due", due).put("repeat", "once"));
            prefs(c).edit().putString("snoozed", a.toString()).commit();
        } catch (Exception ignored) { }
        arm(c);
    }

    private static JSONArray without(JSONArray a, int id) {
        JSONArray out = new JSONArray();
        for (int i = 0; i < a.length(); i++) if (a.optJSONObject(i).optInt("id") != id) out.put(a.optJSONObject(i));
        return out;
    }

    /** Signed out: nothing of hers stays on this phone. */
    static void forget(Context c) {
        prefs(c).edit().clear().commit();
        arm(c);
        NotificationManagerCompat.from(c).cancelAll();
    }

    /* ------------------------------------------------------------ drawing */

    static void channels(Context c) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager m = c.getSystemService(NotificationManager.class);
        NotificationChannel care = new NotificationChannel(CARE, word(c, "channel.care", "Reminders and check-ins"), NotificationManager.IMPORTANCE_HIGH);
        NotificationChannel talk = new NotificationChannel(TALK, word(c, "channel.messages", "Messages"), NotificationManager.IMPORTANCE_HIGH);
        NotificationChannel calls = new NotificationChannel(CALLS, word(c, "channel.calls", "Calls"), NotificationManager.IMPORTANCE_HIGH);
        calls.setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE),
            new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE).build());
        calls.setVibrationPattern(new long[] { 0, 500, 250, 500, 250, 500 });
        for (NotificationChannel ch : new NotificationChannel[] { care, talk, calls }) {
            ch.setLockscreenVisibility(Notification.VISIBILITY_PRIVATE);
            m.createNotificationChannel(ch);
        }
        // the channel reminders used before the panels
        m.deleteNotificationChannel("reminders");
    }

    private static int res(Context c, String name, String type) {
        return c.getResources().getIdentifier(name, type, c.getPackageName());
    }

    /** One set of colours for each kind; a kind without its own takes the app's blue. */
    private static String look(Context c, String kind) { return res(c, "panel_btn_" + kind, "drawable") != 0 ? kind : "doctor"; }

    private static NotificationCompat.Builder builder(Context c, String channel, String kind, String title, String text) {
        channels(c);
        Notification hidden = new NotificationCompat.Builder(c, channel)
            .setSmallIcon(R.drawable.ic_stat_maternalcare)
            .setColor(ContextCompat.getColor(c, R.color.panel_doctor))
            .setContentTitle("MaternalCare+")
            .setContentText(word(c, "hidden", "Unlock to see it."))
            .build();
        return new NotificationCompat.Builder(c, channel)
            .setSmallIcon(R.drawable.ic_stat_maternalcare)
            .setColor(ContextCompat.getColor(c, res(c, "panel_" + look(c, kind), "color")))
            .setContentTitle(title)
            .setContentText(text)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setDefaults(NotificationCompat.DEFAULT_ALL)
            // on a locked phone set to hide private content, only that there is something
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setPublicVersion(hidden)
            .setAutoCancel(true);
    }

    static void post(Context c, int id, Notification n) {
        if (Build.VERSION.SDK_INT >= 33 && ContextCompat.checkSelfPermission(c, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return;
        NotificationManagerCompat.from(c).notify(id, n);
    }

    static PendingIntent open(Context c, int id, String url) {
        Intent i = new Intent(c, MainActivity.class).setAction(Intent.ACTION_VIEW).putExtra(URL, url).putExtra("panel_id", id)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        // the request code tells two links apart; extras alone do not
        return PendingIntent.getActivity(c, (id + url).hashCode(), i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static PendingIntent press(Context c, JSONObject item, long due, String act) {
        Intent i = new Intent(c, PanelReceiver.class).setAction(PRESS)
            .putExtra("item", item.toString()).putExtra("due", due).putExtra("act", act);
        return PendingIntent.getBroadcast(c, (item.optInt("id") + act).hashCode(), i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /**
     * Draw one entry. `phase` is "ask", or what she pressed: "yes", "no", a
     * mood. `quiet` redraws a panel that is already there, without a sound.
     */
    static void draw(Context c, JSONObject item, long due, String phase, boolean quiet) {
        int id = item.optInt("id");
        String kind = item.optString("kind");
        String url = item.optString("url", "/mother");
        String title = item.optString("title");
        String text = item.optString("sub");
        String yes = item.optString("yes");
        String no = item.optString("no");
        PendingIntent onYes = press(c, item, due, "yes");
        PendingIntent onNo = press(c, item, due, "no");
        String look = look(c, kind);
        Bitmap picture = null;
        int art = res(c, "panel_art_" + kind, "drawable");
        String emoji = null;
        String weekNumber = "";

        if ("water".equals(kind)) {
            int n = logged(c).optInt("glasses");
            title = title.replace("{n}", num(c, String.valueOf(n)));
            JSONArray tips = item.optJSONArray("tips");
            text = tips == null ? "" : tips.optString(Math.min(n, 8));
            picture = PanelArt.glass(c, n);
        } else if ("week".equals(kind)) {
            long now = System.currentTimeMillis();
            int week = (int) ((now - item.optLong("lmpMs")) / (7 * DAY));
            weekNumber = num(c, String.valueOf(week));
            title = title.replace("{n}", weekNumber);
            JSONObject sizes = item.optJSONObject("sizes");
            String size = sizes == null ? "" : sizes.optString(String.valueOf(week));
            if (size.isEmpty()) text = item.optString("plain");
            String days = String.valueOf(Math.max(0, Math.round((item.optLong("eddMs") - now) / (double) DAY)));
            text = text.replace("{size}", size).replace("{d}", num(c, days));
            picture = PanelArt.week(c, week);
        } else if ("mood".equals(kind) && !"ask".equals(phase)) {
            JSONObject face = item.optJSONObject("faces") == null ? null : item.optJSONObject("faces").optJSONObject(phase);
            if (face == null) return;
            title = face.optString("title");
            text = face.optString("text");
            emoji = face.optString("face");
            yes = face.optBoolean("ask") ? item.optString("doctor") : "";
            onYes = open(c, id, "/mother?tab=care");
            no = item.optString("change");
            onNo = press(c, item, due, "ask");
        } else if ("yes".equals(phase) || "no".equals(phase)) {
            text = item.optString("yes".equals(phase) ? "done" : "again")
                .replace("{t}", num(c, android.text.format.DateFormat.getTimeFormat(c).format(new Date(later(item, due)))));
            yes = "";
            no = item.optString("undo");
            onNo = press(c, item, due, "undo");
        }
        // these open the app, and Android lets only the button itself do that
        if ("ask".equals(phase) && item.has("yesUrl")) onYes = open(c, id, item.optString("yesUrl"));
        if ("ask".equals(phase) && item.has("noUrl")) onNo = open(c, id, item.optString("noUrl"));

        RemoteViews big;
        RemoteViews heads;
        if ("mood".equals(kind) && "ask".equals(phase)) {
            big = moods(c, item, due);
            heads = big;
        } else {
            big = new RemoteViews(c.getPackageName(), R.layout.panel_body);
            heads = new RemoteViews(c.getPackageName(), R.layout.panel_heads);
            for (RemoteViews v : new RemoteViews[] { big, heads }) {
                v.setTextViewText(R.id.panel_title, title);
                v.setTextViewText(R.id.panel_text, text);
                v.setViewVisibility(R.id.panel_text, text.isEmpty() ? View.GONE : View.VISIBLE);
                v.setViewVisibility(R.id.panel_actions, yes.isEmpty() && no.isEmpty() ? View.GONE : View.VISIBLE);
                // a lone quiet button takes the first place, so it starts where the words do
                boolean lone = yes.isEmpty();
                button(c, v, R.id.panel_yes, lone ? no : yes, look, !lone, lone ? onNo : onYes);
                button(c, v, R.id.panel_no, lone ? "" : no, look, false, onNo);
            }
            if (emoji != null) {
                big.setTextViewText(R.id.panel_emoji, emoji);
                big.setViewVisibility(R.id.panel_emoji, View.VISIBLE);
                big.setViewVisibility(R.id.panel_art, View.GONE);
            } else if (picture != null) big.setImageViewBitmap(R.id.panel_art, picture);
            else if (art != 0) big.setImageViewResource(R.id.panel_art, art);
            else big.setViewVisibility(R.id.panel_art, View.GONE);
            if ("week".equals(kind)) {
                big.setTextViewText(R.id.panel_week, weekNumber);
                big.setViewVisibility(R.id.panel_week, View.VISIBLE);
            }
            if ("doctor".equals(kind) && due > 0) {
                Date d = new Date(due);
                big.setTextViewText(R.id.panel_day, new SimpleDateFormat("EEE", word(c, "digits", "").isEmpty() ? Locale.getDefault() : new Locale("bn")).format(d));
                big.setTextViewText(R.id.panel_date, num(c, new SimpleDateFormat("d", Locale.US).format(d)));
                big.setViewVisibility(R.id.panel_day, View.VISIBLE);
                big.setViewVisibility(R.id.panel_date, View.VISIBLE);
            }
        }

        NotificationCompat.Builder b = builder(c, CARE, kind, title, text)
            .setSubText(item.optString("label"))
            .setContentIntent(open(c, id, url))
            .setCategory(NotificationCompat.CATEGORY_REMINDER)
            .setStyle(new NotificationCompat.DecoratedCustomViewStyle())
            .setCustomBigContentView(big)
            .setCustomHeadsUpContentView(heads)
            .setOnlyAlertOnce(quiet);
        if (due > 0) b.setWhen(due).setShowWhen(true);
        if (quiet) b.setSilent(true);
        // an answered reminder has said its piece; it goes by itself
        if (quiet && !"ask".equals(phase) && !"mood".equals(kind)) b.setTimeoutAfter(20_000);
        post(c, id, b.build());
    }

    private static void button(Context c, RemoteViews v, int id, String label, String look, boolean main, PendingIntent on) {
        if (label.isEmpty()) { v.setViewVisibility(id, View.GONE); return; }
        v.setViewVisibility(id, View.VISIBLE);
        v.setTextViewText(id, label);
        v.setInt(id, "setBackgroundResource", res(c, (main ? "panel_btn_" : "panel_soft_") + look, "drawable"));
        int color = res(c, "panel_" + look + (main ? "_on" : "_ink"), "color");
        // named, not worked out here: the phone may turn dark while the panel is showing
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) v.setColor(id, "setTextColor", color);
        else v.setTextColor(id, ContextCompat.getColor(c, color));
        v.setOnClickPendingIntent(id, on);
    }

    private static RemoteViews moods(Context c, JSONObject item, long due) {
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.panel_mood);
        v.setTextViewText(R.id.panel_title, item.optString("title"));
        JSONObject faces = item.optJSONObject("faces");
        for (String m : MOODS) {
            JSONObject f = faces == null ? null : faces.optJSONObject(m);
            int id = res(c, "mood_" + m, "id");
            if (f == null) { v.setViewVisibility(id, View.GONE); continue; }
            v.setTextViewText(res(c, "mood_" + m + "_name", "id"), f.optString("name"));
            v.setContentDescription(id, f.optString("name"));
            v.setOnClickPendingIntent(id, press(c, item, due, m));
        }
        return v;
    }

    /* ------------------------------------------------- from the server */

    static int talkId(String tag) { return ("talk" + tag).hashCode(); }

    /** A message: who it is from is never said on the lock screen. `note` is what became of a reply. */
    static void message(Context c, JSONObject m, String note, boolean quiet) {
        String tag = m.optString("tag");
        int id = talkId(tag);
        String text = note != null ? note : m.optString("body");
        NotificationCompat.Builder b = builder(c, TALK, "message", m.optString("title"), text)
            .setSubText(word(c, "label.message", "Message"))
            .setStyle(new NotificationCompat.BigTextStyle().bigText(text))
            .setCategory(NotificationCompat.CATEGORY_MESSAGE)
            .setContentIntent(open(c, id, m.optString("url", "/")))
            .setOnlyAlertOnce(quiet);
        if (quiet) b.setSilent(true);
        if (m.has("doctorId")) {
            // the typed words are added to this intent, so it has to stay changeable
            int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S ? PendingIntent.FLAG_MUTABLE : 0);
            Intent i = new Intent(c, PanelReceiver.class).setAction(PRESS).putExtra("message", m.toString()).putExtra("act", "reply");
            b.addAction(new NotificationCompat.Action.Builder(0, word(c, "reply", "Reply"), PendingIntent.getBroadcast(c, id, i, flags))
                .addRemoteInput(new RemoteInput.Builder(REPLY).setLabel(word(c, "reply.hint", "Write a reply")).build())
                .setSemanticAction(NotificationCompat.Action.SEMANTIC_ACTION_REPLY)
                .setAllowGeneratedReplies(false)
                .build());
        }
        post(c, id, b.build());
    }

    static int callId(String id) { return ("call" + id).hashCode(); }

    /** The doctor is ringing. It stays until she answers, declines, or it stops. */
    static void call(Context c, JSONObject m) {
        String callId = m.optString("callId");
        int id = callId(callId);
        String name = m.optString("name", m.optString("title"));
        String text = word(c, "call.line", "Your doctor is calling");
        String url = m.optString("url", "/mother");
        Intent no = new Intent(c, PanelReceiver.class).setAction(PRESS).putExtra("message", m.toString()).putExtra("act", "decline");
        PendingIntent onNo = PendingIntent.getBroadcast(c, id, no, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        PendingIntent onYes = open(c, id, url + "&answer=1");
        float wide = Math.min(420, c.getResources().getDisplayMetrics().widthPixels / c.getResources().getDisplayMetrics().density);
        RemoteViews big = new RemoteViews(c.getPackageName(), R.layout.panel_call);
        RemoteViews heads = new RemoteViews(c.getPackageName(), R.layout.panel_call_heads);
        // Android keeps a margin for its own icon and arrow, a wider one while it drops down
        big.setImageViewBitmap(R.id.call_back, PanelArt.beams(c, wide - 114, 132));
        heads.setImageViewBitmap(R.id.call_back, PanelArt.beams(c, wide - 150, 108));
        for (RemoteViews v : new RemoteViews[] { big, heads }) {
            v.setImageViewBitmap(R.id.call_face, PanelArt.caller(c, name));
            v.setTextViewText(R.id.panel_title, name);
            v.setTextViewText(R.id.panel_text, text);
            v.setTextViewText(R.id.panel_yes, word(c, "call.answer", "Answer"));
            v.setTextViewText(R.id.panel_no, word(c, "call.decline", "Decline"));
            v.setOnClickPendingIntent(R.id.panel_yes, onYes);
            v.setOnClickPendingIntent(R.id.panel_no, onNo);
        }
        NotificationCompat.Builder b = builder(c, CALLS, "doctor", name, text)
            .setSubText(word(c, "label.call", "Video call"))
            .setStyle(new NotificationCompat.DecoratedCustomViewStyle())
            .setCustomBigContentView(big)
            .setCustomHeadsUpContentView(heads)
            .setCategory(NotificationCompat.CATEGORY_CALL)
            .setContentIntent(open(c, id, url))
            // keeps it on the screen while it rings, and lights a sleeping phone
            .setFullScreenIntent(open(c, id, url), true)
            .setOngoing(true)
            .setAutoCancel(true)
            .setTimeoutAfter(45_000);
        Notification n = b.build();
        n.flags |= Notification.FLAG_INSISTENT;         // the ringtone goes on, it does not play once
        post(c, id, n);
    }

    /** The app is open and rings by itself. */
    static void quietCalls(Context c) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return;
        NotificationManager m = c.getSystemService(NotificationManager.class);
        for (android.service.notification.StatusBarNotification n : m.getActiveNotifications()) {
            if (Notification.CATEGORY_CALL.equals(n.getNotification().category)) m.cancel(n.getId());
        }
    }

    /** Anything else the server says: a review that is ready, a warning. */
    static void plain(Context c, JSONObject m) {
        int id = talkId(m.optString("tag"));
        post(c, id, builder(c, TALK, "message", m.optString("title"), m.optString("body"))
            .setStyle(new NotificationCompat.BigTextStyle().bigText(m.optString("body")))
            .setContentIntent(open(c, id, m.optString("url", "/")))
            .build());
    }
}
