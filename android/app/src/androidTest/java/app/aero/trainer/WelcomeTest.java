package app.aero.trainer;

import static org.junit.Assert.assertEquals;

import android.app.Activity;
import android.app.Instrumentation;
import android.content.Intent;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.Test;
import org.junit.runner.RunWith;

/** The setup on first start, and the question before a ride. */
@RunWith(AndroidJUnit4.class)
public class WelcomeTest {

    private static final String TITLE = "document.querySelector('.welcome h2')?.textContent";

    /** Buttons that are cut off or outside the display. */
    private static final String CUT_OFF = """
        [...document.querySelectorAll('.welcome button, .welcome input, .sheet button')].filter((e) => {
          const r = e.getBoundingClientRect();
          return r.left < 0 || r.right > innerWidth + 1 || r.top < 0 || r.bottom > innerHeight + 1;
        }).map((e) => e.textContent).join()""";

    @Test
    public void setsUpAConnection() throws Exception {
        AtomicReference<Intent> opened = new AtomicReference<>();
        // Stands in for the browser.
        Instrumentation.ActivityMonitor browser = new Instrumentation.ActivityMonitor() {
            @Override
            public Instrumentation.ActivityResult onStartActivity(Intent intent) {
                if (!Intent.ACTION_VIEW.equals(intent.getAction())) return null;
                opened.set(intent);
                return new Instrumentation.ActivityResult(Activity.RESULT_OK, null);
            }
        };
        Instrumentation device = InstrumentationRegistry.getInstrumentation();
        device.addMonitor(browser);
        try (AppScreen app = new AppScreen()) {
            app.run("(() => { const p = JSON.parse(localStorage.getItem('aero:profile')); delete p.welcomed;" +
                " localStorage.setItem('aero:profile', JSON.stringify(p)); location.reload(); })()");
            app.waitFor(TITLE, "\"Do you use Intervals.icu?\"");
            for (boolean landscape : new boolean[] { true, false }) {
                app.turn(landscape);
                app.picture("Setup" + (landscape ? " landscape" : " portrait"));
                assertEquals("\"\"", app.run(CUT_OFF));
            }
            app.tap("document.querySelector('.welcome .big-button')");
            app.waitFor(TITLE, "\"Connect Intervals.icu\"");
            app.picture("Setup Intervals");
            app.tap("document.querySelector('.welcome button.menu-row')");
            for (int i = 0; i < 40 && opened.get() == null; i++) Thread.sleep(250);
            assertEquals("https://intervals.icu/settings", String.valueOf(opened.get() == null ? null : opened.get().getData()));
            // The app is still where the rider left it.
            app.waitFor(TITLE, "\"Connect Intervals.icu\"");
            app.back();
            app.waitFor(TITLE, "\"Do you use Intervals.icu?\"");
            app.finishSetup();
            assertEquals("\"false false\"", app.run(
                "(() => { const p = JSON.parse(localStorage.getItem('aero:profile')); return p.useIntervals + ' ' + p.useAi; })()"));
        } finally {
            device.removeMonitor(browser);
        }
    }

    @Test
    public void asksBeforeARide() throws Exception {
        String sheet = "document.querySelector('.sheet')?.textContent";
        try (AppScreen app = new AppScreen()) {
            app.turn(false);
            app.waitFor("Boolean(document.querySelector('.today-start'))", "true");
            app.tap("document.querySelector('.today-start')");
            app.waitFor(sheet + ".startsWith('How do you feel?')", "true");
            app.back();
            app.waitFor("document.querySelectorAll('.sheet, .ride').length", "0");
            app.tap("document.querySelector('.today-start')");
            app.answer("Tired");
            app.waitFor(sheet + ".includes('Ride at 90%')", "true");
            app.picture("Tired");
            app.run("[...document.querySelectorAll('.sheet .menu-row')].find((b) => b.textContent.startsWith('Ride at')).click()");
            app.waitFor("document.querySelector('.ride')?.textContent.includes('90%')", "true");
            app.back();
            app.waitFor("Boolean(document.querySelector('.ride'))", "false");
        }
    }
}
