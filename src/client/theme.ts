/** Client-side theme preference store. Storage key is shared with the bootstrap script in app/layout.tsx. */
export type ThemePreference = "light" | "dark" | "system";

export const THEME_STORAGE_KEY = "veridocs-theme";
const listeners = new Set<() => void>();

export function readThemePreference(): ThemePreference {
  try {
    const v = localStorage.getItem(THEME_STORAGE_KEY);
    return v === "light" || v === "dark" ? v : "system";
  } catch {
    return "system";
  }
}

export function systemPrefersDark(): boolean {
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

export function applyTheme(pref: ThemePreference): void {
  const dark = pref === "dark" || (pref === "system" && systemPrefersDark());
  document.documentElement.classList.toggle("dark", dark);
}

export function setThemePreference(pref: ThemePreference): void {
  try {
    if (pref === "system") localStorage.removeItem(THEME_STORAGE_KEY);
    else localStorage.setItem(THEME_STORAGE_KEY, pref);
  } catch {
    /* storage unavailable: theme still applies for this page */
  }
  applyTheme(pref);
  listeners.forEach((l) => l());
}

/** Subscribe to preference changes and system scheme changes (for useSyncExternalStore). */
export function subscribeTheme(onChange: () => void): () => void {
  listeners.add(onChange);
  const mq = window.matchMedia("(prefers-color-scheme: dark)");
  const onSystem = () => {
    if (readThemePreference() === "system") applyTheme("system");
    onChange();
  };
  mq.addEventListener("change", onSystem);
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  return () => {
    listeners.delete(onChange);
    mq.removeEventListener("change", onSystem);
    observer.disconnect();
  };
}
