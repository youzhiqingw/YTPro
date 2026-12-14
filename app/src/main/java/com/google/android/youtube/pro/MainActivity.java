package com.google.android.youtube.pro;

import android.app.Activity;
import android.app.PictureInPictureParams;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.Rational;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.WebSettings;
import android.widget.Toast;
import android.window.OnBackInvokedCallback;
import android.window.OnBackInvokedDispatcher;
import android.view.MotionEvent;
import android.os.SystemClock;
import androidx.swiperefreshlayout.widget.SwipeRefreshLayout;

import com.google.android.youtube.pro.receivers.MediaCommandReceiver;
import com.google.android.youtube.pro.webview.BinaryStreamManager;
import com.google.android.youtube.pro.webview.WebAppInterface;
import com.google.android.youtube.pro.webview.YTProWebChromeClient;
import com.google.android.youtube.pro.webview.YTProWebView;
import com.google.android.youtube.pro.webview.YTProWebViewClient;

public class MainActivity extends Activity {

    /**
     * Reflects the current H5 player orientation (true = portrait video,
     * false = landscape video). Written from the WebView's JavaBridge thread by
     * {@code Android.fullScreen(...)} and read on the UI thread by the fullscreen
     * handler, so it is volatile to guarantee visibility across threads.
     */
    public volatile boolean portrait = false;
    public boolean isPlaying = false;
    public boolean mediaSession = false;
    public boolean isPip = false;

    private YTProWebView web;
    private SwipeRefreshLayout swipeRefresh;
    private YTProWebChromeClient chromeClient;
    private MediaCommandReceiver broadcastReceiver;
    private OnBackInvokedCallback backCallback;
    public BinaryStreamManager streamManager;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.main);

        SharedPreferences prefs = getSharedPreferences("YTPRO", MODE_PRIVATE);
        if (!prefs.contains("bgplay")) {
            prefs.edit().putBoolean("bgplay", true).apply();
        }

        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        load();
    }

    /**
     * Single entry point for WebView initialisation. Called exactly once per
     * activity instance, so the WebView is never double-inflated or re-loaded.
     */
    private void load() {
        web = findViewById(R.id.web);
        swipeRefresh = findViewById(R.id.swipeRefresh);
        if (swipeRefresh != null) {
            swipeRefresh.setEnabled(false);
            swipeRefresh.setOnRefreshListener(() -> {
                if (web == null) { swipeRefresh.setRefreshing(false); return; }
                try {
                    web.evaluateJavascript("try{ytproClearHomeSnapshot()}catch(e){}", null);
                } catch (Exception ignored) {}
                web.reload();
                swipeRefresh.setRefreshing(false);
            });
        }

        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setSupportZoom(true);
        settings.setBuiltInZoomControls(true);
        settings.setDisplayZoomControls(false);
        settings.setLoadWithOverviewMode(true);
        settings.setUseWideViewPort(true);
        settings.setTextZoom(100); // 屏蔽系统字体缩放，防 H5 排版错乱
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            settings.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        }

        // IMPORTANT: do NOT call web.setLayerType(View.LAYER_TYPE_HARDWARE, null).
        // The WebView is already hardware accelerated via the manifest flag; forcing
        // a hardware layer allocates an off-screen buffer that can produce black
        // frames during rotation/resize and increases memory pressure.

        CookieManager cookieManager = CookieManager.getInstance();
        cookieManager.setAcceptCookie(true);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            cookieManager.setAcceptThirdPartyCookies(web, true);
        }

        Intent intent = getIntent();
        String action = intent.getAction();
        Uri data = intent.getData();
        String url = "https://m.youtube.com/";
        if (Intent.ACTION_VIEW.equals(action) && data != null) {
            url = data.toString();
        } else if (Intent.ACTION_SEND.equals(action)) {
            String sharedText = intent.getStringExtra(Intent.EXTRA_TEXT);
            if (sharedText != null && (sharedText.contains("youtube.com") || sharedText.contains("youtu.be"))) {
                url = sharedText;
            }
        }

        web.addJavascriptInterface(new WebAppInterface(this), "Android");
        chromeClient = new YTProWebChromeClient(this, web);
        web.setWebChromeClient(chromeClient);
        web.setWebViewClient(new YTProWebViewClient(this));

        web.loadUrl(url);

        setupReceiver();
        setupBackNavigation();
        streamManager = new BinaryStreamManager(web, this);
    }

    private void setupReceiver() {
        broadcastReceiver = new MediaCommandReceiver(web);
        if (Build.VERSION.SDK_INT >= 34 && getApplicationInfo().targetSdkVersion >= 34) {
            registerReceiver(broadcastReceiver, new IntentFilter("TRACKS_TRACKS"), RECEIVER_EXPORTED);
        } else {
            registerReceiver(broadcastReceiver, new IntentFilter("TRACKS_TRACKS"));
        }
    }

    private void setupBackNavigation() {
        if (Build.VERSION.SDK_INT >= 33) {
            OnBackInvokedDispatcher dispatcher = getOnBackInvokedDispatcher();
            backCallback = new OnBackInvokedCallback() {
                @Override
                public void onBackInvoked() {
                    handleBackPress();
                }
            };
            dispatcher.registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, backCallback);
        }
    }

    private void handleBackPress() {
        // While the HTML5 player is fullscreen, the back button exits fullscreen
        // first (the native custom view covers the page's own controls).
        if (chromeClient != null && chromeClient.isFullscreen()) {
            chromeClient.exitFullscreen();
            return;
        }
        if (web != null && web.canGoBack()) {
            web.goBack();
        } else {
            finish();
        }
    }

    @Override
    public void onBackPressed() {
        handleBackPress();
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        // Keep the native immersive state in lock-step with the H5 fullscreen state
        // after a rotation, otherwise the system bars reappear / the UI offsets.
        if (chromeClient != null) {
            chromeClient.onConfigurationChanged(newConfig);
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == 101) {
            if (grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED) {
                web.loadUrl("https://m.youtube.com");
            } else {
                Toast.makeText(getApplicationContext(), getString(R.string.grant_mic), Toast.LENGTH_SHORT).show();
            }
        } else if (requestCode == 1) {
            if (grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_DENIED) {
                Toast.makeText(getApplicationContext(), getString(R.string.grant_storage), Toast.LENGTH_SHORT).show();
            }
        }
    }

    /** 2026-10-25：全屏方向自愈入口——fullScreen 桥在元数据就绪/方向变化时重报，
     *  若 HTML5 全屏自定义视图正显示着，则立即重锁方向（否则仅更新字段）。 */
    public void applyFullscreenOrientationIfActive() {
        if (chromeClient != null && chromeClient.isFullscreen()) {
            chromeClient.applyFullscreenOrientation();
        }
    }

    public void setHomeRefreshEnabled(final boolean enabled) {
        runOnUiThread(() -> {
            if (swipeRefresh == null) { return; }
            swipeRefresh.setEnabled(enabled);
            if (!enabled) { swipeRefresh.setRefreshing(false); }
        });
    }

    @Override
    public void onPictureInPictureModeChanged(boolean isInPictureInPictureMode, Configuration newConfig) {
        // 2026-10-25 上游同步：先置 isPip 再跑 JS——evaluateJavascript 异步，回调里可能读取该状态
        isPip = isInPictureInPictureMode;
        // 2026-11-08 issue #155：进入系统 PiP 时清除屏幕常亮（省电、防过热），
        // 退出 PiP 且仍在播放时恢复。避免前台看视频不熄屏（体验）与后台省电冲突。
        if (isInPictureInPictureMode) {
            getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        } else if (isPlaying) {
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        }
        if (web != null) {
            web.evaluateJavascript(isInPictureInPictureMode ? "PIPlayer();" : "removePIP();", null);
        }
    }

    @Override
    protected void onUserLeaveHint() {
        super.onUserLeaveHint();
        if (Build.VERSION.SDK_INT >= 26 && web != null && web.getUrl() != null
                && (web.getUrl().contains("watch") || web.getUrl().contains("shorts"))) {
            if (isPlaying) {
                try {
                    // 2026-10-25 上游同步：WebView 全屏 API 需要用户手势，进 PiP 前合成一次触摸；
                    // showCurtain/hideCurtain（script.js 顶层全局）先铺覆盖层吸收这次触摸，
                    // 防止手势误触页面 UI。注意 loadUrl 异步，覆盖层可能晚于触摸生效（上游同款时序，
                    // 触摸点取顶部中央以最小化误触面）。
                    web.loadUrl("javascript:showCurtain();");
                    long downTime = SystemClock.uptimeMillis();
                    float x = web.getWidth() / 2f;
                    float y = 10f;
                    MotionEvent down = MotionEvent.obtain(downTime, downTime, MotionEvent.ACTION_DOWN, x, y, 0);
                    web.dispatchTouchEvent(down);
                    MotionEvent up = MotionEvent.obtain(downTime, downTime + 15, MotionEvent.ACTION_UP, x, y, 0);
                    web.dispatchTouchEvent(up);
                    down.recycle();
                    up.recycle();
                    web.loadUrl("javascript:hideCurtain();");
                    PictureInPictureParams params = new PictureInPictureParams.Builder()
                            .setAspectRatio(new Rational(portrait ? 9 : 16, portrait ? 16 : 9))
                            .build();
                    /*isPip 必须写成实际结果（2026-12-13）：
                    原写法在 enterPictureInPictureMode 之前就置 true，且 catch 里不复位。
                    一旦 PiP 被系统拒绝或抛 IllegalStateException，isPip 永久停在 true；
                    而 applyFullscreenOrientation() 会把 isPip 当作「竖屏」依据，
                    导致此后任何视频（包括横屏）进全屏都被锁成 SENSOR_PORTRAIT。
                    enterPictureInPictureMode 返回 boolean，直接用它。*/
                    isPip = enterPictureInPictureMode(params);
                } catch (IllegalStateException e) {
                    isPip = false;
                    e.printStackTrace();
                }
            }
        }
    }

    @Override
    protected void onPause() {
        super.onPause();
        CookieManager.getInstance().flush();
    }

    @Override
    public void onDestroy() {
        stopService(new Intent(getApplicationContext(), ForegroundService.class));
        if (broadcastReceiver != null) {
            try {
                unregisterReceiver(broadcastReceiver);
            } catch (IllegalArgumentException ignored) {
            }
            broadcastReceiver = null;
        }
        if (Build.VERSION.SDK_INT >= 33 && backCallback != null) {
            getOnBackInvokedDispatcher().unregisterOnBackInvokedCallback(backCallback);
            backCallback = null;
        }
        if (streamManager != null) {
            streamManager.cleanup();
            streamManager = null;
        }
        destroyWebView();
        super.onDestroy();
    }

    /**
     * Completely releases the WebView: stops loading, detaches it from its
     * parent ViewGroup and calls destroy(), which is the documented way to
     * avoid leaking the native rendering process.
     */
    private void destroyWebView() {
        if (web == null) {
            return;
        }
        web.removeJavascriptInterface("Android");
        web.stopLoading();
        web.setWebChromeClient(null);
        web.setWebViewClient(null);
        web.loadUrl("about:blank");
        ViewGroup parent = (ViewGroup) web.getParent();
        if (parent != null) {
            parent.removeView(web);
        }
        web.removeAllViews();
        web.destroy();
        web = null;
        chromeClient = null;
    }
}
