package com.myexpenseview.app;

import android.content.SharedPreferences;
import android.content.res.Configuration;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import androidx.annotation.NonNull;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    private static final String PREFS_NAME = "mev_system_bars";
    private static final String KEY_STATUS_BG = "status_bg";
    private static final String KEY_NAV_BG = "nav_bg";
    private static final String KEY_DARK_FALLBACK_NAV = "dark_fallback_nav";
    private static final String KEY_IS_DARK = "is_dark";

    // Default Lavender Blue theme colors so cold launch has no grey bars.
    private static final String DEFAULT_STATUS_BG = "#EEF1FB";
    private static final String DEFAULT_NAV_BG = "#FFFFFF";
    private static final String DEFAULT_DARK_FALLBACK_NAV = "#132660";
    private static final boolean DEFAULT_IS_DARK = false;

    private String statusBarHex = DEFAULT_STATUS_BG;
    private String navBarHex = DEFAULT_NAV_BG;
    private String darkFallbackNavHex = DEFAULT_DARK_FALLBACK_NAV;
    private boolean isDarkTheme = DEFAULT_IS_DARK;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
        statusBarHex = prefs.getString(KEY_STATUS_BG, DEFAULT_STATUS_BG);
        navBarHex = prefs.getString(KEY_NAV_BG, DEFAULT_NAV_BG);
        darkFallbackNavHex = prefs.getString(KEY_DARK_FALLBACK_NAV, DEFAULT_DARK_FALLBACK_NAV);
        isDarkTheme = prefs.getBoolean(KEY_IS_DARK, DEFAULT_IS_DARK);

        applyEdgeToEdgeSystemBars(statusBarHex, navBarHex, darkFallbackNavHex, isDarkTheme);

        // Re-apply after Capacitor's SystemBars plugin finishes its initial setup pass.
        getWindow().getDecorView().post(() ->
            applyEdgeToEdgeSystemBars(statusBarHex, navBarHex, darkFallbackNavHex, isDarkTheme)
        );

        if (this.bridge != null && this.bridge.getWebView() != null) {
            WebView webView = this.bridge.getWebView();

            // Persist Supabase SSR auth cookies across routes and app restarts.
            CookieManager cookieManager = CookieManager.getInstance();
            cookieManager.setAcceptCookie(true);
            cookieManager.setAcceptThirdPartyCookies(webView, true);

            // Allow the web app to update status & navigation bars whenever the theme changes.
            webView.addJavascriptInterface(new SystemBarBridge(webView), "MyExpenseViewNative");

            // Navigate back through app history instead of closing immediately.
            getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
                @Override
                public void handleOnBackPressed() {
                    if (webView.canGoBack()) {
                        webView.goBack();
                    } else {
                        setEnabled(false);
                        getOnBackPressedDispatcher().onBackPressed();
                        setEnabled(true);
                    }
                }
            });
        }
    }

    @Override
    public void onResume() {
        super.onResume();
        applyEdgeToEdgeSystemBars(statusBarHex, navBarHex, darkFallbackNavHex, isDarkTheme);
    }

    @Override
    public void onConfigurationChanged(@NonNull Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        // Capacitor SystemBars resets decorView background on config change; re-apply active theme.
        getWindow().getDecorView().post(() ->
            applyEdgeToEdgeSystemBars(statusBarHex, navBarHex, darkFallbackNavHex, isDarkTheme)
        );
    }

    @Override
    public void onPause() {
        CookieManager.getInstance().flush();
        super.onPause();
    }

    private void applyEdgeToEdgeSystemBars(
        String statusHex,
        String navHex,
        String darkFallbackHex,
        boolean isDark
    ) {
        Window window = getWindow();
        if (window == null) return;

        int statusColor = parseHexColor(statusHex, DEFAULT_STATUS_BG);
        int navColor = parseHexColor(navHex, DEFAULT_NAV_BG);
        int darkFallbackColor = parseHexColor(darkFallbackHex, DEFAULT_DARK_FALLBACK_NAV);

        // Enable true edge-to-edge display across Android versions.
        WindowCompat.setDecorFitsSystemWindows(window, false);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            WindowManager.LayoutParams lp = window.getAttributes();
            lp.layoutInDisplayCutoutMode =
                WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            window.setAttributes(lp);
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            window.setStatusBarContrastEnforced(false);
            window.setNavigationBarContrastEnforced(false);
        }

        // Paint decorView and WebView with the active theme background so padded/edge areas never turn grey.
        View decorView = window.getDecorView();
        decorView.setBackgroundColor(statusColor);
        if (this.bridge != null && this.bridge.getWebView() != null) {
            this.bridge.getWebView().setBackgroundColor(statusColor);
        }

        // Configure system bar transparency / fallback colors for Android versions below 15.
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.VANILLA_ICE_CREAM) {
            applyLegacyBarColors(window, isDark, navColor, darkFallbackColor);
        }

        // Keep status bar & navigation bar icons readable for light vs dark themes.
        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(window, decorView);
        controller.setAppearanceLightStatusBars(!isDark);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            controller.setAppearanceLightNavigationBars(!isDark);
        }
    }

    @SuppressWarnings("deprecation")
    private void applyLegacyBarColors(
        Window window,
        boolean isDark,
        int navColor,
        int darkFallbackColor
    ) {
        window.clearFlags(
            WindowManager.LayoutParams.FLAG_TRANSLUCENT_STATUS |
            WindowManager.LayoutParams.FLAG_TRANSLUCENT_NAVIGATION
        );
        window.addFlags(WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS);
        window.setStatusBarColor(Color.TRANSPARENT);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            // Android 8–14 supports light/dark navigation icons, so transparent blends seamlessly.
            window.setNavigationBarColor(Color.TRANSPARENT);
        } else {
            // Android 7/7.1 only renders light navigation buttons; use a matching dark theme color.
            window.setNavigationBarColor(isDark ? navColor : darkFallbackColor);
        }
    }

    private static int parseHexColor(String value, String fallbackHex) {
        try {
            if (value != null && value.matches("^#[0-9a-fA-F]{6}$")) {
                return Color.parseColor(value);
            }
        } catch (IllegalArgumentException ignored) {
            // fall through to default
        }
        return Color.parseColor(fallbackHex);
    }

    private final class SystemBarBridge {
        private final WebView webView;

        SystemBarBridge(WebView webView) {
            this.webView = webView;
        }

        @JavascriptInterface
        public void setSystemBars(
            final String nextStatusHex,
            final String nextNavHex,
            final String nextDarkFallbackHex,
            final boolean nextIsDark
        ) {
            runOnUiThread(() -> {
                String currentUrl = webView.getUrl();
                if (currentUrl != null) {
                    Uri uri = Uri.parse(currentUrl);
                    String host = uri.getHost();
                    boolean trustedHost =
                        host == null ||
                        host.equals("myexpenseview.vercel.app") ||
                        host.endsWith(".myexpenseview.vercel.app") ||
                        host.equals("localhost");
                    if (!trustedHost) {
                        return;
                    }
                }

                statusBarHex = (nextStatusHex != null && nextStatusHex.matches("^#[0-9a-fA-F]{6}$"))
                    ? nextStatusHex
                    : DEFAULT_STATUS_BG;
                navBarHex = (nextNavHex != null && nextNavHex.matches("^#[0-9a-fA-F]{6}$"))
                    ? nextNavHex
                    : DEFAULT_NAV_BG;
                darkFallbackNavHex = (nextDarkFallbackHex != null && nextDarkFallbackHex.matches("^#[0-9a-fA-F]{6}$"))
                    ? nextDarkFallbackHex
                    : DEFAULT_DARK_FALLBACK_NAV;
                isDarkTheme = nextIsDark;

                getSharedPreferences(PREFS_NAME, MODE_PRIVATE)
                    .edit()
                    .putString(KEY_STATUS_BG, statusBarHex)
                    .putString(KEY_NAV_BG, navBarHex)
                    .putString(KEY_DARK_FALLBACK_NAV, darkFallbackNavHex)
                    .putBoolean(KEY_IS_DARK, isDarkTheme)
                    .apply();

                applyEdgeToEdgeSystemBars(statusBarHex, navBarHex, darkFallbackNavHex, isDarkTheme);
            });
        }
    }
}
