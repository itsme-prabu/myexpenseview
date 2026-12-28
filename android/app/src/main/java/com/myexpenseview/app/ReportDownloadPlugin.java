package com.myexpenseview.app;

import androidx.appcompat.app.AppCompatActivity;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Official Capacitor plugin for saving and sharing PDF, CSV, and Excel reports
 * directly through Android's Storage Access Framework (ACTION_CREATE_DOCUMENT)
 * with post-save system notifications.
 *
 * Because Capacitor injects registered plugins via DOCUMENT_START_SCRIPT,
 * window.Capacitor.Plugins.ReportDownload is reliably available on remote
 * server.url pages before app scripts run.
 */
@CapacitorPlugin(name = "ReportDownload")
public class ReportDownloadPlugin extends Plugin {

    @PluginMethod
    public void getInfo(PluginCall call) {
        AppCompatActivity activity = getActivity();
        if (!(activity instanceof MainActivity)) {
            call.reject("MainActivity is unavailable.");
            return;
        }
        MainActivity main = (MainActivity) activity;
        JSObject result = main.getDownloadPluginInfo();
        call.resolve(result);
    }

    @PluginMethod
    public void saveFile(PluginCall call) {
        AppCompatActivity activity = getActivity();
        if (!(activity instanceof MainActivity)) {
            call.reject("MainActivity is unavailable.");
            return;
        }
        String base64Data = call.getString("base64Data", "");
        String filename = call.getString("filename", "myexpenseview-report.pdf");
        String mimeType = call.getString("mimeType", "application/octet-stream");

        MainActivity main = (MainActivity) activity;
        main.saveFileFromPlugin(base64Data, filename, mimeType, call);
    }

    @PluginMethod
    public void shareFile(PluginCall call) {
        AppCompatActivity activity = getActivity();
        if (!(activity instanceof MainActivity)) {
            call.reject("MainActivity is unavailable.");
            return;
        }
        String base64Data = call.getString("base64Data", "");
        String filename = call.getString("filename", "myexpenseview-report.pdf");
        String mimeType = call.getString("mimeType", "application/octet-stream");

        MainActivity main = (MainActivity) activity;
        main.shareFileFromPlugin(base64Data, filename, mimeType, call);
    }
}
