package plus.maternalcare.app;

import android.content.Intent;
import android.content.res.Configuration;
import android.os.Bundle;

import com.getcapacitor.BridgeActivity;
import com.getcapacitor.PluginHandle;

public class MainActivity extends BridgeActivity {
    /** The app is on the screen, so a call rings in it and not in a notification. */
    static volatile boolean visible = false;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        // the bridge to the home-screen widget; must be known before the WebView loads
        registerPlugin(WidgetPlugin.class);
        // and a call that stays on the screen when the app is left
        registerPlugin(CallPipPlugin.class);
        // and the phone's location switch, asked for when she opens SOS
        registerPlugin(LocationSwitchPlugin.class);
        // and the two call buttons, which start the call in one tap
        registerPlugin(DirectCallPlugin.class);
        // and the notification panels
        registerPlugin(PanelPlugin.class);
        super.onCreate(savedInstanceState);
    }

    private CallPipPlugin call() {
        PluginHandle handle = getBridge() == null ? null : getBridge().getPlugin("CallPip");
        return handle == null ? null : (CallPipPlugin) handle.getInstance();
    }

    @Override
    protected void onUserLeaveHint() {
        super.onUserLeaveHint();
        if (call() != null) call().leaving();
    }

    @Override
    public void onPictureInPictureModeChanged(boolean inside, Configuration config) {
        super.onPictureInPictureModeChanged(inside, config);
        if (call() != null) call().changed(inside);
    }

    @Override
    public void onPause() {
        visible = false;
        super.onPause();
    }

    /** Choosing a photo opens another screen over this one: the call must not take it for leaving. */
    @Override
    public void startActivityForResult(Intent intent, int requestCode, Bundle options) {
        if (requestCode >= 0 && call() != null) call().choosing(true);
        super.startActivityForResult(intent, requestCode, options);
    }

    @Override
    public void onResume() {
        super.onResume();
        visible = true;
        if (call() != null) call().choosing(false);
    }
}
