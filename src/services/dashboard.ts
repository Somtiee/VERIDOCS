/**
 * Dashboard aggregates computed from real local records (never hard-coded).
 * Each verification outcome re-runs the real engine so the dashboard reflects
 * what verifiers would see right now.
 */
import type { VerificationState } from "@/domain/verification/status";
import { lifecycleFor, listCredentials, type StoredCredential } from "@/repositories/db";
import type { ActivityEvent } from "@/repositories/db";
import { listActivity } from "./activity";
import { buildPackage } from "./issuance";
import { directory, type DirectoryEntry } from "./issuers";
import { verifyPackage } from "./verify";
import { type OrgFilter, orgScope } from "./scope";

export interface DashboardSnapshot {
  issuers: DirectoryEntry[];
  credentialsByState: Record<VerificationState, StoredCredential[]>;
  totals: {
    issued: number;
    active: number;
    expired: number;
    revoked: number;
    unknown: number;
    untrustedIssuer: number;
    indeterminate: number;
    superseded: number;
  };
  recent: { stored: StoredCredential; state: VerificationState }[];
  verificationCounts: Record<VerificationState | "ERROR", number>;
  verificationByDay: { day: string; counts: Record<VerificationState | "ERROR", number> }[];
  activity: ActivityEvent[];
  corrupted: number;
}

const BLANK: Record<VerificationState, StoredCredential[]> = {
  VERIFIED: [], INVALID: [], UNKNOWN: [], EXPIRED: [], REVOKED: [], UNTRUSTED_ISSUER: [], INDETERMINATE: [],
};

const BLANK_COUNTS: Record<VerificationState | "ERROR", number> = {
  VERIFIED: 0, INVALID: 0, UNKNOWN: 0, EXPIRED: 0, REVOKED: 0, UNTRUSTED_ISSUER: 0, INDETERMINATE: 0, ERROR: 0,
};

export async function snapshot(opts: { days?: number; now?: Date; orgId?: OrgFilter } = {}): Promise<DashboardSnapshot> {
  const now = opts.now ?? new Date();
  const days = opts.days ?? 14;
  const scope = await orgScope(opts.orgId);
  const [dir0, creds0, activityLog0] = await Promise.all([directory(), listCredentials(), listActivity(1000)]);
  const dir = { ...dir0, entries: dir0.entries.filter((e) => scope.issuer(e.thumbprint)) };
  const creds = { ...creds0, items: creds0.items.filter((c) => scope.credential(c)) };
  const activityLog = { ...activityLog0, items: activityLog0.items.filter((e) => scope.event(e)) };

  const byState: Record<VerificationState, StoredCredential[]> = { ...BLANK, VERIFIED: [], INVALID: [], UNKNOWN: [], EXPIRED: [], REVOKED: [], UNTRUSTED_ISSUER: [], INDETERMINATE: [] };
  let superseded = 0;

  for (const stored of creds.items) {
    const pkg = await buildPackage(stored, false, now);
    const report = await verifyPackage(pkg, stored.credential, { now });
    byState[report.state].push(stored);
    if (report.lifecycle.renewal) superseded++;
  }
  // Fresh arrays (avoid aliasing the blank).
  for (const s of Object.keys(byState) as VerificationState[]) byState[s] = [...byState[s]];

  const sorted = [...creds.items].sort((a, b) => b.storedAt.localeCompare(a.storedAt));
  const recent = await Promise.all(
    sorted.slice(0, 6).map(async (stored) => {
      const pkg = await buildPackage(stored, false, now);
      const report = await verifyPackage(pkg, stored.credential, { now });
      return { stored, state: report.state };
    }),
  );

  // Verification events in the window.
  const windowMs = days * 86_400_000;
  const since = now.getTime() - windowMs;
  const verifications = activityLog.items.filter((e) => e.kind === "credential-verified" && Date.parse(e.at) >= since);

  const counts: Record<VerificationState | "ERROR", number> = { ...BLANK_COUNTS };
  for (const v of verifications) if (v.outcome) counts[v.outcome]++;

  const byDay = new Map<string, Record<VerificationState | "ERROR", number>>();
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now.getTime() - i * 86_400_000).toISOString().slice(0, 10);
    byDay.set(d, { ...BLANK_COUNTS });
  }
  for (const v of verifications) {
    const key = v.at.slice(0, 10);
    const row = byDay.get(key);
    if (row && v.outcome) row[v.outcome]++;
  }
  const verificationByDay = Array.from(byDay, ([day, counts]) => ({ day, counts }));

  return {
    issuers: dir.entries,
    credentialsByState: byState,
    totals: {
      issued: creds.items.length,
      active: byState.VERIFIED.length,
      expired: byState.EXPIRED.length,
      revoked: byState.REVOKED.length,
      unknown: byState.UNKNOWN.length,
      untrustedIssuer: byState.UNTRUSTED_ISSUER.length,
      indeterminate: byState.INDETERMINATE.length,
      superseded,
    },
    recent,
    verificationCounts: counts,
    verificationByDay,
    activity: activityLog.items.slice(0, 10),
    corrupted: creds.corrupted.length + dir.corrupted + activityLog.corrupted.length,
  };
}

/** Filtered credential list for the dashboard's search/filter UI. */
export interface CredentialRow {
  stored: StoredCredential;
  state: VerificationState;
  isSuperseded: boolean;
}

export async function fetchCredentials(opts: { search?: string; state?: VerificationState | "all"; from?: string; to?: string; issuerThumbprint?: string; now?: Date; orgId?: OrgFilter } = {}): Promise<CredentialRow[]> {
  const now = opts.now ?? new Date();
  const scope = await orgScope(opts.orgId);
  const all0 = await listCredentials();
  const all = { ...all0, items: all0.items.filter((c) => scope.credential(c)) };
  const q = (opts.search ?? "").trim().toLowerCase();
  const results: CredentialRow[] = [];
  for (const stored of all.items) {
    const a = stored.credential.credentialSubject.achievement;
    const subject = stored.credential.credentialSubject.name;
    const matchesQuery = !q || `${a.title} ${subject} ${stored.credential.issuer.name} ${a.fieldOfStudy ?? ""}`.toLowerCase().includes(q);
    if (!matchesQuery) continue;
    if (opts.issuerThumbprint && stored.issuerThumbprint !== opts.issuerThumbprint) continue;
    if (opts.from && stored.storedAt.slice(0, 10) < opts.from) continue;
    if (opts.to && stored.storedAt.slice(0, 10) > opts.to) continue;
    const pkg = await buildPackage(stored, false, now);
    const report = await verifyPackage(pkg, stored.credential, { now });
    if (opts.state && opts.state !== "all" && report.state !== opts.state) continue;
    const life = await lifecycleFor(stored.id);
    results.push({ stored, state: report.state, isSuperseded: life.some((r) => r.recordType === "renewal") });
  }
  results.sort((a, b) => b.stored.storedAt.localeCompare(a.stored.storedAt));
  return results;
}
