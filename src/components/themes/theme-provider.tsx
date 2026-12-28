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
