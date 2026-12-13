package __APP_ID__;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.provider.Telephony;
import android.telephony.SmsMessage;
import java.util.regex.Pattern;

/**
 * Forwards bank/UPI SMS. Privacy filters: the sender must look like a business header (e.g. "AX-HDFCBK",
 * never a phone number) and the text must contain an amount, so OTP-only and personal messages never leave the phone.
 * NOTE: Google Play restricts RECEIVE_SMS; this is intended for sideloaded/personal builds.
 */
public class UpiSmsReceiver extends BroadcastReceiver {
    private static final Pattern HEADER = Pattern.compile("^(?:[A-Za-z]{2}-)?[A-Za-z][A-Za-z0-9]{3,10}(?:-[A-Za-z])?$");
    private static final Pattern AMOUNT = Pattern.compile("(?i)(₹|rs\\.?|inr)\\s*[\\d,]+");

    @Override
    public void onReceive(Context ctx, Intent intent) {
        if (intent == null || !Telephony.Sms.Intents.SMS_RECEIVED_ACTION.equals(intent.getAction())) return;
        if (!UpiConfig.isConfigured(ctx)) return;

        SmsMessage[] parts = Telephony.Sms.Intents.getMessagesFromIntent(intent);
        if (parts == null || parts.length == 0) return;
        String sender = parts[0].getOriginatingAddress();
        if (sender == null || !HEADER.matcher(sender).matches()) return;

        StringBuilder body = new StringBuilder();
        for (SmsMessage p : parts) body.append(p.getMessageBody());
        String text = body.toString();
        if (!AMOUNT.matcher(text).find()) return;

        Forwarder.enqueue(ctx, text, null, sender, null, parts[0].getTimestampMillis());
    }
}
