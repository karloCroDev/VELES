"use client";

import * as React from "react";
import { MaterialIcon } from "@/components/ui";
import { cn } from "@/lib/utils";
import { THEME_STORAGE_KEY, type ThemeMode } from "./theme-script";

function readTheme(): ThemeMode {
  if (typeof document === "undefined") return "light";
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

export function useTheme() {
  const [theme, setThemeState] = React.useState<ThemeMode>("light");

  React.useEffect(() => {
    setThemeState(readTheme());
  }, []);

  const setTheme = React.useCallback((next: ThemeMode) => {
    if (next === "dark") document.documentElement.dataset.theme = "dark";
    else delete document.documentElement.dataset.theme;
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      /* storage may be unavailable (private mode) */
    }
    setThemeState(next);
  }, []);

  return { theme, setTheme };
}

const SEGMENTS: { value: ThemeMode; label: string; icon: string }[] = [
  { value: "light", label: "Svijetlo", icon: "light_mode" },
  { value: "dark", label: "Tamno", icon: "dark_mode" },
];

/** Figma "Theme Switch" (75:396): segmented Svijetlo / Tamno control at the bottom of the Sidebar. */
export function ThemeSwitch({ className }: { className?: string }) {
  const { theme, setTheme } = useTheme();

  return (
    <div
      role="radiogroup"
      aria-label="Tema"
      className={cn(
        "flex h-10 w-full gap-0.5 rounded-md border border-hairline bg-surface-soft p-0.5",
        className
      )}
    >
      {SEGMENTS.map((segment) => {
        const active = theme === segment.value;
        return (
          <button
            key={segment.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => setTheme(segment.value)}
            className={cn(
              "flex flex-1 cursor-pointer items-center justify-center gap-1 rounded-sm border px-3 py-1 type-button-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[rgba(59,130,246,0.5)]",
              active
                ? "border-hairline bg-surface-card text-ink"
                : "border-transparent text-body"
            )}
          >
            <MaterialIcon name={segment.icon} size="sm" />
            {segment.label}
          </button>
        );
      })}
    </div>
  );
}
