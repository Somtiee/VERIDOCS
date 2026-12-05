import { z } from "zod";

/**
 * VERIDOCS credential envelope, profile "veridocs-vc/1".
 * Structurally aligned with W3C VC Data Model 2.0 (Recommendation, 15 May 2025)
 * required properties: @context, type, issuer, credentialSubject, plus
 * validFrom/validUntil. NOT claimed as W3C-conformant: the proof is a
 * VERIDOCS-local profile (docs/CREDENTIAL_SCHEMA.md §0) and the JSON-LD
 * context is not dereferenced or expanded.
 *
 * All objects are STRICT: unknown members are rejected, so nothing can ride
 * along unsigned or unvalidated.
 */

export const VC_V2_CONTEXT = "https://www.w3.org/ns/credentials/v2" as const;
/** Local context identifier. Not dereferenced at runtime (no network). */
export const VERIDOCS_CONTEXT = "https://veridocs.vercel.app/contexts/veridocs-v1" as const;
export const VERIDOCS_PROFILE = "veridocs-vc/1" as const;
export const PROOF_TYPE = "VeridocsEcdsaP256JcsSignature" as const;

const IsoDateTime = z.iso.datetime({ offset: true });
const Url = z.string().url().max(2048);
export const UrnUuid = z.string().regex(/^urn:uuid:[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
/** Opaque QR reference: 16 random bytes, base64url. */
export const Reference = z.string().regex(/^[A-Za-z0-9_-]{22}$/);

export const TEMPLATE_IDS = ["university-degree", "academic-transcript", "professional-certification", "course-completion", "employment-verification"] as const;
export const TemplateIdSchema = z.enum(TEMPLATE_IDS);
export type TemplateId = z.infer<typeof TemplateIdSchema>;

export const IssuerRefSchema = z.strictObject({
  id: Url,
  name: z.string().min(1).max(200),
});

export const DetailSchema = z.strictObject({ label: z.string().min(1).max(60), value: z.string().min(1).max(200) });

export const AchievementSchema = z.strictObject({
  kind: z.enum([
    "degree",
    "diploma",
    "certificate",
    "transcript",
    "course-completion",
    "micro-credential",
    "professional-certification",
    "employment-verification",
  ]),
  title: z.string().min(1).max(300),
  level: z.string().max(100).optional(),
  fieldOfStudy: z.string().max(200).optional(),
  awardedOn: z.iso.date(),
  grade: z.string().max(50).optional(),
  /** Template-specific rows (modules, employer, role…). Synthetic only. */
  details: z.array(DetailSchema).max(30).optional(),
});

export const CredentialSubjectSchema = z.strictObject({
  /** Opaque holder identifier (urn:uuid). Never a government ID. */
  id: z.string().regex(/^urn:uuid:[0-9a-f-]{36}$/),
  name: z.string().min(1).max(200),
  achievement: AchievementSchema,
});

export const DocumentFingerprintSchema = z.strictObject({
  algorithm: z.literal("SHA-256"),
  digestHex: z.string().regex(/^[0-9a-f]{64}$/),
  mediaType: z.string().max(100),
  byteLength: z.number().int().nonnegative(),
});

export const CredentialStatusSchema = z.strictObject({
  type: z.literal("VeridocsStatusListEntry"),
  statusListId: Url,
  statusListIndex: z.number().int().nonnegative(),
});

export const ProofSchema = z.strictObject({
  type: z.literal(PROOF_TYPE),
  created: IsoDateTime,
  /** issuer.id + "#" + RFC 7638 JWK thumbprint of the P-256 public key */
  verificationMethod: z.string().min(1).max(2200),
  proofPurpose: z.literal("assertionMethod"),
  /** base64url(IEEE P1363 r||s), 64 bytes for P-256 */
  proofValue: z.string().regex(/^[A-Za-z0-9_-]{86}$/),
});

export const UnsignedCredentialSchema = z.strictObject({
  "@context": z.tuple([z.literal(VC_V2_CONTEXT), z.literal(VERIDOCS_CONTEXT)]),
  id: z.string().regex(/^urn:uuid:[0-9a-f-]{36}$/),
  type: z.tuple([z.literal("VerifiableCredential"), z.literal("VeridocsEducationalCredential")]),
  profile: z.literal(VERIDOCS_PROFILE),
  template: TemplateIdSchema.optional(),
  issuer: IssuerRefSchema,
  validFrom: IsoDateTime,
  validUntil: IsoDateTime.optional(),
  credentialSubject: CredentialSubjectSchema,
  documentFingerprint: DocumentFingerprintSchema.optional(),
  credentialStatus: CredentialStatusSchema.optional(),
  /** Opaque QR reference bound into the signed claims. */
  reference: Reference.optional(),
  /** Version chain (docs/CREDENTIAL_SCHEMA.md §6) */
  version: z.number().int().positive(),
  previousVersion: z.string().regex(/^urn:uuid:[0-9a-f-]{36}$/).optional(),
  /** Every VERIDOCS credential is synthetic/educational. Required and always true. */
  synthetic: z.literal(true),
});

export const SignedCredentialSchema = UnsignedCredentialSchema.extend({ proof: ProofSchema });

export type UnsignedCredential = z.infer<typeof UnsignedCredentialSchema>;
export type SignedCredential = z.infer<typeof SignedCredentialSchema>;
