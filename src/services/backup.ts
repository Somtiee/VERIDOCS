/**
 * Local backup and restore (veridocs-backup/1).
 *
 * - Includes every application store EXCEPT private keys (issuer `keys` and
 *   `holderKeys`). Those are non-extractable CryptoKeys and never leave the
 *   browser; after restoring elsewhere, local issuers can still verify but
 *   cannot sign until a new key is generated.
 * - An integrity digest (SHA-256 over RFC 8785 JCS of the store data) detects
 *   accidental corruption. It is NOT a signature: anyone can recompute it.
 * - Restore validates EVERY record first; any invalid record rejects the
 *   whole file and nothing is written. Writes happen in ONE IndexedDB
 *   transaction, so a failure part-way (e.g. storage full) rolls back.
 */
import { z } from "zod";
import { canonicalize } from "@/lib/crypto/canonical";
import { sha256Hex } from "@/lib/crypto/digest";
import { base64UrlToBytes, bytesToBase64Url } from "@/lib/crypto/encoding";
import { BACKUP_STORES, type BackupStore, DB_VERSION, dumpStores, restoreStores, STORE_SCHEMAS } from "@/repositories/db";
import { recordEvent } from "./activity";

export const BACKUP_FORMAT = "veridocs-backup/1" as const;
export const MAX_BACKUP_BYTES = 200 * 1024 * 1024;

const BYTES_TAG = "$veridocsBytes";

/** Uint8Array → {"$veridocsBytes": base64url} (JSON cannot carry binary). */
function encodeValue(v: unknown): unknown {
  if (v instanceof Uint8Array) return { [BYTES_TAG]: bytesToBase64Url(v) };
  if (Array.isArray(v)) return v.map(encodeValue);
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, encodeValue(x)]));
  return v;
}
function decodeValue(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(decodeValue);
  if (v && typeof v === "object") {
    const keys = Object.keys(v);
    if (keys.length === 1 && keys[0] === BYTES_TAG && typeof (v as Record<string, unknown>)[BYTES_TAG] === "string") return base64UrlToBytes((v as Record<string, string>)[BYTES_TAG]);
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, decodeValue(x)]));
  }
  return v;
}

const StoreDataSchema = z.record(z.string(), z.array(z.tuple([z.string().max(500), z.unknown()])));

export const BackupSchema = z.strictObject({
  format: z.literal(BACKUP_FORMAT),
  createdAt: z.iso.datetime({ offset: true }),
  dbVersion: z.number().int().min(1),
  synthetic: z.literal(true),
  privateKeysIncluded: z.literal(false),
  stores: StoreDataSchema,
  integrity: z.strictObject({ alg: z.literal("SHA-256/JCS"), digest: z.string().regex(/^[0-9a-f]{64}$/) }),
});

export class InvalidBackupError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidBackupError";
  }
}

export async function createBackup(now = new Date()): Promise<{ filename: string; json: string; counts: Record<string, number>; skippedCorrupted: number }> {
  const { data, skipped } = await dumpStores();
  const stores = Object.fromEntries(BACKUP_STORES.map((s) => [s, data[s].map(([k, v]) => [k, encodeValue(v)] as [string, unknown])]));
  const digest = await sha256Hex(canonicalize(stores));
  const body = { format: BACKUP_FORMAT, createdAt: now.toISOString(), dbVersion: DB_VERSION, synthetic: true, privateKeysIncluded: false, stores, integrity: { alg: "SHA-256/JCS", digest } };
  await recordEvent({ kind: "backup-exported", summary: `Exported a local backup (${Object.values(data).reduce((n, a) => n + a.length, 0)} records, no private keys)`, at: now });
  return {
    filename: `veridocs-backup-${now.toISOString().slice(0, 19).replace(/[:T]/g, "-")}.json`,
    json: JSON.stringify(body),
    counts: Object.fromEntries(BACKUP_STORES.map((s) => [s, data[s].length])),
    skippedCorrupted: skipped,
  };
}

export interface BackupPreview {
  createdAt: string;
  dbVersion: number;
  counts: Partial<Record<BackupStore, number>>;
  /** Trust decisions in the file that say "trusted". Not restored as trusted unless the user says so. */
  trustedCount: number;
  data: Record<BackupStore, [string, unknown][]>;
}

/**
 * A backup is integrity-checked, not signed: anyone can write one. Restoring
 * "trusted" decisions from a file would let that file mark any key as trusted,
 * so by default they are restored as "untrusted" (with a note) and the user
 * re-confirms trust in the issuer directory. "suspended" is kept (it only
 * lowers trust).
 */
export const RESTORED_TRUST_NOTE = "Restored from a backup: confirm trust again";

/** Parses and fully validates a backup without writing anything. */
export async function inspectBackup(text: string): Promise<BackupPreview> {
  if (text.length > MAX_BACKUP_BYTES) throw new InvalidBackupError("The backup is larger than 200 MB.");
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new InvalidBackupError("The file is not valid JSON.");
  }
  const p = BackupSchema.safeParse(raw);
  if (!p.success) throw new InvalidBackupError(`Not a ${BACKUP_FORMAT} file: ${p.error.issues[0]?.path.join(".") || "(root)"} ${p.error.issues[0]?.message ?? ""}`.trim());
  if (p.data.dbVersion > DB_VERSION) throw new InvalidBackupError(`This backup was made by a newer VERIDOCS (database v${p.data.dbVersion}); this app understands up to v${DB_VERSION}.`);
  const unknownStores = Object.keys(p.data.stores).filter((s) => !(BACKUP_STORES as readonly string[]).includes(s));
  if (unknownStores.length) throw new InvalidBackupError(`Unexpected store(s) in backup: ${unknownStores.join(", ")}. Private-key stores are never accepted.`);
  if ((await sha256Hex(canonicalize(p.data.stores))) !== p.data.integrity.digest) throw new InvalidBackupError("Integrity check failed: the backup was modified or damaged after it was created.");

  const data = {} as Record<BackupStore, [string, unknown][]>;
  const counts: BackupPreview["counts"] = {};
  for (const s of BACKUP_STORES) {
    const rows = p.data.stores[s] ?? [];
    const seen = new Set<string>();
    data[s] = [];
    for (const [k, v] of rows) {
      if (seen.has(k)) throw new InvalidBackupError(`Duplicate key in ${s}: ${k.slice(0, 60)}`);
      seen.add(k);
      const decoded = decodeValue(v);
      const r = STORE_SCHEMAS[s].safeParse(decoded);
      if (!r.success) throw new InvalidBackupError(`Invalid record in ${s} (${k.slice(0, 60)}): ${r.error.issues[0]?.path.join(".") || "(root)"} ${r.error.issues[0]?.message ?? ""}`.trim());
      data[s].push([k, decoded]);
    }
    counts[s] = data[s].length;
  }
  const trustedCount = data.trust.filter(([, v]) => (v as { status?: string }).status === "trusted").length;
  return { createdAt: p.data.createdAt, dbVersion: p.data.dbVersion, counts, trustedCount, data };
}

/**
 * Writes a validated backup in one transaction. "replace" clears the backed-up
 * stores first (private keys stay). `restoreTrusted` must be an explicit user
 * choice ("this is my own backup"); otherwise "trusted" becomes "untrusted".
 */
export async function restoreBackup(preview: BackupPreview, mode: "replace" | "merge", now = new Date(), opts: { restoreTrusted?: boolean } = {}) {
  const restoreTrusted = opts.restoreTrusted === true;
  const data = restoreTrusted
    ? preview.data
    : {
        ...preview.data,
        trust: preview.data.trust.map(([k, v]): [string, unknown] => {
          const t = v as { status: string; note?: string };
          return t.status === "trusted" ? [k, { ...t, status: "untrusted", decidedAt: now.toISOString(), note: RESTORED_TRUST_NOTE }] : [k, v];
        }),
      };
  const r = await restoreStores(data, mode);
  const trustNote = preview.trustedCount ? (restoreTrusted ? `, ${preview.trustedCount} trusted decision(s) restored by explicit choice` : `, ${preview.trustedCount} trusted decision(s) restored as untrusted`) : "";
  await recordEvent({ kind: "backup-restored", summary: `Restored a backup from ${preview.createdAt.slice(0, 10)} (${mode}: ${r.written} written, ${r.skipped} kept${trustNote})`, at: now });
  return r;
}
