package __APP_ID__;

import android.content.Context;
import androidx.work.BackoffPolicy;
import androidx.work.Constraints;
import androidx.work.Data;
import androidx.work.ExistingWorkPolicy;
import androidx.work.NetworkType;
import androidx.work.OneTimeWorkRequest;
import androidx.work.WorkManager;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.concurrent.TimeUnit;

/** Queues a captured message for delivery. WorkManager survives process death and retries when offline. */
final class Forwarder {
    private Forwarder() {}

    static void enqueue(Context ctx, String text, String pkg, String sender, String title, long receivedAtMs) {
        if (text == null || text.trim().isEmpty()) return;
        String body = text.length() > 3000 ? text.substring(0, 3000) : text;

        Data.Builder d = new Data.Builder().putString("text", body).putLong("ts", receivedAtMs);
        if (pkg != null) d.putString("pkg", pkg);
        if (sender != null) d.putString("sender", sender);
        if (title != null) d.putString("title", title.length() > 200 ? title.substring(0, 200) : title);

        Constraints net = new Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build();
        OneTimeWorkRequest req = new OneTimeWorkRequest.Builder(ForwardWorker.class)
            .setInputData(d.build())
            .setConstraints(net)
            .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
            .build();

        // KEEP: while an identical message is still pending, a re-posted notification is ignored.
        WorkManager.getInstance(ctx).enqueueUniqueWork("fwd-" + hash(pkg + "|" + sender + "|" + body), ExistingWorkPolicy.KEEP, req);
    }

    private static String hash(String s) {
        try {
            byte[] h = MessageDigest.getInstance("SHA-1").digest(s.getBytes(StandardCharsets.UTF_8));
            StringBuilder sb = new StringBuilder();
            for (byte b : h) sb.append(String.format("%02x", b));
            return sb.toString();
        } catch (Exception e) {
            return Integer.toHexString(s.hashCode());
        }
    }
}
