package lk.nexflix.app;

import android.animation.ValueAnimator;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.graphics.Color;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.TextView;

/**
 * Shows Nexflix as a full-screen app. The website's own files are packed inside the app (see SiteFiles),
 * so it opens at once and needs no internet.
 */
public class MainActivity extends Activity {
    private static final int PICK_FILE = 1;
    private static final Uri SITE = Uri.parse(SiteFiles.START);

    private final Handler handler = new Handler(Looper.getMainLooper());
    private FrameLayout root, webHolder;
    private View cover, logo, spinner, retry, fullscreenView;
    private TextView message;
    private WebView web;
    private WebChromeClient.CustomViewCallback fullscreenDone;
    private ValueCallback<Uri[]> filePicked;
    private boolean loadFailed, lightTheme;
    private int barColor;
    private ValueAnimator barFade;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        setContentView(R.layout.main);
        root = findViewById(R.id.root);
        webHolder = findViewById(R.id.web_holder);
        cover = findViewById(R.id.cover);
        logo = findViewById(R.id.logo);
        barColor = getColorCompat();
        spinner = findViewById(R.id.spinner);
        retry = findViewById(R.id.retry);
        message = findViewById(R.id.message);
        retry.setOnClickListener(v -> load(web.getUrl()));
        // The test version lets a computer inspect the page. The version given to people does not.
        if (BuildConfig.DEBUG) WebView.setWebContentsDebuggingEnabled(true);
        root.setOnApplyWindowInsetsListener((v, insets) -> { applyInsets(insets); return consumed(insets); });
        createWebView();
        if (state == null || web.restoreState(state) == null) load(null);
    }

    private void createWebView() {
        web = new WebView(this);
        web.setBackgroundColor(getColorCompat());
        webHolder.addView(web, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        web.setWebViewClient(new Pages());
        web.setWebChromeClient(new Chrome());
        // Only the pages packed inside the app ever load here (see Pages), so only they can call this.
        web.addJavascriptInterface(new Bridge(), "NexflixApp");
    }

    /** What the page may ask of the app. */
    private class Bridge {
        /**
         * The page's background colour changed (theme, or the brightness slider in its settings): the bars
         * around the page follow. `light` asks for dark icons, which show up on a light background.
         */
        @JavascriptInterface
        public void bars(String colour, boolean light) {
            int parsed;
            try { parsed = Color.parseColor(colour); } catch (RuntimeException e) { return; }
            handler.post(() -> {
                boolean themeChanged = light != lightTheme;
                lightTheme = light;
                if (barFade != null) barFade.cancel();
                // The brightness slider is followed at once. A change of theme eases over, as the page does.
                if (!themeChanged) { barColor = parsed; applyTheme(); return; }
                barFade = ValueAnimator.ofArgb(barColor, parsed);
                barFade.setDuration(300);
                barFade.addUpdateListener(a -> { barColor = (int) a.getAnimatedValue(); applyTheme(); });
                barFade.start();
            });
        }
    }

    /** Colours the status bar and navigation bar areas like the page, with icons that show up on them. */
    @SuppressWarnings("deprecation")
    private void applyTheme() {
        int bg = barColor;
        root.setBackgroundColor(bg);
        web.setBackgroundColor(bg);
        getWindow().setStatusBarColor(bg);
        getWindow().setNavigationBarColor(bg);
        if (Build.VERSION.SDK_INT >= 30) {
            WindowInsetsController c = getWindow().getInsetsController();
            int dark = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
            if (c != null) c.setSystemBarsAppearance(lightTheme ? dark : 0, dark);
        } else if (fullscreenView == null) {
            root.setSystemUiVisibility(barFlags());
        }
    }

    /** Before Android 11, dark bar icons are asked for with these flags. */
    @SuppressWarnings("deprecation")
    private int barFlags() {
        int flags = View.SYSTEM_UI_FLAG_VISIBLE;
        if (lightTheme) {
            flags |= View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
            if (Build.VERSION.SDK_INT >= 26) flags |= View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
        }
        return flags;
    }

    private int getColorCompat() { return getResources().getColor(R.color.brand_bg, getTheme()); }

    private void load(String url) {
        loadFailed = false;
        cover.animate().cancel();
        cover.setAlpha(1f);
        cover.setVisibility(View.VISIBLE);
        // Normally the page's own opening screen takes over within a moment, so nothing is drawn here.
        // The spinner and its words appear only if the phone is being slow.
        logo.setVisibility(View.GONE);
        spinner.setVisibility(View.INVISIBLE);
        message.setVisibility(View.INVISIBLE);
        retry.setVisibility(View.GONE);
        message(R.string.starting);
        handler.removeCallbacks(slowStart);
        handler.postDelayed(slowStart, 2500);
        web.loadUrl(url != null && isOurs(Uri.parse(url)) ? url : SiteFiles.START);
    }

    private void message(int text) { message.setText(text); }

    private final Runnable slowStart = () -> {
        if (loadFailed || cover.getVisibility() != View.VISIBLE || cover.getAlpha() < 1f) return;
        spinner.setVisibility(View.VISIBLE);
        message.setVisibility(View.VISIBLE);
    };

    private void showProblem() {
        loadFailed = true;
        handler.removeCallbacks(slowStart);
        cover.animate().cancel();
        cover.setAlpha(1f);
        cover.setVisibility(View.VISIBLE);
        logo.setVisibility(View.VISIBLE);
        message.setVisibility(View.VISIBLE);
        spinner.setVisibility(View.GONE);
        retry.setVisibility(View.VISIBLE);
        message(R.string.problem);
    }

    private static boolean isOurs(Uri u) {
        return SITE.getScheme().equals(u.getScheme()) && SITE.getHost().equalsIgnoreCase(u.getHost());
    }

    private class Pages extends WebViewClient {
        /** Every file the page asks for comes from inside the app. Nothing is fetched from the internet. */
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
            Uri u = r.getUrl();
            if (isOurs(u)) return SiteFiles.open(getAssets(), u.getPath(), r.getRequestHeaders().get("Range"));
            String scheme = u.getScheme();
            return "https".equals(scheme) || "http".equals(scheme) ? SiteFiles.notFound() : null;
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
            Uri u = r.getUrl();
            if (isOurs(u)) return false;
            String scheme = u.getScheme();
            // Other websites, email and phone links open in the phone's own apps.
            if ("https".equals(scheme) || "http".equals(scheme) || "mailto".equals(scheme) || "tel".equals(scheme)) {
                try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (ActivityNotFoundException e) { /* no app for it */ }
            }
            return true;
        }

        @Override
        public void onPageCommitVisible(WebView v, String url) {
            if (loadFailed) return;
            // The page is drawn and showing its own opening screen, which looks the same: fade over to it.
            handler.removeCallbacks(slowStart);
            cover.animate().alpha(0f).setDuration(220).withEndAction(() -> cover.setVisibility(View.GONE));
        }

        @Override
        public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
            if (r.isForMainFrame()) showProblem();
        }

        @Override
        public void onReceivedHttpError(WebView v, WebResourceRequest r, WebResourceResponse res) {
            if (r.isForMainFrame() && res.getStatusCode() >= 400) showProblem();
        }

        @Override
        public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
            // Android closed the page to free memory: open a fresh one instead of crashing.
            if (fullscreenView != null) leaveFullscreen();
            webHolder.removeView(v);
            v.destroy();
            createWebView();
            load(null);
            return true;
        }
    }

    private class Chrome extends WebChromeClient {
        @Override
        public void onShowCustomView(View view, CustomViewCallback done) {
            if (fullscreenView != null) { done.onCustomViewHidden(); return; }
            fullscreenView = view;
            fullscreenDone = done;
            view.setBackgroundColor(Color.BLACK);
            root.addView(view, new FrameLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
            setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
            hideBars(true);
        }

        @Override
        public void onHideCustomView() { leaveFullscreen(); }

        @Override
        public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> picked, FileChooserParams p) {
            if (filePicked != null) filePicked.onReceiveValue(null);
            filePicked = picked;
            try {
                startActivityForResult(p.createIntent(), PICK_FILE);
            } catch (ActivityNotFoundException e) {
                filePicked = null;
                return false;
            }
            return true;
        }
    }

    private void leaveFullscreen() {
        if (fullscreenView == null) return;
        root.removeView(fullscreenView);
        fullscreenView = null;
        fullscreenDone.onCustomViewHidden();
        fullscreenDone = null;
        // The app itself stays upright (see the manifest); only a full-screen video turns the phone sideways.
        setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_PORTRAIT);
        hideBars(false);
    }

    @SuppressWarnings("deprecation")
    private void hideBars(boolean hide) {
        root.setSystemUiVisibility(hide
                ? View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                  | View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                : barFlags());
        if (hide) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        root.requestApplyInsets();
    }

    /** Keeps the page clear of the status bar, the navigation bar and the keyboard. */
    @SuppressWarnings("deprecation")
    private void applyInsets(WindowInsets in) {
        if (Build.VERSION.SDK_INT >= 30) {
            Insets i = in.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
            webHolder.setPadding(i.left, i.top, i.right, i.bottom);
        } else {
            webHolder.setPadding(in.getSystemWindowInsetLeft(), in.getSystemWindowInsetTop(),
                    in.getSystemWindowInsetRight(), in.getSystemWindowInsetBottom());
        }
    }

    @SuppressWarnings("deprecation")
    private static WindowInsets consumed(WindowInsets in) {
        return Build.VERSION.SDK_INT >= 30 ? WindowInsets.CONSUMED : in.consumeSystemWindowInsets();
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        if (request == PICK_FILE && filePicked != null) {
            filePicked.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result, data));
            filePicked = null;
        }
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        if (fullscreenView != null) { leaveFullscreen(); return; }
        if (cover.getVisibility() == View.VISIBLE) { leaveApp(); return; }
        // The page knows what Back means where the person is: close a pop-up, go back a page,
        // or leave the app from its first page (deviceBack in js/router.js).
        web.evaluateJavascript("typeof deviceBack === 'function' ? deviceBack() : 'exit'",
                answer -> { if (!"\"stay\"".equals(answer)) leaveApp(); });
    }

    /** Puts the app away without closing it, so it opens again at once, where the person left it. */
    private void leaveApp() { moveTaskToBack(true); }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        web.saveState(out);
    }

    @Override
    protected void onPause() {
        web.onPause();
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        web.onResume();
    }

    @Override
    protected void onDestroy() {
        handler.removeCallbacksAndMessages(null);
        webHolder.removeView(web);
        web.destroy();
        super.onDestroy();
    }
}
