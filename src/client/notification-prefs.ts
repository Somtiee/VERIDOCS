import { DEFAULT_NOTIFICATION_PREFS, type NotificationPrefs, WINDOW_CHOICES } from "@/services/notifications";
import { z } from "zod";

const KEY = "veridocs-notification-prefs";
const Schema = z.strictObject({
  enabled: z.boolean(),
  windowDays: z.number().int().refine((n) => (WINDOW_CHOICES as readonly number[]).includes(n)),
  expiry: z.boolean(),
  statusLists: z.boolean(),
});

export function readNotificationPrefs(): NotificationPrefs {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return DEFAULT_NOTIFICATION_PREFS;
    const r = Schema.safeParse(JSON.parse(raw));
    return r.success ? r.data : DEFAULT_NOTIFICATION_PREFS;
  } catch {
    return DEFAULT_NOTIFICATION_PREFS;
  }
}

export function writeNotificationPrefs(p: NotificationPrefs) {
  try {
    localStorage.setItem(KEY, JSON.stringify(Schema.parse(p)));
    window.dispatchEvent(new Event("veridocs:notification-prefs"));
  } catch {
    /* storage unavailable: preferences stay at defaults for this session */
  }
}
