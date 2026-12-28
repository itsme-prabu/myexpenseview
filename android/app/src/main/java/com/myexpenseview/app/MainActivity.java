package com.myexpenseview.app;

import android.Manifest;
import android.app.Activity;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.database.Cursor;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.OpenableColumns;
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
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.JSObject;
import com.getcapacitor.PluginCall;
import com.getcapacitor.WebViewListener;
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
    private static final String DOWNLOAD_CHANNEL_ID = "mev_downloads";

    // Default Lavender Blue theme colors so cold launch has no grey bars.
    private static final String DEFAULT_STATUS_BG = "#EEF1FB";
    private static final String DEFAULT_NAV_BG = "#FFFFFF";
    private static final String DEFAULT_DARK_FALLBACK_NAV = "#132660";
    private static final boolean DEFAULT_IS_DARK = false;

    private String statusBarHex = DEFAULT_STATUS_BG;
    private String navBarHex = DEFAULT_NAV_BG;
    private String darkFallbackNavHex = DEFAULT_DARK_FALLBACK_NAV;
    private boolean isDarkTheme = DEFAULT_IS_DARK;
    private boolean nativeBridgeAttached = false;
    private boolean webViewListenerAdded = false;

    // Pending file save via Android Storage Access Framework (PDF, CSV, Excel — no broad storage permission required).
    private byte[] pendingFileBytes = null;
    private String pendingFileName = null;
    private String pendingFileMimeType = null;
    private PluginCall pendingPluginCall = null;
    private boolean savePickerInFlight = false;
    private ActivityResultLauncher<Intent> createFileLauncher;

    // Pending download notification waiting for Android 13+ POST_NOTIFICATIONS permission grant.
    private Uri pendingNotifUri = null;
    private String pendingNotifFilename = null;
    private String pendingNotifMimeType = null;
    private ActivityResultLauncher<String> notificationPermissionLauncher;

    @Override
    protected void load() {
        // Attach MyExpenseViewNative BEFORE super.load() calls bridgeBuilder.create() -> webView.loadUrl().
        // Per Android WebView contract, addJavascriptInterface only becomes visible in JS for loads
        // started after registration, so registering after super.onCreate() misses the initial page load.
        View candidate = findViewById(com.getcapacitor.android.R.id.webview);
        if (candidate instanceof WebView) {
            attachNativeBridge((WebView) candidate);
        }

        if (!webViewListenerAdded) {
            webViewListenerAdded = true;
            bridgeBuilder.addWebViewListener(new WebViewListener() {
                @Override
                public void onPageLoaded(WebView webView) {
                    notifyNativeBridgeReady(webView);
                }

                @Override
                public void onPageCommitVisible(WebView view, String url) {
                    notifyNativeBridgeReady(view);
                }
            });
        }

        super.load();
    }

    private void attachNativeBridge(WebView webView) {
        if (webView == null) return;

        // Persist Supabase SSR auth cookies across routes and app restarts.
        CookieManager cookieManager = CookieManager.getInstance();
        cookieManager.setAcceptCookie(true);
        cookieManager.setAcceptThirdPartyCookies(webView, true);

        if (!nativeBridgeAttached) {
            nativeBridgeAttached = true;
            webView.addJavascriptInterface(new SystemBarBridge(webView), "MyExpenseViewNative");
        }
    }

    private void notifyNativeBridgeReady(WebView webView) {
        if (webView == null) return;
        runOnUiThread(() -> {
            try {
                JSONObject detail = new JSONObject();
                detail.put("bridgeVersion", 3);
                detail.put("appVersion", readAppVersionLabel());
                detail.put("hasSaveFileWithPicker", true);
                detail.put("hasReportDownloadPlugin", true);
                String js = "window.dispatchEvent(new CustomEvent('mev-native-ready',{detail:" + detail.toString() + "}));";
                webView.evaluateJavascript(js, null);
            } catch (Exception ignored) {
                // ignore JS dispatch failures
            }
        });
    }

    private String readAppVersionLabel() {
        try {
            PackageInfo info = getPackageManager().getPackageInfo(getPackageName(), 0);
            String versionName = info.versionName != null ? info.versionName : "unknown";
            long versionCode = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                ? info.getLongVersionCode()
                : getLegacyVersionCode(info);
            return versionName + " (" + versionCode + ")";
        } catch (Exception ignored) {
            return "unknown";
        }
    }

    @SuppressWarnings("deprecation")
    private static long getLegacyVersionCode(PackageInfo info) {
        return info.versionCode;
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Register Capacitor ReportDownload plugin before super.onCreate() so it is injected
        // via Capacitor's DOCUMENT_START_SCRIPT before any remote page script runs.
        registerPlugin(ReportDownloadPlugin.class);

        // Register notification permission launcher before STARTED lifecycle state.
        notificationPermissionLauncher = registerForActivityResult(
            new ActivityResultContracts.RequestPermission(),
            isGranted -> {
                Uri uri = pendingNotifUri;
                String filename = pendingNotifFilename;
                String mimeType = pendingNotifMimeType;
                pendingNotifUri = null;
                pendingNotifFilename = null;
                pendingNotifMimeType = null;

                if (uri == null || filename == null) return;

                String formatLabel = getFormatLabel(filename, mimeType);
                if (isGranted) {
                    boolean posted = showDownloadNotification(uri, filename, mimeType);
                    notifyFileResult(
                        "saved",
                        posted
                            ? formatLabel + " saved successfully."
                            : formatLabel + " saved, but notifications are disabled.",
                        filename,
                        posted,
                        posted ? "shown" : "disabled"
                    );
                } else {
                    // File is already written and closed — report success with denied notification status.
                    notifyFileResult(
                        "saved",
                        formatLabel + " saved. Notifications are disabled.",
                        filename,
                        false,
                        "denied"
                    );
                }
            }
        );

        // Register SAF file-picker launcher before STARTED lifecycle state.
        createFileLauncher = registerForActivityResult(
            new ActivityResultContracts.StartActivityForResult(),
            result -> {
                byte[] data = pendingFileBytes;
                String requestedFilename = pendingFileName != null ? pendingFileName : "report.pdf";
                String mimeType = pendingFileMimeType != null ? pendingFileMimeType : "application/pdf";
                pendingFileBytes = null;
                pendingFileName = null;
                pendingFileMimeType = null;
                savePickerInFlight = false;

                if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) {
                    notifyFileResult("cancelled", "Save cancelled.", requestedFilename, false, "not_required");
                    return;
                }

                if (data == null || data.length == 0) {
                    notifyFileResult("error", "File data was empty. Please try again.", requestedFilename, false, "not_required");
                    return;
                }

                Uri targetUri = result.getData().getData();
                new Thread(() -> {
                    String savedFilename = queryDisplayName(targetUri, requestedFilename);
                    OutputStream out = null;
                    boolean closedCleanly = false;
                    try {
                        // Use "wt" to truncate/overwrite cleanly if the user picked an existing file.
                        try {
                            out = getContentResolver().openOutputStream(targetUri, "wt");
                        } catch (Exception modeEx) {
                            out = getContentResolver().openOutputStream(targetUri);
                        }
                        if (out == null) {
                            notifyFileResult("error", "Could not open the selected file destination.", savedFilename, false, "not_required");
                            return;
                        }
                        out.write(data);
                        out.flush();
                        out.close();
                        out = null;
                        closedCleanly = true;
                    } catch (Exception ex) {
                        if (out != null) {
                            try {
                                out.close();
                            } catch (Exception ignored) {
                                // ignore close failure while reporting primary write error
                            }
                        }
                        String msg = ex.getMessage() != null ? ex.getMessage() : "Failed to save file.";
                        notifyFileResult("error", msg, savedFilename, false, "not_required");
                        return;
                    }

                    if (!closedCleanly) {
                        notifyFileResult("error", "Could not finish writing the file.", savedFilename, false, "not_required");
                        return;
                    }

                    // Best-effort persistable read grant so tapping the notification later can open the file.
                    try {
                        getContentResolver().takePersistableUriPermission(
                            targetUri,
                            Intent.FLAG_GRANT_READ_URI_PERMISSION
                        );
                    } catch (Exception ignored) {
                        // Some SAF providers do not support persistable grants; ignore safely.
                    }

                    runOnUiThread(() -> handlePostSaveNotificationAndCallback(targetUri, savedFilename, mimeType));
                }).start();
            }
        );

        super.onCreate(savedInstanceState);

        createDownloadNotificationChannel();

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

            // Safety net in case load() was bypassed; idempotent via nativeBridgeAttached flag.
            attachNativeBridge(webView);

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

    private void createDownloadNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                DOWNLOAD_CHANNEL_ID,
                "Report Downloads",
                NotificationManager.IMPORTANCE_DEFAULT
            );
            channel.setDescription("Notifications shown when PDF, CSV, or Excel reports are saved.");
            NotificationManager manager = getSystemService(NotificationManager.class);
            if (manager != null) {
                manager.createNotificationChannel(channel);
            }
        }
    }

    private String queryDisplayName(Uri uri, String fallback) {
        Cursor cursor = null;
        try {
            cursor = getContentResolver().query(
                uri,
                new String[]{OpenableColumns.DISPLAY_NAME},
                null,
                null,
                null
            );
            if (cursor != null && cursor.moveToFirst()) {
                int idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                if (idx >= 0) {
                    String name = cursor.getString(idx);
                    if (name != null && !name.trim().isEmpty()) {
                        return name.trim();
                    }
                }
            }
        } catch (Exception ignored) {
            // Fall back to requested filename if provider does not expose DISPLAY_NAME.
        } finally {
            if (cursor != null) {
                cursor.close();
            }
        }
        return fallback;
    }

    private void handlePostSaveNotificationAndCallback(Uri targetUri, String filename, String mimeType) {
        String formatLabel = getFormatLabel(filename, mimeType);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            int permission = ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS);
            if (permission != PackageManager.PERMISSION_GRANTED) {
                pendingNotifUri = targetUri;
                pendingNotifFilename = filename;
                pendingNotifMimeType = mimeType;
                try {
                    notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS);
                    return;
                } catch (Exception ignored) {
                    pendingNotifUri = null;
                    pendingNotifFilename = null;
                    pendingNotifMimeType = null;
                    notifyFileResult(
                        "saved",
                        formatLabel + " saved. Notifications are disabled.",
                        filename,
                        false,
                        "denied"
                    );
                    return;
                }
            }
        }

        boolean notificationsEnabled = NotificationManagerCompat.from(this).areNotificationsEnabled();
        if (!notificationsEnabled) {
            notifyFileResult(
                "saved",
                formatLabel + " saved. Notifications are disabled.",
                filename,
                false,
                "disabled"
            );
            return;
        }

        boolean posted = showDownloadNotification(targetUri, filename, mimeType);
        notifyFileResult(
            "saved",
            posted
                ? formatLabel + " saved successfully."
                : formatLabel + " saved, but notifications could not be shown.",
            filename,
            posted,
            posted ? "shown" : "disabled"
        );
    }

    private boolean showDownloadNotification(Uri targetUri, String filename, String mimeType) {
        try {
            int notificationId = (int) (System.currentTimeMillis() & 0x7fffffff);
            String safeMime = (mimeType != null && !mimeType.isEmpty()) ? mimeType : "*/*";
            String formatLabel = getFormatLabel(filename, safeMime);

            Intent viewIntent = new Intent(Intent.ACTION_VIEW);
            viewIntent.setDataAndType(targetUri, safeMime);
            viewIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);

            PendingIntent contentIntent = PendingIntent.getActivity(
                this,
                notificationId,
                viewIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            );

            NotificationCompat.Builder builder = new NotificationCompat.Builder(this, DOWNLOAD_CHANNEL_ID)
                .setSmallIcon(android.R.drawable.stat_sys_download_done)
                .setContentTitle(formatLabel + " saved")
                .setContentText("Saved " + filename)
                .setStyle(new NotificationCompat.BigTextStyle().bigText("Saved " + filename + ". Tap to open."))
                .setPriority(NotificationCompat.PRIORITY_DEFAULT)
                .setCategory(NotificationCompat.CATEGORY_STATUS)
                .setContentIntent(contentIntent)
                .setAutoCancel(true);

            NotificationManagerCompat.from(this).notify(notificationId, builder.build());
            return true;
        } catch (SecurityException ignored) {
            return false;
        } catch (Exception ignored) {
            return false;
        }
    }

    private static String getFormatLabel(String filename, String mimeType) {
        String lowerName = filename != null ? filename.toLowerCase() : "";
        String lowerMime = mimeType != null ? mimeType.toLowerCase() : "";
        if (lowerName.endsWith(".xlsx") || lowerMime.contains("spreadsheetml")) {
            return "Excel report";
        }
        if (lowerName.endsWith(".csv") || lowerMime.contains("csv")) {
            return "CSV report";
        }
        if (lowerName.endsWith(".pdf") || lowerMime.contains("pdf")) {
            return "PDF report";
        }
        return "Report";
    }

    public JSObject getDownloadPluginInfo() {
        JSObject info = new JSObject();
        info.put("bridgeVersion", 3);
        info.put("appVersion", readAppVersionLabel());
        info.put("hasSaveFileWithPicker", true);
        info.put("hasNotifications", true);
        info.put("notificationsEnabled", areAppNotificationsEnabled());
        return info;
    }

    private boolean areAppNotificationsEnabled() {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                int permission = ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS);
                if (permission != PackageManager.PERMISSION_GRANTED) {
                    return false;
                }
            }
            return NotificationManagerCompat.from(this).areNotificationsEnabled();
        } catch (Exception ignored) {
            return false;
        }
    }

    public void saveFileFromPlugin(
        final String base64Data,
        final String rawFilename,
        final String rawMimeType,
        final PluginCall call
    ) {
        runOnUiThread(() -> startSaveFileWithPicker(base64Data, rawFilename, rawMimeType, call));
    }

    public void shareFileFromPlugin(
        final String base64Data,
        final String rawFilename,
        final String rawMimeType,
        final PluginCall call
    ) {
        runOnUiThread(() -> startShareFile(base64Data, rawFilename, rawMimeType, call));
    }

    private void startSaveFileWithPicker(
        final String base64Data,
        final String rawFilename,
        final String rawMimeType,
        final PluginCall pluginCall
    ) {
        String mimeType = (rawMimeType != null && !rawMimeType.trim().isEmpty())
            ? rawMimeType.trim()
            : "application/octet-stream";
        String filename = sanitizeReportFilename(rawFilename, mimeType);
        if (savePickerInFlight) {
            String busyMsg = "A file save dialog is already open.";
            if (pluginCall != null) {
                JSObject payload = buildResultObject("error", busyMsg, filename, false, "not_required");
                pluginCall.resolve(payload);
            } else {
                notifyFileResult("error", busyMsg, filename, false, "not_required");
            }
            return;
        }
        if (base64Data == null || base64Data.isEmpty()) {
            String emptyMsg = "File content was empty.";
            if (pluginCall != null) {
                pluginCall.resolve(buildResultObject("error", emptyMsg, filename, false, "not_required"));
            } else {
                notifyFileResult("error", emptyMsg, filename, false, "not_required");
            }
            return;
        }
        try {
            String pureBase64 = base64Data.contains(",")
                ? base64Data.substring(base64Data.indexOf(',') + 1)
                : base64Data;
            pendingFileBytes = Base64.decode(pureBase64, Base64.DEFAULT);
            pendingFileName = filename;
            pendingFileMimeType = mimeType;
            pendingPluginCall = pluginCall;
            savePickerInFlight = true;

            Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
            intent.addCategory(Intent.CATEGORY_OPENABLE);
            intent.setType(mimeType);
            intent.putExtra(Intent.EXTRA_TITLE, filename);
            createFileLauncher.launch(intent);
        } catch (Exception ex) {
            pendingFileBytes = null;
            pendingFileName = null;
            pendingFileMimeType = null;
            pendingPluginCall = null;
            savePickerInFlight = false;
            String msg = ex.getMessage() != null ? ex.getMessage() : "Unable to open file picker.";
            if (pluginCall != null) {
                pluginCall.resolve(buildResultObject("error", msg, filename, false, "not_required"));
            } else {
                notifyFileResult("error", msg, filename, false, "not_required");
            }
        }
    }

    private void startShareFile(
        final String base64Data,
        final String rawFilename,
        final String rawMimeType,
        final PluginCall pluginCall
    ) {
        String mimeType = (rawMimeType != null && !rawMimeType.trim().isEmpty())
            ? rawMimeType.trim()
            : "application/octet-stream";
        String filename = sanitizeReportFilename(rawFilename, mimeType);
        if (base64Data == null || base64Data.isEmpty()) {
            String emptyMsg = "File content was empty.";
            if (pluginCall != null) {
                pluginCall.resolve(buildResultObject("error", emptyMsg, filename, false, "not_required"));
            } else {
                notifyFileResult("error", emptyMsg, filename, false, "not_required");
            }
            return;
        }
        new Thread(() -> {
            try {
                String pureBase64 = base64Data.contains(",")
                    ? base64Data.substring(base64Data.indexOf(',') + 1)
                    : base64Data;
                byte[] bytes = Base64.decode(pureBase64, Base64.DEFAULT);

                File shareDir = new File(getCacheDir(), "shared_reports");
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
                        shareIntent.setType(mimeType);
                        shareIntent.putExtra(Intent.EXTRA_STREAM, contentUri);
                        shareIntent.putExtra(Intent.EXTRA_SUBJECT, filename);
                        shareIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                        Intent chooser = Intent.createChooser(
                            shareIntent,
                            "Share " + getFormatLabel(filename, mimeType)
                        );
                        chooser.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                        startActivity(chooser);
                        if (pluginCall != null) {
                            pluginCall.resolve(buildResultObject("shared", "Opening share sheet...", filename, false, "not_required"));
                        } else {
                            notifyFileResult("shared", "Opening share sheet...", filename, false, "not_required");
                        }
                    } catch (Exception ex) {
                        String msg = ex.getMessage() != null ? ex.getMessage() : "Unable to share file.";
                        if (pluginCall != null) {
                            pluginCall.resolve(buildResultObject("error", msg, filename, false, "not_required"));
                        } else {
                            notifyFileResult("error", msg, filename, false, "not_required");
                        }
                    }
                });
            } catch (Exception ex) {
                String msg = ex.getMessage() != null ? ex.getMessage() : "Failed to prepare file for sharing.";
                if (pluginCall != null) {
                    runOnUiThread(() -> pluginCall.resolve(buildResultObject("error", msg, filename, false, "not_required")));
                } else {
                    notifyFileResult("error", msg, filename, false, "not_required");
                }
            }
        }).start();
    }

    private static JSObject buildResultObject(
        String status,
        String message,
        String filename,
        boolean notified,
        String notificationStatus
    ) {
        JSObject obj = new JSObject();
        obj.put("status", status);
        obj.put("message", message);
        obj.put("filename", filename);
        obj.put("notified", notified);
        obj.put("notificationStatus", notificationStatus);
        return obj;
    }

    private void notifyFileResult(
        String status,
        String message,
        String filename,
        boolean notified,
        String notificationStatus
    ) {
        runOnUiThread(() -> {
            // Resolve active Capacitor plugin call first if present.
            if (pendingPluginCall != null) {
                PluginCall call = pendingPluginCall;
                pendingPluginCall = null;
                try {
                    call.resolve(buildResultObject(status, message, filename, notified, notificationStatus));
                } catch (Exception ignored) {
                    // ignore already-resolved call
                }
                return;
            }

            if (this.bridge == null || this.bridge.getWebView() == null) return;
            try {
                JSONObject payload = new JSONObject();
                payload.put("status", status);
                payload.put("message", message);
                payload.put("filename", filename);
                payload.put("notified", notified);
                payload.put("notificationStatus", notificationStatus);
                String json = payload.toString();
                String js = "(function(p){if(window.__mevFileResult){window.__mevFileResult(p);}else if(window.__mevPdfResult){window.__mevPdfResult(p);}})(" + json + ");";
                this.bridge.getWebView().evaluateJavascript(js, null);
            } catch (Exception ignored) {
                // ignore JSON / JS dispatch failures
            }
        });
    }

    private static String sanitizeReportFilename(String raw, String mimeType) {
        String defaultExt = ".pdf";
        if (mimeType != null) {
            String lower = mimeType.toLowerCase();
            if (lower.contains("spreadsheetml") || lower.contains("excel")) {
                defaultExt = ".xlsx";
            } else if (lower.contains("csv")) {
                defaultExt = ".csv";
            }
        }
        String base = (raw == null || raw.trim().isEmpty()) ? ("myexpenseview-report" + defaultExt) : raw.trim();
        base = base.replaceAll("[^a-zA-Z0-9._-]", "_");
        String lowerBase = base.toLowerCase();
        if (!lowerBase.endsWith(".pdf") && !lowerBase.endsWith(".csv") && !lowerBase.endsWith(".xlsx")) {
            base = base + defaultExt;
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

    public final class SystemBarBridge {
        private final WebView webView;

        public SystemBarBridge(WebView webView) {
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
        public int getBridgeVersion() {
            return 3;
        }

        @JavascriptInterface
        public String getAppVersion() {
            return readAppVersionLabel();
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
        public void saveFileWithPicker(final String base64Data, final String rawFilename, final String rawMimeType) {
            runOnUiThread(() -> {
                if (!isTrustedOrigin()) return;
                startSaveFileWithPicker(base64Data, rawFilename, rawMimeType, null);
            });
        }

        @JavascriptInterface
        public void shareFile(final String base64Data, final String rawFilename, final String rawMimeType) {
            runOnUiThread(() -> {
                if (!isTrustedOrigin()) return;
                startShareFile(base64Data, rawFilename, rawMimeType, null);
            });
        }

        // Backward-compatible PDF bridge methods for existing web builds.
        @JavascriptInterface
        public void savePdfWithPicker(final String base64Data, final String rawFilename) {
            saveFileWithPicker(base64Data, rawFilename, "application/pdf");
        }

        @JavascriptInterface
        public void sharePdf(final String base64Data, final String rawFilename) {
            shareFile(base64Data, rawFilename, "application/pdf");
        }
    }
}
