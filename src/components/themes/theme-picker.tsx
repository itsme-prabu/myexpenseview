"use client";

import { useEffect, useState } from "react";
import * as Popover from "@radix-ui/react-popover";
import { Check, Moon, Palette, Sun } from "lucide-react";
import { useTheme } from "@/components/themes/theme-provider";
import { THEMES } from "@/lib/themes";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

export function HeaderThemeSwitcher() {
  const { themeId, theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const triggerButton = (
    <button
      type="button"
      aria-label="Switch theme"
      aria-haspopup="dialog"
      aria-expanded={false}
      className="mev-btn inline-flex h-10 items-center gap-2 rounded-full border border-border bg-surface-muted px-3 text-sm font-medium text-foreground shadow-sm hover:border-accent/40 hover:bg-accent-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
    >
      <span
        className="flex h-6 w-6 items-center justify-center rounded-full"
        style={{ backgroundColor: "var(--accent-soft)", color: "var(--accent-primary)" }}
      >
        {theme.isDark ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
      </span>
      <span className="hidden sm:inline max-w-[92px] truncate">
        {theme.name.replace(" Blue", "")}
      </span>
      <span
        className="h-3.5 w-3.5 rounded-full border border-white/60 shadow-inner"
        style={{ backgroundColor: theme.preview.accent }}
      />
    </button>
  );

  if (!mounted) {
    return triggerButton;
  }

  return (
    <Popover.Root>
      <Popover.Trigger asChild>{triggerButton}</Popover.Trigger>

      <Popover.Portal>
        <Popover.Content
          align="end"
          sideOffset={8}
          className="z-50 w-72 rounded-2xl border border-border bg-surface p-3 shadow-2xl animate-fade-up"
        >
          <div className="mb-2 flex items-center gap-2 px-1">
            <Palette className="h-4 w-4 text-accent" />
            <p className="text-xs font-semibold uppercase tracking-wider text-muted">
              Select Theme Preview
            </p>
          </div>
          <div className="grid grid-cols-1 gap-1.5">
            {THEMES.map((item) => {
              const active = item.id === themeId;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setTheme(item.id);
                    toast.success(`Theme switched to ${item.name}`);
                  }}
                  className={cn(
                    "flex items-center justify-between rounded-xl px-2.5 py-2 text-left transition",
                    active
                      ? "bg-accent-soft ring-1 ring-accent/40"
                      : "hover:bg-surface-muted"
                  )}
                >
                  <div className="flex items-center gap-2.5">
                    <div className="flex -space-x-1">
                      <span
                        className="h-5 w-5 rounded-full border-2 border-surface shadow-sm"
                        style={{ backgroundColor: item.preview.sidebar }}
                      />
                      <span
                        className="h-5 w-5 rounded-full border-2 border-surface shadow-sm"
                        style={{ backgroundColor: item.preview.accent }}
                      />
                      <span
                        className="h-5 w-5 rounded-full border-2 border-surface shadow-sm"
                        style={{ backgroundColor: item.preview.cta }}
                      />
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-foreground leading-tight">
                        {item.name}
                      </p>
                      <p className="text-[11px] text-muted">
                        {item.isDark ? "Dark mode" : "Light mode"}
                      </p>
                    </div>
                  </div>
                  {active && (
                    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-accent text-white">
                      <Check className="h-3 w-3" />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          <p className="mt-2.5 border-t border-border pt-2 px-1 text-[11px] text-muted">
            Saved locally and automatically synced to your Supabase profile when signed in.
          </p>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

export function ThemePreviewGrid() {
  const { themeId, setTheme } = useTheme();

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {THEMES.map((item) => {
        const active = item.id === themeId;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              setTheme(item.id);
              toast.success(`${item.name} theme applied`);
            }}
            className={cn(
              "mev-card mev-card-interactive group relative flex flex-col overflow-hidden rounded-2xl p-4 text-left",
              active
                ? "ring-2 ring-accent border-accent/60"
                : "hover:border-accent/40"
            )}
          >
            {/* Mini dashboard preview */}
            <div
              className="mb-3 flex h-24 overflow-hidden rounded-xl border border-black/5 shadow-inner"
              style={{ backgroundColor: item.preview.background }}
            >
              <div
                className="flex w-10 flex-col gap-1.5 p-2"
                style={{ backgroundColor: item.preview.sidebar }}
              >
                <div
                  className="h-2.5 w-full rounded"
                  style={{ backgroundColor: item.preview.accent }}
                />
                <div className="h-1.5 w-4/5 rounded bg-white/30" />
                <div className="h-1.5 w-3/4 rounded bg-white/25" />
                <div className="h-1.5 w-4/5 rounded bg-white/20" />
              </div>
              <div className="flex flex-1 flex-col gap-2 p-2.5">
                <div className="flex items-center justify-between">
                  <div
                    className="h-2 w-12 rounded-full opacity-75"
                    style={{ backgroundColor: item.preview.accent }}
                  />
                  <div
                    className="h-3 w-8 rounded-full"
                    style={{ backgroundColor: item.preview.cta }}
                  />
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {[0, 1, 2].map((idx) => (
                    <div
                      key={idx}
                      className="h-6 rounded-md shadow-xs"
                      style={{ backgroundColor: item.preview.card }}
                    />
                  ))}
                </div>
                <div className="flex items-end gap-1 mt-auto h-6">
                  {item.charts.series.slice(0, 5).map((col, i) => (
                    <div
                      key={col}
                      className="flex-1 rounded-t-sm"
                      style={{
                        backgroundColor: col,
                        height: `${45 + ((i * 23) % 55)}%`,
                      }}
                    />
                  ))}
                </div>
              </div>
            </div>

            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-foreground">{item.name}</h3>
                <p className="mt-0.5 text-xs text-muted leading-snug">
                  {item.description}
                </p>
              </div>
              {active && (
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-accent px-2.5 py-1 text-[11px] font-semibold text-white">
                  <Check className="h-3 w-3" /> Active
                </span>
              )}
            </div>

            <div className="mt-3 flex items-center gap-1.5">
              {item.charts.series.map((c) => (
                <span
                  key={c}
                  className="h-3 w-3 rounded-full border border-white/50 shadow-xs"
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
          </button>
        );
      })}
    </div>
  );
}
