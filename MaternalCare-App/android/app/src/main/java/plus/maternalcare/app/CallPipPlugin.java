package plus.maternalcare.app;

import android.app.PendingIntent;
import android.app.PictureInPictureParams;
import android.app.RemoteAction;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.graphics.drawable.Icon;
import android.os.Build;
import android.util.Rational;

import androidx.annotation.RequiresApi;
import androidx.core.content.ContextCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.util.ArrayList;
import java.util.List;

/**
 * A call that stays on the screen after leaving the app, as a small window
 * over whatever is opened next (Android's picture-in-picture, from 8.0).
 *
 *   set     there is a call or there is not, and whether the microphone is on
 *   enter   go small now ("back" with nothing left to go back to)
 *
 * and to the page:
 *
 *   pip     the app is inside the small window, or whole again
 *   action  one of the window's own two buttons: "mic" or "end"
 *
 * On Android 12 and later the system makes the app small by itself on the way
 * out; before that MainActivity does it from onUserLeaveHint. The page draws
 * the picture either way (src/lib/callPip.ts).
 */
@CapacitorPlugin(name = "CallPip")
public class CallPipPlugin extends Plugin {

    private static final String ACTION = "plus.maternalcare.app.CALL_PIP";

    private boolean active;
    private boolean muted;
    private String muteLabel = "Mute";
    private String unmuteLabel = "Unmute";
    private String endLabel = "End call";
    /** the app opened something itself, a photo to choose: that is not leaving */
    private boolean choosing;
    private BroadcastReceiver buttons;

    private boolean supported() {
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                && getContext().getPackageManager().hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE);
    }

    @PluginMethod
    public void set(PluginCall call) {
        boolean on = Boolean.TRUE.equals(call.getBoolean("active", false));
        boolean off = Boolean.TRUE.equals(call.getBoolean("muted", false));
        String mute = call.getString("mute", muteLabel);
        String unmute = call.getString("unmute", unmuteLabel);
        String end = call.getString("end", endLabel);
        getActivity().runOnUiThread(() -> {
            active = on;
            muted = off;
            muteLabel = mute;
            unmuteLabel = unmute;
            endLabel = end;
            apply();
            listen(on);
            // the call is over: what is left would be the whole app in a tiny window
            if (!on && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && getActivity().isInPictureInPictureMode()) {
                getActivity().moveTaskToBack(true);
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void enter(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            JSObject out = new JSObject();
            out.put("entered", goSmall());
            call.resolve(out);
        });
    }

    /** Home, or another app, before Android 12. From 12 on, setAutoEnterEnabled has done it. */
    void leaving() {
        if (active && !choosing && Build.VERSION.SDK_INT < Build.VERSION_CODES.S) goSmall();
    }

    void choosing(boolean now) {
        if (choosing == now) return;
        choosing = now;
        if (active) apply();
    }

    void changed(boolean inside) {
        JSObject data = new JSObject();
        data.put("inside", inside);
        notifyListeners("pip", data);
    }

    @Override
    protected void handleOnDestroy() {
        listen(false);
    }

    private boolean goSmall() {
        if (!active || !supported()) return false;
        try {
            return getActivity().enterPictureInPictureMode(params());
        } catch (IllegalStateException | IllegalArgumentException e) {
            return false;                    // the phone does not allow it: the app is only put away
        }
    }

    private void apply() {
        if (!supported()) return;
        try {
            getActivity().setPictureInPictureParams(params());
        } catch (IllegalStateException | IllegalArgumentException e) {
            // nothing to set on this phone
        }
    }

    @RequiresApi(Build.VERSION_CODES.O)
    private PictureInPictureParams params() {
        List<RemoteAction> actions = new ArrayList<>();
        if (active) {
            actions.add(action("mic", 1, muted ? R.drawable.ic_call_mic_off : R.drawable.ic_call_mic, muted ? unmuteLabel : muteLabel));
            actions.add(action("end", 2, R.drawable.ic_call_end, endLabel));
        }
        PictureInPictureParams.Builder b = new PictureInPictureParams.Builder()
                .setAspectRatio(new Rational(3, 4))
                .setActions(actions);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) b.setAutoEnterEnabled(active && !choosing);
        return b.build();
    }

    @RequiresApi(Build.VERSION_CODES.O)
    private RemoteAction action(String id, int code, int icon, String label) {
        Intent intent = new Intent(ACTION).setPackage(getContext().getPackageName()).putExtra("id", id);
        PendingIntent press = PendingIntent.getBroadcast(getContext(), code, intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        return new RemoteAction(Icon.createWithResource(getContext(), icon), label, label, press);
    }

    private void listen(boolean on) {
        if (on && buttons == null) {
            buttons = new BroadcastReceiver() {
                @Override
                public void onReceive(Context context, Intent intent) {
                    JSObject data = new JSObject();
                    data.put("id", intent.getStringExtra("id"));
                    notifyListeners("action", data);
                }
            };
            ContextCompat.registerReceiver(getContext(), buttons, new IntentFilter(ACTION), ContextCompat.RECEIVER_NOT_EXPORTED);
        } else if (!on && buttons != null) {
            getContext().unregisterReceiver(buttons);
            buttons = null;
        }
    }
}
