/**
 * PrivacyPass service: issuer-signed commitments, holder presentations and
 * verifier checks, wired to local storage. The cryptography lives in
 * src/domain/privacy (pure, unit-tested); this file only supplies the
 * directory, trust registry, lifecycle records and activity log.
 */
import {
  attributeLabel,
  createPresentation,
  type HolderCommitment,
  issueCommitment,
  type Presentation,
  type PresentationReport,
  signStatusAttestation,
  verifyPresentation,
} from "@/domain/privacy/disclosure";
import {
  getCommitment,
  getCredential,
  getIssuer,
  getPrivateKey,
  getTrust,
  lifecycleFor,
  listCommitments,
  listCredentials,
  putCommitment,
  StorageUnavailableError,
  type StoredCredential,
} from "@/repositories/db";
import { listActivity, recordEvent } from "./activity";

export interface PassCandidate {
  stored: StoredCredential;
  commitment: HolderCommitment | null;
  /** The issuing key is in this browser, so the issuer can sign a commitment on request. */
  canCommit: boolean;
  revoked: boolean;
}

export async function listPassCandidates(): Promise<PassCandidate[]> {
  const creds = (await listCredentials()).items;
  const commits = new Map((await listCommitments()).items.map((h) => [h.credentialId, h]));
  const out: PassCandidate[] = [];
  for (const stored of creds) {
    out.push({
      stored,
      commitment: commits.get(stored.id) ?? null,
      canCommit: !!(await getPrivateKey(stored.issuerThumbprint)),
      revoked: (await lifecycleFor(stored.id)).some((r) => r.recordType === "revocation"),
    });
  }
  return out.sort((a, b) => a.stored.credential.credentialSubject.achievement.title.localeCompare(b.stored.credential.credentialSubject.achievement.title) || a.stored.storedAt.localeCompare(b.stored.storedAt));
}

/** Returns the holder's commitment, asking the (local) issuer key to sign one if none exists yet. */
export async function ensureCommitment(credentialId: string, now = new Date()): Promise<HolderCommitment> {
  const existing = await getCommitment(credentialId);
  if (existing) return existing;
  const stored = await getCredential(credentialId);
  if (!stored) throw new Error("Credential not found in this browser");
  const privateKey = await getPrivateKey(stored.issuerThumbprint);
  if (!privateKey) throw new Error("The issuing key is not in this browser, so no PrivacyPass commitment can be signed for this credential. Ask the issuer for one.");
  const holder = await issueCommitment({ credential: stored.credential, privateKey, issuerThumbprint: stored.issuerThumbprint, now });
  await putCommitment(holder);
  await recordEvent({
    kind: "privacypass-committed",
    summary: `Issuer signed a PrivacyPass commitment for ${stored.credential.credentialSubject.achievement.title} (${holder.commitment.leafCount} attributes)`,
    refs: { credentialId, issuerThumbprint: stored.issuerThumbprint },
    at: now,
  });
  return holder;
}

export const presentationFilename = (p: Presentation) => `veridocs-privacypass-${p.id.slice(-8)}.json`;

/**
 * Holder side: builds a presentation revealing `names` only. When the issuing
 * key is in this browser and no revocation is known, the issuer also signs a
 * fresh status attestation; otherwise none is included and verifiers will see
 * revocation status as unknown.
 */
export async function createPresentationFor(credentialId: string, names: string[], now = new Date()): Promise<{ presentation: Presentation; text: string; filename: string; attested: boolean }> {
  const holder = await getCommitment(credentialId);
  if (!holder) throw new Error("No PrivacyPass commitment exists for this credential yet");
  const issuer = await getIssuer(holder.issuerThumbprint);
  if (!issuer) throw new Error("The issuer key for this commitment is missing from the directory");
  const revocations = (await lifecycleFor(credentialId)).filter((r) => r.recordType === "revocation");
  const privateKey = await getPrivateKey(holder.issuerThumbprint);
  const attestation =
    privateKey && revocations.length === 0
      ? await signStatusAttestation({ credentialId, issuerId: holder.commitment.issuer.id, issuerThumbprint: holder.issuerThumbprint, privateKey, now })
      : undefined;
  const presentation = await createPresentation(holder, names, { issuerKey: { jwk: issuer.publicJwk, thumbprint: issuer.thumbprint }, revocations, attestation, now });
  await recordEvent({
    kind: "presentation-created",
    // Attribute NAMES only: values never go into the activity log.
    summary: `Created a PrivacyPass presentation disclosing ${presentation.disclosures.length} of ${holder.commitment.leafCount} attributes (${presentation.disclosures.map((d) => attributeLabel(d.name)).join(", ")})`,
    refs: { credentialId, issuerThumbprint: holder.issuerThumbprint },
    at: now,
  });
  return { presentation, text: JSON.stringify(presentation, null, 2), filename: presentationFilename(presentation), attested: !!attestation };
}

async function orNull<T>(p: Promise<T>): Promise<T | null> {
  try {
    return await p;
  } catch (e) {
    if (e instanceof StorageUnavailableError) return null;
    throw e;
  }
}

/** Verifier side, against this browser's directory, trust registry and lifecycle records. */
export async function verifyPresentationText(
  text: string,
  opts: { requiredAttributes?: string[]; maxStatusAgeMs?: number; now?: Date; record?: boolean } = {},
): Promise<PresentationReport> {
  const report = await verifyPresentation(text, {
    now: opts.now,
    maxStatusAgeMs: opts.maxStatusAgeMs,
    requiredAttributes: opts.requiredAttributes,
    lookupIssuer: async (thumbprint) => {
      const rec = await orNull(getIssuer(thumbprint));
      if (!rec) return null;
      return { publicJwk: rec.publicJwk, trust: (await orNull(getTrust(thumbprint)))?.status ?? "untrusted" };
    },
    localLifecycle: async (id) => (await orNull(lifecycleFor(id))) ?? [],
    issuerRecordsLocal: async (id, thumbprint) => {
      const s = await orNull(getCredential(id));
      return !!s && s.issuerThumbprint === thumbprint && !!(await orNull(getPrivateKey(thumbprint)));
    },
  });
  if (opts.record !== false) {
    await recordEvent({
      kind: "presentation-verified",
      summary: `Verified a PrivacyPass presentation (${report.disclosed.length} disclosed attribute(s))`,
      outcome: report.state,
      refs: report.presentation ? { credentialId: report.presentation.commitment.credentialId, issuerThumbprint: report.issuer?.thumbprint } : undefined,
      at: new Date(report.checkedAt),
    });
  }
  return report;
}

/** Real counts for the PrivacyPass dashboard (no hard-coded figures). */
export async function privacyPassStats() {
  const [commitments, log] = await Promise.all([listCommitments(), listActivity(1000)]);
  const created = log.items.filter((e) => e.kind === "presentation-created");
  const verified = log.items.filter((e) => e.kind === "presentation-verified");
  return {
    commitments: commitments.items.length,
    corruptedCommitments: commitments.corrupted.length,
    presentationsCreated: created.length,
    presentationsVerified: verified.length,
    verifiedOutcomes: verified.reduce<Record<string, number>>((acc, e) => ((acc[e.outcome ?? "UNKNOWN"] = (acc[e.outcome ?? "UNKNOWN"] ?? 0) + 1), acc), {}),
    recent: log.items.filter((e) => e.kind === "presentation-created" || e.kind === "presentation-verified" || e.kind === "privacypass-committed").slice(0, 8),
  };
}
