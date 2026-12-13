package __APP_ID__;

import android.content.Context;
import androidx.annotation.NonNull;
import androidx.work.Data;
import androidx.work.Worker;
import androidx.work.WorkerParameters;
import java.io.IOException;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import org.json.JSONException;
import org.json.JSONObject;

public class ForwardWorker extends Worker {
    private static final int MAX_ATTEMPTS = 8;

    public ForwardWorker(@NonNull Context context, @NonNull WorkerParameters params) { super(context, params); }

    @NonNull @Override
    public Result doWork() {
        Context c = getApplicationContext();
        String url = UpiConfig.url(c);
        String token = UpiConfig.token(c);
        if (url.isEmpty() || token.isEmpty()) return Result.failure();
        if (getRunAttemptCount() >= MAX_ATTEMPTS) return Result.failure();

        Data in = getInputData();
        HttpURLConnection conn = null;
        try {
            JSONObject json = new JSONObject();
            json.put("text", in.getString("text"));
            json.put("receivedAt", in.getLong("ts", System.currentTimeMillis()));
            if (in.getString("pkg") != null) json.put("packageName", in.getString("pkg"));
            if (in.getString("sender") != null) json.put("sender", in.getString("sender"));
            if (in.getString("title") != null) json.put("title", in.getString("title"));

            conn = (HttpURLConnection) new URL(url).openConnection();
            conn.setRequestMethod("POST");
            conn.setConnectTimeout(15_000);
            conn.setReadTimeout(25_000);
            conn.setDoOutput(true);
            conn.setRequestProperty("Content-Type", "application/json; charset=utf-8");
            conn.setRequestProperty("Authorization", "Bearer " + token);
            try (OutputStream os = conn.getOutputStream()) { os.write(json.toString().getBytes(StandardCharsets.UTF_8)); }

            int code = conn.getResponseCode();
            if (code >= 200 && code < 300) return Result.success();
            if (code == 422) return Result.success();               // server read it but couldn't parse it; retrying won't help
            if (code == 429 || code >= 500) return Result.retry();   // busy / server error
            return Result.failure();                                 // 401/400: token wrong or request malformed
        } catch (IOException e) {
            return Result.retry();
        } catch (JSONException e) {
            return Result.failure();
        } finally {
            if (conn != null) conn.disconnect();
        }
    }
}
