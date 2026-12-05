/**
 * Educational PolicyEngine demo, run with the real engine on synthetic data:
 * issue a degree → verify → apply the academic qualification policy →
 * revoke → verify again → re-apply the policy. Every value is computed.
 */
import { templateById } from "@/domain/policy/templates";
import { getTrust, listIssuers, listOrganizations, type StoredCredential } from "@/repositories/db";
import { createIssuer, createOrganization, setTrust } from "./issuers";
import { buildPackage, issueCredential, revokeCredential } from "./issuance";
import { checkPolicy, evidenceFromVerification, type PolicyCheck } from "./policies";
import { recordVerification, verifyPackage, type VerificationReport } from "./verify";

export const DEMO_POLICY_ID = "academic-qualification";
const DEMO_DOMAIN = "policy-demo-university.example";

/** Reuses (or creates and trusts) the fictional demo university and its signing key. */
export async function ensureDemoIssuer(now = new Date()) {
  const orgs = (await listOrganizations()).items;
  let org = orgs.find((o) => o.domain === DEMO_DOMAIN);
  org ??= await createOrganization({ name: "Halden University of Applied Studies", domain: DEMO_DOMAIN, kind: "university" }, now);
  let issuer = (await listIssuers()).items.find((i) => i.organizationId === org.id && i.origin === "local");
  issuer ??= await createIssuer(org, now);
  if ((await getTrust(issuer.thumbprint))?.status !== "trusted") await setTrust(issuer.thumbprint, "trusted", "Policy demo: trusted by the user", now);
  return { org, issuer };
}

export async function demoIssueDegree(now = new Date()): Promise<StoredCredential> {
  const { issuer } = await ensureDemoIssuer(now);
  const awardedOn = new Date(now.getTime() - 14 * 86400000).toISOString().slice(0, 10);
  const { stored } = await issueCredential({
    issuerThumbprint: issuer.thumbprint,
    template: "university-degree",
    subjectName: "Rowan Ellery",
    values: { title: "Bachelor of Science in Data Science", level: "Bachelor", fieldOfStudy: "Data Science", grade: "Upper Second", awardedOn },
    allowDuplicate: true,
    now,
  });
  return stored;
}

export async function demoVerify(stored: StoredCredential, now = new Date()): Promise<VerificationReport> {
  const pkg = await buildPackage(stored, true, now);
  const report = await verifyPackage(pkg, stored.credential, { now });
  await recordVerification(report, `${stored.credential.credentialSubject.achievement.title} (policy demo)`);
  return report;
}

export async function demoApplyPolicy(stored: StoredCredential, report: VerificationReport): Promise<PolicyCheck> {
  const policy = templateById(DEMO_POLICY_ID)!;
  return checkPolicy(policy, evidenceFromVerification(report), { label: stored.credential.credentialSubject.achievement.title, credentialId: stored.id });
}

export async function demoRevoke(stored: StoredCredential, now = new Date()) {
  return revokeCredential(stored.id, "Revoked for the PolicyEngine demo (synthetic)", now);
}
