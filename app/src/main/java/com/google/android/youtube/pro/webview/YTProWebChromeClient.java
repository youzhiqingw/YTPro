package com.google.android.youtube.pro.webview;

import android.Manifest;
import android.content.pm.ActivityInfo;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.os.Build;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.widget.FrameLayout;

// Import the main files from the parent package
import com.google.android.youtube.pro.MainActivity;

public class YTProWebChromeClient extends WebChromeClient {
    private final MainActivity activity;
    private final YTProWebView web;

    private View mCustomView;
    private WebChromeClient.CustomViewCallback mCustomViewCallback;
    private int mOriginalSystemUiVisibility;
    private int mOriginalRequestedOrientation;

    public YTProWebChromeClient(MainActivity activity, YTProWebView web) {
        this.activity = activity;
        this.web = web;
    }

    /**
     * No magic resource ids: let the page supply its own video poster.
     * Returning null keeps behaviour consistent across devices and avoids
     * a fragile hard-coded resource lookup.
     */
    @Override
    public android.graphics.Bitmap getDefaultVideoPoster() {
        return null;
    }

    @Override
    public void onShowCustomView(View paramView, WebChromeClient.CustomViewCallback viewCallback) {
        // Re-entrant fullscreen request: release the previous view first.
        if (mCustomView != null) {
            onHideCustomView();
        }

        mCustomView = paramView;
        mCustomViewCallback = viewCallback;

        // Remember exactly what to restore when we leave fullscreen.
        mOriginalSystemUiVisibility = activity.getWindow().getDecorView().getSystemUiVisibility();
        mOriginalRequestedOrientation = activity.getRequestedOrientation();

        // Immersive layout so the custom view can draw under the status bar and cutout.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            WindowManager.LayoutParams params = activity.getWindow().getAttributes();
            params.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            activity.getWindow().setAttributes(params);
            activity.getWindow().setFlags(
                    WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS,
                    WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS);
        }

        FrameLayout decor = (FrameLayout) activity.getWindow().getDecorView();
        decor.addView(mCustomView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT));
        decor.setSystemUiVisibility(immersiveFlags());

        // Match the fullscreen orientation to the video's own aspect ratio.
        // activity.portrait is kept in sync with the video element by the
        // injected script before requestFullscreen() fires.
        applyFullscreenOrientation();
    }

    /** 2026-10-25：按 activity.isPip/portrait 重锁全屏方向。onShowCustomView 与
     *  JS 重报方向（fullScreen 桥在元数据就绪/方向变化时的自愈重报）共用。
     *
     *  2026-12-13 修正：移除 isPip 分支。该函数只在 HTML5 全屏自定义视图（mCustomView）
     *  激活时被调用，而自定义视图与系统 PiP 窗口是互斥的两套形态；PiP 下的窗口尺寸
     *  由系统 PiP 参数决定，不归这里管。原 isPip 优先分支会让一个残留标志位
     *  （onUserLeaveHint 里 enterPictureInPictureMode 失败后未复位）把所有视频
     *  的全屏方向都锁成竖屏，详见 MainActivity.onUserLeaveHint。 */
    public void applyFullscreenOrientation() {
        final int orientation;
        if (activity.portrait) {
            // 竖屏内容固定竖屏全屏；不显示锁定旋转按钮（已按用户要求移除）
            orientation = ActivityInfo.SCREEN_ORIENTATION_PORTRAIT;
        } else {
            orientation = ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE;
        }
        activity.setRequestedOrientation(orientation);
    }

    /** Whether the HTML5 player is currently showing its fullscreen custom view. */
    public boolean isFullscreen() {
        return mCustomView != null;
    }

    /** Exits the HTML5 fullscreen custom view, if one is currently showing. */
    public void exitFullscreen() {
        if (mCustomView != null) {
            onHideCustomView();
        }
    }

    @Override
    public void onHideCustomView() {
        FrameLayout decor = (FrameLayout) activity.getWindow().getDecorView();

        if (mCustomView == null) {
            return;
        }

        decor.removeView(mCustomView);
        mCustomView = null;

        // Restore the system UI chrome.
        decor.setSystemUiVisibility(mOriginalSystemUiVisibility);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            activity.getWindow().clearFlags(WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS);
            WindowManager.LayoutParams params = activity.getWindow().getAttributes();
            params.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_DEFAULT;
            activity.getWindow().setAttributes(params);
        }

        // Restore the exact orientation the activity had before fullscreen.
        activity.setRequestedOrientation(mOriginalRequestedOrientation);

        if (mCustomViewCallback != null) {
            mCustomViewCallback.onCustomViewHidden();
            mCustomViewCallback = null;
        }
        web.requestFocus();
    }

    /**
     * Keeps the immersive flags in sync after a rotation (which would otherwise
     * drop the hidden-system-bars state and cause UI offset / black bars).
     */
    public void onConfigurationChanged(Configuration newConfig) {
        if (mCustomView != null) {
            activity.getWindow().getDecorView().setSystemUiVisibility(immersiveFlags());
        }
    }

    private int immersiveFlags() {
        return View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                | View.SYSTEM_UI_FLAG_FULLSCREEN
                | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION;
    }

    @Override
    public void onPermissionRequest(final PermissionRequest request) {
        if (Build.VERSION.SDK_INT > 22 && request.getOrigin().toString().contains("youtube.com")) {
            if (activity.checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_DENIED) {
                activity.requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, 101);
            } else {
                request.grant(request.getResources());
            }
        } else {
            // Never leave a pending permission request hanging on non-YouTube origins.
            request.deny();
        }
    }
}
