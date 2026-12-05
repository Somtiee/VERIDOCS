/**
 * Policy condition registry (veridocs-policy/1). A condition is a named
 * Boolean INPUT to the circuit. Cryptographic conditions are computed by the
 * verification engine (Web Crypto ECDSA P-256, SHA-256, RFC 8785) before the
 * circuit runs; the circuit only combines their results and never claims to
 * perform signature or hash verification itself.
 */
import { z } from "zod";
import { AchievementSchema } from "@/domain/credential/schema";
import { attributeLabel } from "@/domain/privacy/disclosure";

export const ACHIEVEMENT_KINDS = AchievementSchema.shape.kind.options;
export type AchievementKind = (typeof ACHIEVEMENT_KINDS)[number];

export const ACCEPTED_PROFILES = ["veridocs-vc/1", "veridocs-sd/1"] as const;

const NoParams = z.strictObject({});
const AttrName = z.string().min(1).max(64).regex(/^(holder\.name|holder\.studentId|institution|qualification|qualification\.kind|qualification\.level|qualification\.field|graduation\.year|graduation\.date|classification|detail:[^\u0000-\u001f]{1,60})$/);

export const ConditionSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("signature.valid"), params: NoParams }),
  z.strictObject({ type: z.literal("issuer.trusted"), params: NoParams }),
  z.strictObject({ type: z.literal("document.fingerprint.valid"), params: NoParams }),
  z.strictObject({ type: z.literal("credential.notExpired"), params: NoParams }),
  z.strictObject({ type: z.literal("credential.notRevoked"), params: NoParams }),
  z.strictObject({
    type: z.literal("qualification.required"),
    params: z.strictObject({
      kinds: z.array(z.enum(ACHIEVEMENT_KINDS)).min(1).max(8),
      levels: z.array(z.string().min(1).max(100)).min(1).max(8).optional(),
      fieldContains: z.string().min(1).max(100).optional(),
    }),
  }),
  z.strictObject({ type: z.literal("attribute.disclosed"), params: z.strictObject({ name: AttrName }) }),
  z.strictObject({
    type: z.literal("credential.version"),
    params: z.strictObject({ profiles: z.array(z.enum(ACCEPTED_PROFILES)).min(1).max(2), minVersion: z.number().int().min(1).max(1000).optional() }),
  }),
]);
export type Condition = z.infer<typeof ConditionSchema>;
export type ConditionType = Condition["type"];
export const CONDITION_TYPES = ConditionSchema.options.map((o) => o.shape.type.value) as ConditionType[];

export interface ConditionMeta {
  label: string;
  short: string;
  group: "Cryptographic evidence" | "Trust and lifecycle" | "Claims";
  /** Who computes the input. */
  computedBy: string;
  description: string;
  defaults: Condition;
}

export const CONDITION_META: Record<ConditionType, ConditionMeta> = {
  "signature.valid": {
    label: "Valid issuer signature",
    short: "Signature valid",
    group: "Cryptographic evidence",
    computedBy: "Verification engine: ECDSA P-256 over RFC 8785 JCS (authenticity layer)",
    description: "TRUE only when the engine verified the issuer signature. The circuit does not verify signatures.",
    defaults: { type: "signature.valid", params: {} },
  },
  "issuer.trusted": {
    label: "Trusted issuer",
    short: "Issuer trusted",
    group: "Trust and lifecycle",
    computedBy: "Verification engine: local trust registry (trust layer)",
    description: "TRUE when the signing key is marked trusted in this browser's trust registry.",
    defaults: { type: "issuer.trusted", params: {} },
  },
  "document.fingerprint.valid": {
    label: "Valid document fingerprint",
    short: "Fingerprint matches",
    group: "Cryptographic evidence",
    computedBy: "Verification engine: SHA-256 of the supplied PDF (integrity layer)",
    description: "TRUE only when a PDF was supplied and its SHA-256 matches the signed fingerprint. UNKNOWN when no PDF was compared. A matching hash alone is not proof of authenticity.",
    defaults: { type: "document.fingerprint.valid", params: {} },
  },
  "credential.notExpired": {
    label: "Credential not expired",
    short: "Within validity period",
    group: "Trust and lifecycle",
    computedBy: "Verification engine: validFrom / validUntil (validity layer)",
    description: "TRUE when the check time is inside the signed validity window.",
    defaults: { type: "credential.notExpired", params: {} },
  },
  "credential.notRevoked": {
    label: "Credential not revoked",
    short: "Not revoked",
    group: "Trust and lifecycle",
    computedBy: "Verification engine: signed lifecycle records or status attestation (status layer)",
    description: "FALSE when a valid revocation is known. UNKNOWN when revocation evidence is missing or stale: never treated as a pass.",
    defaults: { type: "credential.notRevoked", params: {} },
  },
  "qualification.required": {
    label: "Required qualification",
    short: "Qualification",
    group: "Claims",
    computedBy: "Policy engine: reads the signed (or disclosed) qualification claims",
    description: "TRUE when the authenticated qualification kind (and optional level / field) matches. UNKNOWN if the claims are not authenticated or not disclosed.",
    defaults: { type: "qualification.required", params: { kinds: ["degree"] } },
  },
  "attribute.disclosed": {
    label: "Required disclosed attribute",
    short: "Attribute disclosed",
    group: "Claims",
    computedBy: "Verification engine: Merkle inclusion proof (PrivacyPass) or full signed credential",
    description: "TRUE when the attribute is present and proven by the issuer's signature (full credential) or by a valid inclusion proof (PrivacyPass).",
    defaults: { type: "attribute.disclosed", params: { name: "institution" } },
  },
  "credential.version": {
    label: "Accepted credential version",
    short: "Accepted version",
    group: "Claims",
    computedBy: "Policy engine: reads the signed profile and version number",
    description: "TRUE when the credential profile is accepted and its version number meets the minimum.",
    defaults: { type: "credential.version", params: { profiles: ["veridocs-vc/1"] } },
  },
};

const KIND_LABEL: Record<AchievementKind, string> = {
  degree: "degree",
  diploma: "diploma",
  certificate: "certificate",
  transcript: "transcript",
  "course-completion": "course completion",
  "micro-credential": "micro-credential",
  "professional-certification": "professional certification",
  "employment-verification": "employment verification",
};
export const kindLabel = (k: AchievementKind) => KIND_LABEL[k];

const orList = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} or ${xs[xs.length - 1]}`);

/** Plain-English description of one condition, used in the policy text, explanations and reports. */
export function describeCondition(c: Condition): string {
  switch (c.type) {
    case "qualification.required": {
      const p = c.params;
      let s = `Qualification is a ${orList(p.kinds.map(kindLabel))}`;
      if (p.levels) s += ` at level ${orList(p.levels)}`;
      if (p.fieldContains) s += ` in a field containing “${p.fieldContains}”`;
      return s;
    }
    case "attribute.disclosed":
      return `“${attributeLabel(c.params.name)}” is disclosed and proven`;
    case "credential.version":
      return `Profile is ${orList([...c.params.profiles])}${c.params.minVersion ? ` with version ≥ ${c.params.minVersion}` : ""}`;
    default:
      return CONDITION_META[c.type].label;
  }
}
