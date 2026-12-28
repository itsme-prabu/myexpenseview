import { Capacitor, registerPlugin } from "@capacitor/core";

export type NativeFileAction = "save" | "share";

export type NotificationStatus =
  | "shown"
  | "denied"
  | "disabled"
  | "not_required";

export interface NativeFileResultPayload {
  status: "saved" | "shared" | "cancelled" | "error";
  message: string;
  filename: string;
  notified?: boolean;
  notificationStatus?: NotificationStatus;
}

export interface ReportDownloadPluginInfo {
  bridgeVersion?: number;
  appVersion?: string;
  hasSaveFileWithPicker?: boolean;
  hasNotifications?: boolean;
  notificationsEnabled?: boolean;
}

export interface ReportDownloadPlugin {
  getInfo(): Promise<ReportDownloadPluginInfo>;
  saveFile(options: {
    base64Data: string;
    filename: string;
    mimeType: string;
  }): Promise<NativeFileResultPayload>;
  shareFile(options: {
    base64Data: string;
    filename: string;
    mimeType: string;
  }): Promise<NativeFileResultPayload>;
}

/**
 * Registered via @capacitor/core so Capacitor routes calls to the native
 * Android ReportDownloadPlugin across all Capacitor 8 runtimes (rather than
 * relying only on window.Capacitor.Plugins.ReportDownload).
 */
export const ReportDownload =
  registerPlugin<ReportDownloadPlugin>("ReportDownload");

interface NativeDownloadBridge {
  getBridgeVersion?: () => number;
  getAppVersion?: () => string;
  setSystemBars?: (...args: unknown[]) => void;
  saveFileWithPicker?: (
    base64Data: string,
    filename: string,
    mimeType: string
  ) => void;
  shareFile?: (
    base64Data: string,
    filename: string,
    mimeType: string
  ) => void;
  savePdfWithPicker?: (base64Data: string, filename: string) => void;
  sharePdf?: (base64Data: string, filename: string) => void;
}

export interface NativeDownloadDiagnostics {
  isAndroidRuntime: boolean;
  hasCapacitor: boolean;
  capacitorPlatform: string | null;
  isNativePlatform: boolean;
  hasReportDownloadPlugin: boolean;
  hasJsBridge: boolean;
  hasSaveFileWithPicker: boolean;
  hasLegacyPdfPicker: boolean;
  hasSetSystemBars: boolean;
  bridgeVersion: number | null;
  appVersion: string | null;
  notificationsEnabled: boolean | null;
  activeTransport: "plugin" | "js-bridge" | "none";
  currentLocation: string;
}

function getNativeBridge(): NativeDownloadBridge | null {
  if (typeof window === "undefined") return null;
  const win = window as Window & {
    MyExpenseViewNative?: NativeDownloadBridge;
  };
  return win.MyExpenseViewNative ?? null;
}

function readCapacitorRuntime(): {
  hasCapacitor: boolean;
  platform: string | null;
  isNative: boolean;
} {
  if (typeof window === "undefined") {
    return { hasCapacitor: false, platform: null, isNative: false };
  }
  try {
    const platform = Capacitor.getPlatform();
    const isNative = Capacitor.isNativePlatform();
    return { hasCapacitor: true, platform, isNative };
  } catch {
    return { hasCapacitor: false, platform: null, isNative: false };
  }
}

/**
 * Checks whether the native Android ReportDownload Capacitor plugin is
 * actually registered and available on this device.
 */
export function isReportDownloadPluginAvailable(): boolean {
  const { platform, isNative } = readCapacitorRuntime();
  if (!isNative || platform !== "android") return false;
  try {
    return Capacitor.isPluginAvailable("ReportDownload");
  } catch {
    return false;
  }
}

/**
 * Detects whether the page is running inside the MyExpenseView Android app
 * (including older APKs that do not yet expose ReportDownload or saveFileWithPicker).
 */
export function isAndroidAppRuntime(): boolean {
  if (typeof window === "undefined") return false;
  if (isReportDownloadPluginAvailable()) return true;
  if (getNativeBridge() !== null) return true;
  const { platform, isNative } = readCapacitorRuntime();
  return isNative && platform === "android";
}

/**
 * Returns true when the installed Android APK supports native Save As saving
 * for PDF, CSV, and Excel via either the registered ReportDownload plugin or
 * the MyExpenseViewNative JS bridge.
 */
export function isAndroidNativeFileSupported(): boolean {
  if (isReportDownloadPluginAvailable()) return true;
  const bridge = getNativeBridge();
  return typeof bridge?.saveFileWithPicker === "function";
}

export function isAndroidNativeShareSupported(): boolean {
  if (isReportDownloadPluginAvailable()) return true;
  const bridge = getNativeBridge();
  return typeof bridge?.shareFile === "function";
}

export function getAndroidAppVersion(): string | null {
  const bridge = getNativeBridge();
  if (typeof bridge?.getAppVersion === "function") {
    try {
      const value = bridge.getAppVersion();
      return typeof value === "string" && value.trim().length > 0
        ? value.trim()
        : null;
    } catch {
      return null;
    }
  }
  return null;
}

export function collectNativeDownloadDiagnostics(): NativeDownloadDiagnostics {
  const { hasCapacitor, platform: capacitorPlatform, isNative: isNativePlatform } =
    readCapacitorRuntime();
  const bridge = getNativeBridge();

  const hasPlugin = isReportDownloadPluginAvailable();
  const hasJsSave = typeof bridge?.saveFileWithPicker === "function";

  let bridgeVersion: number | null = null;
  try {
    if (typeof bridge?.getBridgeVersion === "function") {
      const v = bridge.getBridgeVersion();
      if (typeof v === "number" && Number.isFinite(v)) bridgeVersion = v;
    }
  } catch {
    // ignore
  }

  const activeTransport: NativeDownloadDiagnostics["activeTransport"] =
    hasPlugin ? "plugin" : hasJsSave ? "js-bridge" : "none";

  return {
    isAndroidRuntime: isAndroidAppRuntime(),
    hasCapacitor,
    capacitorPlatform,
    isNativePlatform,
    hasReportDownloadPlugin: hasPlugin,
    hasJsBridge: bridge !== null,
    hasSaveFileWithPicker: hasPlugin || hasJsSave,
    hasLegacyPdfPicker: typeof bridge?.savePdfWithPicker === "function",
    hasSetSystemBars: typeof bridge?.setSystemBars === "function",
    bridgeVersion,
    appVersion: getAndroidAppVersion(),
    notificationsEnabled: null,
    activeTransport,
    currentLocation:
      typeof window !== "undefined" ? window.location.href : "",
  };
}

export async function queryNativeDownloadDiagnosticsAsync(): Promise<NativeDownloadDiagnostics> {
  const base = collectNativeDownloadDiagnostics();
  if (base.hasReportDownloadPlugin) {
    try {
      const info = await ReportDownload.getInfo();
      return {
        ...base,
        appVersion:
          typeof info?.appVersion === "string" && info.appVersion.trim()
            ? info.appVersion.trim()
            : base.appVersion,
        bridgeVersion:
          typeof info?.bridgeVersion === "number" &&
          Number.isFinite(info.bridgeVersion)
            ? info.bridgeVersion
            : base.bridgeVersion,
        hasSaveFileWithPicker:
          Boolean(info?.hasSaveFileWithPicker) || base.hasSaveFileWithPicker,
        notificationsEnabled:
          typeof info?.notificationsEnabled === "boolean"
            ? info.notificationsEnabled
            : base.notificationsEnabled,
      };
    } catch {
      // fall back to synchronous diagnostics
    }
  }
  return base;
}

export function subscribeToNativeBridgeReady(
  listener: () => void
): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = () => listener();
  window.addEventListener("mev-native-ready", handler);
  return () => window.removeEventListener("mev-native-ready", handler);
}

export function bytesToBase64(input: ArrayBuffer | Uint8Array): string {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  const chunkSize = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export function stringToBase64Utf8(content: string): string {
  const encoder = new TextEncoder();
  return bytesToBase64(encoder.encode(content));
}

export function downloadBlobInBrowser(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.setAttribute("download", filename);
  link.rel = "noopener";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export async function dispatchFileToAndroid(
  mode: NativeFileAction,
  base64: string,
  filename: string,
  mimeType: string
): Promise<NativeFileResultPayload> {
  // Prefer the registered @capacitor/core ReportDownload plugin instance.
  if (isReportDownloadPluginAvailable()) {
    try {
      const res =
        mode === "save"
          ? await ReportDownload.saveFile({
              base64Data: base64,
              filename,
              mimeType,
            })
          : await ReportDownload.shareFile({
              base64Data: base64,
              filename,
              mimeType,
            });
      if (res && typeof res.status === "string") {
        return res;
      }
      return {
        status: "error",
        message:
          mode === "save"
            ? "Android did not return a valid save confirmation."
            : "Android did not return a valid share confirmation.",
        filename,
        notified: false,
        notificationStatus: "not_required",
      };
    } catch (err) {
      return {
        status: "error",
        message:
          err instanceof Error
            ? err.message
            : `Failed to ${mode} file using Android plugin.`,
        filename,
        notified: false,
        notificationStatus: "not_required",
      };
    }
  }

  // Fallback to direct MyExpenseViewNative JavascriptInterface bridge.
  const bridge = getNativeBridge();
  if (!bridge) {
    return {
      status: "error",
      message:
        "No native download bridge was detected in this APK. Please install the latest MyExpenseView APK (v1.2.0, build 3 or newer).",
      filename,
      notified: false,
      notificationStatus: "not_required",
    };
  }

  if (mode === "save" && typeof bridge.saveFileWithPicker !== "function") {
    return {
      status: "error",
      message:
        "Your installed Android app version does not support native Save As downloads. Please install the latest MyExpenseView APK (v1.2.0, build 3 or newer).",
      filename,
      notified: false,
      notificationStatus: "not_required",
    };
  }

  if (mode === "share" && typeof bridge.shareFile !== "function") {
    return {
      status: "error",
      message:
        "Your installed Android app version does not support native file sharing. Please install the latest MyExpenseView APK (v1.2.0, build 3 or newer).",
      filename,
      notified: false,
      notificationStatus: "not_required",
    };
  }

  return new Promise((resolve) => {
    const win = window as Window & {
      __mevFileResult?: (payload: NativeFileResultPayload) => void;
      __mevPdfResult?: (payload: NativeFileResultPayload) => void;
    };

    let settled = false;
    const cleanup = () => {
      win.__mevFileResult = undefined;
      win.__mevPdfResult = undefined;
    };

    // Never fabricate a success response if the native callback does not fire.
    const timeout = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve({
        status: "error",
        message:
          mode === "save"
            ? "Save confirmation was not received from Android. Please check the selected folder and try again."
            : "Could not confirm that the share sheet opened. Please try again.",
        filename,
        notified: false,
        notificationStatus: "not_required",
      });
    }, 180_000);

    const handleResult = (payload: NativeFileResultPayload) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeout);
      cleanup();
      resolve(payload);
    };

    win.__mevFileResult = handleResult;
    win.__mevPdfResult = handleResult;

    try {
      if (mode === "save") {
        bridge.saveFileWithPicker!(base64, filename, mimeType);
      } else {
        bridge.shareFile!(base64, filename, mimeType);
      }
    } catch (err) {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeout);
      cleanup();
      resolve({
        status: "error",
        message:
          err instanceof Error
            ? err.message
            : "Failed to open Android file picker.",
        filename,
        notified: false,
        notificationStatus: "not_required",
      });
    }
  });
}
