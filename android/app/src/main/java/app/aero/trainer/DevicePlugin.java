package app.aero.trainer;

import android.os.Build;
import android.view.HapticFeedbackConstants;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.WebSettings;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** The parts of Android that the screens need and a web page can't reach. */
@CapacitorPlugin(name = "AeroDevice")
public class DevicePlugin extends Plugin {

    private int textZoom;

    /** The first screen is drawn, so the splash screen can go. */
    @PluginMethod
    public void ready(PluginCall call) {
        ((MainActivity) getActivity()).ready = true;
        call.resolve();
    }

    /**
     * Full screen while riding, with the screen kept on. Trainer control runs in
     * the WebView, and if the screen sleeps its timers slow down. The ride screen
     * fits its own large text to the display and can't scroll, so there the phone's
     * font size setting is left out.
     */
    @PluginMethod
    public void ride(PluginCall call) {
        boolean active = call.getBoolean("active", false);
        getActivity().runOnUiThread(() -> {
            Window window = getActivity().getWindow();
            WindowInsetsControllerCompat bars = WindowCompat.getInsetsController(window, window.getDecorView());
            bars.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            WebSettings text = getBridge().getWebView().getSettings();
            if (textZoom == 0) textZoom = text.getTextZoom();
            text.setTextZoom(active ? 100 : textZoom);
            if (active) {
                window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                bars.hide(WindowInsetsCompat.Type.systemBars());
            } else {
                window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                bars.show(WindowInsetsCompat.Type.systemBars());
            }
            call.resolve();
        });
    }

    /** Follows the phone's touch feedback setting and needs no permission. */
    @PluginMethod
    public void haptic(PluginCall call) {
        boolean confirm = "confirm".equals(call.getString("kind"));
        int effect = !confirm
            ? HapticFeedbackConstants.VIRTUAL_KEY
            : Build.VERSION.SDK_INT >= Build.VERSION_CODES.R
                ? HapticFeedbackConstants.CONFIRM
                : HapticFeedbackConstants.LONG_PRESS;
        getActivity().runOnUiThread(() -> {
            getActivity().getWindow().getDecorView().performHapticFeedback(effect);
            call.resolve();
        });
    }
}
