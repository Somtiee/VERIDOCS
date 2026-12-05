"use client";

import { useEffect, useState } from "react";
import { readNotificationPrefs, writeNotificationPrefs } from "@/client/notification-prefs";
import { type NotificationPrefs, WINDOW_CHOICES } from "@/services/notifications";

/** In-app notification preferences (stored in this browser only). */
export function NotificationSettings() {
  const [prefs, setPrefs] = useState<NotificationPrefs | null>(null);
  useEffect(() => {
    queueMicrotask(() => setPrefs(readNotificationPrefs()));
  }, []);
  const update = (p: Partial<NotificationPrefs>) => {
    if (!prefs) return;
    const next = { ...prefs, ...p };
    setPrefs(next);
    writeNotificationPrefs(next);
  };
  return (
    <section id="notifications" aria-labelledby="notif-title" className="scroll-mt-24 rounded-lg border border-border bg-surface p-5 sm:p-6">
      <h2 id="notif-title" className="font-display text-lg font-semibold">
        Notifications
      </h2>
      <p className="mt-2 max-w-2xl text-sm text-fg-muted">
        VERIDOCS checks for expiring credentials and out-of-date status lists each time the app opens. Notices appear under the bell icon. There are <strong className="text-fg">no background, email or push notifications</strong>: nothing happens while VERIDOCS is closed.
      </p>
      {prefs ? (
        <fieldset className="mt-4 min-w-0 space-y-3">
          <legend className="sr-only">Notification preferences</legend>
          <label className="flex min-h-11 items-center gap-3 text-sm">
            <input type="checkbox" className="size-5 accent-[var(--brand)]" checked={prefs.enabled} onChange={(e) => update({ enabled: e.target.checked })} />
            Check for notices when the app opens
          </label>
          <label className="flex min-h-11 items-center gap-3 text-sm">
            <input type="checkbox" className="size-5 accent-[var(--brand)]" disabled={!prefs.enabled} checked={prefs.expiry} onChange={(e) => update({ expiry: e.target.checked })} />
            Credentials that expire soon or have expired
          </label>
          <label className="flex min-h-11 items-center gap-3 text-sm">
            <input type="checkbox" className="size-5 accent-[var(--brand)]" disabled={!prefs.enabled} checked={prefs.statusLists} onChange={(e) => update({ statusLists: e.target.checked })} />
            Signed status lists past their next-update time
          </label>
          <label className="block max-w-xs text-sm font-medium">
            Warn this many days before expiry
            <select
              value={prefs.windowDays}
              disabled={!prefs.enabled || !prefs.expiry}
              onChange={(e) => update({ windowDays: Number(e.target.value) })}
              className="mt-1 h-11 w-full rounded-md border border-border-strong bg-surface-raised px-3 text-base sm:text-sm"
            >
              {WINDOW_CHOICES.map((d) => (
                <option key={d} value={d}>
                  {d} days
                </option>
              ))}
            </select>
          </label>
        </fieldset>
      ) : null}
    </section>
  );
}
