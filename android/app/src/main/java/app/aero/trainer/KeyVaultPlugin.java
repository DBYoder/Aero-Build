package app.aero.trainer;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONObject;

/** Gives mobile/bridge.ts access to KeyVault. */
@CapacitorPlugin(name = "KeyVault")
public class KeyVaultPlugin extends Plugin {

    private KeyVault keys;
    private KeyVault sync;

    @Override
    public void load() {
        keys = new KeyVault(getContext());
        sync = new KeyVault(getContext(), "sync");
    }

    private KeyVault vault(PluginCall call) {
        return "sync".equals(call.getString("name")) ? sync : keys;
    }

    @PluginMethod
    public void get(PluginCall call) {
        try {
            String value = vault(call).read();
            JSObject result = new JSObject();
            result.put("value", value == null ? JSONObject.NULL : value);
            call.resolve(result);
        } catch (Exception e) {
            call.reject("Could not read saved keys");
        }
    }

    @PluginMethod
    public void set(PluginCall call) {
        String value = call.getString("value");
        if (value == null) {
            call.reject("Nothing to save");
            return;
        }
        try {
            vault(call).write(value);
            call.resolve();
        } catch (Exception e) {
            call.reject("Could not save keys");
        }
    }

    @PluginMethod
    public void clear(PluginCall call) {
        try {
            vault(call).clear();
            call.resolve();
        } catch (Exception e) {
            call.reject("Could not remove saved keys");
        }
    }
}
