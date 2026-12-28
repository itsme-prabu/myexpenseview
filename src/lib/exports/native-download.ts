export type NativeFileAction = "save" | "share";

export interface NativeFileResultPayload {
  status: "saved" | "shared" | "cancelled" | "error";
  message: string;
  filename: string;
  notified?: boolean;
}

interface NativeDownloadBridge {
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

function getNativeBridge(): NativeDownloadBridge | null {
  if (typeof window === "undefined") return null;
  const win = window as Window & {
    MyExpenseViewNative?: NativeDownloadBridge;
  };
  return win.MyExpenseViewNative ?? null;
}

export function isAndroidNativeFileSupported(mimeType?: string): boolean {
  const bridge = getNativeBridge();
  if (!bridge) return false;
  if (typeof bridge.saveFileWithPicker === "function") return true;
  // Backward compatibility with existing APKs that only expose PDF methods
  if (
    mimeType === "application/pdf" &&
    typeof bridge.savePdfWithPicker === "function"
  ) {
    return true;
  }
  return false;
}

export function isAndroidNativeShareSupported(mimeType?: string): boolean {
  const bridge = getNativeBridge();
  if (!bridge) return false;
  if (typeof bridge.shareFile === "function") return true;
  if (mimeType === "application/pdf" && typeof bridge.sharePdf === "function") {
    return true;
  }
  return false;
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
      message: "Android native bridge is unavailable.",
      filename,
    });
  }

  return new Promise((resolve) => {
    const win = window as Window & {
      __mevFileResult?: (payload: NativeFileResultPayload) => void;
      __mevPdfResult?: (payload: NativeFileResultPayload) => void;
    };

    const cleanup = () => {
      win.__mevFileResult = undefined;
      win.__mevPdfResult = undefined;
    };

    const timeout = window.setTimeout(() => {
      cleanup();
      resolve({
        status: mode === "share" ? "shared" : "saved",
        message:
          mode === "share"
            ? "Share sheet opened."
            : "File save flow started.",
        filename,
      });
    }, 90_000);

    const handleResult = (payload: NativeFileResultPayload) => {
      window.clearTimeout(timeout);
      cleanup();
      resolve(payload);
    };

    win.__mevFileResult = handleResult;
    win.__mevPdfResult = handleResult;

    try {
      if (mode === "save") {
        if (typeof bridge.saveFileWithPicker === "function") {
          bridge.saveFileWithPicker(base64, filename, mimeType);
        } else if (
          mimeType === "application/pdf" &&
          typeof bridge.savePdfWithPicker === "function"
        ) {
          bridge.savePdfWithPicker(base64, filename);
        } else {
          window.clearTimeout(timeout);
          cleanup();
          resolve({
            status: "error",
            message:
              "Please update the Android app to save this file type natively.",
            filename,
          });
        }
      } else {
        if (typeof bridge.shareFile === "function") {
          bridge.shareFile(base64, filename, mimeType);
        } else if (
          mimeType === "application/pdf" &&
          typeof bridge.sharePdf === "function"
        ) {
          bridge.sharePdf(base64, filename);
        } else {
          window.clearTimeout(timeout);
          cleanup();
          resolve({
            status: "error",
            message:
              "Please update the Android app to share this file type natively.",
            filename,
          });
        }
      }
    } catch (err) {
      window.clearTimeout(timeout);
      cleanup();
      resolve({
        status: "error",
        message:
          err instanceof Error
            ? err.message
            : "Failed to launch file export action.",
        filename,
      });
    }
  });
}
