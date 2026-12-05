/**
 * Issuer directory import/export (veridocs-issuer-directory/1).
 *
 * Export: PUBLIC keys only (plus each key's latest signed status list, if held).
 * Private keys are non-extractable and are never part of any export.
 *
 * Import: strict schema, size and count limits; every JWK is re-validated and
 * its RFC 7638 thumbprint recomputed; duplicates and conflicts are reported;
 * status lists are verified against the imported key. Imported issuers are
 * ALWAYS added as "untrusted" — trust stays an explicit user decision.
 */
import { z } from "zod";
import { InvalidStatusListError, verifyStatusList } from "@/domain/lifecycle/status-list";
import { importPublicJwk, PublicJwkSchema } from "@/lib/crypto/keys";
import { getIssuer, getStatusList, listIssuers, listStatusLists, putIssuer, putStatusList, putTrust } from "@/repositories/db";
import { recordEvent } from "./activity";

export const DIRECTORY_FORMAT = "veridocs-issuer-directory/1" as const;
export const MAX_DIRECTORY_BYTES = 2 * 1024 * 1024;
export const MAX_DIRECTORY_ENTRIES = 500;

const IssuerIdSchema = z
  .string()
  .max(300)
  .refine((v) => {
    try {
      const u = new URL(v);
      return u.protocol === "https:" && /\.example$/.test(u.hostname) && !u.username && !u.password;
    } catch {
      return false;
    }
  }, "issuerId must be an https:// URL on a reserved .example domain");

const DirectoryEntrySchema = z.strictObject({
  name: z.string().min(1).max(160).regex(/\((fictional|synthetic)\)$/, "names must be labelled (fictional) or (synthetic)"),
  issuerId: IssuerIdSchema,
  thumbprint: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  publicJwk: PublicJwkSchema,
  statusList: z.unknown().optional(),
});

export const IssuerDirectorySchema = z.strictObject({
  format: z.literal(DIRECTORY_FORMAT),
  exportedAt: z.iso.datetime({ offset: true }),
  synthetic: z.literal(true),
  issuers: z.array(DirectoryEntrySchema).max(MAX_DIRECTORY_ENTRIES),
});
export type IssuerDirectory = z.infer<typeof IssuerDirectorySchema>;

export class InvalidDirectoryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidDirectoryError";
  }
}

export async function exportDirectory(opts: { thumbprints?: string[]; now?: Date } = {}): Promise<{ filename: string; json: string; count: number }> {
  const now = opts.now ?? new Date();
  const [iss, lists] = await Promise.all([listIssuers(), listStatusLists()]);
  const listBy = new Map(lists.items.map((l) => [l.keyThumbprint, l.raw]));
  const chosen = iss.items.filter((i) => !opts.thumbprints || opts.thumbprints.includes(i.thumbprint));
  const body: IssuerDirectory = {
    format: DIRECTORY_FORMAT,
    exportedAt: now.toISOString(),
    synthetic: true,
    issuers: chosen.map((i) => ({ name: i.name, issuerId: i.issuerId, thumbprint: i.thumbprint, publicJwk: i.publicJwk, ...(listBy.has(i.thumbprint) ? { statusList: listBy.get(i.thumbprint) } : {}) })),
  };
  IssuerDirectorySchema.parse(body);
  await recordEvent({ kind: "directory-exported", summary: `Exported ${body.issuers.length} public issuer key(s)`, at: now });
  return { filename: `veridocs-issuer-directory-${now.toISOString().slice(0, 10)}.json`, json: JSON.stringify(body, null, 2), count: body.issuers.length };
}

export type ImportOutcome =
  | { thumbprint: string; name: string; action: "add"; statusList?: "accepted" | "rejected"; statusListReason?: string; note?: string }
  | { thumbprint: string; name: string; action: "skip-existing"; note: string }
  | { thumbprint: string; name: string; action: "conflict"; note: string }
  | { thumbprint: string; name: string; action: "invalid"; note: string };

export interface ImportPlan {
  outcomes: ImportOutcome[];
  counts: { add: number; skip: number; conflict: number; invalid: number };
}

/**
 * Validates a directory file and computes what an import would do. With
 * `apply: true`, writes the "add" entries (untrusted) and their verified status lists.
 */
export async function importDirectory(text: string, opts: { apply?: boolean; now?: Date } = {}): Promise<ImportPlan> {
  const now = opts.now ?? new Date();
  if (text.length > MAX_DIRECTORY_BYTES) throw new InvalidDirectoryError("The directory file is larger than 2 MB.");
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new InvalidDirectoryError("The file is not valid JSON.");
  }
  const parsed = IssuerDirectorySchema.safeParse(raw);
  if (!parsed.success) {
    const i = parsed.error.issues[0];
    throw new InvalidDirectoryError(`Not a ${DIRECTORY_FORMAT} file: ${i?.path.join(".") || "(root)"} ${i?.message ?? ""}`.trim());
  }
  const existing = (await listIssuers()).items;
  const seen = new Set<string>();
  const outcomes: ImportOutcome[] = [];
  const toWrite: { entry: IssuerDirectory["issuers"][number]; jwk: z.infer<typeof PublicJwkSchema>; list?: { raw: unknown; parsed: Awaited<ReturnType<typeof verifyStatusList>>["list"] } }[] = [];

  for (const e of parsed.data.issuers) {
    let jwk: z.infer<typeof PublicJwkSchema>;
    let thumb: string;
    let key: CryptoKey;
    try {
      const imp = await importPublicJwk(e.publicJwk);
      jwk = imp.jwk;
      thumb = imp.thumbprint;
      key = imp.key;
    } catch {
      outcomes.push({ thumbprint: e.thumbprint, name: e.name, action: "invalid", note: "Not a valid P-256 public key." });
      continue;
    }
    if (thumb !== e.thumbprint) {
      outcomes.push({ thumbprint: e.thumbprint, name: e.name, action: "invalid", note: "The declared thumbprint does not match the key (RFC 7638)." });
      continue;
    }
    if (seen.has(thumb)) {
      outcomes.push({ thumbprint: thumb, name: e.name, action: "invalid", note: "Duplicate entry for the same key in this file." });
      continue;
    }
    seen.add(thumb);
    const same = existing.find((x) => x.thumbprint === thumb);
    if (same) {
      if (same.issuerId === e.issuerId) outcomes.push({ thumbprint: thumb, name: e.name, action: "skip-existing", note: "Already in your directory; trust unchanged." });
      else outcomes.push({ thumbprint: thumb, name: e.name, action: "conflict", note: `This key is already registered for ${same.issuerId}. Not imported.` });
      continue;
    }
    const otherKey = existing.find((x) => x.issuerId === e.issuerId);
    let list: (typeof toWrite)[number]["list"];
    let statusList: "accepted" | "rejected" | undefined;
    let statusListReason: string | undefined;
    if (e.statusList !== undefined) {
      try {
        const v = await verifyStatusList(e.statusList, { publicKey: key, thumbprint: thumb, issuerId: e.issuerId }, { now });
        list = { raw: e.statusList, parsed: v.list };
        statusList = "accepted";
      } catch (err) {
        statusList = "rejected";
        statusListReason = err instanceof InvalidStatusListError ? err.message : "The status list could not be verified.";
      }
    }
    outcomes.push({ thumbprint: thumb, name: e.name, action: "add", statusList, statusListReason, note: otherKey ? "This issuer id already has another key in your directory (possible rotation); review before trusting." : undefined });
    toWrite.push({ entry: e, jwk, list });
  }

  if (opts.apply) {
    for (const w of toWrite) {
      if (await getIssuer(w.entry.thumbprint)) continue;
      await putIssuer({ thumbprint: w.entry.thumbprint, issuerId: w.entry.issuerId, name: w.entry.name, publicJwk: w.jwk, origin: "imported", createdAt: now.toISOString() });
      await putTrust({ thumbprint: w.entry.thumbprint, status: "untrusted", decidedAt: now.toISOString(), note: "Imported from a directory file: not trusted until you decide." });
      if (w.list && !(await getStatusList(w.entry.thumbprint))) {
        await putStatusList({ keyThumbprint: w.entry.thumbprint, list: w.list.parsed, raw: w.list.raw, source: "imported", acceptedAt: now.toISOString() });
      }
    }
    if (toWrite.length) await recordEvent({ kind: "directory-imported", summary: `Imported ${toWrite.length} issuer public key(s) from a directory file (not trusted)`, at: now });
  }

  const counts = { add: 0, skip: 0, conflict: 0, invalid: 0 };
  for (const o of outcomes) {
    if (o.action === "add") counts.add++;
    else if (o.action === "skip-existing") counts.skip++;
    else if (o.action === "conflict") counts.conflict++;
    else counts.invalid++;
  }
  return { outcomes, counts };
}
