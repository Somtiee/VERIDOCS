"use client";

import { useSyncExternalStore } from "react";
import { type ThemePreference, readThemePreference, setThemePreference, subscribeTheme } from "@/client/theme";
import { Menu } from "@/components/ui/menu";

const isDarkNow = () => document.documentElement.classList.contains("dark");

const Sun = () => (
  <svg viewBox="0 0 24 24" className="size-[18px]" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" strokeLinecap="round" />
  </svg>
);
const Moon = () => (
  <svg viewBox="0 0 24 24" className="size-[18px]" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
    <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" strokeLinejoin="round" />
  </svg>
);
const Monitor = () => (
  <svg viewBox="0 0 24 24" className="size-[18px]" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
    <rect x="3" y="4" width="18" height="12" rx="1.5" />
    <path d="M8 20h8M12 16v4" strokeLinecap="round" />
  </svg>
);

/** Icon button that flips between light and dark (explicit preference). */
export function ThemeToggle({ className = "" }: { className?: string }) {
  const isDark = useSyncExternalStore(subscribeTheme, isDarkNow, () => false);
  return (
    <button
      type="button"
      onClick={() => setThemePreference(isDark ? "light" : "dark")}
      aria-pressed={isDark}
      aria-label="Dark mode"
      title={isDark ? "Switch to light mode" : "Switch to dark mode"}
      className={`inline-flex size-11 items-center justify-center rounded-md border border-border bg-surface text-fg transition-colors hover:bg-surface-muted ${className}`}
    >
      {isDark ? <Moon /> : <Sun />}
    </button>
  );
}

/** Light / Dark / System selector (menu). */
export function ThemeSelect({ className = "" }: { className?: string }) {
  const pref = useSyncExternalStore(subscribeTheme, readThemePreference, () => "system" as ThemePreference);
  const isDark = useSyncExternalStore(subscribeTheme, isDarkNow, () => false);
  const opts: { v: ThemePreference; label: string; icon: React.ReactNode }[] = [
    { v: "light", label: "Light", icon: <Sun /> },
    { v: "dark", label: "Dark", icon: <Moon /> },
    { v: "system", label: "System", icon: <Monitor /> },
  ];
  return (
    <Menu
      label={`Theme: ${pref}`}
      align="end"
      selectable
      triggerClassName={`inline-flex size-11 items-center justify-center rounded-md border border-border bg-surface text-fg transition-colors hover:bg-surface-muted ${className}`}
      trigger={pref === "system" ? <Monitor /> : isDark ? <Moon /> : <Sun />}
      menuClassName="min-w-40"
      items={opts.map((o) => ({ label: o.label, icon: o.icon, checked: pref === o.v, onSelect: () => setThemePreference(o.v) }))}
    />
  );
}
