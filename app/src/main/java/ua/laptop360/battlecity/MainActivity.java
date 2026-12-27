package ua.laptop360.battlecity;

import android.app.Activity;
import android.app.UiModeManager;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.res.Configuration;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.HashMap;

/**
 * Обгортка: показує гру (HTML5, папка assets/www) у повноекранному WebView.
 * Гру віддаємо з вигаданої https-адреси, щоб працювали Gamepad API і WebAudio (захищений контекст), без інтернету.
 */
public class MainActivity extends Activity {
    private static final String HOST = "bcua.app";
    private WebView web;
    private NetManager net;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        if (Build.VERSION.SDK_INT >= 28) {
            WindowManager.LayoutParams lp = getWindow().getAttributes();
            lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            getWindow().setAttributes(lp);
        }
        web = new WebView(this);
        web.setBackgroundColor(Color.BLACK);
        setContentView(web);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);                    // localStorage: налаштування і рекорди
        s.setMediaPlaybackRequiresUserGesture(false);    // звук без попереднього дотику
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setCacheMode(WebSettings.LOAD_NO_CACHE);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        web.setLongClickable(false);
        web.setHapticFeedbackEnabled(false);
        boolean debuggable = (getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0;
        WebView.setWebContentsDebuggingEnabled(debuggable);

        net = new NetManager(this, new NetManager.Sink() {
            @Override
            public void event(String type, String a, String b) { emit(type, a, b); }
        });
        web.addJavascriptInterface(new Bridge(), "AndroidApp");
        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri u = request.getUrl();
                if (HOST.equals(u.getHost())) {
                    String path = u.getPath();
                    if (path == null || path.equals("/")) path = "/index.html";
                    try {
                        InputStream in = getAssets().open("www" + path);
                        return new WebResourceResponse(mime(path), "UTF-8", in);
                    } catch (IOException e) {
                        return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found",
                                new HashMap<String, String>(), new ByteArrayInputStream(new byte[0]));
                    }
                }
                // усе зовнішнє заблоковано: гра працює повністю офлайн
                return new WebResourceResponse("text/plain", "UTF-8", 403, "Forbidden",
                        new HashMap<String, String>(), new ByteArrayInputStream(new byte[0]));
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return !HOST.equals(request.getUrl().getHost());
            }
        });
        web.loadUrl("https://" + HOST + "/index.html");
        web.requestFocus();
    }

    /** Подія мережі з фонового потоку → JavaScript (window.onNet). */
    private void emit(final String type, final String a, final String b) {
        final WebView w = web;
        if (w == null) return;
        w.post(new Runnable() {
            public void run() {
                w.evaluateJavascript("window.onNet&&window.onNet(" + JSONObject.quote(type) + "," + JSONObject.quote(a == null ? "" : a) + "," + JSONObject.quote(b == null ? "" : b) + ")", null);
            }
        });
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == NetManager.REQ_PERM && net != null) net.onPermissionResult(grantResults);
    }

    private static String mime(String p) {
        String l = p.toLowerCase();
        if (l.endsWith(".html")) return "text/html";
        if (l.endsWith(".js")) return "application/javascript";
        if (l.endsWith(".css")) return "text/css";
        if (l.endsWith(".png")) return "image/png";
        if (l.endsWith(".jpg") || l.endsWith(".jpeg")) return "image/jpeg";
        if (l.endsWith(".wav")) return "audio/wav";
        if (l.endsWith(".json") || l.endsWith(".webmanifest")) return "application/json";
        return "application/octet-stream";
    }

    /** Міст для JavaScript: window.AndroidApp.* */
    public class Bridge {
        @JavascriptInterface
        public boolean isTv() {
            UiModeManager um = (UiModeManager) getSystemService(UI_MODE_SERVICE);
            return um != null && um.getCurrentModeType() == Configuration.UI_MODE_TYPE_TELEVISION
                    || getPackageManager().hasSystemFeature("android.software.leanback");
        }

        // ---------------- гра вдвох (Wi-Fi / Bluetooth)
        @JavascriptInterface
        public boolean netSupported() { return true; }

        @JavascriptInterface
        public String netName() {
            String m = Build.MODEL == null ? "Android" : Build.MODEL;
            return m.length() > 24 ? m.substring(0, 24) : m;
        }

        @JavascriptInterface
        public void netHost(final String transport, final String name) { runOnUiThread(new Runnable() { public void run() { net.host(transport, name); } }); }

        @JavascriptInterface
        public void netScan(final String transport) { runOnUiThread(new Runnable() { public void run() { net.scan(transport); } }); }

        @JavascriptInterface
        public void netConnect(final String transport, final String id) { net.connect(transport, id); }

        @JavascriptInterface
        public void netSend(String line) { net.send(line); }

        @JavascriptInterface
        public void netClose() { net.close(); }

        @JavascriptInterface
        public void exit() {
            runOnUiThread(new Runnable() { public void run() { finish(); } });
        }

        @JavascriptInterface
        public void openUrl(final String url) {
            runOnUiThread(new Runnable() {
                public void run() {
                    try {
                        if (url != null && url.startsWith("https://")) startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
                    } catch (Exception ignored) { }
                }
            });
        }
    }

    @Override
    public void onBackPressed() {
        // Назад / кнопка B на пульті: пауза, вихід з екрана або з меню — вирішує сама гра
        web.evaluateJavascript("window.onNativeBack && window.onNativeBack()", null);
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            getWindow().getDecorView().setSystemUiVisibility(
                    View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                            | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
            web.requestFocus();
        }
    }

    @Override
    protected void onPause() {
        super.onPause();
        web.evaluateJavascript("window.dispatchEvent(new Event('blur'))", null);   // гра сама ставиться на паузу
        web.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        web.onResume();
    }

    @Override
    protected void onDestroy() {
        if (net != null) net.destroy();
        web.destroy();
        super.onDestroy();
    }
}
