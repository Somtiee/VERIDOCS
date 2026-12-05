/**
 * Guided demo engine (/demo). Every step calls the real services: real keys,
 * real signatures, the real verification engine, real PrivacyPass Merkle
 * proofs and holder binding, the real policy compiler/circuit and real report
 * builders. Nothing is pre-computed or hard-coded: outcomes are whatever the
 * engine returns for the actions taken.
 *
 * Isolation: all records belong to one organisation marked `workspace: "demo"`.
 * Reset deletes only that organisation (cascade), never the user's other data.
 */
import { canonicalize } from "@/lib/crypto/canonical";
import { sha256Hex } from "@/lib/crypto/digest";
import { randomUrnUuid } from "@/lib/crypto/keys";
import { signingInput } from "@/domain/credential/envelope";
import { templateById } from "@/domain/policy/templates";
import { deleteOrganizationCascade, getPrivateKey, listOrganizations, type Organization, OrganizationSchema, putOrganization } from "@/repositories/db";
import { recordEvent } from "./activity";
import { bindHolderKey, createBoundPresentationFor, createHolderKey, createVerifierChallenge, verifyAnyPresentationText } from "./holder-binding";
import { createIssuer, setTrust } from "./issuers";
import { buildPackage, issueCredential, revokeCredential } from "./issuance";
import { checkPolicy, evidenceFromVerification, type PolicyCheck } from "./policies";
import { buildJsonReport, fingerprintInputs, renderReportPdf } from "./reports";
import { ensureCommitment, createPresentationFor, verifyPresentationText } from "./privacy-pass";
import { verifyCredential, verifyPackage, type VerificationReport } from "./verify";
import type { StoredCredential } from "@/repositories/db";

export const DEMO_VERIFIER_ID = "https://admissions-desk.example/guided-demo";
export const DEMO_DISCLOSE = ["institution", "qualification", "graduation.year"] as const;
export const DEMO_POLICY_ID = "academic-qualification";

export async function findDemoWorkspace(): Promise<Organization | null> {
  return (await listOrganizations()).items.find((o) => o.workspace === "demo") ?? null;
}

/** Deletes the demo workspace (if any) and everything in it. Returns the number of records removed. */
export async function resetGuidedDemo(): Promise<number> {
  let total = 0;
  for (const o of (await listOrganizations()).items.filter((x) => x.workspace === "demo")) {
    const removed = await deleteOrganizationCascade(o.id);
    total += Object.values(removed).reduce((a, b) => a + b, 0);
  }
  return total;
}

export interface DemoState {
  org?: Organization;
  issuerThumbprint?: string;
  issuerId?: string;
  stored?: StoredCredential;
  pkgText?: string;
  inspect?: { proofValue: string; verificationMethod: string; signingInputSha256: string; credentialSha256: string; documentSha256?: string; reference: string };
  verified?: VerificationReport;
  tampered?: { field: string; from: string; to: string; report: VerificationReport };
  disclosure?: { text: string; state: string; disclosed: string[]; withheld: number };
  bound?: { challengeText: string; first: { state: string; code: string }; replay: { state: string; code: string; replayDetected: boolean } };
  policy?: { id: string; name: string };
  policyCheck?: PolicyCheck;
  revoked?: VerificationReport;
  reportId?: string;
}

/** 1. Create a fictional institution and its signing key (in the demo workspace). */
export async function demoCreateInstitution(now = new Date()): Promise<Required<Pick<DemoState, "org" | "issuerThumbprint" | "issuerId">>> {
  await resetGuidedDemo();
  const suffix = randomUrnUuid().slice(-4);
  const org = OrganizationSchema.parse({ id: randomUrnUuid(), name: `Lakeshore Demo College ${suffix} (fictional)`, domain: `lakeshore-demo-${suffix}.example`, kind: "university", createdAt: now.toISOString(), synthetic: true, workspace: "demo" });
  await putOrganization(org);
  await recordEvent({ kind: "organization-created", summary: `Guided demo: created ${org.name}`, refs: { organizationId: org.id }, at: now });
  const issuer = await createIssuer(org, now);
  // In the demo YOU act as the verifier and decide to trust this key; nothing is trusted automatically.
  await setTrust(issuer.thumbprint, "trusted", "Trusted by you during the guided demo", now);
  return { org, issuerThumbprint: issuer.thumbprint, issuerId: issuer.issuerId };
}

/** 2. Issue a synthetic credential. */
export async function demoIssue(issuerThumbprint: string, now = new Date()) {
  const awardedOn = now.toISOString().slice(0, 10);
  const { stored, pkg } = await issueCredential({
    issuerThumbprint,
    template: "university-degree",
    subjectName: "Morgan Ellery (synthetic)",
    values: { title: "Bachelor of Science in Applied Computing", level: "Bachelor", fieldOfStudy: "Applied Computing", grade: "First Class Honours", awardedOn },
    validUntil: `${now.getUTCFullYear() + 5}-${awardedOn.slice(5)}`,
    allowDuplicate: true,
    now,
  });
  return { stored, pkgText: JSON.stringify(pkg) };
}

/** 3. Inspect the signature and fingerprints (all recomputed, not copied). */
export async function demoInspect(stored: StoredCredential): Promise<NonNullable<DemoState["inspect"]>> {
  const c = stored.credential;
  const { proofValue, ...proofOptions } = c.proof;
  return {
    proofValue,
    verificationMethod: c.proof.verificationMethod,
    signingInputSha256: await sha256Hex(signingInput(c, proofOptions)),
    credentialSha256: await sha256Hex(canonicalize(c)),
    documentSha256: stored.document ? await sha256Hex(stored.document) : undefined,
    reference: stored.reference,
  };
}

/** 4. Verify with the real engine. */
export async function demoVerify(stored: StoredCredential, now = new Date()) {
  return verifyPackage(await buildPackage(stored, true, now), stored.credential, { now });
}

/** 5. Change one signed claim in a COPY and verify the copy (the stored credential is untouched). */
export async function demoTamper(stored: StoredCredential, now = new Date()) {
  const copy = structuredClone(stored.credential);
  const from = copy.credentialSubject.achievement.grade ?? "";
  const to = from === "Pass" ? "First Class Honours" : "Pass";
  copy.credentialSubject.achievement.grade = to;
  const report = await verifyCredential({ rawCredential: copy, now });
  return { field: "Grade", from, to, report };
}

/** 6. Selective disclosure: reveal three attributes, withhold the rest. */
export async function demoDisclose(stored: StoredCredential, now = new Date()) {
  const holder = await ensureCommitment(stored.id, now);
  const { text } = await createPresentationFor(stored.id, [...DEMO_DISCLOSE], now);
  const rep = await verifyPresentationText(text, { now });
  return { text, state: rep.state, disclosed: rep.disclosed.map((d) => `${d.label}: ${d.value}`), withheld: holder.commitment.leafCount - rep.disclosed.length };
}

/** 7. Holder-bound presentation for a verifier challenge, verified once, then replayed. */
export async function demoHolderBound(stored: StoredCredential, organizationId: string, now = new Date()) {
  const key = await createHolderKey("Guided demo holder key", { organizationId, now });
  await bindHolderKey(stored.id, key.thumbprint, now);
  const { text: challengeText } = await createVerifierChallenge(DEMO_VERIFIER_ID, { now });
  const { text } = await createBoundPresentationFor(stored.id, [...DEMO_DISCLOSE], challengeText, now);
  const first = await verifyAnyPresentationText(text, { verifierId: DEMO_VERIFIER_ID, now });
  const replay = await verifyAnyPresentationText(text, { verifierId: DEMO_VERIFIER_ID, now });
  return { challengeText, first: { state: first.state, code: first.binding.code }, replay: { state: replay.state, code: replay.binding.code, replayDetected: replay.binding.replayDetected } };
}

/** 8–9. Choose a policy template, compile it to a NAND circuit and evaluate it on the verification result. */
export function demoPolicy() {
  const p = templateById(DEMO_POLICY_ID);
  if (!p) throw new Error("Policy template missing");
  return p;
}
export async function demoEvaluate(report: VerificationReport, stored: StoredCredential) {
  return checkPolicy(demoPolicy(), evidenceFromVerification(report), { label: stored.credential.credentialSubject.achievement.title, credentialId: stored.id });
}

/** 10. Revoke (signed lifecycle record) and verify again. */
export async function demoRevoke(stored: StoredCredential, now = new Date()) {
  if (!(await getPrivateKey(stored.issuerThumbprint))) throw new Error("The demo issuer key is missing; restart the demo.");
  await revokeCredential(stored.id, "Revoked during the guided demo", now);
  return demoVerify(stored, now);
}

/** 11. Evidence report (JSON + PDF) for the latest verification. */
export async function demoReport(report: VerificationReport, pkgText?: string, document?: Uint8Array) {
  const json = await buildJsonReport(report, await fingerprintInputs(pkgText, document));
  const pdf = await renderReportPdf(json);
  return { json, pdf };
}
