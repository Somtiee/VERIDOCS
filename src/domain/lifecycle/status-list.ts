/**
 * Signed revocation status lists (`veridocs-status-list/1`).
 *
 * An issuer publishes ONE list per signing key: every credential id it has
 * revoked, a monotonically increasing `version`, and a `nextUpdate` after which
 * the list is stale. The list is signed with the issuer's ECDSA P-256 key via
 * the same JCS envelope as credentials (src/domain/credential/envelope.ts).
 *
 * Inspired by revocation lists in general (CRLs, W3C Bitstring Status List) but
 * NOT conformant to either: it is a plain signed list of ids, sized for a
 * synthetic educational demo. No conformance is claimed.
 *
 * Evidence classes (kept separate on purpose):
 *   current      signature valid, signed by the expected key, now < nextUpdate
 *   stale        signature valid but now ≥ nextUpdate (do not rely on "not listed")
 *   invalid      malformed, wrong key, bad signature, rollback, or future-dated
 *   unavailable  no list known for this issuer
 */
import { z } from "zod";
import { parseVerificationMethod, proofOptionsFor, signDocument, verifyDocumentSignature } from "@/domain/credential/envelope";
import { ProofSchema } from "@/domain/credential/schema";

export const STATUS_LIST_FORMAT = "veridocs-status-list/1" as const;
export const MAX_STATUS_LIST_BYTES = 1024 * 1024;
export const MAX_STATUS_LIST_ENTRIES = 10_000;
/** Default validity of a freshly signed list. */
export const DEFAULT_STATUS_LIST_TTL_MS = 7 * 24 * 60 * 60 * 1000;
/** Tolerated clock difference for lists dated slightly in the future. */
export const STATUS_LIST_SKEW_MS = 5 * 60 * 1000;

const Urn = z.string().regex(/^urn:uuid:[0-9a-f-]{36}$/);
const IsoDateTime = z.iso.datetime({ offset: true });

export const StatusListEntrySchema = z.strictObject({
  credentialId: Urn,
  revokedAt: IsoDateTime,
  reason: z.string().min(1).max(200),
});
export type StatusListEntry = z.infer<typeof StatusListEntrySchema>;

export const StatusListSchema = z.strictObject({
  format: z.literal(STATUS_LIST_FORMAT),
  id: Urn,
  issuer: z.strictObject({ id: z.string().url().max(2048), name: z.string().min(1).max(200) }),
  /** Thumbprint (RFC 7638) of the key whose revocations this list covers. Must equal the signing key. */
  keyThumbprint: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  version: z.number().int().min(1).max(1_000_000_000),
  issuedAt: IsoDateTime,
  nextUpdate: IsoDateTime,
  revoked: z.array(StatusListEntrySchema).max(MAX_STATUS_LIST_ENTRIES),
  synthetic: z.literal(true),
  proof: ProofSchema,
});
export type StatusList = z.infer<typeof StatusListSchema>;

export type StatusListFreshness = "current" | "stale";

export class InvalidStatusListError extends Error {
  constructor(
    message: string,
    readonly code: "MALFORMED" | "TOO_LARGE" | "NOT_JSON" | "KEY_MISMATCH" | "SIGNATURE_INVALID" | "DUPLICATE_ENTRY" | "FUTURE_DATED" | "BAD_WINDOW" | "ROLLBACK" | "UNKNOWN_ISSUER",
  ) {
    super(message);
    this.name = "InvalidStatusListError";
  }
}

const isoSeconds = (d: Date) => d.toISOString().replace(/\.\d{3}Z$/, "Z");

export async function signStatusList(input: {
  issuer: { id: string; name: string };
  keyThumbprint: string;
  privateKey: CryptoKey;
  version: number;
  revoked: StatusListEntry[];
  now?: Date;
  ttlMs?: number;
  id: string;
}): Promise<StatusList> {
  const now = input.now ?? new Date();
  const issuedAt = isoSeconds(now);
  const revoked = [...input.revoked].sort((a, b) => (a.credentialId < b.credentialId ? -1 : a.credentialId > b.credentialId ? 1 : 0));
  const doc = {
    format: STATUS_LIST_FORMAT,
    id: input.id,
    issuer: input.issuer,
    keyThumbprint: input.keyThumbprint,
    version: input.version,
    issuedAt,
    nextUpdate: isoSeconds(new Date(now.getTime() + (input.ttlMs ?? DEFAULT_STATUS_LIST_TTL_MS))),
    revoked,
    synthetic: true as const,
  };
  return StatusListSchema.parse(await signDocument(doc, input.privateKey, proofOptionsFor(input.issuer.id, input.keyThumbprint, issuedAt)));
}

/** Parses untrusted text. Size-limited; strict schema; keeps the original object for the signature check. */
export function parseStatusList(text: string): { list: StatusList; raw: unknown } {
  if (text.length > MAX_STATUS_LIST_BYTES) throw new InvalidStatusListError("Status list is larger than 1 MB", "TOO_LARGE");
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new InvalidStatusListError("Status list is not valid JSON", "NOT_JSON");
  }
  return { list: parseStatusListObject(raw), raw };
}

export function parseStatusListObject(raw: unknown): StatusList {
  const r = StatusListSchema.safeParse(raw);
  if (!r.success) {
    const i = r.error.issues[0];
    throw new InvalidStatusListError(`Not a ${STATUS_LIST_FORMAT} document: ${i.path.join(".") || "(root)"} ${i.message}`, "MALFORMED");
  }
  return r.data;
}

/**
 * Full verification of a list against the expected issuer key. Throws
 * InvalidStatusListError for anything that must not be relied on.
 * `previousVersion` enables rollback detection (a lower or equal version with
 * different content is refused; the same version is accepted only if identical).
 */
export async function verifyStatusList(
  raw: unknown,
  expected: { publicKey: CryptoKey; thumbprint: string; issuerId?: string },
  opts: { now?: Date; previous?: { version: number; id: string } } = {},
): Promise<{ list: StatusList; freshness: StatusListFreshness }> {
  const list = parseStatusListObject(raw);
  const now = (opts.now ?? new Date()).getTime();
  const vm = parseVerificationMethod(list.proof.verificationMethod);
  if (!vm || vm.thumbprint !== expected.thumbprint || list.keyThumbprint !== expected.thumbprint || vm.issuerId !== list.issuer.id || (expected.issuerId && expected.issuerId !== list.issuer.id)) {
    throw new InvalidStatusListError("The list is not signed by the issuer key it claims to cover.", "KEY_MISMATCH");
  }
  if (!(await verifyDocumentSignature(raw as StatusList, expected.publicKey))) throw new InvalidStatusListError("The status list signature does not verify: it was altered or signed by another key.", "SIGNATURE_INVALID");
  const ids = new Set<string>();
  for (const e of list.revoked) {
    if (ids.has(e.credentialId)) throw new InvalidStatusListError(`Credential ${e.credentialId} appears twice.`, "DUPLICATE_ENTRY");
    ids.add(e.credentialId);
  }
  const issued = Date.parse(list.issuedAt);
  const next = Date.parse(list.nextUpdate);
  if (next <= issued) throw new InvalidStatusListError("nextUpdate must be after issuedAt.", "BAD_WINDOW");
  if (issued > now + STATUS_LIST_SKEW_MS) throw new InvalidStatusListError("The list is dated in the future.", "FUTURE_DATED");
  if (opts.previous) {
    if (list.version < opts.previous.version || (list.version === opts.previous.version && list.id !== opts.previous.id)) {
      throw new InvalidStatusListError(`Version ${list.version} is not newer than the accepted version ${opts.previous.version} (possible rollback).`, "ROLLBACK");
    }
  }
  return { list, freshness: now < next ? "current" : "stale" };
}

/** Freshness of an already-accepted list at a given time. */
export const freshnessAt = (list: Pick<StatusList, "nextUpdate">, now: Date = new Date()): StatusListFreshness => (now.getTime() < Date.parse(list.nextUpdate) ? "current" : "stale");

export const listedRevocation = (list: StatusList, credentialId: string) => list.revoked.find((e) => e.credentialId === credentialId);
