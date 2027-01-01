import { createBrowserClient } from "@supabase/ssr";
import { isSupabaseConfigured } from "@/lib/supabase/config";

const WRITE_REQUEST_TIMEOUT_MS = 20_000;

const fetchWithWriteTimeout: typeof fetch = async (input, init) => {
  const request =
    typeof Request !== "undefined" && input instanceof Request ? input : null;
  const url =
    typeof input === "string"
      ? input
      : input instanceof URL
        ? input.href
        : input.url;
  const method = (init?.method ?? request?.method ?? "GET").toUpperCase();

  if (
    !url.includes("/rest/v1/") ||
    !["POST", "PATCH", "PUT", "DELETE"].includes(method)
  ) {
    return fetch(input, init);
  }

  const controller = new AbortController();
  const sourceSignal = init?.signal ?? request?.signal;
  let timedOut = false;
  const timeoutId = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, WRITE_REQUEST_TIMEOUT_MS);
  const abortFromSource = () => controller.abort();

  if (sourceSignal?.aborted) {
    controller.abort();
  } else {
    sourceSignal?.addEventListener("abort", abortFromSource, { once: true });
  }

  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } catch (error) {
    if (timedOut) {
      throw new Error("Save request timed out. Check your connection and retry.");
    }
    throw error;
  } finally {
    clearTimeout(timeoutId);
    sourceSignal?.removeEventListener("abort", abortFromSource);
  }
};

export function createClient() {
  if (!isSupabaseConfigured()) {
    return null;
  }
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { global: { fetch: fetchWithWriteTimeout } }
  );
}
