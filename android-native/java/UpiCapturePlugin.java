package __APP_ID__;

import android.Manifest;
import android.content.Intent;
import android.provider.Settings;
import androidx.core.app.NotificationManagerCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

/** JS bridge (see src/lib/native/upiCapture.ts). */
@CapacitorPlugin(
    name = "UpiCapture",
    permissions = { @Permission(strings = { Manifest.permission.RECEIVE_SMS }, alias = "sms") }
)
public class UpiCapturePlugin extends Plugin {

    @PluginMethod
    public void configure(PluginCall call) {
        String url = call.getString("webhookUrl", "");
        String token = call.getString("token", "");
        if (url == null || !url.startsWith("https://") || token == null || token.length() < 16) {
            call.reject("webhookUrl must be https and token must be set");
            return;
        }
        UpiConfig.save(getContext(), url, token);
        call.resolve();
    }

    @PluginMethod
    public void getStatus(PluginCall call) {
        JSObject r = new JSObject();
        r.put("configured", UpiConfig.isConfigured(getContext()));
        r.put("notificationAccess", NotificationManagerCompat.getEnabledListenerPackages(getContext()).contains(getContext().getPackageName()));
        r.put("smsPermission", getPermissionState("sms") == PermissionState.GRANTED);
        call.resolve(r);
    }

    @PluginMethod
    public void openNotificationSettings(PluginCall call) {
        Intent i = new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS);
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(i);
        call.resolve();
    }

    @PluginMethod
    public void requestSmsPermission(PluginCall call) {
        if (getPermissionState("sms") == PermissionState.GRANTED) {
            JSObject r = new JSObject();
            r.put("granted", true);
            call.resolve(r);
        } else {
            requestPermissionForAlias("sms", call, "smsPermsCallback");
        }
    }

    @PermissionCallback
    private void smsPermsCallback(PluginCall call) {
        JSObject r = new JSObject();
        r.put("granted", getPermissionState("sms") == PermissionState.GRANTED);
        call.resolve(r);
    }
}
