package com.myexpenseview.app;

import android.app.Activity;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.res.Configuration;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.Base64;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.annotation.NonNull;
import androidx.core.content.FileProvider;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import org.json.JSONObject;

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

    // Pending PDF save via Android Storage Access Framework (no broad storage permission required).
    private byte[] pendingPdfBytes = null;
    private String pendingPdfFilename = null;
    private ActivityResultLauncher<Intent> createPdfLauncher;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Register SAF file-picker launcher before STARTED lifecycle state.
        createPdfLauncher = registerForActivityResult(
            new ActivityResultContracts.StartActivityForResult(),
            result -> {
                byte[] data = pendingPdfBytes;
                String filename = pendingPdfFilename != null ? pendingPdfFilename : "report.pdf";
                pendingPdfBytes = null;
                pendingPdfFilename = null;

                if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) {
                    notifyPdfResult("cancelled", "Save cancelled.", filename);
                    return;
                }

                if (data == null || data.length == 0) {
                    notifyPdfResult("error", "PDF data was empty. Please try again.", filename);
                    return;
                }

                Uri targetUri = result.getData().getData();
                new Thread(() -> {
                    try (OutputStream out = getContentResolver().openOutputStream(targetUri)) {
                        if (out == null) {
                            notifyPdfResult("error", "Could not open the selected file destination.", filename);
                            return;
                        }
                        out.write(data);
                        out.flush();
                        notifyPdfResult("saved", "PDF saved successfully.", filename);
                    } catch (Exception ex) {
                        String msg = ex.getMessage() != null ? ex.getMessage() : "Failed to save PDF.";
                        notifyPdfResult("error", msg, filename);
                    }
                }).start();
            }
        );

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

            // Expose trusted bridge for dynamic system bar theming and PDF save/share.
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

    private void notifyPdfResult(String status, String message, String filename) {
        runOnUiThread(() -> {
            if (this.bridge == null || this.bridge.getWebView() == null) return;
            try {
                JSONObject payload = new JSONObject();
                payload.put("status", status);
                payload.put("message", message);
                payload.put("filename", filename);
                String js = "window.__mevPdfResult && window.__mevPdfResult(" + payload.toString() + ");";
                this.bridge.getWebView().evaluateJavascript(js, null);
            } catch (Exception ignored) {
                // ignore JSON / JS dispatch failures
            }
        });
    }

    private static String sanitizePdfFilename(String raw) {
        String base = (raw == null || raw.trim().isEmpty()) ? "myexpenseview-report.pdf" : raw.trim();
        base = base.replaceAll("[^a-zA-Z0-9._-]", "_");
        if (!base.toLowerCase().endsWith(".pdf")) {
            base = base + ".pdf";
        }
        return base;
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

        private boolean isTrustedOrigin() {
            String currentUrl = webView.getUrl();
            if (currentUrl == null) return true;
            Uri uri = Uri.parse(currentUrl);
            String host = uri.getHost();
            return (
                host == null ||
                host.equals("myexpenseview.vercel.app") ||
                host.endsWith(".myexpenseview.vercel.app") ||
                host.equals("localhost")
            );
        }

        @JavascriptInterface
        public void setSystemBars(
            final String nextStatusHex,
            final String nextNavHex,
            final String nextDarkFallbackHex,
            final boolean nextIsDark
        ) {
            runOnUiThread(() -> {
                if (!isTrustedOrigin()) return;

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

        @JavascriptInterface
        public void savePdfWithPicker(final String base64Data, final String rawFilename) {
            runOnUiThread(() -> {
                if (!isTrustedOrigin()) return;
                String filename = sanitizePdfFilename(rawFilename);
                if (base64Data == null || base64Data.isEmpty()) {
                    notifyPdfResult("error", "PDF content was empty.", filename);
                    return;
                }
                try {
                    String pureBase64 = base64Data.contains(",")
                        ? base64Data.substring(base64Data.indexOf(',') + 1)
                        : base64Data;
                    pendingPdfBytes = Base64.decode(pureBase64, Base64.DEFAULT);
                    pendingPdfFilename = filename;

                    Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                    intent.addCategory(Intent.CATEGORY_OPENABLE);
                    intent.setType("application/pdf");
                    intent.putExtra(Intent.EXTRA_TITLE, filename);
                    createPdfLauncher.launch(intent);
                } catch (Exception ex) {
                    pendingPdfBytes = null;
                    pendingPdfFilename = null;
                    String msg = ex.getMessage() != null ? ex.getMessage() : "Unable to open file picker.";
                    notifyPdfResult("error", msg, filename);
                }
            });
        }

        @JavascriptInterface
        public void sharePdf(final String base64Data, final String rawFilename) {
            runOnUiThread(() -> {
                if (!isTrustedOrigin()) return;
                String filename = sanitizePdfFilename(rawFilename);
                if (base64Data == null || base64Data.isEmpty()) {
                    notifyPdfResult("error", "PDF content was empty.", filename);
                    return;
                }
                new Thread(() -> {
                    try {
                        String pureBase64 = base64Data.contains(",")
                            ? base64Data.substring(base64Data.indexOf(',') + 1)
                            : base64Data;
                        byte[] bytes = Base64.decode(pureBase64, Base64.DEFAULT);

                        File shareDir = new File(getCacheDir(), "shared_pdfs");
                        if (!shareDir.exists()) {
                            //noinspection ResultOfMethodCallIgnored
                            shareDir.mkdirs();
                        }
                        File outFile = new File(shareDir, filename);
                        try (FileOutputStream fos = new FileOutputStream(outFile)) {
                            fos.write(bytes);
                            fos.flush();
                        }

                        Uri contentUri = FileProvider.getUriForFile(
                            MainActivity.this,
                            getPackageName() + ".fileprovider",
                            outFile
                        );

                        runOnUiThread(() -> {
                            try {
                                Intent shareIntent = new Intent(Intent.ACTION_SEND);
                                shareIntent.setType("application/pdf");
                                shareIntent.putExtra(Intent.EXTRA_STREAM, contentUri);
                                shareIntent.putExtra(Intent.EXTRA_SUBJECT, filename);
                                shareIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                                Intent chooser = Intent.createChooser(shareIntent, "Share PDF Report");
                                chooser.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                                startActivity(chooser);
                                notifyPdfResult("shared", "Opening share sheet...", filename);
                            } catch (Exception ex) {
                                String msg = ex.getMessage() != null ? ex.getMessage() : "Unable to share PDF.";
                                notifyPdfResult("error", msg, filename);
                            }
                        });
                    } catch (Exception ex) {
                        String msg = ex.getMessage() != null ? ex.getMessage() : "Failed to prepare PDF for sharing.";
                        notifyPdfResult("error", msg, filename);
                    }
                }).start();
            });
        }
    }
}
