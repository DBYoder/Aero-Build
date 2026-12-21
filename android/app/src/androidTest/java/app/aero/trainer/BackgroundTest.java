package app.aero.trainer;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import android.app.Notification;
import android.app.NotificationManager;
import android.os.ParcelFileDescriptor;
import android.os.SystemClock;
import android.service.notification.StatusBarNotification;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import java.io.InputStream;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;

/** A ride while another app is on screen, and a web app that hangs. */
@RunWith(AndroidJUnit4.class)
public class BackgroundTest {

    private static final int AWAY_SECONDS = 400;
    private static final String PLAY = "document.querySelector('.ride-play')?.textContent.trim()";
    private static final String TIME_LEFT =
        "document.querySelectorAll('.ride-value')[1].textContent.split(':').reduce((a, b) => a * 60 + +b, 0)";

    private final NotificationManager notifications =
        InstrumentationRegistry.getInstrumentation().getTargetContext().getSystemService(NotificationManager.class);

    @Before
    public void allowed() throws Exception {
        shell("pm grant app.aero.trainer android.permission.BLUETOOTH_CONNECT");
        shell("pm grant app.aero.trainer android.permission.POST_NOTIFICATIONS");
    }

    @After
    public void clear() {
        notifications.cancelAll();
    }

    @Test
    public void aRideGoesOnBehindOtherApps() throws Exception {
        try (AppScreen app = new AppScreen()) {
            app.startRide();
            shell("input keyevent KEYCODE_HOME");
            app.waitFor("document.visibilityState", "\"hidden\"");
            int before = Integer.parseInt(app.run(TIME_LEFT));
            long start = SystemClock.elapsedRealtime();
            SystemClock.sleep(AWAY_SECONDS * 1000L);
            int ridden = before - Integer.parseInt(app.run(TIME_LEFT));
            long away = (SystemClock.elapsedRealtime() - start) / 1000;
            assertEquals("\"Pause\"", app.run(PLAY));
            assertTrue("rode " + ridden + " of " + away + " seconds", ridden >= away * 0.95 - 2 && ridden <= away + 2);
            Notification shown = shown(RideService.PAUSE_LABEL);
            assertTrue(shown.extras.getString(Notification.EXTRA_TITLE).contains(" left"));
            assertTrue(shown.extras.getString(Notification.EXTRA_TEXT).contains("Target"));

            shown.actions[0].actionIntent.send();
            app.waitFor(PLAY, "\"Resume\"");
            shell("am start -n app.aero.trainer/.MainActivity");
            app.waitFor("document.visibilityState", "\"visible\"");
            assertEquals("\"Resume\"", app.run(PLAY));
        }
        for (int i = 0; i < 20 && notifications.getActiveNotifications().length > 0; i++) SystemClock.sleep(250);
        assertEquals("the notification goes with the ride", 0, notifications.getActiveNotifications().length);
    }

    /** There is no trainer here, so the guard can only warn. Heartbeats keep it quiet. */
    @Test
    public void theGuardActsWhenTheWebAppHangs() throws Exception {
        String hold = "Capacitor.Plugins.AeroDevice.hold({ address: '00:11:22:33:44:55' })";
        try (AppScreen app = new AppScreen()) {
            app.run("window.beat = setInterval(() => " + hold + ", 1000); null");
            SystemClock.sleep(RideGuard.SILENCE_MS + 3000);
            assertEquals(0, notifications.getActiveNotifications().length);
            app.run("clearInterval(beat); Capacitor.Plugins.AeroDevice.letGo(); null");
            SystemClock.sleep(RideGuard.SILENCE_MS + 2000);
            assertEquals("nothing to do after a release", 0, notifications.getActiveNotifications().length);

            app.with((activity) -> activity.getBridge().getWebView().evaluateJavascript(
                hold + ".then(() => { for (const end = Date.now() + 70000; Date.now() < end; ); })", null));
            for (int i = 0; i < 140 && notifications.getActiveNotifications().length == 0; i++) SystemClock.sleep(500);
            StatusBarNotification[] warning = notifications.getActiveNotifications();
            assertEquals(1, warning.length);
            assertEquals(RideService.WARNING, warning[0].getId());
        }
    }

    private Notification shown(String action) {
        for (StatusBarNotification n : notifications.getActiveNotifications())
            if (n.getNotification().actions != null && action.contentEquals(n.getNotification().actions[0].title))
                return n.getNotification();
        throw new AssertionError("No ride notification");
    }

    private static void shell(String command) throws Exception {
        try (InputStream out = new ParcelFileDescriptor.AutoCloseInputStream(
            InstrumentationRegistry.getInstrumentation().getUiAutomation().executeShellCommand(command))) {
            while (out.read() >= 0);
        }
    }
}
