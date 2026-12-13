package __APP_ID__;

import android.app.Notification;
import android.os.Bundle;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * Reads notifications from UPI and banking apps only, and only those that contain an amount.
 * Requires the user to grant "Notification access" (Settings → Notifications → Device & app notifications).
 */
public class UpiNotificationListener extends NotificationListenerService {
    private static final Set<String> PACKAGES = new HashSet<>(Arrays.asList(
        "com.google.android.apps.nbu.paisa.user", // Google Pay
        "com.phonepe.app",                        // PhonePe
        "net.one97.paytm",                        // Paytm
        "in.org.npci.upiapp",                     // BHIM
        "com.dreamplug.androidapp",               // CRED
        "com.snapwork.hdfc",                      // HDFC Bank
        "com.sbi.SBIFreedomPlus", "com.sbi.upi",  // SBI
        "com.csam.icici.bank.imobile",            // ICICI iMobile
        "com.axis.mobile",                        // Axis Mobile
        "com.msf.kbank.mobile"                    // Kotak
    ));
    private static final Pattern AMOUNT = Pattern.compile("(?i)(₹|rs\\.?|inr)\\s*[\\d,]+");

    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        if (sbn == null || !UpiConfig.isConfigured(this)) return;
        String pkg = sbn.getPackageName();
        if (!PACKAGES.contains(pkg)) return;

        Notification n = sbn.getNotification();
        if (n == null || (n.flags & Notification.FLAG_GROUP_SUMMARY) != 0) return;
        Bundle extras = n.extras;
        if (extras == null) return;

        CharSequence title = extras.getCharSequence(Notification.EXTRA_TITLE);
        CharSequence text = extras.getCharSequence(Notification.EXTRA_BIG_TEXT);
        if (text == null) text = extras.getCharSequence(Notification.EXTRA_TEXT);

        StringBuilder body = new StringBuilder();
        if (title != null && title.length() > 0) body.append(title).append(". ");
        if (text != null) body.append(text);
        String msg = body.toString().trim();

        if (msg.isEmpty() || !AMOUNT.matcher(msg).find()) return;
        Forwarder.enqueue(this, msg, pkg, null, title == null ? null : title.toString(), sbn.getPostTime());
    }
}
