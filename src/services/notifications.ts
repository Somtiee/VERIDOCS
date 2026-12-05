/**
 * In-app notifications (no background or push delivery: checks run only while
 * VERIDOCS is open in this browser). Each event has a deterministic id, so a
 * check can run on every app open without creating duplicates.
 */
import { freshnessAt } from "@/domain/lifecycle/status-list";
import { addNotificationOnce, type AppNotification, clearNotifications, getIssuer, lifecycleFor, listCredentials, listIssuers, listNotifications, listStatusLists, markNotificationsRead } from "@/repositories/db";

export interface NotificationPrefs {
  enabled: boolean;
  /** Days before validUntil to raise an "expires soon" notice. */
  windowDays: number;
  expiry: boolean;
  statusLists: boolean;
}

export const DEFAULT_NOTIFICATION_PREFS: NotificationPrefs = { enabled: true, windowDays: 30, expiry: true, statusLists: true };
export const WINDOW_CHOICES = [7, 14, 30, 60, 90] as const;

const DAY = 24 * 60 * 60 * 1000;

export async function runNotificationCheck(prefs: NotificationPrefs, now = new Date()): Promise<{ created: number; checked: number }> {
  if (!prefs.enabled) return { created: 0, checked: 0 };
  let created = 0;
  let checked = 0;
  const t = now.getTime();
  if (prefs.expiry) {
    const { items } = await listCredentials();
    const orgOf = new Map<string, string | undefined>();
    for (const c of items) {
      const until = c.credential.validUntil;
      if (!until) continue;
      checked++;
      const due = Date.parse(until);
      if (due - t > prefs.windowDays * DAY) continue;
      // Superseded or revoked versions don't need an expiry reminder.
      const records = await lifecycleFor(c.id);
      if (records.some((r) => r.recordType === "revocation" || r.recordType === "renewal")) continue;
      if (!orgOf.has(c.issuerThumbprint)) orgOf.set(c.issuerThumbprint, (await getIssuer(c.issuerThumbprint).catch(() => null))?.organizationId);
      const organizationId = orgOf.get(c.issuerThumbprint);
      const title = c.credential.credentialSubject.achievement.title;
      const expired = due <= t;
      const n: AppNotification = {
        id: `${expired ? "expired" : "expiry-upcoming"}:${c.id}:${until}`,
        kind: expired ? "expired" : "expiry-upcoming",
        title: expired ? `Expired: ${title}` : `Expires soon: ${title}`,
        body: expired ? `This credential's validity ended on ${until.slice(0, 10)}. Verification now reports EXPIRED.` : `Valid until ${until.slice(0, 10)} (${Math.max(0, Math.ceil((due - t) / DAY))} days). Consider renewing it.`,
        credentialId: c.id,
        ...(organizationId ? { organizationId } : {}),
        dueAt: until,
        createdAt: now.toISOString(),
      };
      if (await addNotificationOnce(n)) created++;
    }
  }
  if (prefs.statusLists) {
    const { items } = await listStatusLists();
    const issuers = new Map((await listIssuers()).items.map((i) => [i.thumbprint, i]));
    for (const s of items) {
      checked++;
      if (freshnessAt(s.list, now) !== "stale") continue;
      const iss = issuers.get(s.keyThumbprint);
      const n: AppNotification = {
        id: `status-list-stale:${s.keyThumbprint}:${s.list.version}`,
        kind: "status-list-stale",
        title: `Status list out of date: ${s.list.issuer.name}`,
        body: `Version ${s.list.version} passed its next-update time (${s.list.nextUpdate.slice(0, 10)}). Revocation checks for this issuer report INDETERMINATE until a newer list is ${iss?.origin === "local" ? "published" : "imported"}.`,
        ...(iss?.organizationId ? { organizationId: iss.organizationId } : {}),
        dueAt: s.list.nextUpdate,
        createdAt: now.toISOString(),
      };
      if (await addNotificationOnce(n)) created++;
    }
  }
  return { created, checked };
}

export async function notificationHistory(limit = 200) {
  return listNotifications(limit);
}

export const markRead = (ids: string[], now = new Date()) => markNotificationsRead(ids, now);
export const clearNotificationHistory = () => clearNotifications();
