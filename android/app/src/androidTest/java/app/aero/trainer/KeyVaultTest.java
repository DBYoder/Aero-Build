package app.aero.trainer;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertThrows;

import android.content.Context;
import android.os.SystemClock;
import android.webkit.WebView;
import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.security.GeneralSecurityException;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;

@RunWith(AndroidJUnit4.class)
public class KeyVaultTest {

    private static final String SECRET = "{\"intervals\":\"sample-key-é\"}";

    private final Context context = InstrumentationRegistry.getInstrumentation().getTargetContext();
    private final File file = new File(context.getNoBackupFilesDir(), "credentials.bin");

    @Before
    @After
    public void empty() throws Exception {
        new KeyVault(context).clear();
    }

    @Test
    public void savesEncryptedAndForgets() throws Exception {
        assertNull(new KeyVault(context).read());
        new KeyVault(context).write(SECRET);
        assertEquals(SECRET, new KeyVault(context).read());
        String stored = new String(Files.readAllBytes(file.toPath()), StandardCharsets.ISO_8859_1);
        assertFalse(stored.contains("sample-key"));
        new KeyVault(context).clear();
        assertNull(new KeyVault(context).read());
        assertFalse(file.exists());
    }

    @Test
    public void damagedFileIsRefusedAndCanBeReplaced() throws Exception {
        new KeyVault(context).write(SECRET);
        byte[] data = Files.readAllBytes(file.toPath());
        data[data.length - 1] ^= 1;
        Files.write(file.toPath(), data);
        assertThrows(GeneralSecurityException.class, () -> new KeyVault(context).read());
        new KeyVault(context).write("again");
        assertEquals("again", new KeyVault(context).read());
    }

    @Test
    public void screensReachTheVault() throws Exception {
        try (ActivityScenario<MainActivity> app = ActivityScenario.launch(MainActivity.class)) {
            waitFor(app, "typeof window.aero?.save", "\"function\"");
            run(app, "window.aero.save({ intervals: 'sample' }).then(() => window.aero.secrets())" +
                ".then((d) => (window.vaultResult = d.intervals), (e) => (window.vaultResult = String(e)))");
            waitFor(app, "window.vaultResult", "\"sample\"");
            assertEquals("{\"intervals\":\"sample\"}", new KeyVault(context).read());
        }
    }

    private static String run(ActivityScenario<MainActivity> app, String script) throws Exception {
        CountDownLatch done = new CountDownLatch(1);
        AtomicReference<String> value = new AtomicReference<>();
        app.onActivity((activity) -> {
            WebView view = activity.getBridge().getWebView();
            view.evaluateJavascript(script, (result) -> {
                value.set(result);
                done.countDown();
            });
        });
        done.await(10, TimeUnit.SECONDS);
        return value.get();
    }

    private static void waitFor(ActivityScenario<MainActivity> app, String script, String expected) throws Exception {
        String value = null;
        for (int i = 0; i < 60; i++) {
            value = run(app, script);
            if (expected.equals(value)) return;
            SystemClock.sleep(500);
        }
        assertEquals(expected, value);
    }
}
