/**
 * Local persistence (IndexedDB via `idb`). Every record read back is validated
 * with Zod; records that fail are reported as CORRUPTED, never trusted.
 *
 * Stores (DB "veridocs-local", version 1):
 *   organizations  id → Organization
 *   issuers        thumbprint → IssuerRecord (public key + profile; NO private key)
 *   keys           thumbprint → CryptoKey (non-extractable private key, never exported)
 *   trust          thumbprint → TrustEntry  (separate local trust registry)
 *   credentials    id → StoredCredential (signed credential + document bytes)
 *   lifecycle      id → LifecycleRecord   (index: credentialId)
 *   wallet         credentialId → WalletEntry (holder copy of a package)
 *   activity       id → ActivityEvent (v2; index: at)
 *   commitments    credentialId → HolderCommitment (v3; PrivacyPass salts + signed root, holder-only)
 *   policies       policy id → StoredPolicy (v4; user-saved veridocs-policy/1 documents)
 *   statusLists    key thumbprint → StoredStatusList (v5; latest accepted signed revocation list)
 *   notifications  id → AppNotification (v5; in-app notification history)
 *   holderKeys     thumbprint → { meta, privateKey } (v5; holder key, private part non-extractable)
 *   holderBindings credentialId → StoredHolderBinding (v5; issuer-signed holder bindings held by the holder)
 *   challenges     nonce → StoredChallenge (v5; verifier-issued PrivacyPass challenges and their use)
 *
 * Schema changes are additive and versioned (DB_VERSION). Each upgrade step only
 * creates stores/indexes; existing records are never rewritten by a migration.
 */
import { type DBSchema, type IDBPDatabase, openDB } from "idb";
import { z } from "zod";
import { PublicJwkSchema } from "@/lib/crypto/keys";
import { LifecycleRecordSchema, type LifecycleRecord, PackageSchema } from "@/domain/credential/envelope";
import { SignedCredentialSchema, TemplateIdSchema } from "@/domain/credential/schema";
import { HolderCommitmentSchema, type HolderCommitment } from "@/domain/privacy/disclosure";
import { PolicySchema } from "@/domain/policy/schema";
import { StatusListSchema } from "@/domain/lifecycle/status-list";
import { ChallengeSchema, HolderBindingSchema } from "@/domain/privacy/holder";

export const DB_NAME = "veridocs-local";
export const DB_VERSION = 5;

export const OrganizationSchema = z.strictObject({
  id: z.string().regex(/^urn:uuid:[0-9a-f-]{36}$/),
  name: z.string().min(1).max(120).refine((n) => /\(fictional\)$/.test(n), "Organisation names must end with “(fictional)”"),
  domain: z.string().regex(/^[a-z0-9-]+(\.[a-z0-9-]+)*\.example$/, "Use a reserved .example domain"),
  kind: z.enum(["university", "training", "professional-body", "employer"]),
  createdAt: z.iso.datetime({ offset: true }),
  updatedAt: z.iso.datetime({ offset: true }).optional(),
  /** "demo" = the isolated guided-demo workspace (/demo); reset deletes only it. */
  workspace: z.literal("demo").optional(),
  synthetic: z.literal(true),
});
export type Organization = z.infer<typeof OrganizationSchema>;

export const IssuerRecordSchema = z.strictObject({
  thumbprint: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  issuerId: z.string().url(),
  name: z.string().min(1).max(200),
  organizationId: z.string().optional(),
  publicJwk: PublicJwkSchema,
  /** "local" keys were generated here (private key in `keys`); "imported" are public-only. */
  origin: z.enum(["local", "imported"]),
  createdAt: z.iso.datetime({ offset: true }),
  /** Set when the private key was deliberately deleted: the public key stays so existing credentials still verify. */
  retiredAt: z.iso.datetime({ offset: true }).optional(),
});
export type IssuerRecord = z.infer<typeof IssuerRecordSchema>;

export const TrustEntrySchema = z.strictObject({
  thumbprint: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  status: z.enum(["trusted", "untrusted", "suspended"]),
  decidedAt: z.iso.datetime({ offset: true }),
  note: z.string().max(200).optional(),
});
export type TrustEntry = z.infer<typeof TrustEntrySchema>;

export const StoredCredentialSchema = z.strictObject({
  id: z.string(),
  credential: SignedCredentialSchema,
  issuerThumbprint: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  template: TemplateIdSchema,
  reference: z.string().regex(/^[A-Za-z0-9_-]{22}$/),
  /** Duplicate-detection key: issuer + subject name + template + title + awardedOn. */
  dedupeKey: z.string().max(800),
  document: z.instanceof(Uint8Array).optional(),
  documentFilename: z.string().optional(),
  storedAt: z.iso.datetime({ offset: true }),
});
export type StoredCredential = z.infer<typeof StoredCredentialSchema>;

export const WalletEntrySchema = z.strictObject({
  credentialId: z.string(),
  addedAt: z.iso.datetime({ offset: true }),
  package: PackageSchema,
});
export type WalletEntry = z.infer<typeof WalletEntrySchema>;

export const ActivityEventSchema = z.strictObject({
  id: z.string().regex(/^urn:uuid:[0-9a-f-]{36}$/),
  at: z.iso.datetime({ offset: true }),
  kind: z.enum([
    "organization-created",
    "issuer-created",
    "issuer-imported",
    "trust-changed",
    "credential-issued",
    "credential-revoked",
    "credential-renewed",
    "credential-verified",
    "wallet-added",
    "wallet-removed",
    "demo-seeded",
    "privacypass-committed",
    "presentation-created",
    "presentation-verified",
    "policy-saved",
    "policy-deleted",
    "policy-evaluated",
    "organization-updated",
    "organization-deleted",
    "status-list-published",
    "status-list-imported",
    "directory-imported",
    "directory-exported",
    "backup-exported",
    "backup-restored",
    "key-retired",
    "holder-key-created",
    "holder-binding-issued",
    "challenge-created",
    "notification-check",
  ]),
  summary: z.string().min(1).max(300),
  /** Links to the record this event concerns. */
  refs: z.strictObject({
    credentialId: z.string().optional(),
    issuerThumbprint: z.string().optional(),
    organizationId: z.string().optional(),
    policyId: z.string().max(64).optional(),
  }).optional(),
  /** Outcome, when the event has one. */
  outcome: z.enum(["VERIFIED", "INVALID", "UNKNOWN", "EXPIRED", "REVOKED", "UNTRUSTED_ISSUER", "INDETERMINATE"]).optional(),
  actor: z.string().max(80).default("You"),
});
export type ActivityEvent = z.infer<typeof ActivityEventSchema>;

interface VeridocsDB extends DBSchema {
  organizations: { key: string; value: unknown };
  issuers: { key: string; value: unknown };
  keys: { key: string; value: CryptoKey };
  trust: { key: string; value: unknown };
  credentials: { key: string; value: unknown; indexes: { reference: string; dedupeKey: string } };
  lifecycle: { key: string; value: unknown; indexes: { credentialId: string } };
  wallet: { key: string; value: unknown };
  activity: { key: string; value: unknown; indexes: { at: string } };
  commitments: { key: string; value: unknown };
  policies: { key: string; value: unknown };
  statusLists: { key: string; value: unknown };
  notifications: { key: string; value: unknown; indexes: { createdAt: string } };
  holderKeys: { key: string; value: unknown };
  holderBindings: { key: string; value: unknown };
  challenges: { key: string; value: unknown };
}

let dbPromise: Promise<IDBPDatabase<VeridocsDB>> | null = null;

export function db(): Promise<IDBPDatabase<VeridocsDB>> {
  if (typeof indexedDB === "undefined") return Promise.reject(new StorageUnavailableError());
  dbPromise ??= openDB<VeridocsDB>(DB_NAME, DB_VERSION, {
    upgrade(d, oldVersion) {
      if (oldVersion < 1) {
        d.createObjectStore("organizations");
        d.createObjectStore("issuers");
        d.createObjectStore("keys");
        d.createObjectStore("trust");
        const c = d.createObjectStore("credentials");
        c.createIndex("reference", "reference", { unique: true });
        c.createIndex("dedupeKey", "dedupeKey", { unique: false });
        const l = d.createObjectStore("lifecycle");
        l.createIndex("credentialId", "credentialId", { unique: false });
        d.createObjectStore("wallet");
      }
      if (oldVersion < 2) {
        const a = d.createObjectStore("activity");
        a.createIndex("at", "at", { unique: false });
      }
      if (oldVersion < 3) {
        d.createObjectStore("commitments");
      }
      if (oldVersion < 4) {
        d.createObjectStore("policies");
      }
      if (oldVersion < 5) {
        d.createObjectStore("statusLists");
        const n = d.createObjectStore("notifications");
        n.createIndex("createdAt", "createdAt", { unique: false });
        d.createObjectStore("holderKeys");
        d.createObjectStore("holderBindings");
        d.createObjectStore("challenges");
      }
    },
    blocking(_current, _blocked, event) {
      // Another connection (this tab or another) wants to upgrade/delete:
      // release THIS connection — the one that received the event — and forget
      // it only if it is still the shared one (a newer connection may exist).
      const conn = event.target as IDBDatabase;
      conn.close();
      if (dbPromise === opening) dbPromise = null;
    },
    terminated() {
      if (dbPromise === opening) dbPromise = null;
    },
  });
  const opening = dbPromise;
  return dbPromise;
}

export class StorageUnavailableError extends Error {
  constructor() {
    super("Local storage (IndexedDB) is unavailable in this browser context.");
    this.name = "StorageUnavailableError";
  }
}

export class CorruptedRecordError extends Error {
  constructor(store: string, key: string, detail: string) {
    super(`Corrupted ${store} record ${key}: ${detail}`);
    this.name = "CorruptedRecordError";
  }
}

/** Thrown when the browser refuses a write because local storage is full. */
export class StorageQuotaError extends Error {
  constructor() {
    super("This browser's storage for VERIDOCS is full. Export a backup, then delete records or demo data you no longer need.");
    this.name = "StorageQuotaError";
  }
}

const isQuota = (e: unknown) => {
  const n = (e as { name?: string } | null)?.name;
  return n === "QuotaExceededError" || n === "NS_ERROR_DOM_QUOTA_REACHED" || (n === "AbortError" && /quota/i.test(String((e as Error).message)));
};

/** Maps quota failures of any write to StorageQuotaError; rethrows everything else unchanged. */
export async function guardWrite<T>(p: Promise<T>): Promise<T> {
  try {
    return await p;
  } catch (e) {
    if (isQuota(e)) throw new StorageQuotaError();
    throw e;
  }
}

export type Read<T> = { ok: true; value: T } | { ok: false; key: string; error: string };

type ValidatedStore = "organizations" | "issuers" | "trust" | "credentials" | "wallet" | "lifecycle" | "commitments" | "policies" | "statusLists" | "notifications" | "holderBindings" | "challenges";

/** Validates every record in a store; corrupted ones are returned separately, never as values. */
async function readAll<T>(store: ValidatedStore, schema: z.ZodType<T>): Promise<{ items: T[]; corrupted: { key: string; error: string }[] }> {
  const d = await db();
  const tx = d.transaction(store);
  const items: T[] = [];
  const corrupted: { key: string; error: string }[] = [];
  let cursor = await tx.store.openCursor();
  while (cursor) {
    const r = schema.safeParse(cursor.value);
    if (r.success) items.push(r.data);
    else corrupted.push({ key: String(cursor.key), error: r.error.issues[0]?.message ?? "invalid" });
    cursor = await cursor.continue();
  }
  await tx.done;
  return { items, corrupted };
}

async function readOne<T>(store: ValidatedStore, key: string, schema: z.ZodType<T>): Promise<T | null> {
  const v = await (await db()).get(store, key);
  if (v === undefined) return null;
  const r = schema.safeParse(v);
  if (!r.success) throw new CorruptedRecordError(store, key, r.error.issues[0]?.message ?? "invalid");
  return r.data;
}

// --- organizations
export const putOrganization = async (o: Organization) => void (await guardWrite((await db()).put("organizations", OrganizationSchema.parse(o), o.id)));
export const getOrganization = (id: string) => readOne("organizations", id, OrganizationSchema);
export const listOrganizations = () => readAll("organizations", OrganizationSchema);

// --- issuers + keys
export async function putIssuer(rec: IssuerRecord, privateKey?: CryptoKey) {
  const d = await db();
  const tx = d.transaction(["issuers", "keys"], "readwrite");
  await tx.objectStore("issuers").put(IssuerRecordSchema.parse(rec), rec.thumbprint);
  if (privateKey) {
    if (privateKey.extractable) throw new Error("Refusing to store an extractable private key");
    await tx.objectStore("keys").put(privateKey, rec.thumbprint);
  }
  await guardWrite(tx.done);
}
/** Deletes ONLY the private key (the public record stays, so existing credentials keep verifying). */
export async function retirePrivateKey(thumbprint: string, at: Date): Promise<void> {
  const d = await db();
  const tx = d.transaction(["issuers", "keys"], "readwrite");
  const rec = IssuerRecordSchema.parse(await tx.objectStore("issuers").get(thumbprint));
  await tx.objectStore("keys").delete(thumbprint);
  await tx.objectStore("issuers").put(IssuerRecordSchema.parse({ ...rec, retiredAt: at.toISOString() }), thumbprint);
  await tx.done;
}
export const hasPrivateKey = async (thumbprint: string) => (await (await db()).count("keys", thumbprint)) > 0;
export const getIssuer = (thumbprint: string) => readOne("issuers", thumbprint, IssuerRecordSchema);
export const listIssuers = () => readAll("issuers", IssuerRecordSchema);
export async function getPrivateKey(thumbprint: string): Promise<CryptoKey | null> {
  const k = await (await db()).get("keys", thumbprint);
  if (!k) return null;
  if (!(k instanceof CryptoKey) || k.type !== "private" || k.extractable) throw new CorruptedRecordError("keys", thumbprint, "not a non-extractable private CryptoKey");
  return k;
}

// --- trust registry (separate from issuers on purpose)
export const putTrust = async (t: TrustEntry) => void (await db()).put("trust", TrustEntrySchema.parse(t), t.thumbprint);
export const getTrust = (thumbprint: string) => readOne("trust", thumbprint, TrustEntrySchema);
export const listTrust = () => readAll("trust", TrustEntrySchema);

// --- credentials
export class DuplicateCredentialError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DuplicateCredentialError";
  }
}
export async function addCredential(rec: StoredCredential) {
  const v = StoredCredentialSchema.parse(rec);
  const d = await db();
  const tx = d.transaction("credentials", "readwrite");
  if (await tx.store.get(v.id)) throw new DuplicateCredentialError(`Credential ${v.id} already exists`);
  if (await tx.store.index("reference").get(v.reference)) throw new DuplicateCredentialError("Reference collision");
  await tx.store.add(v, v.id);
  await guardWrite(tx.done);
}
export const getCredential = (id: string) => readOne("credentials", id, StoredCredentialSchema);
export const listCredentials = () => readAll("credentials", StoredCredentialSchema);
export async function findByReference(reference: string): Promise<StoredCredential | null> {
  const v = await (await db()).getFromIndex("credentials", "reference", reference);
  if (!v) return null;
  const r = StoredCredentialSchema.safeParse(v);
  if (!r.success) throw new CorruptedRecordError("credentials", reference, r.error.issues[0]?.message ?? "invalid");
  return r.data;
}
export async function findByDedupeKey(key: string): Promise<StoredCredential[]> {
  const vs = await (await db()).getAllFromIndex("credentials", "dedupeKey", key);
  return vs.map((v) => StoredCredentialSchema.safeParse(v)).filter((r) => r.success).map((r) => r.data!);
}

// --- lifecycle
export const putLifecycle = async (r: LifecycleRecord) => void (await db()).put("lifecycle", LifecycleRecordSchema.parse(r), r.id);
export async function lifecycleFor(credentialId: string): Promise<LifecycleRecord[]> {
  const vs = await (await db()).getAllFromIndex("lifecycle", "credentialId", credentialId);
  return vs.map((v) => LifecycleRecordSchema.safeParse(v)).filter((r) => r.success).map((r) => r.data!);
}

// --- wallet
export const putWallet = async (w: WalletEntry) => void (await db()).put("wallet", WalletEntrySchema.parse(w), w.credentialId);
export const listWallet = () => readAll("wallet", WalletEntrySchema);
export const removeWallet = async (credentialId: string) => void (await db()).delete("wallet", credentialId);

/** Raw write for tests of corrupted-record handling. Not used by the app. */
export async function __unsafeRawPut(store: ValidatedStore, key: string, value: unknown) {
  await (await db()).put(store, value as never, key);
}

/** Closes this page's shared connection (the next `db()` call reopens it). */
export async function closeLocalDatabase(): Promise<void> {
  const current = dbPromise;
  dbPromise = null;
  if (current) (await current).close();
}

/**
 * Erases every record in every object store (including non-extractable
 * private keys) in ONE read-write transaction: all-or-nothing.
 *
 * Deliberately not `indexedDB.deleteDatabase`. A delete request waits until
 * every other connection closes, so a frozen background tab, or a page that
 * cannot run its `versionchange` handler, could block it indefinitely (seen
 * under load in E2E). A transaction is never blocked by other connections.
 * The empty database shell (schema only, no data) remains.
 */
export async function deleteLocalDatabase(): Promise<void> {
  const d = await db();
  const names = [...d.objectStoreNames];
  const tx = d.transaction(names, "readwrite");
  await Promise.all([...names.map((n) => tx.objectStore(n).clear()), tx.done]);
}

export async function inventory(): Promise<Record<string, number>> {
  const d = await db();
  const stores = ALL_STORES;
  const out: Record<string, number> = {};
  for (const s of stores) out[s] = await d.count(s);
  return out;
}

// --- PrivacyPass holder commitments (salts never leave this store as a whole)
export const putCommitment = async (h: HolderCommitment) => void (await db()).put("commitments", HolderCommitmentSchema.parse(h), h.credentialId);
export const getCommitment = (credentialId: string) => readOne("commitments", credentialId, HolderCommitmentSchema);
export const listCommitments = () => readAll("commitments", HolderCommitmentSchema);

// --- PolicyEngine: user-saved policies (templates are bundled, never stored)
export const StoredPolicySchema = z.strictObject({
  policy: PolicySchema,
  createdAt: z.iso.datetime({ offset: true }),
  updatedAt: z.iso.datetime({ offset: true }),
  /** Template the policy started from, if any. */
  fromTemplate: z.string().max(64).optional(),
  /** Owning organisation (v5). Policies saved before v5 have none and are shown in every organisation. */
  organizationId: z.string().regex(/^urn:uuid:[0-9a-f-]{36}$/).optional(),
});
export type StoredPolicy = z.infer<typeof StoredPolicySchema>;
export const putPolicy = async (s: StoredPolicy) => void (await guardWrite((await db()).put("policies", StoredPolicySchema.parse(s), s.policy.id)));
export const getPolicy = (id: string) => readOne("policies", id, StoredPolicySchema);
export const listPolicies = () => readAll("policies", StoredPolicySchema);
export const deletePolicy = async (id: string) => void (await db()).delete("policies", id);

// --- activity log
export async function appendActivity(ev: ActivityEvent) {
  const validated = ActivityEventSchema.parse(ev);
  await guardWrite((await db()).put("activity", validated, validated.id));
}
export async function listActivity(limit = 500): Promise<{ items: ActivityEvent[]; corrupted: { key: string; error: string }[] }> {
  const d = await db();
  const tx = d.transaction("activity");
  const items: ActivityEvent[] = [];
  const corrupted: { key: string; error: string }[] = [];
  // Reverse-chronological via the "at" index.
  let cursor = await tx.store.index("at").openCursor(null, "prev");
  while (cursor && items.length < limit) {
    const r = ActivityEventSchema.safeParse(cursor.value);
    if (r.success) items.push(r.data);
    else corrupted.push({ key: String(cursor.primaryKey), error: r.error.issues[0]?.message ?? "invalid" });
    cursor = await cursor.continue();
  }
  await tx.done;
  return { items, corrupted };
}

// ------------------------------------------------------------------ v5 stores

export const ALL_STORES = ["organizations", "issuers", "keys", "trust", "credentials", "lifecycle", "wallet", "activity", "commitments", "policies", "statusLists", "notifications", "holderKeys", "holderBindings", "challenges"] as const;
export type StoreName = (typeof ALL_STORES)[number];

// --- signed status lists (latest accepted per key)
export const StoredStatusListSchema = z.strictObject({
  keyThumbprint: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  list: StatusListSchema,
  /** The list exactly as received (verified over this object). */
  raw: z.unknown(),
  source: z.enum(["published", "imported"]),
  acceptedAt: z.iso.datetime({ offset: true }),
});
export type StoredStatusList = z.infer<typeof StoredStatusListSchema>;
export const putStatusList = async (s: StoredStatusList) => void (await guardWrite((await db()).put("statusLists", StoredStatusListSchema.parse(s), s.keyThumbprint)));
export const getStatusList = (thumbprint: string) => readOne("statusLists", thumbprint, StoredStatusListSchema);
export const listStatusLists = () => readAll("statusLists", StoredStatusListSchema);

// --- in-app notifications
export const AppNotificationSchema = z.strictObject({
  id: z.string().max(200),
  kind: z.enum(["expiry-upcoming", "expired", "status-list-stale"]),
  title: z.string().min(1).max(200),
  body: z.string().max(500),
  credentialId: z.string().optional(),
  organizationId: z.string().optional(),
  dueAt: z.iso.datetime({ offset: true }).optional(),
  createdAt: z.iso.datetime({ offset: true }),
  readAt: z.iso.datetime({ offset: true }).optional(),
});
export type AppNotification = z.infer<typeof AppNotificationSchema>;
/** Adds a notification once (the id is deterministic per event), keeping any read mark. */
export async function addNotificationOnce(n: AppNotification): Promise<boolean> {
  const d = await db();
  const tx = d.transaction("notifications", "readwrite");
  if (await tx.store.get(n.id)) {
    await tx.done;
    return false;
  }
  await tx.store.put(AppNotificationSchema.parse(n), n.id);
  await guardWrite(tx.done);
  return true;
}
export async function listNotifications(limit = 200): Promise<{ items: AppNotification[]; corrupted: { key: string; error: string }[] }> {
  const d = await db();
  const tx = d.transaction("notifications");
  const items: AppNotification[] = [];
  const corrupted: { key: string; error: string }[] = [];
  let cursor = await tx.store.index("createdAt").openCursor(null, "prev");
  while (cursor && items.length < limit) {
    const r = AppNotificationSchema.safeParse(cursor.value);
    if (r.success) items.push(r.data);
    else corrupted.push({ key: String(cursor.primaryKey), error: r.error.issues[0]?.message ?? "invalid" });
    cursor = await cursor.continue();
  }
  await tx.done;
  return { items, corrupted };
}
export async function markNotificationsRead(ids: string[], at: Date): Promise<void> {
  const d = await db();
  const tx = d.transaction("notifications", "readwrite");
  for (const id of ids) {
    const r = AppNotificationSchema.safeParse(await tx.store.get(id));
    if (r.success && !r.data.readAt) await tx.store.put({ ...r.data, readAt: at.toISOString() }, id);
  }
  await tx.done;
}
export const clearNotifications = async () => void (await (await db()).clear("notifications"));

// --- holder keys (PrivacyPass holder binding). Private key is a non-extractable CryptoKey.
export const HolderKeyMetaSchema = z.strictObject({
  thumbprint: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  publicJwk: PublicJwkSchema,
  label: z.string().min(1).max(120),
  organizationId: z.string().optional(),
  createdAt: z.iso.datetime({ offset: true }),
});
export type HolderKeyMeta = z.infer<typeof HolderKeyMetaSchema>;
export async function putHolderKey(meta: HolderKeyMeta, privateKey: CryptoKey) {
  if (privateKey.extractable || privateKey.type !== "private") throw new Error("Refusing to store an extractable or non-private holder key");
  await guardWrite((await db()).put("holderKeys", { meta: HolderKeyMetaSchema.parse(meta), privateKey }, meta.thumbprint));
}
export async function getHolderKey(thumbprint: string): Promise<{ meta: HolderKeyMeta; privateKey: CryptoKey } | null> {
  const v = (await (await db()).get("holderKeys", thumbprint)) as { meta?: unknown; privateKey?: unknown } | undefined;
  if (!v) return null;
  const m = HolderKeyMetaSchema.safeParse(v.meta);
  if (!m.success || !(v.privateKey instanceof CryptoKey) || v.privateKey.type !== "private" || v.privateKey.extractable) throw new CorruptedRecordError("holderKeys", thumbprint, "not a holder key record with a non-extractable private key");
  return { meta: m.data, privateKey: v.privateKey };
}
export async function listHolderKeys(): Promise<{ items: HolderKeyMeta[]; corrupted: { key: string; error: string }[] }> {
  const d = await db();
  const items: HolderKeyMeta[] = [];
  const corrupted: { key: string; error: string }[] = [];
  const tx = d.transaction("holderKeys");
  for (let cursor = await tx.store.openCursor(); cursor; cursor = await cursor.continue()) {
    const m = HolderKeyMetaSchema.safeParse((cursor.value as { meta?: unknown })?.meta);
    if (m.success) items.push(m.data);
    else corrupted.push({ key: String(cursor.key), error: m.error.issues[0]?.message ?? "invalid" });
  }
  await tx.done;
  return { items, corrupted };
}
export const deleteHolderKey = async (thumbprint: string) => void (await (await db()).delete("holderKeys", thumbprint));

export const StoredHolderBindingSchema = z.strictObject({
  credentialId: z.string(),
  holderThumbprint: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  binding: HolderBindingSchema,
  storedAt: z.iso.datetime({ offset: true }),
});
export type StoredHolderBinding = z.infer<typeof StoredHolderBindingSchema>;
export const putHolderBinding = async (b: StoredHolderBinding) => void (await guardWrite((await db()).put("holderBindings", StoredHolderBindingSchema.parse(b), b.credentialId)));
export const getHolderBinding = (credentialId: string) => readOne("holderBindings", credentialId, StoredHolderBindingSchema);
export const listHolderBindings = () => readAll("holderBindings", StoredHolderBindingSchema);

// --- verifier challenges (replay detection is LOCAL to this browser)
export const StoredChallengeSchema = z.strictObject({
  challenge: ChallengeSchema,
  consumedAt: z.iso.datetime({ offset: true }).optional(),
  presentationId: z.string().optional(),
});
export type StoredChallenge = z.infer<typeof StoredChallengeSchema>;
export const putChallenge = async (c: StoredChallenge) => void (await guardWrite((await db()).put("challenges", StoredChallengeSchema.parse(c), c.challenge.nonce)));
export const getChallenge = (nonce: string) => readOne("challenges", nonce, StoredChallengeSchema);
export const listChallenges = () => readAll("challenges", StoredChallengeSchema);
/** Atomic test-and-set inside one readwrite transaction: returns false if already consumed. */
export async function consumeChallenge(nonce: string, presentationId: string, at: Date): Promise<boolean> {
  const d = await db();
  const tx = d.transaction("challenges", "readwrite");
  const r = StoredChallengeSchema.safeParse(await tx.store.get(nonce));
  if (!r.success || r.data.consumedAt) {
    await tx.done;
    return false;
  }
  await tx.store.put({ ...r.data, consumedAt: at.toISOString(), presentationId }, nonce);
  await tx.done;
  return true;
}

// ------------------------------------------------ organisation cascade delete

/**
 * Deletes an organisation and everything that belongs to it in ONE readwrite
 * transaction (all-or-nothing): its issuers, their private keys, trust entries
 * and status lists; credentials signed by those keys with their lifecycle,
 * wallet copies, PrivacyPass commitments and holder bindings; its saved
 * policies, holder keys, notifications and activity. Returns counts removed.
 */
export async function deleteOrganizationCascade(orgId: string): Promise<Record<string, number>> {
  const d = await db();
  const tx = d.transaction([...ALL_STORES], "readwrite");
  const removed: Record<string, number> = {};
  const del = async (store: StoreName, key: IDBValidKey) => {
    await tx.objectStore(store).delete(key as string);
    removed[store] = (removed[store] ?? 0) + 1;
  };
  const org = await tx.objectStore("organizations").get(orgId);
  if (!org) throw new Error("Organisation not found");
  const thumbs = new Set<string>();
  for (let c = await tx.objectStore("issuers").openCursor(); c; c = await c.continue()) {
    if ((c.value as { organizationId?: string }).organizationId === orgId) thumbs.add(String(c.key));
  }
  const creds = new Set<string>();
  for (let c = await tx.objectStore("credentials").openCursor(); c; c = await c.continue()) {
    if (thumbs.has((c.value as { issuerThumbprint?: string }).issuerThumbprint ?? "")) creds.add(String(c.key));
  }
  for (const t of thumbs) {
    await del("issuers", t);
    if (await tx.objectStore("keys").count(t)) await del("keys", t);
    if (await tx.objectStore("trust").count(t)) await del("trust", t);
    if (await tx.objectStore("statusLists").count(t)) await del("statusLists", t);
  }
  for (const id of creds) {
    await del("credentials", id);
    for (const k of await tx.objectStore("lifecycle").index("credentialId").getAllKeys(id)) await del("lifecycle", k);
    for (const s of ["wallet", "commitments", "holderBindings"] as const) if (await tx.objectStore(s).count(id)) await del(s, id);
  }
  for (let c = await tx.objectStore("policies").openCursor(); c; c = await c.continue()) {
    if ((c.value as { organizationId?: string }).organizationId === orgId) await del("policies", c.key);
  }
  for (let c = await tx.objectStore("holderKeys").openCursor(); c; c = await c.continue()) {
    if ((c.value as { meta?: { organizationId?: string } }).meta?.organizationId === orgId) await del("holderKeys", c.key);
  }
  for (let c = await tx.objectStore("notifications").openCursor(); c; c = await c.continue()) {
    const v = c.value as { organizationId?: string; credentialId?: string };
    if (v.organizationId === orgId || (v.credentialId && creds.has(v.credentialId))) await del("notifications", c.key);
  }
  for (let c = await tx.objectStore("activity").openCursor(); c; c = await c.continue()) {
    const refs = (c.value as { refs?: { organizationId?: string; credentialId?: string; issuerThumbprint?: string } }).refs;
    if (refs && (refs.organizationId === orgId || (refs.credentialId && creds.has(refs.credentialId)) || (refs.issuerThumbprint && thumbs.has(refs.issuerThumbprint)))) await del("activity", c.key);
  }
  await del("organizations", orgId);
  await tx.done;
  return removed;
}

// ------------------------------------------------------------ backup/restore

/** Stores included in an ordinary backup. Private keys (keys, holderKeys) are NEVER included. */
export const BACKUP_STORES = ["organizations", "issuers", "trust", "credentials", "lifecycle", "wallet", "activity", "commitments", "policies", "statusLists", "notifications", "holderBindings", "challenges"] as const;
export type BackupStore = (typeof BACKUP_STORES)[number];

export const STORE_SCHEMAS: Record<BackupStore, z.ZodType<unknown>> = {
  organizations: OrganizationSchema,
  issuers: IssuerRecordSchema,
  trust: TrustEntrySchema,
  credentials: StoredCredentialSchema,
  lifecycle: LifecycleRecordSchema,
  wallet: WalletEntrySchema,
  activity: ActivityEventSchema,
  commitments: HolderCommitmentSchema,
  policies: StoredPolicySchema,
  statusLists: StoredStatusListSchema,
  notifications: AppNotificationSchema,
  holderBindings: StoredHolderBindingSchema,
  challenges: StoredChallengeSchema,
};

/** Reads every backup store as raw [key, value] pairs, validating each (corrupted records are skipped and counted). */
export async function dumpStores(): Promise<{ data: Record<BackupStore, [string, unknown][]>; skipped: number }> {
  const d = await db();
  const tx = d.transaction([...BACKUP_STORES]);
  const data = {} as Record<BackupStore, [string, unknown][]>;
  let skipped = 0;
  for (const s of BACKUP_STORES) {
    data[s] = [];
    for (let c = await tx.objectStore(s).openCursor(); c; c = await c.continue()) {
      if (STORE_SCHEMAS[s].safeParse(c.value).success) data[s].push([String(c.key), c.value]);
      else skipped++;
    }
  }
  await tx.done;
  return { data, skipped };
}

/**
 * Writes already-validated records in ONE readwrite transaction. "replace"
 * clears the backup stores first (private keys are kept); "merge" keeps
 * existing records and skips keys that already exist. Any failure aborts the
 * whole transaction, leaving the database exactly as it was.
 */
export async function restoreStores(data: Record<BackupStore, [string, unknown][]>, mode: "replace" | "merge"): Promise<{ written: number; skipped: number }> {
  const d = await db();
  const tx = d.transaction([...BACKUP_STORES], "readwrite");
  let written = 0;
  let skipped = 0;
  try {
    for (const s of BACKUP_STORES) {
      const store = tx.objectStore(s);
      if (mode === "replace") await store.clear();
      for (const [k, v] of data[s] ?? []) {
        if (mode === "merge" && (await store.count(k))) {
          skipped++;
          continue;
        }
        await store.put(v as never, k);
        written++;
      }
    }
    await guardWrite(tx.done);
  } catch (e) {
    try {
      tx.abort();
    } catch {
      /* already finished */
    }
    if (isQuota(e)) throw new StorageQuotaError();
    throw e;
  }
  return { written, skipped };
}

/** Approximate browser storage usage (navigator.storage.estimate), when available. */
export async function storageEstimate(): Promise<{ usage?: number; quota?: number; persisted?: boolean }> {
  try {
    const est = await navigator.storage?.estimate?.();
    const persisted = await navigator.storage?.persisted?.();
    return { usage: est?.usage, quota: est?.quota, persisted };
  } catch {
    return {};
  }
}
