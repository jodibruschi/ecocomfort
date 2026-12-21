package it.ecocomfort.app;

import android.os.Bundle;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);

        // Con l'integrazione Home Assistant l'app lavora quasi sempre in background (sul tablet è in primo piano
        // l'app di HA): il processo della WebView deve restare "importante" anche quando non è visibile,
        // altrimenti Android può chiuderlo e si interrompono Bluetooth e MQTT.
        WebView webView = getBridge().getWebView();
        if (webView != null) {
            webView.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false);
        }
    }
}
