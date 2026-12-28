package plus.maternalcare.app;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.telephony.PhoneNumberUtils;
import android.telephony.TelephonyManager;

import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

/**
 * One tap on "Call Imran (Husband)" starts the call.
 *
 * Android asks her once whether the app may make calls. If she says no, the
 * dialler opens with the number in it. The same happens for an emergency number
 * such as 911 or 999: Android lets only the phone's own dialler call those.
 */
@CapacitorPlugin(name = "DirectCall", permissions = @Permission(alias = "phone", strings = { Manifest.permission.CALL_PHONE }))
public class DirectCallPlugin extends Plugin {

    /** { number } gives { direct }: true when the call was started, false when the dialler was opened. */
    @PluginMethod
    public void call(PluginCall call) {
        String number = call.getString("number", "");
        if (number == null || number.isEmpty()) { call.reject("no number"); return; }
        if (isEmergency(number) || getPermissionState("phone") == PermissionState.GRANTED) { start(call); return; }
        requestPermissionForAlias("phone", call, "answered");
    }

    @PermissionCallback
    private void answered(PluginCall call) {
        start(call);
    }

    private void start(PluginCall call) {
        String number = call.getString("number", "");
        Uri uri = Uri.fromParts("tel", number, null);
        if (!isEmergency(number) && getPermissionState("phone") == PermissionState.GRANTED) {
            try {
                getActivity().startActivity(new Intent(Intent.ACTION_CALL, uri));
                call.resolve(new JSObject().put("direct", true));
                return;
            } catch (RuntimeException refused) { /* the dialler, below */ }
        }
        try {
            getActivity().startActivity(new Intent(Intent.ACTION_DIAL, uri));
            call.resolve(new JSObject().put("direct", false));
        } catch (RuntimeException noDialler) {
            call.reject("this device cannot make calls");
        }
    }

    @SuppressWarnings("deprecation")
    private boolean isEmergency(String number) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                TelephonyManager phone = (TelephonyManager) getContext().getSystemService(Context.TELEPHONY_SERVICE);
                return phone != null && phone.isEmergencyNumber(number);
            }
            return PhoneNumberUtils.isEmergencyNumber(number);
        } catch (RuntimeException unknown) { return false; }   // Android itself still sends it to the dialler
    }
}
