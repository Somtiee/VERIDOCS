/**
 * Key inventory and key retirement (Security & Data Center).
 * Exposes PUBLIC metadata only: thumbprints, purpose, dates and status.
 * There is no code path that reads, exports or displays private key material.
 */
import { getIssuer, hasPrivateKey, listHolderKeys, listIssuers, listOrganizations, listTrust, retirePrivateKey, deleteHolderKey, listHolderBindings } from "@/repositories/db";
import { recordEvent } from "./activity";

export interface KeyInventoryRow {
  thumbprint: string;
  purpose: "issuer-signing" | "issuer-public" | "holder";
  label: string;
  organization?: string;
  organizationId?: string;
  createdAt: string;
  /** "active" = private key held here; "retired" = private key deleted; "public-only" = imported public key. */
  status: "active" | "retired" | "public-only";
  trust?: "trusted" | "untrusted" | "suspended";
  bindings?: number;
}

export async function keyInventory(): Promise<{ rows: KeyInventoryRow[]; corrupted: number }> {
  const [iss, trust, orgs, holders, bindings] = await Promise.all([listIssuers(), listTrust(), listOrganizations(), listHolderKeys(), listHolderBindings()]);
  const t = new Map(trust.items.map((x) => [x.thumbprint, x.status]));
  const o = new Map(orgs.items.map((x) => [x.id, x.name]));
  const rows: KeyInventoryRow[] = [];
  for (const i of iss.items) {
    const held = i.origin === "local" && (await hasPrivateKey(i.thumbprint));
    rows.push({
      thumbprint: i.thumbprint,
      purpose: i.origin === "local" ? "issuer-signing" : "issuer-public",
      label: i.name,
      organization: i.organizationId ? o.get(i.organizationId) : undefined,
      organizationId: i.organizationId,
      createdAt: i.createdAt,
      status: i.origin === "imported" ? "public-only" : held ? "active" : "retired",
      trust: t.get(i.thumbprint) ?? "untrusted",
    });
  }
  for (const h of holders.items) {
    rows.push({ thumbprint: h.thumbprint, purpose: "holder", label: h.label, organization: h.organizationId ? o.get(h.organizationId) : undefined, organizationId: h.organizationId, createdAt: h.createdAt, status: "active", bindings: bindings.items.filter((b) => b.holderThumbprint === h.thumbprint).length });
  }
  rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return { rows, corrupted: iss.corrupted.length + trust.corrupted.length + holders.corrupted.length };
}

/** Deletes an issuer's PRIVATE key only; the public key stays so issued credentials still verify. */
export async function retireIssuerKey(thumbprint: string, now = new Date()) {
  const rec = await getIssuer(thumbprint);
  if (!rec || rec.origin !== "local") throw new Error("Only a key generated in this browser has a private key to delete.");
  await retirePrivateKey(thumbprint, now);
  await recordEvent({ kind: "key-retired", summary: `Deleted the private signing key for ${rec.name} (public key kept for verification)`, refs: { issuerThumbprint: thumbprint }, at: now });
}

/** Deletes a holder key. Holder-bound presentations can no longer be created with it. */
export async function removeHolderKey(thumbprint: string, now = new Date()) {
  await deleteHolderKey(thumbprint);
  await recordEvent({ kind: "key-retired", summary: `Deleted holder key ${thumbprint.slice(0, 10)}…`, at: now });
}
