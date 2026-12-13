package __APP_ID__;

import android.content.Context;
import android.content.SharedPreferences;

/** Webhook URL + bearer token, stored in app-private SharedPreferences. */
final class UpiConfig {
    private static final String FILE = "kharcha_upi";
    private UpiConfig() {}

    private static SharedPreferences prefs(Context c) { return c.getSharedPreferences(FILE, Context.MODE_PRIVATE); }

    static void save(Context c, String url, String token) {
        prefs(c).edit().putString("url", url).putString("token", token).apply();
    }
    static String url(Context c) { return prefs(c).getString("url", ""); }
    static String token(Context c) { return prefs(c).getString("token", ""); }
    static boolean isConfigured(Context c) { return !url(c).isEmpty() && !token(c).isEmpty(); }
}
