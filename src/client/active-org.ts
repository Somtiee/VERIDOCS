"use client";
/** The organisation the app is currently scoped to (a view preference stored in this browser). */
import { useSyncExternalStore } from "react";

export const ACTIVE_ORG_KEY = "veridocs-active-org";
const listeners = new Set<() => void>();

export function readActiveOrg(): string | null {
  try {
    const v = localStorage.getItem(ACTIVE_ORG_KEY);
    return v && /^urn:uuid:[0-9a-f-]{36}$/.test(v) ? v : null;
  } catch {
    return null;
  }
}

export function setActiveOrg(id: string | null) {
  try {
    if (id) localStorage.setItem(ACTIVE_ORG_KEY, id);
    else localStorage.removeItem(ACTIVE_ORG_KEY);
  } catch {
    /* storage unavailable: stays for this page only */
  }
  listeners.forEach((l) => l());
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  const onStorage = (e: StorageEvent) => {
    if (e.key === ACTIVE_ORG_KEY) cb();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", onStorage);
  };
}

/** null = "All organisations". */
export function useActiveOrg(): string | null {
  return useSyncExternalStore(subscribe, readActiveOrg, () => null);
}
