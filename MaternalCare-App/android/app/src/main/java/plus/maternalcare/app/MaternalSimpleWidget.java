package plus.maternalcare.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;
import android.view.View;
import android.widget.RemoteViews;

import org.json.JSONArray;
import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/** Shared renderer for the focused pregnancy, care-plan and gentle-nudge widgets. */
abstract class MaternalSimpleWidget extends AppWidgetProvider {
    abstract int layout();
    abstract String kind();

    @Override public void onUpdate(Context c, AppWidgetManager m, int[] ids) {
        for (int id : ids) render(c, m, id);
    }
    @Override public void onAppWidgetOptionsChanged(Context c, AppWidgetManager m, int id, Bundle b) {
        render(c, m, id);
    }

    private void render(Context c, AppWidgetManager m, int id) {
        RemoteViews v = new RemoteViews(c.getPackageName(), layout());
        Intent open = c.getPackageManager().getLaunchIntentForPackage(c.getPackageName());
        if (open != null) v.setOnClickPendingIntent(R.id.widget_root, PendingIntent.getActivity(c,
            id, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));

        JSONObject s = null;
        try {
            String raw = c.getSharedPreferences(MaternalCareWidget.PREFS, Context.MODE_PRIVATE)
                .getString(MaternalCareWidget.KEY_SNAPSHOT, null);
            if (raw != null) s = new JSONObject(raw);
        } catch (Exception ignored) { }
        if (s == null) {
            v.setViewVisibility(R.id.widget_empty, View.VISIBLE);
            v.setViewVisibility(R.id.widget_content, View.GONE);
            m.updateAppWidget(id, v);
            return;
        }
        v.setViewVisibility(R.id.widget_empty, View.GONE);
        v.setViewVisibility(R.id.widget_content, View.VISIBLE);
        String name = s.isNull("name") ? "" : s.optString("name", "");
        if (name.isEmpty()) name = "you";
        long now = System.currentTimeMillis();

        if ("week".equals(kind())) {
            long lmp = s.optLong("lmpMs", 0);
            long edd = s.optLong("eddMs", 0);
            if (lmp > 0 && edd > 0) {
                int week = (int)Math.max(0, (now - lmp) / (7L * 86400000L));
                int days = (int)Math.round((edd - now) / 86400000d);
                String trimester = week < 14 ? "First trimester" : week < 28 ? "Second trimester" : "Third trimester";
                v.setTextViewText(R.id.widget_title, "Week " + week);
                v.setTextViewText(R.id.widget_subtitle, trimester + (days >= 0 ? " · " + days + " days to go" : ""));
                v.setProgressBar(R.id.widget_progress, 40, Math.min(40, week), false);
                // the size line was written for the snapshot's week; a later week has outgrown it
                int snapWeek = s.isNull("week") ? -1 : s.optInt("week", -1);
                String baby = week == snapWeek && !s.isNull("babySize") ? s.optString("babySize", "") : "";
                v.setTextViewText(R.id.widget_detail, baby.isEmpty() ? "Your journey, one week at a time" : "Baby is about " + baby);
            } else {
                v.setTextViewText(R.id.widget_title, "Your care journey");
                v.setTextViewText(R.id.widget_subtitle, "A little care, every day");
                v.setProgressBar(R.id.widget_progress, 40, 0, false);
                v.setTextViewText(R.id.widget_detail, "you".equals(name) ? "Welcome" : "Welcome, " + name);
            }
        } else if ("care".equals(kind())) {
            JSONArray reminders = s.optJSONArray("reminders");
            JSONObject next = reminders != null && reminders.length() > 0 ? reminders.optJSONObject(0) : null;
            if (next != null) {
                long at = next.optLong("atMs", 0);
                String date = new SimpleDateFormat("EEE, h:mm a", Locale.getDefault()).format(new Date(at));
                v.setTextViewText(R.id.widget_title, next.optString("title", "Next reminder"));
                v.setTextViewText(R.id.widget_subtitle, "UP NEXT  ·  " + date);
            } else {
                v.setTextViewText(R.id.widget_title, "A gentle pause");
                v.setTextViewText(R.id.widget_subtitle, "No reminders planned right now");
            }
            JSONObject reading = s.optJSONObject("reading");
            v.setTextViewText(R.id.widget_detail, reading == null ? "Take a breath. You’re doing enough." :
                "This week: " + reading.optString("title", "A short read") + " · " + reading.optInt("mins", 3) + " min");
        } else {
            // today's appreciation note first: a milestone, the weather, a reading that needs care
            JSONObject h = s.optJSONObject("highlight");
            if (h != null && now < h.optLong("untilMs", 0)) {
                v.setTextViewText(R.id.widget_title, h.optString("emoji", "💌") + "  " + h.optString("title", ""));
                v.setTextViewText(R.id.widget_subtitle, "For " + name + "  ·  tap to open");
                v.setTextViewText(R.id.widget_detail, h.optString("text", ""));
                v.setViewVisibility(R.id.widget_detail, View.VISIBLE);
                m.updateAppWidget(id, v);
                return;
            }
            JSONArray all = s.optJSONArray("messages");
            JSONObject chosen = MaternalCareWidget.chooseMessage(all, 0, now);
            v.setTextViewText(R.id.widget_title, chosen == null ? "A moment for you" : chosen.optString("text", "You are doing beautifully."));
            v.setTextViewText(R.id.widget_subtitle, "A little reminder for " + name + "  ·  tap to open");
            v.setTextViewText(R.id.widget_detail, "Breathe in. You and your baby are growing together.");
        }
        m.updateAppWidget(id, v);
    }
}
