/**
 * Real verification engine. Every layer is computed; nothing is simulated.
 * Layers → state via resolveOverallState (src/domain/verification/status.ts).
 */
import { sha256Hex } from "@/lib/crypto/digest";
import { importPublicJwk, jwkThumbprint } from "@/lib/crypto/keys";
import { type CredentialPackage, LifecycleRecordSchema, type LifecycleRecord, parseVerificationMethod, verifyDocumentSignature } from "@/domain/credential/envelope";
import { SignedCredentialSchema, type SignedCredential } from "@/domain/credential/schema";
import { CHECK_LAYERS, type CheckLayer, type LayerResult, resolveOverallState, TRUST_CODES, type VerificationState } from "@/domain/verification/status";
import { getIssuer, getStatusList, getTrust, lifecycleFor, StorageUnavailableError } from "@/repositories/db";
import { listedRevocation, verifyStatusList } from "@/domain/lifecycle/status-list";

export interface VerifyInput {
  /** The credential object exactly as received (signature is checked over THIS, not a re-parsed copy). */
  rawCredential: unknown;
  document?: Uint8Array;
  embeddedKey?: CredentialPackage["issuerKey"];
  lifecycle?: unknown[];
  now?: Date;
}

export interface VerificationReport {
  state: VerificationState;
  results: LayerResult[];
  notes: Partial<Record<CheckLayer, string>>;
  credential?: SignedCredential;
  issuer?: { id: string; name: string; thumbprint: string; trust: "trusted" | "untrusted" | "suspended" | "unknown"; keySource: "directory" | "package" | "none" };
  lifecycle: { revocation?: LifecycleRecord; renewal?: LifecycleRecord; ignored: number };
  /**
   * Where the revocation answer came from. "record" = signed lifecycle record;
   * "list-current"/"list-stale"/"list-invalid" = the issuer's signed status list;
   * "none" = no evidence beyond the absence of a known revocation record.
   */
  statusEvidence?: { source: "record" | "list-current" | "list-stale" | "list-invalid" | "none"; listVersion?: number; nextUpdate?: string };
  documentDigest?: string;
  checkedAt: string;
}

export async function verifyCredential(input: VerifyInput): Promise<VerificationReport> {
  const now = input.now ?? new Date();
  const r = new Map<CheckLayer, LayerResult>();
  const notes: VerificationReport["notes"] = {};
  const set = (layer: CheckLayer, outcome: LayerResult["outcome"], code: string, note: string) => {
    r.set(layer, { layer, outcome, code });
    notes[layer] = note;
  };
  const report = (extra: Partial<VerificationReport> = {}): VerificationReport => {
    for (const l of CHECK_LAYERS) if (!r.has(l)) set(l, "skipped", "NOT_EVALUATED", "Not evaluated because an earlier check failed.");
    const results = CHECK_LAYERS.map((l) => r.get(l)!);
    return { state: resolveOverallState(results), results, notes, lifecycle: { ignored: 0 }, checkedAt: now.toISOString(), ...extra };
  };

  // 1. Structure
  const parsed = SignedCredentialSchema.safeParse(input.rawCredential);
  if (!parsed.success) {
    const i = parsed.error.issues[0];
    set("structure", "fail", "SCHEMA", `Not a valid veridocs-vc/1 signed credential: ${i.path.join(".") || "(root)"} ${i.message}.`);
    return report();
  }
  const c = parsed.data;
  set("structure", "pass", "OK", "Well-formed veridocs-vc/1 signed credential (strict schema).");

  // 2. Integrity (document fingerprint)
  let documentDigest: string | undefined;
  if (c.documentFingerprint && input.document) {
    documentDigest = await sha256Hex(input.document);
    const ok = documentDigest === c.documentFingerprint.digestHex && input.document.byteLength === c.documentFingerprint.byteLength;
    set("integrity", ok ? "pass" : "fail", ok ? "DOCUMENT_MATCH" : "DOCUMENT_MISMATCH", ok ? "The PDF is byte-for-byte the document the issuer fingerprinted." : "The PDF does not match the fingerprint inside the signed credential: it was modified or replaced.");
  } else if (c.documentFingerprint) {
    set("integrity", "pass", "DOCUMENT_NOT_SUPPLIED", "No PDF supplied; only the signed claims were checked. The document fingerprint is recorded but not compared.");
  } else {
    set("integrity", "pass", "CREDENTIAL_ONLY", "This credential has no attached document.");
  }

  // 3. Key resolution
  const vm = parseVerificationMethod(c.proof.verificationMethod);
  if (!vm || vm.issuerId !== c.issuer.id) {
    set("authenticity", "fail", "VERIFICATION_METHOD_MISMATCH", "The proof's verification method does not belong to the stated issuer.");
    return report({ credential: c, documentDigest });
  }
  let key: CryptoKey | null = null;
  let keySource: "directory" | "package" | "none" = "none";
  let issuerRec = null;
  try {
    issuerRec = await getIssuer(vm.thumbprint);
  } catch (e) {
    if (!(e instanceof StorageUnavailableError)) throw e;
  }
  if (issuerRec) {
    key = (await importPublicJwk(issuerRec.publicJwk)).key;
    keySource = "directory";
  } else if (input.embeddedKey) {
    const tp = await jwkThumbprint(input.embeddedKey.jwk);
    if (tp === vm.thumbprint) {
      try {
        key = (await importPublicJwk(input.embeddedKey.jwk)).key;
        keySource = "package";
      } catch {
        key = null;
      }
    }
  }

  // 4. Authenticity
  if (!key) {
    set("authenticity", "unavailable", "KEY_NOT_AVAILABLE", "The signing key is neither in your directory nor (validly) in the package.");
  } else {
    const ok = await verifyDocumentSignature(input.rawCredential as SignedCredential, key);
    set("authenticity", ok ? "pass" : "fail", ok ? "SIGNATURE_VALID" : "SIGNATURE_MISMATCH", ok ? "ECDSA P-256 signature verifies over the canonical (RFC 8785) claims." : "The signature does not match these claims: they were altered after signing, or signed by a different key.");
  }

  // 5. Trust (separate registry)
  const trust = issuerRec ? (await getTrust(vm.thumbprint))?.status ?? "untrusted" : "unknown";
  if (trust === "trusted") set("trust", "pass", "ISSUER_TRUSTED", "The signing key is marked trusted in your local trust registry.");
  else if (trust === "unknown") set("trust", "fail", TRUST_CODES.UNKNOWN_ISSUER, keySource === "package" ? "The key came with the package but is not in your directory. A self-supplied key proves nothing about who the issuer is." : "This signing key is not in your directory.");
  else set("trust", "fail", TRUST_CODES.UNTRUSTED, `The key is in your directory but marked ${trust}.`);

  // 6. Status: signed lifecycle records (local store ∪ package), each verified
  let ignored = 0;
  let revocation: LifecycleRecord | undefined;
  let renewal: LifecycleRecord | undefined;
  let statusEvidence: VerificationReport["statusEvidence"];
  if (!key) {
    set("status", "unavailable", "KEY_NOT_AVAILABLE", "Lifecycle records cannot be checked without the issuer key.");
  } else {
    let local: LifecycleRecord[] = [];
    try {
      local = await lifecycleFor(c.id);
    } catch (e) {
      if (!(e instanceof StorageUnavailableError)) throw e;
    }
    const seen = new Set<string>();
    for (const raw of [...local, ...(input.lifecycle ?? [])]) {
      const p = LifecycleRecordSchema.safeParse(raw);
      if (!p.success || seen.has(p.data.id)) {
        if (!p.success) ignored++;
        continue;
      }
      seen.add(p.data.id);
      const rvm = parseVerificationMethod(p.data.proof.verificationMethod);
      const valid =
        p.data.credentialId === c.id &&
        p.data.issuer === c.issuer.id &&
        rvm?.thumbprint === vm.thumbprint &&
        (await verifyDocumentSignature(raw as LifecycleRecord, key));
      if (!valid) {
        ignored++;
        continue;
      }
      if (p.data.recordType === "revocation") revocation = p.data;
      else renewal = p.data;
    }
    // Signed status list (latest accepted for this key), re-verified on every use.
    let list: Awaited<ReturnType<typeof verifyStatusList>> | null = null;
    let listInvalid = false;
    if (!revocation) {
      try {
        const stored = await getStatusList(vm.thumbprint);
        if (stored) {
          try {
            list = await verifyStatusList(stored.raw, { publicKey: key, thumbprint: vm.thumbprint, issuerId: c.issuer.id }, { now });
          } catch {
            listInvalid = true;
          }
        }
      } catch (e) {
        if (!(e instanceof StorageUnavailableError)) listInvalid = true;
      }
    }
    const listed = list ? listedRevocation(list.list, c.id) : undefined;
    if (revocation) {
      statusEvidence = { source: "record" };
      set("status", "fail", "REVOKED", `Revoked by the issuer on ${revocation.createdAt.slice(0, 10)}: ${revocation.reason}`);
    } else if (list && listed) {
      statusEvidence = { source: list.freshness === "current" ? "list-current" : "list-stale", listVersion: list.list.version, nextUpdate: list.list.nextUpdate };
      set("status", "fail", "REVOKED", `Listed as revoked on the issuer's signed status list v${list.list.version} (revoked ${listed.revokedAt.slice(0, 10)}: ${listed.reason}).`);
    } else if (renewal) {
      statusEvidence = { source: list ? (list.freshness === "current" ? "list-current" : "list-stale") : "record" };
      set("status", "pass", "SUPERSEDED", `Superseded by a newer version (${renewal.successorId}). This version is not revoked.`);
    } else if (list && list.freshness === "current") {
      statusEvidence = { source: "list-current", listVersion: list.list.version, nextUpdate: list.list.nextUpdate };
      set("status", "pass", "NOT_ON_STATUS_LIST", `Not on the issuer's signed status list v${list.list.version} (current until ${list.list.nextUpdate.slice(0, 16).replace("T", " ")} UTC).`);
    } else if (list) {
      statusEvidence = { source: "list-stale", listVersion: list.list.version, nextUpdate: list.list.nextUpdate };
      set("status", "unavailable", "STATUS_LIST_STALE", `The issuer's status list v${list.list.version} expired on ${list.list.nextUpdate.slice(0, 10)}. Import a newer list to confirm the status.`);
    } else if (listInvalid) {
      statusEvidence = { source: "list-invalid" };
      set("status", "unavailable", "STATUS_LIST_INVALID", "The stored status list for this issuer no longer verifies; revocation status cannot be confirmed. Re-import a signed list.");
    } else {
      statusEvidence = { source: "none" };
      set("status", "pass", "NO_REVOCATION_RECORD", "No valid revocation record is known to this browser or included in the package, and no signed status list is held for this issuer.");
    }
    if (ignored) notes.status += ` ${ignored} invalid or forged lifecycle record(s) were ignored.`;
  }

  // 7. Validity window
  const t = now.getTime();
  if (t < Date.parse(c.validFrom)) set("validity", "fail", "NOT_YET_VALID", `Not valid until ${c.validFrom}.`);
  else if (c.validUntil && t > Date.parse(c.validUntil)) set("validity", "fail", "EXPIRED", `Expired on ${c.validUntil.slice(0, 10)}.`);
  else set("validity", "pass", "IN_WINDOW", c.validUntil ? `Valid until ${c.validUntil.slice(0, 10)}.` : "No expiry date.");

  return report({
    credential: c,
    documentDigest,
    issuer: { id: c.issuer.id, name: c.issuer.name, thumbprint: vm.thumbprint, trust, keySource },
    lifecycle: { revocation, renewal, ignored },
    statusEvidence,
  });
}

/** Convenience: verify a parsed package (document and lifecycle records included). */
export async function verifyPackage(pkg: CredentialPackage, rawCredential: unknown, opts: { document?: Uint8Array; now?: Date } = {}) {
  const { base64UrlToBytes } = await import("@/lib/crypto/encoding");
  const document = opts.document ?? (pkg.document ? base64UrlToBytes(pkg.document.base64) : undefined);
  return verifyCredential({ rawCredential, document, embeddedKey: pkg.issuerKey, lifecycle: pkg.lifecycle, now: opts.now });
}

/** Records a verification event to the activity log. Call after verifyCredential/verifyPackage. */
export async function recordVerification(report: VerificationReport, label: string): Promise<void> {
  const { recordEvent } = await import("./activity");
  await recordEvent({
    kind: "credential-verified",
    summary: `Verified ${label}`,
    outcome: report.state,
    refs: report.credential ? { credentialId: report.credential.id, issuerThumbprint: report.issuer?.thumbprint } : undefined,
    at: new Date(report.checkedAt),
  });
}
