/**
 * PrivacyPass holder binding (veridocs-sd-presentation/2), docs/PRIVACY_PASS.md §9.
 *
 * Holder: keeps a non-extractable P-256 holder key; the issuer signs a binding
 * (commitment ↔ holder public key); the holder answers a verifier challenge by
 * signing the presentation (commitment, disclosures, challenge, verifierId and
 * validity window).
 *
 * Verifier: issues challenges (random 128-bit nonce + verifierId + expiry),
 * stores them locally and consumes each at most once (atomic IndexedDB
 * transaction). Replay detection is LOCAL to this browser's verifier: another
 * verifier, browser or device cannot see which challenges were used here.
 *
 * What it proves: control of the bound key at presentation time. It does NOT
 * prove a person's legal identity.
 */
import { createChallenge, createBoundPresentation, parseChallengeText, signHolderBinding, verifyAnyPresentation, type AnyPresentationReport, type Challenge, type ChallengeStore } from "@/domain/privacy/holder";
import { signStatusAttestation } from "@/domain/privacy/disclosure";
import { generateIssuerKeyPair } from "@/lib/crypto/keys";
import {
  consumeChallenge,
  getChallenge,
  getCommitment,
  getCredential,
  getHolderBinding,
  getHolderKey,
  getIssuer,
  getPrivateKey,
  getTrust,
  lifecycleFor,
  listHolderKeys,
  putChallenge,
  putHolderBinding,
  putHolderKey,
  StorageUnavailableError,
} from "@/repositories/db";
import { recordEvent } from "./activity";
import { ensureCommitment } from "./privacy-pass";

export const DEFAULT_CHALLENGE_TTL_MS = 10 * 60 * 1000;

export async function createHolderKey(label: string, opts: { organizationId?: string | null; now?: Date } = {}) {
  const now = opts.now ?? new Date();
  const kp = await generateIssuerKeyPair(); // P-256, private key non-extractable
  const meta = { thumbprint: kp.thumbprint, publicJwk: kp.publicJwk, label: label.trim().slice(0, 120) || "Holder key", ...(opts.organizationId ? { organizationId: opts.organizationId } : {}), createdAt: now.toISOString() };
  await putHolderKey(meta, kp.privateKey);
  await recordEvent({ kind: "holder-key-created", summary: `Created holder key ${kp.thumbprint.slice(0, 10)}… (${meta.label})`, ...(opts.organizationId ? { refs: { organizationId: opts.organizationId } } : {}), at: now });
  return meta;
}

export const holderKeys = () => listHolderKeys();
export const bindingFor = (credentialId: string) => getHolderBinding(credentialId);

/** Issuer side: signs a binding between the credential's commitment and the holder's public key. */
export async function bindHolderKey(credentialId: string, holderThumbprint: string, now = new Date()) {
  const stored = await getCredential(credentialId);
  if (!stored) throw new Error("Credential not found in this browser");
  const holderKey = await getHolderKey(holderThumbprint);
  if (!holderKey) throw new Error("Holder key not found");
  const issuerPrivate = await getPrivateKey(stored.issuerThumbprint);
  if (!issuerPrivate) throw new Error("The issuing key is not in this browser, so it cannot sign a holder binding. Ask the issuer.");
  const holder = await ensureCommitment(credentialId, now);
  const binding = await signHolderBinding({ commitment: holder.commitment, holderJwk: holderKey.meta.publicJwk, issuerThumbprint: stored.issuerThumbprint, privateKey: issuerPrivate, now });
  await putHolderBinding({ credentialId, holderThumbprint, binding, storedAt: now.toISOString() });
  await recordEvent({ kind: "holder-binding-issued", summary: `Issuer bound ${stored.credential.credentialSubject.achievement.title} to holder key ${holderThumbprint.slice(0, 10)}…`, refs: { credentialId, issuerThumbprint: stored.issuerThumbprint }, at: now });
  return binding;
}

/** Verifier side: a fresh one-time challenge, remembered in this browser. */
export async function createVerifierChallenge(verifierId: string, opts: { ttlMs?: number; now?: Date } = {}): Promise<{ challenge: Challenge; text: string }> {
  const now = opts.now ?? new Date();
  const challenge = createChallenge(verifierId, { now, ttlMs: opts.ttlMs ?? DEFAULT_CHALLENGE_TTL_MS });
  await putChallenge({ challenge });
  await recordEvent({ kind: "challenge-created", summary: `Created a PrivacyPass challenge for ${verifierId} (expires ${challenge.expiresAt.slice(11, 16)} UTC)`, at: now });
  return { challenge, text: JSON.stringify(challenge, null, 2) };
}

/** Holder side: a holder-bound presentation answering `challengeText`. */
export async function createBoundPresentationFor(credentialId: string, names: string[], challengeText: string, now = new Date()) {
  const challenge = parseChallengeText(challengeText);
  const holder = await getCommitment(credentialId);
  if (!holder) throw new Error("No PrivacyPass commitment exists for this credential yet");
  const stored = await getHolderBinding(credentialId);
  if (!stored) throw new Error("This credential is not bound to a holder key yet");
  const holderKey = await getHolderKey(stored.holderThumbprint);
  if (!holderKey) throw new Error("The bound holder key is no longer in this browser");
  const issuer = await getIssuer(holder.issuerThumbprint);
  if (!issuer) throw new Error("The issuer key for this commitment is missing from the directory");
  const revocations = (await lifecycleFor(credentialId)).filter((r) => r.recordType === "revocation");
  const issuerPrivate = await getPrivateKey(holder.issuerThumbprint);
  const attestation = issuerPrivate && revocations.length === 0 ? await signStatusAttestation({ credentialId, issuerId: holder.commitment.issuer.id, issuerThumbprint: holder.issuerThumbprint, privateKey: issuerPrivate, now }) : undefined;
  const presentation = await createBoundPresentation(holder, names, { issuerKey: { jwk: issuer.publicJwk, thumbprint: issuer.thumbprint }, binding: stored.binding, holderPrivateKey: holderKey.privateKey, challenge, revocations, attestation, now });
  await recordEvent({ kind: "presentation-created", summary: `Created a holder-bound PrivacyPass presentation for ${challenge.verifierId} disclosing ${presentation.disclosures.length} attribute(s)`, refs: { credentialId, issuerThumbprint: holder.issuerThumbprint }, at: now });
  return { presentation, text: JSON.stringify(presentation, null, 2), filename: `veridocs-privacypass-bound-${presentation.id.slice(-8)}.json` };
}

const localChallenges: ChallengeStore = {
  get: async (nonce) => {
    const r = await getChallenge(nonce);
    return r ? { challenge: r.challenge, consumedAt: r.consumedAt, presentationId: r.presentationId } : null;
  },
  consume: (nonce, presentationId, at) => consumeChallenge(nonce, presentationId, at),
};

async function orNull<T>(p: Promise<T>): Promise<T | null> {
  try {
    return await p;
  } catch (e) {
    if (e instanceof StorageUnavailableError) return null;
    throw e;
  }
}

/** Verifies a v1 (not holder-bound) or v2 (holder-bound) presentation against this browser. */
export async function verifyAnyPresentationText(
  text: string,
  opts: { verifierId?: string; requireHolderBinding?: boolean; requiredAttributes?: string[]; maxStatusAgeMs?: number; now?: Date; record?: boolean } = {},
): Promise<AnyPresentationReport> {
  const report = await verifyAnyPresentation(text, {
    now: opts.now,
    verifierId: opts.verifierId,
    challenges: localChallenges,
    requireHolderBinding: opts.requireHolderBinding,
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
      summary: `Verified a ${report.binding.status === "holder-bound" ? "holder-bound " : ""}PrivacyPass presentation (${report.disclosed.length} disclosed attribute(s))${report.binding.replayDetected ? " — replay rejected" : ""}`,
      outcome: report.state,
      refs: report.presentation ? { credentialId: report.presentation.commitment.credentialId, issuerThumbprint: report.issuer?.thumbprint } : undefined,
      at: new Date(report.checkedAt),
    });
  }
  return report;
}
