/**
 * Holder-bound PrivacyPass presentations (`veridocs-sd-presentation/2`).
 * Resolves the replay gap of `/1` (threat T-07). Normative description:
 * docs/PRIVACY_PASS.md §9.
 *
 * Pieces (standard primitives only: ECDSA P-256 / SHA-256 via Web Crypto,
 * RFC 8785 JCS, RFC 7638 thumbprints, CSPRNG nonces):
 *
 *   1. Holder key        P-256 key pair generated in the holder's browser,
 *                        private key non-extractable.
 *   2. Holder binding    a NEW issuer-signed document (`VeridocsHolderBinding`)
 *                        linking one signed commitment (id + root) to one
 *                        holder public key. Existing credentials and
 *                        commitments are never modified in place.
 *   3. Challenge         verifier-generated: 16-byte random nonce, verifier
 *                        identifier, issue and expiry times.
 *   4. Holder proof      holder signature over the commitment id/root, the
 *                        exact disclosures, the challenge, the verifier id, the
 *                        binding id and the presentation's validity period.
 *
 * What this proves: whoever made the presentation controlled the private key
 * the issuer bound to this commitment, and answered THIS verifier's challenge.
 * It does not prove who that person is, and replay detection is only as good
 * as the verifier's own record of consumed challenges (local, per browser).
 */
import { z } from "zod";
import { canonicalBytes } from "@/lib/crypto/canonical";
import { sha256Hex } from "@/lib/crypto/digest";
import { importPublicJwk, jwkThumbprint, PublicJwkSchema, randomToken, randomUrnUuid, signBytes, verifyBytes } from "@/lib/crypto/keys";
import { parseVerificationMethod, proofOptionsFor, signDocument, verifyDocumentSignature } from "@/domain/credential/envelope";
import { IssuerRefSchema, ProofSchema } from "@/domain/credential/schema";
import { type LayerResult, resolveOverallState } from "@/domain/verification/status";
import {
  type Commitment,
  createPresentation,
  type HolderCommitment,
  MAX_PRESENTATION_BYTES,
  PRESENTATION_FORMAT,
  PresentationSchema,
  type Presentation,
  type PresentationReport,
  verifyPresentation,
  type VerifyPresentationContext,
} from "./disclosure";

export const BOUND_PRESENTATION_FORMAT = "veridocs-sd-presentation/2" as const;
export const CHALLENGE_FORMAT = "veridocs-challenge/1" as const;
export const HOLDER_BINDING_TYPE = "VeridocsHolderBinding" as const;
export const NONCE_BYTES = 16;
export const DEFAULT_CHALLENGE_TTL_MS = 10 * 60 * 1000;
export const DEFAULT_PRESENTATION_TTL_MS = 5 * 60 * 1000;
export const MAX_PRESENTATION_TTL_MS = 60 * 60 * 1000;
export const BINDING_SKEW_MS = 2 * 60 * 1000;

const Urn = z.string().regex(/^urn:uuid:[0-9a-f-]{36}$/);
const IsoDateTime = z.iso.datetime({ offset: true });
const Thumb = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
export const NonceSchema = z.string().regex(/^[A-Za-z0-9_-]{22}$/, "must be 16 random bytes, base64url");
/** A verifier identifier: a URL-like name the verifier chooses (e.g. https://admissions.example/desk-1). */
export const VerifierIdSchema = z.string().min(3).max(200).regex(/^[\x21-\x7e]+$/, "must be printable ASCII without spaces");

export const ChallengeSchema = z.strictObject({
  format: z.literal(CHALLENGE_FORMAT),
  nonce: NonceSchema,
  verifierId: VerifierIdSchema,
  issuedAt: IsoDateTime,
  expiresAt: IsoDateTime,
});
export type Challenge = z.infer<typeof ChallengeSchema>;

export const HolderBindingSchema = z.strictObject({
  type: z.literal(HOLDER_BINDING_TYPE),
  id: Urn,
  credentialId: Urn,
  commitmentId: Urn,
  commitmentRoot: z.string().regex(/^[0-9a-f]{64}$/),
  holderKey: z.strictObject({ jwk: PublicJwkSchema, thumbprint: Thumb }),
  issuer: IssuerRefSchema,
  createdAt: IsoDateTime,
  synthetic: z.literal(true),
  proof: ProofSchema,
});
export type HolderBinding = z.infer<typeof HolderBindingSchema>;

export const HolderProofSchema = z.strictObject({
  type: z.literal("EcdsaP256Sha256HolderProof"),
  created: IsoDateTime,
  expires: IsoDateTime,
  holderThumbprint: Thumb,
  proofValue: z.string().regex(/^[A-Za-z0-9_-]{86}$/),
});

const { format: _f, ...v1Shape } = PresentationSchema.shape;
void _f;
export const BoundPresentationSchema = z.strictObject({
  ...v1Shape,
  format: z.literal(BOUND_PRESENTATION_FORMAT),
  holderBinding: HolderBindingSchema,
  challenge: ChallengeSchema,
  holderProof: HolderProofSchema,
});
export type BoundPresentation = z.infer<typeof BoundPresentationSchema>;

const isoSeconds = (d: Date) => d.toISOString().replace(/\.\d{3}Z$/, "Z");

// ------------------------------------------------------------------ verifier

export function createChallenge(verifierId: string, opts: { now?: Date; ttlMs?: number } = {}): Challenge {
  const now = opts.now ?? new Date();
  return ChallengeSchema.parse({
    format: CHALLENGE_FORMAT,
    nonce: randomToken(NONCE_BYTES),
    verifierId: VerifierIdSchema.parse(verifierId.trim()),
    issuedAt: isoSeconds(now),
    expiresAt: isoSeconds(new Date(now.getTime() + Math.min(opts.ttlMs ?? DEFAULT_CHALLENGE_TTL_MS, 24 * 3600_000))),
  });
}

export function parseChallengeText(text: string): Challenge {
  if (text.length > 4096) throw new Error("Challenge is too large");
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error("Challenge is not valid JSON");
  }
  const r = ChallengeSchema.safeParse(raw);
  if (!r.success) throw new Error(`Not a ${CHALLENGE_FORMAT} challenge: ${r.error.issues[0]?.path.join(".") || "(root)"} ${r.error.issues[0]?.message}`);
  return r.data;
}

// -------------------------------------------------------------------- issuer

/** Issuer side: bind a commitment to a holder public key with a NEW signed document. */
export async function signHolderBinding(input: { commitment: Commitment; holderJwk: unknown; issuerThumbprint: string; privateKey: CryptoKey; now?: Date }): Promise<HolderBinding> {
  const { jwk, thumbprint } = await importPublicJwk(input.holderJwk);
  const vm = parseVerificationMethod(input.commitment.proof.verificationMethod);
  if (!vm || vm.thumbprint !== input.issuerThumbprint) throw new Error("Only the key that signed the commitment may bind it to a holder");
  const createdAt = isoSeconds(input.now ?? new Date());
  const doc = {
    type: HOLDER_BINDING_TYPE,
    id: randomUrnUuid(),
    credentialId: input.commitment.credentialId,
    commitmentId: input.commitment.id,
    commitmentRoot: input.commitment.root,
    holderKey: { jwk, thumbprint },
    issuer: input.commitment.issuer,
    createdAt,
    synthetic: true as const,
  };
  return HolderBindingSchema.parse(await signDocument(doc, input.privateKey, proofOptionsFor(input.commitment.issuer.id, input.issuerThumbprint, createdAt)));
}

// -------------------------------------------------------------------- holder

/** Exactly the bytes the holder signs (normative, docs/PRIVACY_PASS.md §9.4). */
export function holderSigningInput(p: Omit<BoundPresentation, "holderProof"> & { holderProof: Omit<BoundPresentation["holderProof"], "proofValue"> }): Uint8Array {
  return canonicalBytes({
    format: p.format,
    id: p.id,
    createdAt: p.createdAt,
    credentialId: p.commitment.credentialId,
    commitmentId: p.commitment.id,
    commitmentRoot: p.commitment.root,
    holderBindingId: p.holderBinding.id,
    disclosures: p.disclosures,
    challenge: p.challenge,
    verifierId: p.challenge.verifierId,
    holderProof: { type: p.holderProof.type, created: p.holderProof.created, expires: p.holderProof.expires, holderThumbprint: p.holderProof.holderThumbprint },
  });
}

export async function createBoundPresentation(
  holder: HolderCommitment,
  names: readonly string[],
  opts: {
    issuerKey: Presentation["issuerKey"];
    binding: HolderBinding;
    holderPrivateKey: CryptoKey;
    challenge: Challenge;
    revocations?: Parameters<typeof createPresentation>[2]["revocations"];
    attestation?: Parameters<typeof createPresentation>[2]["attestation"];
    now?: Date;
    ttlMs?: number;
  },
): Promise<BoundPresentation> {
  const now = opts.now ?? new Date();
  const challenge = ChallengeSchema.parse(opts.challenge);
  if (Date.parse(challenge.expiresAt) <= now.getTime()) throw new Error("This challenge has expired. Ask the verifier for a new one.");
  if (opts.binding.commitmentId !== holder.commitment.id || opts.binding.commitmentRoot !== holder.commitment.root) throw new Error("The holder binding belongs to a different commitment");
  const base = await createPresentation(holder, names, { issuerKey: opts.issuerKey, revocations: opts.revocations, attestation: opts.attestation, now });
  const created = isoSeconds(now);
  const ttl = Math.min(opts.ttlMs ?? DEFAULT_PRESENTATION_TTL_MS, MAX_PRESENTATION_TTL_MS);
  const expires = isoSeconds(new Date(Math.min(now.getTime() + ttl, Date.parse(challenge.expiresAt))));
  const unsigned = {
    ...base,
    format: BOUND_PRESENTATION_FORMAT,
    holderBinding: opts.binding,
    challenge,
    holderProof: { type: "EcdsaP256Sha256HolderProof" as const, created, expires, holderThumbprint: opts.binding.holderKey.thumbprint },
  };
  const proofValue = await signBytes(opts.holderPrivateKey, holderSigningInput(unsigned));
  return BoundPresentationSchema.parse({ ...unsigned, holderProof: { ...unsigned.holderProof, proofValue } });
}

// ------------------------------------------------------------- verification

export type BindingCode =
  | "HOLDER_BOUND"
  | "NOT_HOLDER_BOUND"
  | "BINDING_SIGNATURE_INVALID"
  | "BINDING_MISMATCH"
  | "HOLDER_KEY_MISMATCH"
  | "HOLDER_SIGNATURE_INVALID"
  | "VERIFIER_MISMATCH"
  | "CHALLENGE_UNKNOWN"
  | "CHALLENGE_ALTERED"
  | "CHALLENGE_REUSED"
  | "CHALLENGE_EXPIRED"
  | "PRESENTATION_EXPIRED"
  | "PRESENTATION_NOT_YET_VALID"
  | "ISSUER_KEY_UNAVAILABLE";

export interface BindingResult {
  status: "holder-bound" | "not-holder-bound" | "failed";
  code: BindingCode;
  detail: string;
  /** True only when the challenge had already been answered (a replay). */
  replayDetected: boolean;
  /** True when this check recorded the challenge as used. */
  consumed: boolean;
  verifierId?: string;
  nonce?: string;
  holderThumbprint?: string;
  expires?: string;
}

/** Verifier-side challenge registry (local to the verifier's browser). */
export interface ChallengeStore {
  get(nonce: string): Promise<{ challenge: Challenge; consumedAt?: string; presentationId?: string } | null>;
  /** Marks the nonce used. Must fail (return false) if it was already consumed. */
  consume(nonce: string, presentationId: string, at: Date): Promise<boolean>;
}

export interface BoundVerifyContext extends VerifyPresentationContext {
  /** This verifier's identifier; presentations made for another verifier are rejected. */
  verifierId?: string;
  challenges?: ChallengeStore;
  /** Verifier policy. Reported separately; never changes the state. */
  requireHolderBinding?: boolean;
}

export type AnyPresentationReport = PresentationReport & {
  format: typeof PRESENTATION_FORMAT | typeof BOUND_PRESENTATION_FORMAT | "unknown";
  binding: BindingResult;
  bindingPolicy?: { required: true; satisfied: boolean };
};

const CRYPTO_FAILURES: BindingCode[] = ["BINDING_SIGNATURE_INVALID", "BINDING_MISMATCH", "HOLDER_KEY_MISMATCH", "HOLDER_SIGNATURE_INVALID"];

/**
 * Verifies a `/1` or `/2` presentation. `/1` is verified exactly as before and
 * reported as NOT holder-bound. For `/2`, holder-binding failures are folded
 * into the existing layers (signature problems → authenticity; challenge,
 * verifier and time problems → validity with a non-EXPIRED code) so the state
 * still comes only from resolveOverallState.
 */
export async function verifyAnyPresentation(input: string | unknown, ctx: BoundVerifyContext = {}): Promise<AnyPresentationReport> {
  const now = ctx.now ?? new Date();
  let raw: unknown = input;
  let sha: string | undefined;
  if (typeof input === "string") {
    // Oversized input is neither hashed nor parsed; verifyPresentation reports TOO_LARGE.
    if (input.length <= MAX_PRESENTATION_BYTES) {
      sha = await sha256Hex(input);
      try {
        raw = JSON.parse(input);
      } catch {
        raw = input;
      }
    }
  }
  const fmt = (raw as { format?: unknown } | null)?.format;
  const notBound: BindingResult = { status: "not-holder-bound", code: "NOT_HOLDER_BOUND", detail: "This presentation is not holder-bound: anyone holding a copy can present it again. It shows the attributes were issued, not who is presenting them.", replayDetected: false, consumed: false };
  const policyFor = (b: BindingResult) => (ctx.requireHolderBinding ? { bindingPolicy: { required: true as const, satisfied: b.status === "holder-bound" } } : {});

  if (fmt !== BOUND_PRESENTATION_FORMAT) {
    const rep = await verifyPresentation(typeof input === "string" ? input : raw, ctx);
    return { ...rep, format: fmt === PRESENTATION_FORMAT ? PRESENTATION_FORMAT : "unknown", binding: notBound, ...policyFor(notBound) };
  }

  const parsed = BoundPresentationSchema.safeParse(raw);
  if (!parsed.success) {
    // Report through the /1 path so the structure failure is described consistently.
    const i = parsed.error.issues[0];
    const rep = await verifyPresentation({ format: "invalid" }, ctx);
    rep.notes.structure = `Not a ${BOUND_PRESENTATION_FORMAT} presentation: ${i.path.join(".") || "(root)"} ${i.message}.`;
    const failed: BindingResult = { ...notBound, status: "failed", code: "BINDING_MISMATCH", detail: "The holder-bound presentation could not be read." };
    return { ...rep, presentationSha256: sha, format: BOUND_PRESENTATION_FORMAT, binding: failed, ...policyFor(failed) };
  }
  const p = parsed.data;
  const rawObj = raw as Record<string, unknown>;

  // Base checks: the /1 view of the same object (commitment object passed as received).
  const v1View = { format: PRESENTATION_FORMAT, id: rawObj.id, createdAt: rawObj.createdAt, commitment: rawObj.commitment, issuerKey: rawObj.issuerKey, disclosures: rawObj.disclosures, statusEvidence: rawObj.statusEvidence, notice: rawObj.notice };
  const base = await verifyPresentation(v1View, ctx);
  base.presentationSha256 = sha ?? base.presentationSha256;

  const binding: BindingResult = { status: "failed", code: "HOLDER_BOUND", detail: "", replayDetected: false, consumed: false, verifierId: p.challenge.verifierId, nonce: p.challenge.nonce, holderThumbprint: p.holderProof.holderThumbprint, expires: p.holderProof.expires };
  const fail = (code: BindingCode, detail: string) => {
    binding.status = "failed";
    binding.code = code;
    binding.detail = detail;
  };

  const c = p.commitment;
  const vm = parseVerificationMethod(c.proof.verificationMethod);
  const bvm = parseVerificationMethod(p.holderBinding.proof.verificationMethod);
  let issuerKey: CryptoKey | null = null;
  if (vm) {
    const dir = ctx.lookupIssuer ? await ctx.lookupIssuer(vm.thumbprint) : null;
    if (dir) issuerKey = (await importPublicJwk(dir.publicJwk)).key;
    else if ((await jwkThumbprint(p.issuerKey.jwk)) === vm.thumbprint) issuerKey = (await importPublicJwk(p.issuerKey.jwk)).key;
  }

  run: {
    if (!issuerKey || !vm) {
      fail("ISSUER_KEY_UNAVAILABLE", "The holder binding cannot be checked without the issuer key.");
      break run;
    }
    if (!bvm || bvm.thumbprint !== vm.thumbprint || p.holderBinding.issuer.id !== c.issuer.id) {
      fail("BINDING_SIGNATURE_INVALID", "The holder binding was not signed by the key that signed the commitment.");
      break run;
    }
    if (!(await verifyDocumentSignature(rawObj.holderBinding as HolderBinding, issuerKey))) {
      fail("BINDING_SIGNATURE_INVALID", "The issuer signature on the holder binding does not verify.");
      break run;
    }
    if (p.holderBinding.commitmentId !== c.id || p.holderBinding.commitmentRoot !== c.root || p.holderBinding.credentialId !== c.credentialId) {
      fail("BINDING_MISMATCH", "The holder binding belongs to a different commitment or credential.");
      break run;
    }
    let holderKey: CryptoKey;
    try {
      const imp = await importPublicJwk(p.holderBinding.holderKey.jwk);
      if (imp.thumbprint !== p.holderBinding.holderKey.thumbprint) throw new Error("thumbprint");
      holderKey = imp.key;
    } catch {
      fail("HOLDER_KEY_MISMATCH", "The bound holder key is malformed or does not match its thumbprint.");
      break run;
    }
    if (p.holderProof.holderThumbprint !== p.holderBinding.holderKey.thumbprint) {
      fail("HOLDER_KEY_MISMATCH", "The presentation was signed for a different holder key than the one the issuer bound to this credential.");
      break run;
    }
    const sigOk = await verifyBytes(holderKey, p.holderProof.proofValue, holderSigningInput(p));
    if (!sigOk) {
      fail("HOLDER_SIGNATURE_INVALID", "The holder signature does not verify: the disclosures, challenge or validity period were altered, or another key signed.");
      break run;
    }
    // Challenge and time checks (after the signature, so an attacker cannot burn challenges with junk).
    if (ctx.verifierId !== undefined && p.challenge.verifierId !== ctx.verifierId) {
      fail("VERIFIER_MISMATCH", `This presentation answers a challenge for “${p.challenge.verifierId}”, not for this verifier (“${ctx.verifierId}”).`);
      break run;
    }
    const t = now.getTime();
    if (Date.parse(p.holderProof.created) > t + BINDING_SKEW_MS || Date.parse(p.holderProof.created) < Date.parse(p.challenge.issuedAt) - BINDING_SKEW_MS) {
      fail("PRESENTATION_NOT_YET_VALID", "The presentation's creation time is outside the challenge window.");
      break run;
    }
    if (t > Date.parse(p.holderProof.expires)) {
      fail("PRESENTATION_EXPIRED", `The presentation expired at ${p.holderProof.expires}.`);
      break run;
    }
    if (ctx.challenges) {
      const rec = await ctx.challenges.get(p.challenge.nonce);
      if (!rec) {
        fail("CHALLENGE_UNKNOWN", "This verifier never issued the challenge in the presentation (or it was cleared).");
        break run;
      }
      if (rec.challenge.verifierId !== p.challenge.verifierId || rec.challenge.expiresAt !== p.challenge.expiresAt || rec.challenge.issuedAt !== p.challenge.issuedAt) {
        fail("CHALLENGE_ALTERED", "The challenge in the presentation differs from the one this verifier issued.");
        break run;
      }
      if (rec.consumedAt) {
        binding.replayDetected = true;
        fail("CHALLENGE_REUSED", `Replay detected: this challenge was already answered at ${rec.consumedAt}${rec.presentationId ? ` (presentation ${rec.presentationId})` : ""}.`);
        break run;
      }
      if (t > Date.parse(rec.challenge.expiresAt)) {
        fail("CHALLENGE_EXPIRED", `The challenge expired at ${rec.challenge.expiresAt}.`);
        break run;
      }
      if (!(await ctx.challenges.consume(p.challenge.nonce, p.id, now))) {
        binding.replayDetected = true;
        fail("CHALLENGE_REUSED", "Replay detected: the challenge was consumed by another check.");
        break run;
      }
      binding.consumed = true;
    } else if (t > Date.parse(p.challenge.expiresAt)) {
      fail("CHALLENGE_EXPIRED", `The challenge expired at ${p.challenge.expiresAt}.`);
      break run;
    }
    binding.status = "holder-bound";
    binding.code = "HOLDER_BOUND";
    binding.detail = ctx.challenges
      ? "The holder signed this verifier's fresh challenge with the key the issuer bound to this credential. The challenge is now recorded as used in this browser."
      : "The holder signed the challenge with the key the issuer bound to this credential. No challenge registry was consulted, so replay was not checked.";
  }

  // Fold into layers; the state still comes from resolveOverallState.
  const results: LayerResult[] = base.results.map((r) => ({ ...r }));
  const notes = { ...base.notes };
  const setLayer = (layer: LayerResult["layer"], outcome: LayerResult["outcome"], code: string, note: string) => {
    const i = results.findIndex((r) => r.layer === layer);
    results[i] = { layer, outcome, code };
    notes[layer] = note;
  };
  if (binding.status === "failed") {
    if (CRYPTO_FAILURES.includes(binding.code)) setLayer("authenticity", "fail", binding.code, `${binding.detail} (Issuer signature on the commitment: ${base.notes.authenticity ?? "not checked"})`);
    else if (binding.code === "ISSUER_KEY_UNAVAILABLE") {
      /* authenticity is already unavailable */
    } else setLayer("validity", "fail", binding.code, binding.detail);
  } else if (base.results.find((r) => r.layer === "authenticity")?.outcome === "pass") {
    notes.authenticity = `${base.notes.authenticity} Holder signature verified with the issuer-bound holder key.`;
  }
  return { ...base, results, notes, state: resolveOverallState(results), format: BOUND_PRESENTATION_FORMAT, binding, ...policyFor(binding) };
}
