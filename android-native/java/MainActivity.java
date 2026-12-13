package __APP_ID__;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(UpiCapturePlugin.class); // must run before super.onCreate
        super.onCreate(savedInstanceState);
    }
}
