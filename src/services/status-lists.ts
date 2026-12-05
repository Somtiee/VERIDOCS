/**
 * Signed revocation status lists (veridocs-status-list/1, docs/LIFECYCLE.md).
 *
 * - publish: a LOCAL issuer signs the current set of revocations for its key
 *   (monotonic version, nextUpdate = freshness horizon).
 * - import: a list from another issuer is accepted only if it verifies against
 *   a key already in the directory, is not future-dated and is not a rollback.
 *   Importing a list never changes trust.
 * - verify (services/verify.ts) re-verifies the stored list on every use and
 *   distinguishes current, stale, invalid and unavailable evidence.
 */
import { DEFAULT_STATUS_LIST_TTL_MS, freshnessAt, InvalidStatusListError, parseStatusList, signStatusList, type StatusList, type StatusListFreshness, verifyStatusList } from "@/domain/lifecycle/status-list";
import { importPublicJwk, randomUrnUuid } from "@/lib/crypto/keys";
import { getIssuer, getPrivateKey, getStatusList, lifecycleFor, listCredentials, listStatusLists, putStatusList, type StoredStatusList } from "@/repositories/db";
import { recordEvent } from "./activity";

export { InvalidStatusListError };

export interface StatusListSummary {
  keyThumbprint: string;
  issuerName: string;
  version: number;
  issuedAt: string;
  nextUpdate: string;
  revokedCount: number;
  source: StoredStatusList["source"];
  freshness: StatusListFreshness;
  acceptedAt: string;
}

const summarize = (s: StoredStatusList, now: Date): StatusListSummary => ({
  keyThumbprint: s.keyThumbprint,
  issuerName: s.list.issuer.name,
  version: s.list.version,
  issuedAt: s.list.issuedAt,
  nextUpdate: s.list.nextUpdate,
  revokedCount: s.list.revoked.length,
  source: s.source,
  freshness: freshnessAt(s.list, now),
  acceptedAt: s.acceptedAt,
});

export async function statusListSummaries(now = new Date()): Promise<{ items: StatusListSummary[]; corrupted: number }> {
  const { items, corrupted } = await listStatusLists();
  return { items: items.map((s) => summarize(s, now)).sort((a, b) => a.issuerName.localeCompare(b.issuerName)), corrupted: corrupted.length };
}

export async function statusListFor(thumbprint: string, now = new Date()): Promise<StatusListSummary | null> {
  const s = await getStatusList(thumbprint);
  return s ? summarize(s, now) : null;
}

/** Signs and stores a new list for a local issuer key, containing every valid revocation recorded for it. */
export async function publishStatusList(thumbprint: string, opts: { now?: Date; ttlMs?: number } = {}): Promise<StatusList> {
  const now = opts.now ?? new Date();
  const issuer = await getIssuer(thumbprint);
  if (!issuer || issuer.origin !== "local") throw new Error("Only a local issuer can publish a status list for its own key.");
  const privateKey = await getPrivateKey(thumbprint);
  if (!privateKey) throw new Error("This issuer's private key has been deleted, so it can no longer sign a status list.");
  const prev = await getStatusList(thumbprint);
  const { items } = await listCredentials();
  const revoked: StatusList["revoked"] = [];
  for (const c of items.filter((x) => x.issuerThumbprint === thumbprint)) {
    const rev = (await lifecycleFor(c.id)).find((r) => r.recordType === "revocation");
    if (rev) revoked.push({ credentialId: c.id, revokedAt: rev.createdAt, reason: rev.reason.slice(0, 200) });
  }
  revoked.sort((a, b) => a.credentialId.localeCompare(b.credentialId));
  const list = await signStatusList({
    issuer: { id: issuer.issuerId, name: issuer.name },
    keyThumbprint: thumbprint,
    privateKey,
    version: (prev?.list.version ?? 0) + 1,
    id: randomUrnUuid(),
    revoked,
    now,
    ttlMs: opts.ttlMs ?? DEFAULT_STATUS_LIST_TTL_MS,
  });
  await putStatusList({ keyThumbprint: thumbprint, list, raw: list, source: "published", acceptedAt: now.toISOString() });
  await recordEvent({ kind: "status-list-published", summary: `Published status list v${list.version} for ${issuer.name} (${revoked.length} revoked)`, refs: { issuerThumbprint: thumbprint, ...(issuer.organizationId ? { organizationId: issuer.organizationId } : {}) }, at: now });
  return list;
}

/** Imports a list as received. Throws InvalidStatusListError (with a code) on any problem; nothing is stored then. */
export async function importStatusList(text: string, now = new Date()): Promise<{ summary: StatusListSummary; replacedVersion?: number }> {
  const { list, raw } = parseStatusList(text);
  const issuer = await getIssuer(list.keyThumbprint);
  if (!issuer) throw new InvalidStatusListError("The key that signed this list is not in your issuer directory. Import the issuer's public key first.", "UNKNOWN_ISSUER");
  const prev = await getStatusList(list.keyThumbprint);
  const { key } = await importPublicJwk(issuer.publicJwk);
  await verifyStatusList(raw, { publicKey: key, thumbprint: issuer.thumbprint, issuerId: issuer.issuerId }, { now, previous: prev ? { version: prev.list.version, id: prev.list.id } : undefined });
  const stored: StoredStatusList = { keyThumbprint: list.keyThumbprint, list, raw, source: prev?.source === "published" && issuer.origin === "local" ? "published" : "imported", acceptedAt: now.toISOString() };
  await putStatusList(stored);
  await recordEvent({ kind: "status-list-imported", summary: `Imported status list v${list.version} for ${issuer.name} (${list.revoked.length} revoked)`, refs: { issuerThumbprint: issuer.thumbprint, ...(issuer.organizationId ? { organizationId: issuer.organizationId } : {}) }, at: now });
  return { summary: summarize(stored, now), replacedVersion: prev?.list.version };
}

/** The stored list exactly as signed (for sharing with verifiers). Contains no private data beyond credential ids. */
export async function exportStatusList(thumbprint: string): Promise<{ filename: string; json: string }> {
  const s = await getStatusList(thumbprint);
  if (!s) throw new Error("No status list is held for this issuer.");
  return { filename: `status-list-v${s.list.version}-${thumbprint.slice(0, 8)}.json`, json: JSON.stringify(s.raw, null, 2) };
}
