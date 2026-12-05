/**
 * Activity events: a thin wrapper around issuance/issuers/wallet services that
 * records every real action to the local `activity` store. The services are
 * single-call to keep the atomicity trade-off explicit: a failed write is
 * logged but never blocks the primary action from succeeding.
 */
import { randomUrnUuid } from "@/lib/crypto/keys";
import type { ActivityEvent } from "@/repositories/db";
import { appendActivity, getCredential, getIssuer, listActivity as listActivityRaw } from "@/repositories/db";
import { type OrgFilter, orgScope } from "./scope";

export type ActivityKind = ActivityEvent["kind"];

/** Fills refs.organizationId from the issuer key (or the credential's issuer) when the caller did not. */
async function withOrganization(refs: ActivityEvent["refs"]): Promise<ActivityEvent["refs"]> {
  if (!refs || refs.organizationId) return refs;
  try {
    let thumb = refs.issuerThumbprint;
    if (!thumb && refs.credentialId) thumb = (await getCredential(refs.credentialId))?.issuerThumbprint;
    const org = thumb ? (await getIssuer(thumb))?.organizationId : undefined;
    return org ? { ...refs, organizationId: org } : refs;
  } catch {
    return refs;
  }
}

export async function recordEvent(partial: Omit<ActivityEvent, "id" | "at" | "actor"> & { at?: Date; actor?: string }): Promise<ActivityEvent> {
  const refs = await withOrganization(partial.refs);
  const ev: ActivityEvent = {
    id: randomUrnUuid(),
    at: (partial.at ?? new Date()).toISOString(),
    actor: partial.actor ?? "You",
    kind: partial.kind,
    summary: partial.summary,
    ...(refs ? { refs } : {}),
    ...(partial.outcome ? { outcome: partial.outcome } : {}),
  };
  try {
    await appendActivity(ev);
  } catch (e) {
    // Log, but don't throw: the primary action (issuance, verification…) has already succeeded.
    console.warn("activity log write failed:", (e as Error).message);
  }
  return ev;
}

/** Activity, newest first, optionally limited to one organisation's events. */
export async function listActivity(limit = 500, orgId?: OrgFilter) {
  const r = await listActivityRaw(orgId ? Math.max(limit, 5000) : limit);
  if (!orgId) return r;
  const scope = await orgScope(orgId);
  return { ...r, items: r.items.filter((e) => scope.event(e)).slice(0, limit) };
}
