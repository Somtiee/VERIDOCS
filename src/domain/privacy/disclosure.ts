/**
 * PrivacyPass: selective disclosure with a salted Merkle-tree commitment.
 * Normative specification: docs/PRIVACY_PASS.md (profile "veridocs-sd/1").
 *
 * This is NOT zero-knowledge. A verifier learns the disclosed values, the
 * issuer, the credential id, the commitment root, the number of committed
 * attributes and the positions of the disclosed leaves. Presentations made
 * from the same commitment are linkable.
 *
 * Building blocks (no new primitives):
 *   - attribute encoding  RFC 8785 JCS of ["veridocs-sd/1", salt, name, value]
 *   - salts               16 bytes from the Web Crypto CSPRNG, base64url
 *   - tree                RFC 9162 §2.1 (SHA-256, 0x00 leaf / 0x01 node prefixes)
 *   - root envelope       signed with the existing ECDSA P-256 / JCS envelope
 *                         (src/domain/credential/envelope.ts)
 */
import { z } from "zod";
import { canonicalBytes, canonicalize } from "@/lib/crypto/canonical";
import { sha256Hex } from "@/lib/crypto/digest";
import { bytesToHex } from "@/lib/crypto/encoding";
import { importPublicJwk, jwkThumbprint, PublicJwkSchema, randomToken, randomUrnUuid } from "@/lib/crypto/keys";
import { LifecycleRecordSchema, type LifecycleRecord, parseVerificationMethod, proofOptionsFor, signDocument, verifyDocumentSignature } from "@/domain/credential/envelope";
import { IssuerRefSchema, ProofSchema, type SignedCredential } from "@/domain/credential/schema";
import { CHECK_LAYERS, type CheckLayer, type LayerResult, resolveOverallState, TRUST_CODES, type VerificationState } from "@/domain/verification/status";
import { hashLeaf, type InclusionCheck, inclusionPath, MAX_LEAVES, MAX_PATH_LENGTH, rootFromLeafHashes, verifyInclusion } from "./merkle";

export const SD_VERSION = "veridocs-sd/1" as const;
export const COMMITMENT_TYPE = "VeridocsDisclosureCommitment" as const;
export const STATUS_ATTESTATION_TYPE = "VeridocsStatusAttestation" as const;
export const PRESENTATION_FORMAT = "veridocs-sd-presentation/1" as const;
export const TREE_ALGORITHM = "RFC9162-MTH" as const;
export const SALT_BYTES = 16;
export const NOTICE = "SYNTHETIC DEMO — NOT AN OFFICIAL DOCUMENT" as const;
export const MAX_PRESENTATION_BYTES = 512 * 1024;
/** Default verifier policy: status evidence older than this is stale. */
export const DEFAULT_STATUS_MAX_AGE_MS = 24 * 60 * 60 * 1000;
/** Tolerated clock difference for evidence dated slightly in the future. */
export const CLOCK_SKEW_MS = 5 * 60 * 1000;

// ------------------------------------------------------------------ schemas

const Urn = z.string().regex(/^urn:uuid:[0-9a-f-]{36}$/);
const IsoDateTime = z.iso.datetime({ offset: true });
const Hex32 = z.string().regex(/^[0-9a-f]{64}$/, "must be a lowercase hex SHA-256 digest");
export const SaltSchema = z.string().regex(/^[A-Za-z0-9_-]{22}$/, "must be 16 random bytes, base64url");
export const AttributeNameSchema = z.string().min(1).max(80).regex(/^(?:[a-z][a-zA-Z0-9]*(?:\.[a-zA-Z0-9]+)*|detail:[^\u0000-\u001f\u007f]{1,60})$/, "is not a valid attribute name");
export const AttributeValueSchema = z.string().min(1).max(300);

export const CommitmentSchema = z.strictObject({
  type: z.literal(COMMITMENT_TYPE),
  sdVersion: z.literal(SD_VERSION),
  id: Urn,
  credentialId: Urn,
  issuer: IssuerRefSchema,
  validFrom: IsoDateTime,
  validUntil: IsoDateTime.optional(),
  digestAlgorithm: z.literal("SHA-256"),
  treeAlgorithm: z.literal(TREE_ALGORITHM),
  leafCount: z.number().int().min(1).max(MAX_LEAVES),
  root: Hex32,
  createdAt: IsoDateTime,
  synthetic: z.literal(true),
  proof: ProofSchema,
});
export type Commitment = z.infer<typeof CommitmentSchema>;

export const StatusAttestationSchema = z.strictObject({
  type: z.literal(STATUS_ATTESTATION_TYPE),
  id: Urn,
  credentialId: Urn,
  issuer: z.string().url().max(2048),
  status: z.literal("not-revoked"),
  asOf: IsoDateTime,
  synthetic: z.literal(true),
  proof: ProofSchema,
});
export type StatusAttestation = z.infer<typeof StatusAttestationSchema>;

export const DisclosureSchema = z.strictObject({
  index: z.number().int().min(0).max(MAX_LEAVES - 1),
  name: AttributeNameSchema,
  value: AttributeValueSchema,
  salt: SaltSchema,
  path: z.array(Hex32).max(MAX_PATH_LENGTH),
});
export type Disclosure = z.infer<typeof DisclosureSchema>;

/**
 * The exported presentation. STRICT: there is no field in which an undisclosed
 * value or salt could travel, and unknown members are rejected on import.
 */
export const PresentationSchema = z.strictObject({
  format: z.literal(PRESENTATION_FORMAT),
  id: Urn,
  createdAt: IsoDateTime,
  commitment: CommitmentSchema,
  /** Convenience copy of the issuer PUBLIC key. Never trusted by itself. */
  issuerKey: z.strictObject({ jwk: PublicJwkSchema, thumbprint: z.string().regex(/^[A-Za-z0-9_-]{43}$/) }),
  disclosures: z.array(DisclosureSchema).min(1).max(MAX_LEAVES),
  statusEvidence: z.strictObject({
    revocations: z.array(LifecycleRecordSchema).max(20),
    attestation: StatusAttestationSchema.optional(),
  }),
  notice: z.literal(NOTICE),
});
export type Presentation = z.infer<typeof PresentationSchema>;

export const HolderAttributeSchema = z.strictObject({ index: z.number().int().min(0).max(MAX_LEAVES - 1), name: AttributeNameSchema, value: AttributeValueSchema, salt: SaltSchema });
export type HolderAttribute = z.infer<typeof HolderAttributeSchema>;

/** Holder-side secret material. Stays in this browser; never exported as a whole. */
export const HolderCommitmentSchema = z.strictObject({
  credentialId: Urn,
  issuerThumbprint: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  commitment: CommitmentSchema,
  attributes: z.array(HolderAttributeSchema).min(1).max(MAX_LEAVES),
  createdAt: IsoDateTime,
});
export type HolderCommitment = z.infer<typeof HolderCommitmentSchema>;

// --------------------------------------------------------------- attributes

export interface Attribute {
  name: string;
  value: string;
}

export const ATTRIBUTE_LABELS: Record<string, string> = {
  "holder.name": "Name",
  "holder.studentId": "Synthetic student identifier",
  institution: "Institution",
  qualification: "Qualification",
  "qualification.kind": "Credential kind",
  "qualification.level": "Level",
  "qualification.field": "Field of study",
  "graduation.year": "Graduation year",
  "graduation.date": "Award date",
  classification: "Academic classification",
};

export const attributeLabel = (name: string) => ATTRIBUTE_LABELS[name] ?? (name.startsWith("detail:") ? name.slice(7) : name);

/**
 * Canonical attribute set of a credential. Names are fixed (a registry, not
 * free text) except template detail rows, which become "detail:<label>".
 * A repeated detail label is disambiguated with " #2", " #3"… so that names
 * are always unique BEFORE they reach the commitment builder.
 */
export function attributesFromCredential(c: SignedCredential): Attribute[] {
  const s = c.credentialSubject;
  const a = s.achievement;
  const out: Attribute[] = [
    { name: "holder.name", value: s.name },
    { name: "holder.studentId", value: s.id },
    { name: "institution", value: c.issuer.name },
    { name: "qualification", value: a.title },
    { name: "qualification.kind", value: a.kind },
    { name: "graduation.year", value: a.awardedOn.slice(0, 4) },
    { name: "graduation.date", value: a.awardedOn },
  ];
  if (a.level) out.push({ name: "qualification.level", value: a.level });
  if (a.fieldOfStudy) out.push({ name: "qualification.field", value: a.fieldOfStudy });
  if (a.grade) out.push({ name: "classification", value: a.grade });
  const seen = new Map<string, number>();
  for (const d of a.details ?? []) {
    const label = d.label.trim().slice(0, 55);
    const n = (seen.get(label) ?? 0) + 1;
    seen.set(label, n);
    out.push({ name: `detail:${n === 1 ? label : `${label} #${n}`}`, value: d.value });
  }
  return out.filter((x) => x.value.trim().length > 0);
}

/** Canonical order: attribute names compared by UTF-16 code units (the order JCS uses for keys). */
export const compareNames = (x: string, y: string) => (x < y ? -1 : x > y ? 1 : 0);

/** Canonical leaf data: UTF-8 of RFC 8785 JCS of ["veridocs-sd/1", salt, name, value]. */
export function leafData(a: { name: string; value: string; salt: string }): Uint8Array {
  return canonicalBytes([SD_VERSION, a.salt, a.name, a.value]);
}
export const leafDataText = (a: { name: string; value: string; salt: string }) => canonicalize([SD_VERSION, a.salt, a.name, a.value]);

export class DuplicateAttributeError extends Error {
  constructor(name: string) {
    super(`Attribute "${name}" appears more than once; names in a commitment must be unique`);
    this.name = "DuplicateAttributeError";
  }
}
export class MissingAttributeError extends Error {
  constructor(name: string) {
    super(`Attribute "${name}" is not part of this commitment`);
    this.name = "MissingAttributeError";
  }
}

export const randomSalt = () => randomToken(SALT_BYTES);

/** Validates, sorts, salts and hashes the attributes; returns the leaves and the RFC 9162 root. */
export async function buildCommitmentTree(attrs: readonly Attribute[], salt: () => string = randomSalt): Promise<{ attributes: HolderAttribute[]; leafHashes: Uint8Array[]; root: string }> {
  if (attrs.length === 0) throw new Error("A commitment needs at least one attribute");
  if (attrs.length > MAX_LEAVES) throw new Error(`At most ${MAX_LEAVES} attributes`);
  const names = new Set<string>();
  for (const a of attrs) {
    AttributeNameSchema.parse(a.name);
    AttributeValueSchema.parse(a.value);
    if (names.has(a.name)) throw new DuplicateAttributeError(a.name);
    names.add(a.name);
  }
  const sorted = [...attrs].sort((x, y) => compareNames(x.name, y.name));
  const attributes = sorted.map((a, index) => HolderAttributeSchema.parse({ index, name: a.name, value: a.value, salt: salt() }));
  const leafHashes = await Promise.all(attributes.map((a) => hashLeaf(leafData(a))));
  return { attributes, leafHashes, root: bytesToHex(await rootFromLeafHashes(leafHashes)) };
}

const isoSeconds = (d: Date) => d.toISOString().replace(/\.\d{3}Z$/, "Z");

/** Issuer side: commit to a credential's attributes and sign the root envelope. */
export async function issueCommitment(input: {
  credential: SignedCredential;
  privateKey: CryptoKey;
  issuerThumbprint: string;
  now?: Date;
  salt?: () => string;
  /** Override for tests (e.g. deliberately malformed issuers). Defaults to the credential's canonical attributes. */
  attributes?: Attribute[];
}): Promise<HolderCommitment> {
  const now = input.now ?? new Date();
  const c = input.credential;
  const tree = await buildCommitmentTree(input.attributes ?? attributesFromCredential(c), input.salt);
  const createdAt = isoSeconds(now);
  const unsigned = {
    type: COMMITMENT_TYPE,
    sdVersion: SD_VERSION,
    id: randomUrnUuid(),
    credentialId: c.id,
    issuer: { id: c.issuer.id, name: c.issuer.name },
    validFrom: c.validFrom,
    ...(c.validUntil ? { validUntil: c.validUntil } : {}),
    digestAlgorithm: "SHA-256" as const,
    treeAlgorithm: TREE_ALGORITHM,
    leafCount: tree.attributes.length,
    root: tree.root,
    createdAt,
    synthetic: true as const,
  };
  const commitment = CommitmentSchema.parse(await signDocument(unsigned, input.privateKey, proofOptionsFor(c.issuer.id, input.issuerThumbprint, createdAt)));
  return HolderCommitmentSchema.parse({ credentialId: c.id, issuerThumbprint: input.issuerThumbprint, commitment, attributes: tree.attributes, createdAt });
}

/** Issuer side: a fresh, signed "not revoked as of" statement (comparable in purpose to an OCSP response; no conformance claimed). */
export async function signStatusAttestation(input: { credentialId: string; issuerId: string; issuerThumbprint: string; privateKey: CryptoKey; now?: Date }): Promise<StatusAttestation> {
  const asOf = isoSeconds(input.now ?? new Date());
  const doc = { type: STATUS_ATTESTATION_TYPE, id: randomUrnUuid(), credentialId: input.credentialId, issuer: input.issuerId, status: "not-revoked" as const, asOf, synthetic: true as const };
  return StatusAttestationSchema.parse(await signDocument(doc, input.privateKey, proofOptionsFor(input.issuerId, input.issuerThumbprint, asOf)));
}

// -------------------------------------------------------------- presentation

/**
 * Holder side: reveal exactly `names`. Output contains, per disclosed
 * attribute, its value, its salt and its inclusion path; nothing else from the
 * holder's secret material is copied.
 */
export async function createPresentation(
  holder: HolderCommitment,
  names: readonly string[],
  opts: { issuerKey: Presentation["issuerKey"]; revocations?: LifecycleRecord[]; attestation?: StatusAttestation; now?: Date },
): Promise<Presentation> {
  const wanted = [...new Set(names)];
  if (wanted.length === 0) throw new Error("Select at least one attribute to disclose");
  const byName = new Map(holder.attributes.map((a) => [a.name, a]));
  for (const n of wanted) if (!byName.has(n)) throw new MissingAttributeError(n);

  const ordered = [...holder.attributes].sort((x, y) => x.index - y.index);
  if (ordered.some((a, i) => a.index !== i) || ordered.length !== holder.commitment.leafCount) throw new Error("Holder secrets are inconsistent with the signed commitment (leaf indexes)");
  const leafHashes = await Promise.all(ordered.map((a) => hashLeaf(leafData(a))));
  if (bytesToHex(await rootFromLeafHashes(leafHashes)) !== holder.commitment.root) throw new Error("Holder secrets do not reproduce the signed root; they may be corrupted");

  const disclosures: Disclosure[] = [];
  for (const n of wanted) {
    const a = byName.get(n)!;
    disclosures.push({ index: a.index, name: a.name, value: a.value, salt: a.salt, path: (await inclusionPath(a.index, leafHashes)).map(bytesToHex) });
  }
  disclosures.sort((x, y) => x.index - y.index);

  return PresentationSchema.parse({
    format: PRESENTATION_FORMAT,
    id: randomUrnUuid(),
    createdAt: (opts.now ?? new Date()).toISOString(),
    commitment: holder.commitment,
    issuerKey: opts.issuerKey,
    disclosures,
    statusEvidence: { revocations: (opts.revocations ?? []).filter((r) => r.recordType === "revocation"), ...(opts.attestation ? { attestation: opts.attestation } : {}) },
    notice: NOTICE,
  });
}

// ------------------------------------------------------------- verification

export interface VerifyPresentationContext {
  now?: Date;
  /** Directory lookup: public key + local trust decision, or null if the key is not in the directory. */
  lookupIssuer?: (thumbprint: string) => Promise<{ publicJwk: unknown; trust: "trusted" | "untrusted" | "suspended" } | null>;
  /** Signed lifecycle records known locally for a credential id. */
  localLifecycle?: (credentialId: string) => Promise<unknown[]>;
  /** True when this browser holds the issuer's own records (and signing key) for this credential AND that key is the one that signed the root. */
  issuerRecordsLocal?: (credentialId: string, issuerThumbprint: string) => Promise<boolean>;
  /** Freshness limit for status attestations (default 24 h). */
  maxStatusAgeMs?: number;
  /** Verifier policy: attribute names that must be disclosed. Reported separately; never changes the state. */
  requiredAttributes?: string[];
}

export interface DisclosedAttributeResult {
  index: number;
  name: string;
  label: string;
  value: string;
  /** Canonical leaf data (JCS text) that was hashed. */
  leafData: string;
  inclusion: InclusionCheck;
}

export type StatusSource = "attestation" | "issuer-records" | "revocation-record" | "none";

export interface PresentationReport {
  state: VerificationState;
  results: LayerResult[];
  notes: Partial<Record<CheckLayer, string>>;
  presentation?: Presentation;
  disclosed: DisclosedAttributeResult[];
  withheldCount?: number;
  issuer?: { id: string; name: string; thumbprint: string; trust: "trusted" | "untrusted" | "suspended" | "unknown"; keySource: "directory" | "presentation" | "none" };
  status: { source: StatusSource; revocation?: LifecycleRecord; renewal?: LifecycleRecord; attestation?: StatusAttestation; attestationAgeMs?: number; ignored: number; maxAgeMs: number };
  policy?: { required: string[]; missing: string[]; satisfied: boolean };
  presentationSha256?: string;
  checkedAt: string;
}

export class MalformedPresentationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MalformedPresentationError";
  }
}

const humanAge = (ms: number) => (ms < 3_600_000 ? `${Math.max(0, Math.round(ms / 60_000))} min` : ms < 172_800_000 ? `${Math.round(ms / 3_600_000)} h` : `${Math.round(ms / 86_400_000)} days`);

/**
 * Verifies a presentation (text or parsed object). Each layer is computed
 * independently; the state comes only from resolveOverallState. Missing or
 * stale revocation evidence is reported as UNAVAILABLE, never as a pass.
 */
export async function verifyPresentation(input: string | unknown, ctx: VerifyPresentationContext = {}): Promise<PresentationReport> {
  const now = ctx.now ?? new Date();
  const maxAgeMs = ctx.maxStatusAgeMs ?? DEFAULT_STATUS_MAX_AGE_MS;
  const r = new Map<CheckLayer, LayerResult>();
  const notes: PresentationReport["notes"] = {};
  const set = (layer: CheckLayer, outcome: LayerResult["outcome"], code: string, note: string) => {
    r.set(layer, { layer, outcome, code });
    notes[layer] = note;
  };
  const base: Omit<PresentationReport, "state" | "results" | "notes"> = { disclosed: [], status: { source: "none", ignored: 0, maxAgeMs }, checkedAt: now.toISOString() };
  const finish = (extra: Partial<PresentationReport> = {}): PresentationReport => {
    for (const l of CHECK_LAYERS) if (!r.has(l)) set(l, "skipped", "NOT_EVALUATED", "Not evaluated because the presentation could not be read.");
    const results = CHECK_LAYERS.map((l) => r.get(l)!);
    return { ...base, ...extra, state: resolveOverallState(results), results, notes };
  };

  // 1. Structure ---------------------------------------------------------
  let raw: unknown = input;
  if (typeof input === "string") {
    // Size first: never hash or parse an oversized input.
    if (input.length > MAX_PRESENTATION_BYTES) {
      set("structure", "fail", "TOO_LARGE", "The presentation is larger than 512 KB.");
      return finish();
    }
    base.presentationSha256 = await sha256Hex(input);
    try {
      raw = JSON.parse(input);
    } catch {
      set("structure", "fail", "NOT_JSON", "The presentation is not valid JSON.");
      return finish();
    }
  }
  const parsed = PresentationSchema.safeParse(raw);
  if (!parsed.success) {
    const i = parsed.error.issues[0];
    set("structure", "fail", "SCHEMA", `Not a ${PRESENTATION_FORMAT} presentation: ${i.path.join(".") || "(root)"} ${i.message}.`);
    return finish();
  }
  const p = parsed.data;
  const rawObj = raw as { commitment: unknown; statusEvidence: { revocations: unknown[]; attestation?: unknown } };
  const c = p.commitment;
  base.presentation = p;
  base.withheldCount = Math.max(0, c.leafCount - p.disclosures.length);

  const idx = new Set<number>();
  const nm = new Set<string>();
  for (const d of p.disclosures) {
    if (idx.has(d.index)) {
      set("structure", "fail", "DUPLICATE_DISCLOSURE", `Leaf ${d.index} is disclosed more than once.`);
      return finish();
    }
    if (nm.has(d.name)) {
      set("structure", "fail", "DUPLICATE_ATTRIBUTE", `Attribute "${d.name}" is disclosed more than once. A valid commitment never contains the same name twice, so the presentation is rejected.`);
      return finish();
    }
    idx.add(d.index);
    nm.add(d.name);
    if (d.index >= c.leafCount) {
      set("structure", "fail", "INDEX_OUT_OF_RANGE", `Leaf index ${d.index} is outside the signed tree (${c.leafCount} leaves).`);
      return finish();
    }
  }
  const byIndex = [...p.disclosures].sort((x, y) => x.index - y.index);
  for (let i = 1; i < byIndex.length; i++) {
    if (compareNames(byIndex[i - 1].name, byIndex[i].name) >= 0) {
      set("structure", "fail", "ORDER_INCONSISTENT", `Leaves are committed in name order, but "${byIndex[i - 1].name}" (leaf ${byIndex[i - 1].index}) does not sort before "${byIndex[i].name}" (leaf ${byIndex[i].index}).`);
      return finish();
    }
  }
  set("structure", "pass", "OK", `Well-formed ${PRESENTATION_FORMAT} presentation (strict schema, ${p.disclosures.length} unique disclosure(s) in committed order).`);

  // 2. Integrity: Merkle inclusion of every disclosed attribute -------------
  const disclosed: DisclosedAttributeResult[] = [];
  for (const d of byIndex) {
    const inclusion = await verifyInclusion(d.index, c.leafCount, d.path, await hashLeaf(leafData(d)), c.root);
    disclosed.push({ index: d.index, name: d.name, label: attributeLabel(d.name), value: d.value, leafData: leafDataText(d), inclusion });
  }
  base.disclosed = disclosed;
  const bad = disclosed.filter((x) => !x.inclusion.ok);
  if (bad.length === 0) {
    set("integrity", "pass", "INCLUSION_VALID", `All ${disclosed.length} disclosed attribute(s) are included under the commitment root (RFC 9162 inclusion proofs, SHA-256).`);
  } else if (bad.some((x) => x.inclusion.failure !== "ROOT_MISMATCH")) {
    set("integrity", "fail", "MERKLE_PATH_INVALID", `The inclusion path for ${bad.map((x) => `"${x.name}"`).join(", ")} has the wrong shape for leaf ${bad[0].index} of a ${c.leafCount}-leaf tree.`);
  } else {
    set("integrity", "fail", "ROOT_MISMATCH", `${bad.map((x) => `"${x.name}"`).join(", ")} does not hash to the signed root: the value, salt or path was altered after the issuer committed to it.`);
  }

  // 3. Key resolution --------------------------------------------------------
  const vm = parseVerificationMethod(c.proof.verificationMethod);
  if (!vm || vm.issuerId !== c.issuer.id) {
    set("authenticity", "fail", "VERIFICATION_METHOD_MISMATCH", "The proof's verification method does not belong to the stated issuer.");
    return finish(policyOf(ctx, disclosed));
  }
  let key: CryptoKey | null = null;
  let keySource: "directory" | "presentation" | "none" = "none";
  const dir = ctx.lookupIssuer ? await ctx.lookupIssuer(vm.thumbprint) : null;
  if (dir) {
    key = (await importPublicJwk(dir.publicJwk)).key;
    keySource = "directory";
  } else if ((await jwkThumbprint(p.issuerKey.jwk)) === vm.thumbprint) {
    try {
      key = (await importPublicJwk(p.issuerKey.jwk)).key;
      keySource = "presentation";
    } catch {
      key = null;
    }
  }

  // 4. Authenticity: signature over the root envelope, as received ----------
  if (!key) {
    set("authenticity", "unavailable", "KEY_NOT_AVAILABLE", "The signing key is neither in your directory nor (validly) in the presentation.");
  } else {
    const ok = await verifyDocumentSignature(rawObj.commitment as Commitment, key);
    set(
      "authenticity",
      ok ? "pass" : "fail",
      ok ? "SIGNATURE_VALID" : "SIGNATURE_MISMATCH",
      ok
        ? "ECDSA P-256 signature verifies over the canonical (RFC 8785) commitment envelope, including the root."
        : "The issuer signature does not cover this commitment: the root or envelope was altered (for example a forged root), or a different key signed it.",
    );
  }

  // 5. Trust ------------------------------------------------------------------
  const trust = dir ? dir.trust : "unknown";
  if (trust === "trusted") set("trust", "pass", "ISSUER_TRUSTED", "The signing key is marked trusted in your local trust registry.");
  else if (trust === "unknown")
    set("trust", "fail", TRUST_CODES.UNKNOWN_ISSUER, keySource === "presentation" ? "The key came with the presentation but is not in your directory. A self-supplied key proves nothing about who the issuer is." : "This signing key is not in your directory.");
  else set("trust", "fail", TRUST_CODES.UNTRUSTED, `The key is in your directory but marked ${trust}.`);

  // 6. Status -----------------------------------------------------------------
  const status: PresentationReport["status"] = { source: "none", ignored: 0, maxAgeMs };
  if (!key) {
    set("status", "unavailable", "KEY_NOT_AVAILABLE", "Revocation evidence cannot be checked without the issuer key.");
  } else {
    const local = ctx.localLifecycle ? await ctx.localLifecycle(c.credentialId) : [];
    const seen = new Set<string>();
    for (const rec of [...local, ...rawObj.statusEvidence.revocations]) {
      const lp = LifecycleRecordSchema.safeParse(rec);
      if (!lp.success) {
        status.ignored++;
        continue;
      }
      if (seen.has(lp.data.id)) continue;
      seen.add(lp.data.id);
      const rvm = parseVerificationMethod(lp.data.proof.verificationMethod);
      const valid = lp.data.credentialId === c.credentialId && lp.data.issuer === c.issuer.id && rvm?.thumbprint === vm.thumbprint && (await verifyDocumentSignature(rec as LifecycleRecord, key));
      if (!valid) {
        status.ignored++;
        continue;
      }
      if (lp.data.recordType === "revocation") status.revocation = lp.data;
      else status.renewal = lp.data;
    }
    let attestation: StatusAttestation | undefined;
    if (rawObj.statusEvidence.attestation !== undefined && p.statusEvidence.attestation) {
      const a = p.statusEvidence.attestation;
      const avm = parseVerificationMethod(a.proof.verificationMethod);
      const valid =
        a.credentialId === c.credentialId &&
        a.issuer === c.issuer.id &&
        avm?.thumbprint === vm.thumbprint &&
        Date.parse(a.asOf) <= now.getTime() + CLOCK_SKEW_MS &&
        (await verifyDocumentSignature(rawObj.statusEvidence.attestation as StatusAttestation, key));
      if (valid) attestation = a;
      else status.ignored++;
    }
    const localIssuer = ctx.issuerRecordsLocal ? await ctx.issuerRecordsLocal(c.credentialId, vm.thumbprint) : false;
    if (status.revocation) {
      status.source = "revocation-record";
      set("status", "fail", "REVOKED", `Revoked by the issuer on ${status.revocation.createdAt.slice(0, 10)}: ${status.revocation.reason}`);
    } else if (attestation && now.getTime() - Date.parse(attestation.asOf) <= maxAgeMs) {
      status.source = "attestation";
      status.attestation = attestation;
      status.attestationAgeMs = Math.max(0, now.getTime() - Date.parse(attestation.asOf));
      set("status", "pass", "STATUS_CURRENT", `Issuer-signed status attestation says "not revoked" as of ${attestation.asOf} (${humanAge(status.attestationAgeMs)} old; limit ${humanAge(maxAgeMs)}).`);
    } else if (localIssuer) {
      status.source = "issuer-records";
      set("status", "pass", "ISSUER_RECORDS_LOCAL", "This browser holds the issuer's own lifecycle records for this credential, and none revokes it.");
    } else if (attestation) {
      status.attestation = attestation;
      status.attestationAgeMs = now.getTime() - Date.parse(attestation.asOf);
      set("status", "unavailable", "STATUS_STALE", `Revocation evidence is stale: the newest issuer-signed status is from ${attestation.asOf} (${humanAge(status.attestationAgeMs)} old; limit ${humanAge(maxAgeMs)}). Current revocation status is unknown.`);
    } else {
      set("status", "unavailable", "STATUS_UNKNOWN", "No current revocation evidence: the presentation carries no issuer-signed status attestation and this browser does not hold the issuer's records. Revocation status is unknown, not assumed clear.");
    }
    if (status.renewal && notes.status) notes.status += ` A newer version exists (${status.renewal.successorId ?? "linked"}).`;
    if (status.ignored && notes.status) notes.status += ` ${status.ignored} invalid, forged or unrelated status record(s) were ignored.`;
  }
  base.status = status;

  // 7. Validity window ---------------------------------------------------------
  const t = now.getTime();
  if (t < Date.parse(c.validFrom)) set("validity", "fail", "NOT_YET_VALID", `Not valid until ${c.validFrom}.`);
  else if (c.validUntil && t > Date.parse(c.validUntil)) set("validity", "fail", "EXPIRED", `Expired on ${c.validUntil.slice(0, 10)}.`);
  else set("validity", "pass", "IN_WINDOW", c.validUntil ? `Valid until ${c.validUntil.slice(0, 10)}.` : "No expiry date.");

  return finish({ issuer: { id: c.issuer.id, name: c.issuer.name, thumbprint: vm.thumbprint, trust, keySource }, ...policyOf(ctx, disclosed) });
}

function policyOf(ctx: VerifyPresentationContext, disclosed: DisclosedAttributeResult[]): Pick<PresentationReport, "policy"> {
  if (!ctx.requiredAttributes?.length) return {};
  const have = new Set(disclosed.filter((d) => d.inclusion.ok).map((d) => d.name));
  const missing = ctx.requiredAttributes.filter((n) => !have.has(n));
  return { policy: { required: [...ctx.requiredAttributes], missing, satisfied: missing.length === 0 } };
}

// ------------------------------------------------------- exposure & limits

export const SD_LIMITATIONS = [
  "Selective disclosure with salted Merkle proofs is not zero-knowledge: the verifier sees every disclosed value in full.",
  "Presentations are linkable. The credential id, the commitment root and the issuer signature are identical in every presentation made from the same commitment, so verifiers who compare notes can tell they concern the same credential.",
  "A valid proof shows the issuer committed to these attribute values. It does not show that the person presenting them is the person they describe. A holder-bound presentation (veridocs-sd-presentation/2) adds only that the presenter controls the holder key the issuer bound; it never proves anyone's legal identity.",
  "A plain presentation (veridocs-sd-presentation/1) is a bearer artefact and can be replayed by anyone who obtains a copy. A holder-bound one answers a one-time challenge, and reuse is detected only in the verifier browser that issued the challenge, not globally.",
  "The number of committed attributes and the positions of disclosed leaves are visible. Because leaves are sorted by name, positions hint at which attribute names exist.",
  "The signed envelope always shows the validity dates, which can reveal or narrow undisclosed attributes (for example, an issue date close to the graduation date).",
  "Revocation status is only as current as the newest issuer-signed evidence. Missing or stale evidence is reported as unknown, never as clear.",
  "Educational prototype using synthetic data; not audited and not conformant to SD-JWT, BBS or any W3C specification.",
] as const;

export interface ExposureSummary {
  total: number;
  disclosed: { name: string; label: string; value: string; index: number }[];
  withheld: { name: string; label: string }[];
  alwaysRevealed: { label: string; value: string; why: string }[];
}

/** What a verifier will learn from a presentation of `selected` (holder-side preview). */
export function exposureSummary(holder: HolderCommitment, selected: readonly string[], issuerThumbprint: string): ExposureSummary {
  const sel = new Set(selected);
  const c = holder.commitment;
  const disclosed = holder.attributes.filter((a) => sel.has(a.name)).map((a) => ({ name: a.name, label: attributeLabel(a.name), value: a.value, index: a.index }));
  return {
    total: holder.attributes.length,
    disclosed,
    withheld: holder.attributes.filter((a) => !sel.has(a.name)).map((a) => ({ name: a.name, label: attributeLabel(a.name) })),
    alwaysRevealed: [
      { label: "Issuer", value: `${c.issuer.name} · ${c.issuer.id}`, why: "Needed to find the key that checks the signature." },
      { label: "Issuer key thumbprint", value: issuerThumbprint, why: "Identifies the signing key (RFC 7638)." },
      { label: "Credential id", value: c.credentialId, why: "Binds revocation evidence to this credential. It is the same in every presentation: a correlation handle." },
      { label: "Commitment root", value: c.root, why: "Signed by the issuer. Identical in every presentation from this commitment: a correlation handle." },
      { label: "Validity dates", value: `${c.validFrom.slice(0, 10)} → ${c.validUntil?.slice(0, 10) ?? "no expiry"}`, why: "Part of the signed envelope. Dates can narrow undisclosed attributes such as the graduation year." },
      { label: "Committed attributes", value: `${c.leafCount} (tree size)`, why: "Part of the signed envelope." },
      { label: "Leaf positions", value: disclosed.map((d) => d.index).join(", ") || "—", why: "Needed to check each inclusion proof; positions follow name order." },
    ],
  };
}
