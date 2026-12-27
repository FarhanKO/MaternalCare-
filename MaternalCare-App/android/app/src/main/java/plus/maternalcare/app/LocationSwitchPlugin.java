package plus.maternalcare.app;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.location.LocationManager;
import android.net.Uri;
import android.provider.Settings;

import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.IntentSenderRequest;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.core.location.LocationManagerCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.common.api.ResolvableApiException;
import com.google.android.gms.location.LocationRequest;
import com.google.android.gms.location.LocationServices;
import com.google.android.gms.location.LocationSettingsRequest;
import com.google.android.gms.location.Priority;

/**
 * The phone's own location switch, for the SOS screen.
 *
 * Android does not let an app turn location on by itself. The nearest thing is
 * the system's box, "turn on location?", which switches it on with one tap and
 * without leaving the app. On a phone without Google's services there is no
 * such box, and the answer is simply how the switch stands.
 */
@CapacitorPlugin(name = "LocationSwitch")
public class LocationSwitchPlugin extends Plugin {

    private ActivityResultLauncher<IntentSenderRequest> box;
    private PluginCall waiting;

    @Override
    public void load() {
        box = bridge.registerForActivityResult(new ActivityResultContracts.StartIntentSenderForResult(),
                result -> answer(result.getResultCode() == Activity.RESULT_OK || isOn()));
    }

    private boolean isOn() {
        LocationManager manager = (LocationManager) getContext().getSystemService(Context.LOCATION_SERVICE);
        return manager != null && LocationManagerCompat.isLocationEnabled(manager);
    }

    private void answer(boolean on) {
        PluginCall call = waiting;
        waiting = null;
        if (call != null) call.resolve(new JSObject().put("on", on));
    }

    /** { on } — already on, turned on in the box, or not. */
    @PluginMethod
    public void turnOn(PluginCall call) {
        if (isOn()) { call.resolve(new JSObject().put("on", true)); return; }
        getActivity().runOnUiThread(() -> {
            if (waiting != null) { call.resolve(new JSObject().put("on", false)); return; }   // the box is up already
            waiting = call;
            LocationRequest precise = new LocationRequest.Builder(Priority.PRIORITY_HIGH_ACCURACY, 10000).build();
            LocationServices.getSettingsClient(getActivity())
                    .checkLocationSettings(new LocationSettingsRequest.Builder().addLocationRequest(precise).setAlwaysShow(true).build())
                    .addOnSuccessListener(r -> answer(true))
                    .addOnFailureListener(e -> {
                        if (!(e instanceof ResolvableApiException)) { answer(isOn()); return; }
                        try {
                            box.launch(new IntentSenderRequest.Builder(((ResolvableApiException) e).getResolution()).build());
                        } catch (Exception failed) { answer(isOn()); }
                    });
        });
    }

    /** This app's page in the settings, for a permission that was refused for good. */
    @PluginMethod
    public void openSettings(PluginCall call) {
        getActivity().startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                Uri.fromParts("package", getContext().getPackageName(), null)));
        call.resolve();
    }
}
