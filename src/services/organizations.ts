/**
 * Organisation management: create (services/issuers), edit, safe cascade
 * delete and per-organisation export. All organisations share this browser's
 * local database; this is NOT secure multi-tenancy.
 */
import { bytesToBase64Url } from "@/lib/crypto/encoding";
import { deleteOrganizationCascade, getOrganization, lifecycleFor, listActivity, listCredentials, listIssuers, listOrganizations, listPolicies, listStatusLists, listTrust, type Organization, OrganizationSchema, putOrganization } from "@/repositories/db";
import { recordEvent } from "./activity";
import { orgScope } from "./scope";

export const ORG_EXPORT_FORMAT = "veridocs-org-export/1" as const;

export interface OrgSummary extends Organization {
  issuers: number;
  credentials: number;
  policies: number;
}

export async function organizationSummaries(): Promise<{ items: OrgSummary[]; corrupted: number }> {
  const [orgs, iss, creds, pols] = await Promise.all([listOrganizations(), listIssuers(), listCredentials(), listPolicies()]);
  const items = orgs.items.map((o) => {
    const thumbs = new Set(iss.items.filter((i) => i.organizationId === o.id).map((i) => i.thumbprint));
    return { ...o, issuers: thumbs.size, credentials: creds.items.filter((c) => thumbs.has(c.issuerThumbprint)).length, policies: pols.items.filter((p) => p.organizationId === o.id).length };
  });
  items.sort((a, b) => Number(!!a.workspace) - Number(!!b.workspace) || a.name.localeCompare(b.name));
  return { items, corrupted: orgs.corrupted.length };
}

export async function updateOrganization(id: string, patch: { name: string; domain: string; kind: Organization["kind"] }, now = new Date()): Promise<Organization> {
  const cur = await getOrganization(id);
  if (!cur) throw new Error("Organisation not found");
  const name = /\(fictional\)$/.test(patch.name.trim()) ? patch.name.trim() : `${patch.name.trim()} (fictional)`;
  const next = OrganizationSchema.parse({ ...cur, name, domain: patch.domain.trim().toLowerCase(), kind: patch.kind, updatedAt: now.toISOString() });
  const { items } = await listOrganizations();
  if (items.some((o) => o.id !== id && o.name.toLowerCase() === next.name.toLowerCase())) throw new Error("Another organisation already uses this name.");
  await putOrganization(next);
  await recordEvent({ kind: "organization-updated", summary: `Updated organisation ${next.name}`, refs: { organizationId: id }, at: now });
  return next;
}

/** What a delete would remove (shown in the confirmation dialog before anything happens). */
export async function deletionImpact(id: string) {
  const s = (await organizationSummaries()).items.find((o) => o.id === id);
  if (!s) throw new Error("Organisation not found");
  return { name: s.name, issuers: s.issuers, credentials: s.credentials, policies: s.policies };
}

export async function deleteOrganization(id: string, now = new Date()) {
  const org = await getOrganization(id);
  if (!org) throw new Error("Organisation not found");
  const removed = await deleteOrganizationCascade(id);
  await recordEvent({ kind: "organization-deleted", summary: `Deleted organisation ${org.name} and ${removed.credentials ?? 0} credential(s), ${removed.issuers ?? 0} issuer key(s)`, at: now });
  return removed;
}

/**
 * Per-organisation export: public data only. Private signing keys are never
 * included (they are non-extractable and cannot leave this browser).
 */
export async function exportOrganization(id: string, now = new Date()): Promise<{ filename: string; json: string; counts: Record<string, number> }> {
  const org = await getOrganization(id);
  if (!org) throw new Error("Organisation not found");
  const scope = await orgScope(id);
  const [iss, trust, creds, pols, lists, acts] = await Promise.all([listIssuers(), listTrust(), listCredentials(), listPolicies(), listStatusLists(), listActivity(5000)]);
  const issuers = iss.items.filter((i) => scope.issuer(i.thumbprint));
  const credentials = creds.items.filter((c) => scope.credential(c));
  const lifecycle = (await Promise.all(credentials.map((c) => lifecycleFor(c.id)))).flat();
  const body = {
    format: ORG_EXPORT_FORMAT,
    exportedAt: now.toISOString(),
    synthetic: true as const,
    privateKeysIncluded: false as const,
    organization: org,
    issuers,
    trust: trust.items.filter((t) => scope.issuer(t.thumbprint)),
    credentials: credentials.map(({ document, ...rest }) => ({ ...rest, ...(document ? { documentBase64: bytesToBase64Url(document) } : {}) })),
    lifecycle,
    policies: pols.items.filter((p) => p.organizationId === id),
    statusLists: lists.items.filter((s) => scope.issuer(s.keyThumbprint)),
    activity: acts.items.filter((e) => scope.event(e)),
  };
  const slug = org.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
  return {
    filename: `${slug}-${now.toISOString().slice(0, 10)}.veridocs-org.json`,
    json: JSON.stringify(body, null, 2),
    counts: { issuers: body.issuers.length, credentials: body.credentials.length, lifecycle: lifecycle.length, policies: body.policies.length, statusLists: body.statusLists.length, activity: body.activity.length },
  };
}
