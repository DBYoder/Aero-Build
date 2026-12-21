package app.aero.trainer;

import static org.junit.Assert.assertEquals;

import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.content.res.XmlResourceParser;
import android.hardware.usb.UsbManager;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.xmlpull.v1.XmlPullParser;

/** What Android decides about a USB ANT+ stick. The emulator has none. */
@RunWith(AndroidJUnit4.class)
public class AntUsbTest {

    private static final String PLUGGED_IN = UsbManager.ACTION_USB_DEVICE_ATTACHED;

    private final Context context = InstrumentationRegistry.getInstrumentation().getTargetContext();

    @Test
    public void androidOffersTheAppForBothSticks() throws Exception {
        PackageManager packages = context.getPackageManager();
        Intent intent = new Intent(PLUGGED_IN).setPackage(context.getPackageName());
        ResolveInfo app = packages.resolveActivity(intent, PackageManager.GET_META_DATA);
        StringBuilder sticks = new StringBuilder();
        try (XmlResourceParser xml = app.activityInfo.loadXmlMetaData(packages, PLUGGED_IN)) {
            while (xml.next() != XmlPullParser.END_DOCUMENT)
                if (xml.getEventType() == XmlPullParser.START_TAG && xml.getName().equals("usb-device"))
                    sticks.append(xml.getAttributeValue(null, "vendor-id")).append(':')
                        .append(xml.getAttributeValue(null, "product-id")).append(' ');
        }
        assertEquals("4047:4104 4047:4105 ", sticks.toString());
    }

    @Test
    public void pluggingAStickInKeepsTheAppRunning() throws Exception {
        try (AppScreen app = new AppScreen()) {
            app.await("Capacitor.Plugins.AntUsb.find().then((d) => JSON.stringify(d))", "\"{}\"", 20);
            app.await("__aeroService.call('scan', { protocol: 'ant' }).then(() => 'found', (e) => e.message)",
                "\"Scan • Plug in a USB ANT+ stick with a USB OTG adapter, then scan again.\"", 20);

            app.run("window.changes = 0; Capacitor.Plugins.AntUsb.addListener('change', () => changes++); null");
            context.startActivity(new Intent(PLUGGED_IN).setClass(context, MainActivity.class)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            // A new page would have no counter.
            app.waitFor("window.changes", "1");
            app.waitFor("document.visibilityState", "\"visible\"");
        }
    }
}
