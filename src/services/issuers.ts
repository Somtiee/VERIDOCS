/**
 * Synthetic organisations, issuer keys and the local trust registry.
 * Rule: NO key is trusted automatically — not even one generated here.
 * Trust is an explicit, separate decision recorded in the `trust` store.
 */
import { exportPublicJwk, generateIssuerKeyPair, importPublicJwk, type PublicJwk, randomUrnUuid } from "@/lib/crypto/keys";
import { recordEvent } from "./activity";
import {
  type IssuerRecord,
  type Organization,
  OrganizationSchema,
  getIssuer,
  getTrust,
  listIssuers,
  listOrganizations,
  listTrust,
  putIssuer,
  putOrganization,
  putTrust,
  type TrustEntry,
} from "@/repositories/db";

export async function createOrganization(input: { name: string; domain: string; kind: Organization["kind"] }, now = new Date()): Promise<Organization> {
  const name = /\(fictional\)$/.test(input.name.trim()) ? input.name.trim() : `${input.name.trim()} (fictional)`;
  const org = OrganizationSchema.parse({ id: randomUrnUuid(), name, domain: input.domain.trim().toLowerCase(), kind: input.kind, createdAt: now.toISOString(), synthetic: true });
  await putOrganization(org);
  await recordEvent({ kind: "organization-created", summary: `Created organisation ${org.name}`, refs: { organizationId: org.id }, at: now });
  return org;
}

/** Generates a non-extractable P-256 key for an organisation. Registered as UNTRUSTED. */
export async function createIssuer(org: Organization, now = new Date()): Promise<IssuerRecord> {
  const kp = await generateIssuerKeyPair();
  const rec: IssuerRecord = {
    thumbprint: kp.thumbprint,
    issuerId: `https://${org.domain}/issuers/${kp.thumbprint.slice(0, 10)}`,
    name: org.name,
    organizationId: org.id,
    publicJwk: kp.publicJwk,
    origin: "local",
    createdAt: now.toISOString(),
  };
  await putIssuer(rec, kp.privateKey);
  await putTrust({ thumbprint: rec.thumbprint, status: "untrusted", decidedAt: now.toISOString(), note: "Self-generated key: not trusted until you decide." });
  await recordEvent({ kind: "issuer-created", summary: `Generated signing key for ${org.name}`, refs: { issuerThumbprint: rec.thumbprint, organizationId: org.id }, at: now });
  return rec;
}

/** Imports someone else's PUBLIC key. Validated strictly; registered as UNTRUSTED. */
export async function importIssuerKey(input: { jwk: unknown; name: string; issuerId: string }, now = new Date()): Promise<IssuerRecord> {
  const { jwk, thumbprint } = await importPublicJwk(input.jwk);
  if (await getIssuer(thumbprint)) throw new Error("This key is already in the directory");
  const rec: IssuerRecord = { thumbprint, issuerId: input.issuerId, name: input.name, publicJwk: jwk, origin: "imported", createdAt: now.toISOString() };
  await putIssuer(rec);
  await putTrust({ thumbprint, status: "untrusted", decidedAt: now.toISOString(), note: "Imported key: not trusted until you decide." });
  await recordEvent({ kind: "issuer-imported", summary: `Imported public key for ${input.name}`, refs: { issuerThumbprint: thumbprint }, at: now });
  return rec;
}

export async function setTrust(thumbprint: string, status: TrustEntry["status"], note?: string, now = new Date()) {
  const issuer = await getIssuer(thumbprint);
  if (!issuer) throw new Error("Unknown issuer key");
  await putTrust({ thumbprint, status, decidedAt: now.toISOString(), ...(note ? { note } : {}) });
  await recordEvent({ kind: "trust-changed", summary: `Marked ${issuer.name} as ${status}`, refs: { issuerThumbprint: thumbprint }, at: now });
}

/** Public key export only. There is no code path that exports a private key. */
export async function exportIssuerPublicKey(thumbprint: string): Promise<{ jwk: PublicJwk; thumbprint: string; issuerId: string; name: string }> {
  const rec = await getIssuer(thumbprint);
  if (!rec) throw new Error("Unknown issuer key");
  return { jwk: rec.publicJwk, thumbprint: rec.thumbprint, issuerId: rec.issuerId, name: rec.name };
}

export interface DirectoryEntry extends IssuerRecord {
  trust: TrustEntry["status"];
  trustNote?: string;
  organization?: Organization;
}

export async function directory(): Promise<{ entries: DirectoryEntry[]; corrupted: number }> {
  const [iss, trust, orgs] = await Promise.all([listIssuers(), listTrust(), listOrganizations()]);
  const t = new Map(trust.items.map((x) => [x.thumbprint, x]));
  const o = new Map(orgs.items.map((x) => [x.id, x]));
  return {
    entries: iss.items.map((i) => ({ ...i, trust: t.get(i.thumbprint)?.status ?? "untrusted", trustNote: t.get(i.thumbprint)?.note, organization: i.organizationId ? o.get(i.organizationId) : undefined })),
    corrupted: iss.corrupted.length + trust.corrupted.length + orgs.corrupted.length,
  };
}

export { exportPublicJwk, getTrust };
