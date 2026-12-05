"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { readNotificationPrefs } from "@/client/notification-prefs";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Icon } from "@/components/ui/icons";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/states";
import type { AppNotification } from "@/repositories/db";
import { clearNotificationHistory, markRead, notificationHistory, runNotificationCheck } from "@/services/notifications";

const KIND_LABEL: Record<AppNotification["kind"], string> = { "expiry-upcoming": "Expires soon", expired: "Expired", "status-list-stale": "Status list stale" };

export const DATA_CHANGED = "veridocs:data-changed";
export const notifyDataChanged = () => window.dispatchEvent(new Event(DATA_CHANGED));

/**
 * In-app notifications. Checks run when the app opens and when this panel is
 * opened — there is no background or push delivery.
 */
export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<AppNotification[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        await runNotificationCheck(readNotificationPrefs());
        const r = await notificationHistory();
        if (live) {
          setItems(r.items);
          setError(null);
        }
      } catch (e) {
        if (live) setError(e instanceof Error ? e.message : "Could not read notifications");
      }
    })();
    const again = () => setTick((t) => t + 1);
    window.addEventListener("veridocs:notification-prefs", again);
    window.addEventListener(DATA_CHANGED, again);
    return () => {
      live = false;
      window.removeEventListener("veridocs:notification-prefs", again);
      window.removeEventListener(DATA_CHANGED, again);
    };
  }, [tick]);

  const unread = items?.filter((n) => !n.readAt).length ?? 0;

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setOpen(true);
          setTick((t) => t + 1);
        }}
        aria-haspopup="dialog"
        aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
        className="relative inline-flex size-11 shrink-0 items-center justify-center rounded-md border border-border bg-surface hover:bg-surface-muted"
      >
        <Icon.Bell className="size-[18px]" />
        {unread ? <span aria-hidden="true" className="absolute right-2 top-2 size-2 rounded-full bg-state-expired ring-2 ring-surface" /> : null}
      </button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Notifications"
        description="In-app only: checked when VERIDOCS is open in this browser. Nothing is delivered while it is closed."
        variant="sheet"
        footer={
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Link href="/app/settings#notifications" onClick={() => setOpen(false)} className="inline-flex min-h-11 items-center rounded-md px-3 text-sm text-brand-text hover:bg-surface-muted">
              Notification settings
            </Link>
            <div className="flex gap-2">
              <Button
                variant="ghost"
                disabled={!items?.length}
                onClick={async () => {
                  await clearNotificationHistory();
                  setTick((t) => t + 1);
                }}
              >
                Clear
              </Button>
              <Button
                variant="secondary"
                disabled={!unread}
                onClick={async () => {
                  await markRead((items ?? []).filter((n) => !n.readAt).map((n) => n.id));
                  setTick((t) => t + 1);
                }}
              >
                Mark all read
              </Button>
            </div>
          </div>
        }
      >
        {error ? (
          <ErrorState title="Notifications unavailable">{error}</ErrorState>
        ) : !items ? (
          <LoadingState label="Checking notifications" />
        ) : items.length === 0 ? (
          <EmptyState title="No notifications">Expiring credentials and out-of-date status lists appear here.</EmptyState>
        ) : (
          <ul className="space-y-2">
            {items.map((n) => (
              <li key={n.id} className={`rounded-lg border p-3 ${n.readAt ? "border-border" : "border-border-strong bg-surface-raised"}`}>
                <p className="flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-fg-muted">
                  <Icon.Clock className={`size-4 ${n.kind === "status-list-stale" ? "text-state-indeterminate" : "text-state-expired"}`} />
                  {KIND_LABEL[n.kind]}
                  {!n.readAt ? <span className="ml-auto rounded-full bg-brand-soft px-2 py-0.5 normal-case text-brand-text">New</span> : null}
                </p>
                <p className="mt-1 font-medium">{n.title}</p>
                <p className="mt-0.5 text-sm text-fg-muted">{n.body}</p>
                <p className="mt-1 text-xs text-fg-subtle">Noted {new Date(n.createdAt).toLocaleString()}</p>
              </li>
            ))}
          </ul>
        )}
      </Dialog>
    </>
  );
}
