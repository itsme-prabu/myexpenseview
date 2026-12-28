"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { DEFAULT_THEME, getThemeById } from "@/lib/themes";
import type { ThemeId, ThemePalette } from "@/types/finance";

const STORAGE_KEY = "myexpenseview.theme";

interface NativeSystemBarsBridge {
  setSystemBars?: (
    statusBarColor: string,
    navBarColor: string,
    darkFallbackNavColor: string,
    isDark: boolean
  ) => void;
}

interface CapacitorStatusBarPlugin {
  setStyle?: (options: { style: "LIGHT" | "DARK" | "DEFAULT" }) => Promise<void>;
  setBackgroundColor?: (options: { color: string }) => Promise<void>;
  setOverlaysWebView?: (options: { overlay: boolean }) => Promise<void>;
}

interface CapacitorSystemBarsPlugin {
  setStyle?: (options: {
    bar?: "StatusBar" | "NavigationBar";
    style: "LIGHT" | "DARK" | "DEFAULT";
  }) => Promise<void>;
}

interface CapacitorGlobal {
  Plugins?: {
    StatusBar?: CapacitorStatusBarPlugin;
    SystemBars?: CapacitorSystemBarsPlugin;
  };
}

function syncNativeSystemBars(theme: ThemePalette) {
  if (typeof window === "undefined") return;

  const root = document.documentElement;
  root.style.colorScheme = theme.isDark ? "dark" : "light";

  // Keep mobile browser / WebView theme-color meta tag in sync with active theme.
  let metaThemeColor = document.querySelector<HTMLMetaElement>(
    'meta[name="theme-color"]'
  );
  if (!metaThemeColor) {
    metaThemeColor = document.createElement("meta");
    metaThemeColor.name = "theme-color";
    document.head.appendChild(metaThemeColor);
  }
  metaThemeColor.content = theme.preview.background;

  // Preferred path: our Android MainActivity bridge handles status bar, nav bar,
  // icon contrast, decorView/WebView background, and persistence across launches.
  const win = window as Window & {
    MyExpenseViewNative?: NativeSystemBarsBridge;
    Capacitor?: CapacitorGlobal;
  };

  if (typeof win.MyExpenseViewNative?.setSystemBars === "function") {
    try {
      win.MyExpenseViewNative.setSystemBars(
        theme.preview.background,
        theme.preview.card,
        theme.preview.sidebar,
        theme.isDark
      );
    } catch {
      // ignore bridge errors
    }
    return;
  }

  // Fallback for older APK versions without MyExpenseViewNative.
  const style: "DARK" | "LIGHT" = theme.isDark ? "DARK" : "LIGHT";
  const statusBar = win.Capacitor?.Plugins?.StatusBar;
  const systemBars = win.Capacitor?.Plugins?.SystemBars;

  if (statusBar) {
    try {
      statusBar.setOverlaysWebView?.({ overlay: true }).catch(() => {});
      statusBar.setStyle?.({ style }).catch(() => {});
      statusBar
        .setBackgroundColor?.({ color: theme.preview.background })
        .catch(() => {});
    } catch {
      // ignore plugin errors
    }
  } else if (systemBars) {
    try {
      systemBars.setStyle?.({ style }).catch(() => {});
    } catch {
      // ignore plugin errors
    }
  }
}

interface ThemeContextValue {
  themeId: ThemeId;
  theme: ThemePalette;
  setTheme: (id: ThemeId, options?: { silent?: boolean }) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [themeId, setThemeId] = useState<ThemeId>(DEFAULT_THEME);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY) as ThemeId | null;
      if (saved) {
        setThemeId(saved);
        document.documentElement.setAttribute("data-theme", saved);
        return;
      }
    } catch {
      // ignore storage errors
    }
    document.documentElement.setAttribute("data-theme", DEFAULT_THEME);
  }, []);

  const setTheme = useCallback((id: ThemeId, options?: { silent?: boolean }) => {
    setThemeId(id);
    document.documentElement.setAttribute("data-theme", id);
    try {
      window.localStorage.setItem(STORAGE_KEY, id);
    } catch {
      // ignore storage errors
    }
    if (!options?.silent) {
      window.dispatchEvent(
        new CustomEvent("mev-theme-changed", { detail: { themeId: id } })
      );
    }
  }, []);

  const theme = useMemo(() => getThemeById(themeId), [themeId]);

  useEffect(() => {
    syncNativeSystemBars(theme);
  }, [theme]);

  const value = useMemo(
    () => ({ themeId, theme, setTheme }),
    [themeId, theme, setTheme]
  );

  return (
    <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
  );
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error("useTheme must be used inside ThemeProvider");
  }
  return ctx;
}
