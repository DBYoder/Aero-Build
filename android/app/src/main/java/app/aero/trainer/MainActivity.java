package app.aero.trainer;

import android.os.Bundle;
import android.view.WindowManager;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(KeyVaultPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        // Trainer control runs in the WebView. If the screen sleeps, timers slow
        // and the 4-second watchdog releases the trainer, so keep it on.
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    }
}
