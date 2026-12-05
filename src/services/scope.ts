/**
 * Organisation scoping. VERIDOCS keeps every organisation in ONE local
 * database in this browser: scoping is a view filter for convenience, NOT a
 * security boundary or multi-tenant isolation (docs/KNOWN_LIMITATIONS.md).
 *
 * Membership rules:
 *  - issuer key  → its organizationId (imported keys may have none → shown only in "All organisations")
 *  - credential  → the organisation of the issuer key that signed it
 *  - policy      → its organizationId; policies saved before v5 (none) are shared and appear everywhere
 *  - activity    → refs.organizationId, else derived from refs.issuerThumbprint / refs.credentialId
 */
import { type ActivityEvent, listCredentials, listIssuers, type StoredCredential, type StoredPolicy } from "@/repositories/db";

export type OrgFilter = string | null | undefined;

export interface OrgScope {
  orgId: string | null;
  issuer(thumbprint: string): boolean;
  credential(c: Pick<StoredCredential, "issuerThumbprint">): boolean;
  policy(p: Pick<StoredPolicy, "organizationId">): boolean;
  event(e: Pick<ActivityEvent, "refs">): boolean;
}

const ALL: OrgScope = { orgId: null, issuer: () => true, credential: () => true, policy: () => true, event: () => true };

export async function orgScope(orgId: OrgFilter): Promise<OrgScope> {
  if (!orgId) return ALL;
  const [iss, creds] = await Promise.all([listIssuers(), listCredentials()]);
  const thumbs = new Set(iss.items.filter((i) => i.organizationId === orgId).map((i) => i.thumbprint));
  const credIds = new Set(creds.items.filter((c) => thumbs.has(c.issuerThumbprint)).map((c) => c.id));
  return {
    orgId,
    issuer: (t) => thumbs.has(t),
    credential: (c) => thumbs.has(c.issuerThumbprint),
    policy: (p) => !p.organizationId || p.organizationId === orgId,
    event: (e) => {
      const r = e.refs;
      if (!r) return false;
      if (r.organizationId) return r.organizationId === orgId;
      return (!!r.issuerThumbprint && thumbs.has(r.issuerThumbprint)) || (!!r.credentialId && credIds.has(r.credentialId));
    },
  };
}
