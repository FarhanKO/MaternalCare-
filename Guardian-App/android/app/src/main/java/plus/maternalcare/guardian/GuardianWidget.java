package plus.maternalcare.guardian;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.widget.RemoteViews;
import org.json.JSONObject;

/** Base renderer for the guardian's two glanceable home-screen cards. */
abstract class GuardianWidget extends AppWidgetProvider {
    static final String PREFS = "guardian.widget";
    static final String KEY_DATA = "snapshot";
    abstract int layout();
    abstract boolean emergency();

    static void refreshAll(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        Class<?>[] providers = { GuardianStatusWidget.class, GuardianSosWidget.class };
        for (Class<?> p : providers) for (int id : m.getAppWidgetIds(new ComponentName(c, p))) render(c, m, id, p == GuardianSosWidget.class);
    }
    @Override public void onUpdate(Context c, AppWidgetManager m, int[] ids) { for (int id : ids) render(c,m,id,emergency()); }
    @Override public void onAppWidgetOptionsChanged(Context c, AppWidgetManager m, int id, Bundle b) { render(c,m,id,emergency()); }

    static void render(Context c, AppWidgetManager m, int id, boolean sos) {
        int layout = sos ? R.layout.widget_guardian_sos : R.layout.widget_guardian_status;
        RemoteViews v = new RemoteViews(c.getPackageName(), layout);
        Intent open = c.getPackageManager().getLaunchIntentForPackage(c.getPackageName());
        if (open != null) v.setOnClickPendingIntent(R.id.guardian_root, PendingIntent.getActivity(c, id, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        JSONObject d = null;
        try {
            String raw = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY_DATA, null);
            if (raw != null) d = new JSONObject(raw);
        } catch (Exception ignored) { }
        if (d == null) {
            v.setTextViewText(R.id.guardian_title, sos ? "Stay close" : "Pair with her" );
            v.setTextViewText(R.id.guardian_subtitle, "Open Guardian to connect and see updates");
            m.updateAppWidget(id, v); return;
        }
        JSONObject overview = d.optJSONObject("overview");
        if (overview == null) overview = new JSONObject();
        String name = overview.optString("motherName", "Her");
        boolean active = d.optBoolean("alertActive", false);
        if (sos) {
            v.setTextViewText(R.id.guardian_title, active ? "SOS · " + name + " needs help" : "All is quiet with " + name);
            long checked = d.optLong("alertCheckedAt", 0);
            v.setTextViewText(R.id.guardian_subtitle, active ? "Tap to open the alert" :
                (checked > 0 ? "No SOS · checked " + ago(checked) : "You’re ready if she needs you"));
            if (active) v.setInt(R.id.guardian_accent, "setBackgroundColor", 0xFFFFE3E1);
            String number = d.optString("emergencyNumber", "");
            if (!number.isEmpty()) {
                Intent call = new Intent(Intent.ACTION_DIAL, Uri.parse("tel:" + Uri.encode(number)));
                v.setOnClickPendingIntent(R.id.guardian_call, PendingIntent.getActivity(c, id + 5000, call, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
                v.setViewVisibility(R.id.guardian_call, View.VISIBLE);
            } else v.setViewVisibility(R.id.guardian_call, View.GONE);
        } else {
            String week = overview.isNull("week") ? "—" : "Week " + overview.optInt("week");
            int days = overview.optInt("daysToGo", -1);
            String daysLabel = days >= 0 ? days + " days to go" : "Pregnancy journey";
            v.setTextViewText(R.id.guardian_title, name);
            v.setTextViewText(R.id.guardian_subtitle, week + "  ·  " + daysLabel);
            String status = overview.optString("status", "settled");
            int tint = "high".equals(status) ? 0xFFB7424B : "watch".equals(status) ? 0xFF9A6812 : 0xFF287A61;
            v.setTextColor(R.id.guardian_status, tint);
            long updated = d.optLong("widgetUpdatedAt", 0);
            String freshness = updated > 0 ? " · " + ago(updated) : "";
            v.setTextViewText(R.id.guardian_status, ("high".equals(status) ? "Needs attention" : "watch".equals(status) ? "Worth watching" : "Settled") + freshness);
            JSONObject vitals = overview.optJSONObject("vitals");
            if (vitals != null && !vitals.isNull("systolic")) {
                String bp = vitals.optString("systolic") + "/" + (vitals.isNull("diastolic") ? "—" : vitals.optString("diastolic"));
                v.setTextViewText(R.id.guardian_detail, "Latest BP  " + bp + " mmHg");
            } else v.setTextViewText(R.id.guardian_detail, "Open the app for her latest readings");
        }
        m.updateAppWidget(id, v);
    }

    static void saveSnapshot(Context c, String json) {
        String stored = json;
        try { stored = new JSONObject(json).put("widgetUpdatedAt", System.currentTimeMillis()).toString(); } catch (Exception ignored) { }
        c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(KEY_DATA, stored).apply();
        refreshAll(c);
    }

    /** No longer paired: nothing of hers stays on the home screen. */
    static void clear(Context c) {
        c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().remove(KEY_DATA).apply();
        refreshAll(c);
    }

    /** Called by the background SOS watcher so its card stays current while the UI is closed. */
    static void saveAlert(Context c, JSONObject alert) {
        SharedPreferences p = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        try {
            JSONObject data = new JSONObject(p.getString(KEY_DATA, "{}"));
            data.put("alertActive", alert != null);
            data.put("alertCheckedAt", System.currentTimeMillis());
            p.edit().putString(KEY_DATA, data.toString()).apply();
            refreshAll(c);
        } catch (Exception ignored) { }
    }

    private static String ago(long when) {
        long mins = Math.max(0, (System.currentTimeMillis() - when) / 60000);
        if (mins < 1) return "just now";
        if (mins < 60) return mins + "m ago";
        long hours = mins / 60;
        if (hours < 24) return hours + "h ago";
        return (hours / 24) + "d ago";
    }
}
