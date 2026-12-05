/**
 * Landing-page live preview. Runs real cryptography entirely in memory:
 * an ephemeral, non-extractable P-256 key is generated for this page view,
 * the scenario's sealed credential is signed with it, the presented copy is
 * verified against that signature, and (for "revoked") a signed revocation
 * record is created and verified. Nothing is stored.
 *
 * The one decision made for you is trust: the ephemeral key is treated as
 * trusted for this preview only, and the result says so.
 */
import { LIFECYCLE_TYPE, LifecycleRecordSchema, proofOptionsFor, signCredential, signDocument, verifyDocumentSignature } from "@/domain/credential/envelope";
import { SignedCredentialSchema, type UnsignedCredential } from "@/domain/credential/schema";
import { CHECK_LAYERS, type CheckLayer, type LayerResult, resolveOverallState, type VerificationState } from "@/domain/verification/status";
import { generateIssuerKeyPair, importPublicJwk, randomUrnUuid } from "@/lib/crypto/keys";

export interface PreviewKey {
  privateKey: CryptoKey;
  publicKey: CryptoKey;
  thumbprint: string;
}

export async function ephemeralPreviewKey(): Promise<PreviewKey> {
  const kp = await generateIssuerKeyPair();
  return { privateKey: kp.privateKey, publicKey: (await importPublicJwk(kp.publicJwk)).key, thumbprint: kp.thumbprint };
}

export interface PreviewResult {
  state: VerificationState;
  results: LayerResult[];
  notes: Partial<Record<CheckLayer, string>>;
  signature: string;
}

export async function runLivePreview(sealed: UnsignedCredential, presented: UnsignedCredential, key: PreviewKey, opts: { revoke?: boolean; now?: Date } = {}): Promise<PreviewResult> {
  const now = opts.now ?? new Date();
  const created = sealed.validFrom;
  const signed = await signCredential(sealed, key.privateKey, key.thumbprint, created);
  // The presented copy carries the issuer's signature over the SEALED claims.
  const shown = { ...presented, proof: signed.proof };
  const r = new Map<CheckLayer, LayerResult>();
  const notes: PreviewResult["notes"] = {};
  const set = (layer: CheckLayer, outcome: LayerResult["outcome"], code: string, note: string) => {
    r.set(layer, { layer, outcome, code });
    notes[layer] = note;
  };

  const structure = SignedCredentialSchema.safeParse(shown);
  set("structure", structure.success ? "pass" : "fail", structure.success ? "OK" : "SCHEMA", structure.success ? "Well-formed veridocs-vc/1 credential." : "Not a valid signed credential.");
  set("integrity", "pass", "CREDENTIAL_ONLY", "No document attached in this preview; only the signed claims are checked.");
  const ok = structure.success && (await verifyDocumentSignature(shown as never, key.publicKey));
  set("authenticity", ok ? "pass" : "fail", ok ? "SIGNATURE_VALID" : "SIGNATURE_MISMATCH", ok ? "ECDSA P-256 signature verifies over the canonical claims (computed now)." : "The signature does not match these claims: they were changed after signing.");
  set("trust", "pass", "ISSUER_TRUSTED", "Preview only: a key generated for this page view, treated as trusted for this demonstration.");

  if (opts.revoke) {
    const at = now.toISOString().replace(/\.\d{3}Z$/, "Z");
    const record = await signDocument({ type: LIFECYCLE_TYPE, id: randomUrnUuid(), recordType: "revocation" as const, credentialId: sealed.id, issuer: sealed.issuer.id, createdAt: at, reason: "Revoked in the preview", synthetic: true as const }, key.privateKey, proofOptionsFor(sealed.issuer.id, key.thumbprint, at));
    const valid = LifecycleRecordSchema.safeParse(record).success && (await verifyDocumentSignature(record, key.publicKey));
    if (valid) set("status", "fail", "REVOKED", "A revocation record signed by the issuer key was verified now.");
    else set("status", "unavailable", "RECORD_INVALID", "The revocation record did not verify.");
  } else {
    set("status", "pass", "NO_REVOCATION_RECORD", "No signed revocation record exists for this credential.");
  }
  const t = now.getTime();
  const from = Date.parse(shown.validFrom);
  const until = shown.validUntil ? Date.parse(shown.validUntil) : undefined;
  if (t < from) set("validity", "fail", "NOT_YET_VALID", `Not valid until ${shown.validFrom.slice(0, 10)}.`);
  else if (until !== undefined && t > until) set("validity", "fail", "EXPIRED", `Expired on ${shown.validUntil?.slice(0, 10)}.`);
  else set("validity", "pass", "IN_WINDOW", "Today is inside the validity window.");

  if (!ok) for (const l of ["trust", "status", "validity"] as const) set(l, "skipped", "NOT_EVALUATED", "Not evaluated because the signature failed.");
  const results = CHECK_LAYERS.map((l) => r.get(l) as LayerResult);
  return { state: resolveOverallState(results), results, notes, signature: signed.proof.proofValue };
}
