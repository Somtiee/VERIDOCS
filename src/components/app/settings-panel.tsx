"use client";

import { useState, useSyncExternalStore } from "react";
import { type ThemePreference, readThemePreference, setThemePreference, subscribeTheme } from "@/client/theme";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";

const OPTIONS: { value: ThemePreference; label: string; hint: string }[] = [
  { value: "light", label: "Light", hint: "Ivory and midnight navy" },
  { value: "dark", label: "Dark", hint: "Deep slate with teal accents" },
  { value: "system", label: "System", hint: "Follow your device setting" },
];

/** Keys under the veridocs- prefix in localStorage. */
function localKeys(): string[] {
  try {
    return Object.keys(localStorage).filter((k) => k.startsWith("veridocs-"));
  } catch {
    return [];
  }
}

export function SettingsPanel() {
  const pref = useSyncExternalStore(subscribeTheme, readThemePreference, () => "system" as ThemePreference);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const toast = useToast();

  function erase() {
    const keys = localKeys();
    keys.forEach((k) => localStorage.removeItem(k));
    setThemePreference("system");
    setConfirmOpen(false);
    toast(`Erased ${keys.length} local preference${keys.length === 1 ? "" : "s"}.`);
  }

  return (
    <div className="space-y-6">
      <section aria-labelledby="appearance-title" className="rounded-lg border border-border bg-surface p-5 sm:p-6">
        <h2 id="appearance-title" className="font-display text-lg font-semibold">Appearance</h2>
        <fieldset className="mt-4">
          <legend className="text-sm text-fg-muted">Theme</legend>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            {OPTIONS.map((o) => (
              <label
                key={o.value}
                className={`flex min-h-16 cursor-pointer items-start gap-3 rounded-xl border p-4 transition-colors ${
                  pref === o.value ? "border-brand bg-brand-soft" : "border-border hover:bg-surface-muted"
                }`}
              >
                <input
                  type="radio"
                  name="theme"
                  value={o.value}
                  checked={pref === o.value}
                  onChange={() => setThemePreference(o.value)}
                  className="mt-1 size-4 accent-[var(--brand)]"
                />
                <span>
                  <span className="block font-medium">{o.label}</span>
                  <span className="block text-sm text-fg-muted">{o.hint}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      </section>

      <section aria-labelledby="data-title" className="rounded-lg border border-border bg-surface p-5 sm:p-6">
        <div className="flex flex-wrap items-center gap-3">
          <h2 id="data-title" className="font-display text-lg font-semibold">Preferences</h2>
        </div>
        <p className="mt-2 max-w-2xl text-sm text-fg-muted">
          Theme and sidebar preferences are stored in localStorage. Credentials, keys, backups and the wallet are managed in the Security &amp; Data Center below.
        </p>
        <div className="mt-5 flex flex-wrap gap-3">
          <Button variant="danger" onClick={() => setConfirmOpen(true)} aria-haspopup="dialog">
            Erase local preferences
          </Button>
        </div>
      </section>

      <Dialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title="Erase local preferences?"
        description="This removes every VERIDOCS preference stored in this browser. It cannot be undone."
      >
        <p className="text-sm text-fg-muted">Your theme will return to the system setting and the sidebar will expand.</p>
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setConfirmOpen(false)} autoFocus>
            Cancel
          </Button>
          <Button variant="danger" onClick={erase}>
            Erase
          </Button>
        </div>
      </Dialog>
    </div>
  );
}
