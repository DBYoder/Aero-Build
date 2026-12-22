package app.aero.trainer;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import android.view.WindowManager;
import android.webkit.WebView;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.Test;
import org.junit.runner.RunWith;

/** Both orientations, the system bars and Back on a real screen. */
@RunWith(AndroidJUnit4.class)
public class ScreensTest {

    private static final String BUTTON =
        "[...document.querySelectorAll('button')].find((b) => b.textContent.trim().startsWith('%s'))";
    private static final String TITLE = "document.querySelector('h1')?.textContent";
    private static final String PLAY = "document.querySelector('.ride-play')?.textContent.trim()";

    /** A trainer that follows its target, so a ride can start without Bluetooth. */
    private static final String TRAINER = """
        (() => {
          const real = __aeroService.call;
          let target = null;
          __aeroService.call = async (op, body = {}) => {
            if (op !== 'status' && op !== 'control') return real(op, body);
            if (op === 'control') target = body.watts;
            const watts = target ?? 96;
            return { ...(await real('status', {})), watts, rpm: 88, hr: 147, kph: 31.4, target,
              owner: target != null, devices: { trainer: 'Test trainer' }, wanted: { trainer: 'x' },
              raw: { trainer: { watts, rpm: 88, kph: 31.4 } },
              sources: { watts: 'trainer', rpm: 'trainer', kph: 'trainer' },
              features: { erg: true, grade: true, resistance: true },
              ageMs: {}, powerAgeMs: { trainer: 100 }, powerFrame: null, fitDir: '' };
          };
          window.sameApp = true;
        })()""";

    /** Controls and tiles of the ride screen that are cut off or outside the display. */
    private static final String CUT_OFF = """
        [...document.querySelectorAll('.ride-tile, .ride-power, .ride-chart, .ride-status, .ride button')]
          .filter((e) => {
            const r = e.getBoundingClientRect();
            return e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1 ||
              r.left < 0 || r.top < 0 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1;
          }).map((e) => e.className + ' ' + e.textContent).join()""";

    @Test
    public void everyTabFitsBothWays() throws Exception {
        try (AppScreen app = new AppScreen()) {
            // A phone set to a large font size.
            app.with((activity) -> activity.getBridge().getWebView().getSettings().setTextZoom(130));
            for (boolean landscape : new boolean[] { false, true }) {
                app.turn(landscape);
                for (String tab : new String[] { "Today", "Library", "Calendar", "Plan", "Devices" }) {
                    String button = "[...document.querySelectorAll('.nav-bar button')]" +
                        ".find((b) => b.textContent.includes('" + tab + "'))";
                    app.waitFor("Boolean(" + button + ")", "true");
                    app.run(button + ".click()");
                    app.waitFor(TITLE, '"' + tab + '"');
                    String where = tab + (landscape ? " landscape" : " portrait");
                    app.picture(where);
                    assertEquals(where + " scrolls sideways", "0",
                        app.run("Math.max(0, document.documentElement.scrollWidth - innerWidth)"));
                    assertClearOfSystemBars(app, where, "h1");
                    assertClearOfSystemBars(app, where, ".nav-bar button:first-child .nav-pill");
                    assertClearOfSystemBars(app, where, ".nav-bar button:last-child .nav-pill");
                }
            }
        }
    }

    @Test
    public void aRideSurvivesTurningAndBack() throws Exception {
        try (AppScreen app = new AppScreen()) {
            app.turn(false);
            app.run(TRAINER);
            assertEquals("false false", rideWindow(app));
            app.run(String.format(BUTTON, "Library") + ".click()");
            app.waitFor("Boolean(" + String.format(BUTTON, "Ride Now") + ")", "true");
            app.run(String.format(BUTTON, "Ride Now") + ".click()");
            app.waitFor(PLAY, "\"Start\"");
            waitForRideWindow(app, "true true");
            assertEquals("\"\"", app.run(CUT_OFF));

            // Nothing has started, so Back leaves.
            app.back();
            app.waitFor(TITLE, "\"Library\"");
            waitForRideWindow(app, "false false");

            app.run(String.format(BUTTON, "Ride Now") + ".click()");
            app.waitFor(PLAY, "\"Start\"");
            app.waitFor("document.querySelector('.ride-play').disabled", "false");
            app.tap("document.querySelector('.ride-play')");
            app.waitFor(PLAY, "\"Pause\"");
            app.picture("Ride portrait");
            app.turn(true);
            app.picture("Ride landscape");
            assertEquals("\"\"", app.run(CUT_OFF));
            assertEquals("\"Pause\"", app.run(PLAY));
            app.turn(false);
            assertEquals("\"Pause\"", app.run(PLAY));
            assertEquals("true", app.run("window.sameApp"));

            // Back pauses and opens Quick settings. The app must stay in front.
            app.back();
            app.waitFor("document.querySelector('dialog[open]')?.textContent.includes('Workout paused')", "true");
            assertEquals("\"Resume\"", app.run(PLAY));
            app.picture("Quick settings");
            app.back();
            app.waitFor("document.querySelectorAll('dialog[open]').length", "0");
            assertEquals("\"Resume\"", app.run(PLAY));
            assertEquals("\"visible\"", app.run("document.visibilityState"));
        }
    }

    /** Whether the screen stays on, and whether the system bars are hidden. */
    private static String rideWindow(AppScreen app) {
        AtomicReference<String> value = new AtomicReference<>();
        app.with((activity) -> {
            int flags = activity.getWindow().getAttributes().flags;
            WindowInsetsCompat insets = ViewCompat.getRootWindowInsets(activity.getWindow().getDecorView());
            value.set(((flags & WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON) != 0) + " " +
                !insets.isVisible(WindowInsetsCompat.Type.statusBars()));
        });
        return value.get();
    }

    private static void waitForRideWindow(AppScreen app, String expected) throws Exception {
        for (int i = 0; i < 20 && !expected.equals(rideWindow(app)); i++) Thread.sleep(250);
        assertEquals("screen kept on, bars hidden", expected, rideWindow(app));
    }

    private static void assertClearOfSystemBars(AppScreen app, String where, String element) throws Exception {
        String[] box = app.run("(() => { const r = document.querySelector('" + element + "').getBoundingClientRect()," +
            " d = devicePixelRatio; return [r.left * d, r.top * d, r.right * d, r.bottom * d].join(' '); })()")
            .replace("\"", "").split(" ");
        AtomicBoolean clear = new AtomicBoolean();
        AtomicReference<String> detail = new AtomicReference<>();
        app.with((activity) -> {
            WebView view = activity.getBridge().getWebView();
            int[] at = new int[2];
            view.getLocationInWindow(at);
            Insets bars = ViewCompat.getRootWindowInsets(view).getInsets(
                WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
            int width = activity.getWindow().getDecorView().getWidth();
            int height = activity.getWindow().getDecorView().getHeight();
            clear.set(at[0] + Float.parseFloat(box[0]) >= bars.left - 1 &&
                at[1] + Float.parseFloat(box[1]) >= bars.top - 1 &&
                at[0] + Float.parseFloat(box[2]) <= width - bars.right + 1 &&
                at[1] + Float.parseFloat(box[3]) <= height - bars.bottom + 1);
            detail.set(String.join(" ", box) + " in " + width + "x" + height + " with " + bars);
        });
        assertTrue(where + ": " + element + " is under a system bar: " + detail.get(), clear.get());
    }
}
