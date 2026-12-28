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

interface NativeDownloadBridge {
  getBridgeVersion?: () => number;
  getAppVersion?: () => string;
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

interface CapacitorLike {
  isNativePlatform?: () => boolean;
  getPlatform?: () => string;
}

function getNativeBridge(): NativeDownloadBridge | null {
  if (typeof window === "undefined") return null;
  const win = window as Window & {
    MyExpenseViewNative?: NativeDownloadBridge;
  };
  return win.MyExpenseViewNative ?? null;
}

/**
 * Detects whether the page is running inside the MyExpenseView Android app
 * (including older APKs that do not yet expose saveFileWithPicker).
 */
export function isAndroidAppRuntime(): boolean {
  if (typeof window === "undefined") return false;
  if (getNativeBridge() !== null) return true;
  const win = window as Window & { Capacitor?: CapacitorLike };
  if (
    typeof win.Capacitor?.isNativePlatform === "function" &&
    win.Capacitor.isNativePlatform() &&
    typeof win.Capacitor.getPlatform === "function" &&
    win.Capacitor.getPlatform() === "android"
  ) {
    return true;
  }
  return false;
}

/**
 * Returns true only when the installed Android APK supports native Save As
 * saving for PDF, CSV, and Excel via ACTION_CREATE_DOCUMENT.
 */
export function isAndroidNativeFileSupported(): boolean {
  const bridge = getNativeBridge();
  return typeof bridge?.saveFileWithPicker === "function";
}

export function isAndroidNativeShareSupported(): boolean {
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

export function dispatchFileToAndroid(
  mode: NativeFileAction,
  base64: string,
  filename: string,
  mimeType: string
): Promise<NativeFileResultPayload> {
  const bridge = getNativeBridge();
  if (!bridge) {
    return Promise.resolve({
      status: "error",
      message:
        "Please update the MyExpenseView Android app to save files directly to device storage.",
      filename,
      notified: false,
      notificationStatus: "not_required",
    });
  }

  if (mode === "save" && typeof bridge.saveFileWithPicker !== "function") {
    return Promise.resolve({
      status: "error",
      message:
        "Your installed Android app version does not support native Save As downloads. Please update to the latest APK.",
      filename,
      notified: false,
      notificationStatus: "not_required",
    });
  }

  if (mode === "share" && typeof bridge.shareFile !== "function") {
    return Promise.resolve({
      status: "error",
      message:
        "Your installed Android app version does not support native file sharing. Please update to the latest APK.",
      filename,
      notified: false,
      notificationStatus: "not_required",
    });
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
