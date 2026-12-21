package app.aero.trainer;

import static org.junit.Assert.assertEquals;
import static org.junit.Assume.assumeTrue;

import android.app.Notification;
import android.app.NotificationManager;
import android.os.SystemClock;
import android.service.notification.StatusBarNotification;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import org.junit.Test;
import org.junit.runner.RunWith;

/** Android's own Bluetooth against tests/virtual_trainer.py. Skipped where that isn't running. */
@RunWith(AndroidJUnit4.class)
public class TrainerTest {

    private static final String PLAY = "document.querySelector('.ride-play')?.textContent.trim()";
    private static final String ON_TARGET =
        "Math.abs(parseInt(document.querySelector('.ride-watts').textContent) -" +
        " parseInt(document.querySelector('.ride-target b').textContent)) <= 2";

    @Test
    public void ridesInErgAndTheGuardReleasesTheTrainer() throws Exception {
        assumeTrue("virtual".equals(InstrumentationRegistry.getArguments().getString("trainer")));
        try (AppScreen app = new AppScreen()) {
            app.await("__aeroService.call('scan').then((rows) => Object.values(rows)" +
                ".filter((r) => r.name.startsWith('Aero Test')).map((r) => r.name + ' ' + r.roles).sort().join())",
                "\"Aero Test Strap belt,Aero Test Trainer trainer\"", 60);
            app.await("(async () => { for (const [kind, name] of [['trainer', 'Aero Test Trainer'], ['belt', 'Aero Test Strap']]) {" +
                " const rows = await __aeroService.call('scan');" +
                " await __aeroService.call('connect', { kind, address: Object.keys(rows).find((a) => rows[a].name === name) }); }" +
                " return Object.keys((await __aeroService.call('status')).devices).sort().join(); })()",
                "\"belt,trainer\"", 90);
            SystemClock.sleep(3000);
            app.await("__aeroService.call('status').then((s) => [s.watts, s.rpm, s.kph, s.hr, s.features.erg].join())",
                "\"96,88,31.4,147,true\"", 10);

            app.startRide();
            app.waitFor(ON_TARGET, "true");
            app.picture("Ride with a trainer");

            // The web app hangs in the middle of an interval. Only native code can act now.
            app.with((activity) -> activity.getBridge().getWebView().evaluateJavascript(
                "for (const end = Date.now() + 25000; Date.now() < end; );", null));
            assertEquals("Ride paused: The trainer is released.", notificationAfterHang());

            // Back to life. The ride stays paused until the rider presses Play.
            app.waitFor(PLAY, "\"Resume\"", 40);
            app.waitFor("Math.abs(parseInt(document.querySelector('.ride-watts').textContent) - 96) <= 1", "true");
            app.tap("document.querySelector('.ride-play')");
            app.waitFor(PLAY, "\"Pause\"");
            app.waitFor(ON_TARGET, "true");
        }
    }

    private static String notificationAfterHang() {
        NotificationManager notifications =
            InstrumentationRegistry.getInstrumentation().getTargetContext().getSystemService(NotificationManager.class);
        String last = "none";
        for (int i = 0; i < 44; i++) {
            SystemClock.sleep(500);
            for (StatusBarNotification n : notifications.getActiveNotifications()) {
                last = n.getNotification().extras.getString(Notification.EXTRA_TITLE) + ": " +
                    n.getNotification().extras.getString(Notification.EXTRA_TEXT);
                if (last.startsWith("Ride paused") || n.getId() == RideService.WARNING) return last;
            }
        }
        return last;
    }
}
