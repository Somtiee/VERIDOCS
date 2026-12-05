/**
 * Credential issuance, lifecycle (signed revocation / renewal), history and packages.
 */
import { sha256Hex } from "@/lib/crypto/digest";
import { bytesToBase64Url, base64UrlToBytes } from "@/lib/crypto/encoding";
import { randomToken, randomUrnUuid } from "@/lib/crypto/keys";
import {
  type CredentialPackage,
  LIFECYCLE_TYPE,
  type LifecycleRecord,
  PACKAGE_FORMAT,
  proofOptionsFor,
  signCredential,
  signDocument,
} from "@/domain/credential/envelope";
import { type TemplateId, UnsignedCredentialSchema, type UnsignedCredential, VC_V2_CONTEXT, VERIDOCS_CONTEXT, VERIDOCS_PROFILE } from "@/domain/credential/schema";
import { prune, templateById } from "@/domain/credential/templates";
import {
  addCredential,
  DuplicateCredentialError,
  findByDedupeKey,
  getCredential,
  getIssuer,
  getPrivateKey,
  lifecycleFor,
  listCredentials,
  putLifecycle,
  type StoredCredential,
} from "@/repositories/db";
import { recordEvent } from "./activity";
import { pdfFilename, renderCertificatePdf } from "./pdf";

export interface IssueInput {
  issuerThumbprint: string;
  template: TemplateId;
  subjectName: string;
  values: Record<string, string>;
  /** ISO date (YYYY-MM-DD). Defaults to the template validity, if any. */
  validUntil?: string;
  allowDuplicate?: boolean;
  now?: Date;
  /** Internal: renewal links */
  previous?: StoredCredential;
  subjectId?: string;
}

export const dedupeKeyFor = (thumbprint: string, subject: string, template: string, title: string, awardedOn: string) =>
  [thumbprint, subject.trim().toLowerCase(), template, title.trim().toLowerCase(), awardedOn].join("|");

export async function issueCredential(input: IssueInput): Promise<{ stored: StoredCredential; pkg: CredentialPackage }> {
  const now = input.now ?? new Date();
  const issuer = await getIssuer(input.issuerThumbprint);
  if (!issuer) throw new Error("Unknown issuer");
  const privateKey = await getPrivateKey(input.issuerThumbprint);
  if (!privateKey) throw new Error("This issuer key has no private key in this browser (imported keys cannot sign)");

  const t = templateById(input.template);
  for (const f of t.fields) if (f.required && !input.values[f.key]?.trim()) throw new Error(`${f.label} is required`);
  const achievement = prune(t.build(input.values));
  const subject = input.subjectName.trim();
  if (!subject) throw new Error("Holder name is required");
  const subjectName = /\(synthetic\)$/.test(subject) ? subject : `${subject} (synthetic)`;

  const dedupeKey = dedupeKeyFor(issuer.thumbprint, subjectName, input.template, achievement.title, achievement.awardedOn);
  if (!input.allowDuplicate && !input.previous && (await findByDedupeKey(dedupeKey)).length > 0) {
    throw new DuplicateCredentialError("An identical credential (same issuer, holder, template, title and date) already exists. Renew it instead, or confirm a duplicate.");
  }

  const issuedAt = now.toISOString().replace(/\.\d{3}Z$/, "Z");
  const years = t.validityYears;
  const validUntil = input.validUntil
    ? `${input.validUntil}T00:00:00Z`
    : years
      ? new Date(Date.UTC(now.getUTCFullYear() + years, now.getUTCMonth(), now.getUTCDate())).toISOString().replace(/\.\d{3}Z$/, "Z")
      : undefined;

  const id = randomUrnUuid();
  const reference = randomToken(16);
  const draft: UnsignedCredential = prune({
    "@context": [VC_V2_CONTEXT, VERIDOCS_CONTEXT],
    id,
    type: ["VerifiableCredential", "VeridocsEducationalCredential"],
    profile: VERIDOCS_PROFILE,
    template: input.template,
    issuer: { id: issuer.issuerId, name: issuer.name },
    validFrom: issuedAt,
    validUntil,
    credentialSubject: { id: input.subjectId ?? randomUrnUuid(), name: subjectName, achievement },
    reference,
    version: input.previous ? input.previous.credential.version + 1 : 1,
    previousVersion: input.previous?.credential.id,
    synthetic: true,
  } as UnsignedCredential);

  // 1) render the PDF from the draft (contains only the reference QR), 2) hash it, 3) sign.
  const pdf = await renderCertificatePdf({ credential: draft, reference, issuedAt });
  const withFingerprint = UnsignedCredentialSchema.parse({
    ...draft,
    documentFingerprint: { algorithm: "SHA-256", digestHex: await sha256Hex(pdf), mediaType: "application/pdf", byteLength: pdf.byteLength },
  });
  const credential = await signCredential(withFingerprint, privateKey, issuer.thumbprint, issuedAt);

  const stored: StoredCredential = {
    id,
    credential,
    issuerThumbprint: issuer.thumbprint,
    template: input.template,
    reference,
    dedupeKey,
    document: new Uint8Array(pdf),
    documentFilename: pdfFilename(draft),
    storedAt: issuedAt,
  };
  await addCredential(stored);
  await recordEvent({
    kind: "credential-issued",
    // No subject name or other personal data in the activity log (it is shown and exported); the credential id links to the record.
    summary: `Issued ${credential.credentialSubject.achievement.title} (version ${credential.version})`,
    refs: { credentialId: id, issuerThumbprint: issuer.thumbprint, organizationId: issuer.organizationId },
    outcome: "VERIFIED",
    at: now,
  });
  return { stored, pkg: await buildPackage(stored, true, now) };
}

async function signLifecycle(target: StoredCredential, recordType: LifecycleRecord["recordType"], reason: string, successorId: string | undefined, now: Date): Promise<LifecycleRecord> {
  const privateKey = await getPrivateKey(target.issuerThumbprint);
  if (!privateKey) throw new Error("Only the issuing key can sign lifecycle records");
  const createdAt = now.toISOString().replace(/\.\d{3}Z$/, "Z");
  const record = prune({
    type: LIFECYCLE_TYPE,
    id: randomUrnUuid(),
    recordType,
    credentialId: target.id,
    issuer: target.credential.issuer.id,
    createdAt,
    reason: reason.trim().slice(0, 200) || (recordType === "revocation" ? "Revoked by issuer" : "Renewed by issuer"),
    successorId,
    synthetic: true as const,
  });
  const signed = (await signDocument(record, privateKey, proofOptionsFor(target.credential.issuer.id, target.issuerThumbprint, createdAt))) as LifecycleRecord;
  await putLifecycle(signed);
  await recordEvent({
    kind: recordType === "revocation" ? "credential-revoked" : "credential-renewed",
    summary: recordType === "revocation"
      ? `Revoked ${target.credential.credentialSubject.achievement.title} — ${target.credential.credentialSubject.name}: ${signed.reason}`
      : `Renewed ${target.credential.credentialSubject.achievement.title} — ${target.credential.credentialSubject.name}`,
    refs: { credentialId: target.id, issuerThumbprint: target.issuerThumbprint },
    outcome: recordType === "revocation" ? "REVOKED" : "VERIFIED",
    at: now,
  });
  return signed;
}

export async function revokeCredential(id: string, reason: string, now = new Date()): Promise<LifecycleRecord> {
  const target = await getCredential(id);
  if (!target) throw new Error("Credential not found in this browser");
  if ((await lifecycleFor(id)).some((r) => r.recordType === "revocation")) throw new Error("Already revoked");
  return signLifecycle(target, "revocation", reason, undefined, now);
}

/** Issues version n+1 with previousVersion link and signs a renewal record for version n. */
export async function renewCredential(id: string, opts: { validUntil?: string; reason?: string; now?: Date } = {}) {
  const now = opts.now ?? new Date();
  const prev = await getCredential(id);
  if (!prev) throw new Error("Credential not found in this browser");
  const a = prev.credential.credentialSubject.achievement;
  const t = templateById(prev.template);
  const values: Record<string, string> = { title: a.title, level: a.level ?? "", fieldOfStudy: a.fieldOfStudy ?? "", grade: a.grade ?? "", awardedOn: a.awardedOn };
  if (prev.template === "academic-transcript") values.modules = (a.details ?? []).map((d) => `${d.label} — ${d.value}`).join("\n");
  if (prev.template === "course-completion") values.hours = a.details?.find((d) => d.label === "Hours")?.value ?? "";
  if (prev.template === "employment-verification") {
    values.startDate = a.details?.find((d) => d.label === "Employment start")?.value ?? a.awardedOn;
    const end = a.details?.find((d) => d.label === "Employment end")?.value;
    values.endDate = end && end !== "Current" ? end : "";
  }
  void t;
  const next = await issueCredential({
    issuerThumbprint: prev.issuerThumbprint,
    template: prev.template,
    subjectName: prev.credential.credentialSubject.name,
    subjectId: prev.credential.credentialSubject.id,
    values,
    validUntil: opts.validUntil,
    previous: prev,
    now,
  });
  const record = await signLifecycle(prev, "renewal", opts.reason ?? "Renewed with a new version", next.stored.id, now);
  return { ...next, record };
}

/** Version chain oldest → newest, following previousVersion links and renewal records. */
export async function historyOf(id: string): Promise<StoredCredential[]> {
  const all = (await listCredentials()).items;
  const byId = new Map(all.map((c) => [c.id, c]));
  let cur = byId.get(id);
  if (!cur) return [];
  while (cur.credential.previousVersion && byId.get(cur.credential.previousVersion)) cur = byId.get(cur.credential.previousVersion)!;
  const chain = [cur];
  for (;;) {
    const nxt = all.find((c) => c.credential.previousVersion === chain[chain.length - 1].id);
    if (!nxt) break;
    chain.push(nxt);
  }
  return chain;
}

export async function buildPackage(stored: StoredCredential, includeDocument = true, now = new Date()): Promise<CredentialPackage> {
  const issuer = await getIssuer(stored.issuerThumbprint);
  if (!issuer) throw new Error("Issuer key missing for this credential");
  return {
    format: PACKAGE_FORMAT,
    credential: stored.credential,
    issuerKey: { jwk: issuer.publicJwk, thumbprint: issuer.thumbprint },
    ...(includeDocument && stored.document
      ? { document: { mediaType: "application/pdf" as const, filename: stored.documentFilename ?? "credential.pdf", base64: bytesToBase64Url(stored.document) } }
      : {}),
    lifecycle: await lifecycleFor(stored.id),
    exportedAt: now.toISOString(),
    notice: "SYNTHETIC DEMO — NOT AN OFFICIAL DOCUMENT",
  };
}

export const packageDocumentBytes = (pkg: CredentialPackage) => (pkg.document ? base64UrlToBytes(pkg.document.base64) : undefined);

export function packageFilename(pkg: CredentialPackage) {
  return `veridocs-${pkg.credential.credentialSubject.achievement.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 30)}-${pkg.credential.id.slice(-8)}.veridocs.json`;
}
