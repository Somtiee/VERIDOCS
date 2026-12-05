/**
 * Signed envelopes, lifecycle records, packages and QR references.
 *
 * SIGNING INPUT (normative, docs/CREDENTIAL_SCHEMA.md §3):
 *   bytes = UTF-8( RFC8785-JCS( document with proof = { proof without proofValue } ) )
 *   signature = ECDSA P-256 / SHA-256 over bytes, IEEE P1363 r||s, base64url.
 * The proof metadata (type, created, verificationMethod, proofPurpose) is
 * therefore covered by the signature and cannot be swapped. The same rule is
 * used for credentials and lifecycle records.
 */
import { z } from "zod";
import { appOrigin } from "@/lib/app-origin";
import { canonicalBytes } from "@/lib/crypto/canonical";
import { PublicJwkSchema, signBytes, verifyBytes } from "@/lib/crypto/keys";
import { PROOF_TYPE, ProofSchema, Reference, SignedCredentialSchema, type SignedCredential, type UnsignedCredential } from "./schema";

export const PACKAGE_FORMAT = "veridocs-package/1" as const;
export const LIFECYCLE_TYPE = "VeridocsLifecycleRecord" as const;
/**
 * Verify page path; the reference is in the URL FRAGMENT, so it is never sent
 * to a server. The origin comes from `appOrigin()` (the deployment's own
 * origin), never from a hard-coded public domain.
 */
export const QR_PATH = "/verify#ref=" as const;

type Proof = z.infer<typeof ProofSchema>;
type ProofOptions = Omit<Proof, "proofValue">;

/** Exactly the bytes that are signed. Exported for tests and documentation. */
export function signingInput<T extends { proof?: unknown }>(doc: T, proofOptions: ProofOptions): Uint8Array {
  const { proof: _ignored, ...rest } = doc as T & { proof?: unknown };
  void _ignored;
  return canonicalBytes({ ...rest, proof: proofOptions });
}

export function proofOptionsFor(issuerId: string, thumbprint: string, created: string): ProofOptions {
  return { type: PROOF_TYPE, created, verificationMethod: `${issuerId}#${thumbprint}`, proofPurpose: "assertionMethod" };
}

export async function signDocument<T extends object>(doc: T, privateKey: CryptoKey, opts: ProofOptions): Promise<T & { proof: Proof }> {
  const proofValue = await signBytes(privateKey, signingInput(doc as T & { proof?: unknown }, opts));
  return { ...doc, proof: { ...opts, proofValue } };
}

/** Verifies the signature of a document carrying `proof`, over the ORIGINAL object (not a re-parsed copy). */
export async function verifyDocumentSignature(doc: { proof: Proof }, publicKey: CryptoKey): Promise<boolean> {
  const { proofValue, ...opts } = doc.proof;
  return verifyBytes(publicKey, proofValue, signingInput(doc, opts));
}

export function signCredential(c: UnsignedCredential, privateKey: CryptoKey, issuerThumbprint: string, created: string): Promise<SignedCredential> {
  return signDocument(c, privateKey, proofOptionsFor(c.issuer.id, issuerThumbprint, created)) as Promise<SignedCredential>;
}

/** Splits "https://issuer.example/x#<thumbprint>" → { issuerId, thumbprint }. */
export function parseVerificationMethod(vm: string): { issuerId: string; thumbprint: string } | null {
  const i = vm.lastIndexOf("#");
  if (i < 1) return null;
  const thumbprint = vm.slice(i + 1);
  if (!/^[A-Za-z0-9_-]{43}$/.test(thumbprint)) return null;
  return { issuerId: vm.slice(0, i), thumbprint };
}

// ---------------------------------------------------------------- lifecycle

export const LifecycleRecordSchema = z.strictObject({
  type: z.literal(LIFECYCLE_TYPE),
  id: z.string().regex(/^urn:uuid:[0-9a-f-]{36}$/),
  recordType: z.enum(["revocation", "renewal"]),
  credentialId: z.string().regex(/^urn:uuid:[0-9a-f-]{36}$/),
  issuer: z.string().url().max(2048),
  createdAt: z.iso.datetime({ offset: true }),
  reason: z.string().min(1).max(200),
  /** For renewals: the new version that replaces this credential. */
  successorId: z.string().regex(/^urn:uuid:[0-9a-f-]{36}$/).optional(),
  synthetic: z.literal(true),
  proof: ProofSchema,
});
export type LifecycleRecord = z.infer<typeof LifecycleRecordSchema>;

// ------------------------------------------------------------------ package

export const PackageSchema = z.strictObject({
  format: z.literal(PACKAGE_FORMAT),
  credential: SignedCredentialSchema,
  /** Convenience copy of the issuer's PUBLIC key. Never trusted by itself: trust comes from the local registry. */
  issuerKey: z.strictObject({ jwk: PublicJwkSchema, thumbprint: z.string().regex(/^[A-Za-z0-9_-]{43}$/) }),
  document: z
    .strictObject({
      mediaType: z.literal("application/pdf"),
      filename: z.string().min(1).max(200),
      base64: z.string().max(14_000_000),
    })
    .optional(),
  lifecycle: z.array(LifecycleRecordSchema).max(50),
  exportedAt: z.iso.datetime({ offset: true }),
  notice: z.literal("SYNTHETIC DEMO — NOT AN OFFICIAL DOCUMENT"),
});
export type CredentialPackage = z.infer<typeof PackageSchema>;

export const MAX_PACKAGE_BYTES = 15 * 1024 * 1024;

export class MalformedPackageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MalformedPackageError";
  }
}

/** Parses package text. Keeps the ORIGINAL credential object for signature checks. */
export function parsePackage(text: string): { pkg: CredentialPackage; rawCredential: unknown } {
  if (text.length > MAX_PACKAGE_BYTES) throw new MalformedPackageError("Package is larger than 15 MB");
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new MalformedPackageError("Package is not valid JSON");
  }
  const r = PackageSchema.safeParse(raw);
  if (!r.success) {
    const i = r.error.issues[0];
    throw new MalformedPackageError(`Package does not match ${PACKAGE_FORMAT}: ${i.path.join(".") || "(root)"} ${i.message}`);
  }
  return { pkg: r.data, rawCredential: (raw as { credential: unknown }).credential };
}

// ---------------------------------------------------------------------- QR

/** QR payload: this deployment's verify URL with an opaque reference in the fragment. No names, grades or IDs. */
export function qrPayload(reference: string, origin: string = appOrigin()): string {
  if (!Reference.safeParse(reference).success) throw new Error("Invalid reference");
  return `${new URL(origin).origin}${QR_PATH}${reference}`;
}

export function parseReference(input: string): string | null {
  const m = input.trim().match(/(?:#|^|[?&])ref=([A-Za-z0-9_-]{22})(?:$|&)/) ?? input.trim().match(/^([A-Za-z0-9_-]{22})$/);
  return m ? m[1] : null;
}
