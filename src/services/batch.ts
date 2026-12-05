/**
 * Batch verification and batch issuance.
 *
 * Batch verification accepts credential IDs, 22-char QR references, or JSON
 * (one credential or package per line / entry) and runs the REAL verification
 * engine on each one. A changed PDF fingerprint is reported honestly: the
 * bytes differ; we do not claim to know why.
 *
 * Batch issuance accepts a CSV conforming to a template's `batchColumns` and
 * issues one signed credential per row. Each row is validated independently,
 * so a bad row does not cancel the rest.
 */
import { z } from "zod";
import { MalformedPackageError, PackageSchema, parsePackage, parseReference } from "@/domain/credential/envelope";
import { SignedCredentialSchema, type TemplateId } from "@/domain/credential/schema";
import { templateById } from "@/domain/credential/templates";
import { CsvParseError, encodeCsv, parseCsv } from "@/lib/csv";
import { findByReference, getCredential, type StoredCredential } from "@/repositories/db";
import { buildPackage, issueCredential } from "./issuance";
import { verifyCredential, verifyPackage, type VerificationReport } from "./verify";

export interface BatchItem {
  input: string;
  source: "id" | "reference" | "credential" | "package";
  label: string;
  report?: VerificationReport;
  error?: string;
}

export type BatchInput = string; // one per line, trimmed

const UUID_RE = /^urn:uuid:[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const REF_RE = /^[A-Za-z0-9_-]{22}$/;

export async function batchVerifyText(text: string, now = new Date()): Promise<BatchItem[]> {
  const items: BatchItem[] = [];
  // Split on lines first; if the whole thing is one JSON array, parse that instead.
  const trimmed = text.trim();
  if (trimmed.startsWith("[")) {
    try {
      const arr = JSON.parse(trimmed) as unknown[];
      for (const entry of arr) items.push(await verifyAny(entry, now));
    } catch {
      items.push({ input: trimmed.slice(0, 80), source: "credential", label: "JSON array", error: "Not a valid JSON array" });
    }
    return items;
  }
  const lines = trimmed.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  for (const line of lines) items.push(await verifyAny(line, now));
  return items;
}

async function verifyAny(input: unknown, now: Date): Promise<BatchItem> {
  const raw = typeof input === "string" ? input : JSON.stringify(input);
  const short = raw.length > 80 ? raw.slice(0, 80) + "…" : raw;
  // 1) credential id
  if (typeof input === "string" && UUID_RE.test(input)) {
    try {
      const stored = await getCredential(input);
      if (!stored) return { input: raw, source: "id", label: short, error: "No credential with that ID is in this browser" };
      return resolveStored(stored, "id", short, now);
    } catch (e) {
      return { input: raw, source: "id", label: short, error: (e as Error).message };
    }
  }
  // 2) reference (or fragment)
  if (typeof input === "string") {
    const ref = parseReference(input);
    if (ref && REF_RE.test(ref)) {
      try {
        const stored = await findByReference(ref);
        if (!stored) return { input: raw, source: "reference", label: short, error: "Reference not found in this browser" };
        return resolveStored(stored, "reference", short, now);
      } catch (e) {
        return { input: raw, source: "reference", label: short, error: (e as Error).message };
      }
    }
  }
  // 3) JSON document (credential or package)
  let value: unknown = input;
  if (typeof input === "string") {
    try {
      value = JSON.parse(input);
    } catch {
      return { input: raw, source: "credential", label: short, error: "Not a credential id, reference or JSON document" };
    }
  }
  const asPackage = PackageSchema.safeParse(value);
  if (asPackage.success) {
    try {
      const { pkg, rawCredential } = parsePackage(JSON.stringify(value));
      const report = await verifyPackage(pkg, rawCredential, { now });
      return { input: raw, source: "package", label: labelFor(rawCredential, short), report };
    } catch (e) {
      return { input: raw, source: "package", label: short, error: e instanceof MalformedPackageError ? e.message : (e as Error).message };
    }
  }
  const asCredential = SignedCredentialSchema.safeParse(value);
  if (asCredential.success) {
    const report = await verifyCredential({ rawCredential: value, now });
    return { input: raw, source: "credential", label: labelFor(value, short), report };
  }
  return { input: raw, source: "credential", label: short, error: "Not a veridocs-vc/1 credential or veridocs-package/1 document" };
}

async function resolveStored(stored: StoredCredential, source: BatchItem["source"], label: string, now: Date): Promise<BatchItem> {
  const pkg = await buildPackage(stored, true, now);
  const report = await verifyPackage(pkg, stored.credential, { now });
  return { input: stored.id, source, label: labelFor(stored.credential, label), report };
}

function labelFor(obj: unknown, fallback: string): string {
  if (!obj || typeof obj !== "object") return fallback;
  const c = obj as { credentialSubject?: { name?: unknown; achievement?: { title?: unknown } } };
  const name = typeof c.credentialSubject?.name === "string" ? c.credentialSubject.name : undefined;
  const title = typeof c.credentialSubject?.achievement?.title === "string" ? c.credentialSubject.achievement.title : undefined;
  return title && name ? `${title} — ${name}` : fallback;
}

export function summariseBatch(items: BatchItem[]) {
  const counts: Record<string, number> = { VERIFIED: 0, INVALID: 0, UNKNOWN: 0, EXPIRED: 0, REVOKED: 0, UNTRUSTED_ISSUER: 0, INDETERMINATE: 0, ERROR: 0 };
  for (const it of items) {
    if (it.error) counts.ERROR++;
    else if (it.report) counts[it.report.state]++;
  }
  return counts;
}

// -------- batch issuance

export const BatchIssueColumns = {
  "university-degree": ["holder", "title", "level", "fieldOfStudy", "grade", "awardedOn", "validUntil"],
  "academic-transcript": ["holder", "title", "modules", "awardedOn"],
  "professional-certification": ["holder", "title", "level", "awardedOn", "validUntil"],
  "course-completion": ["holder", "title", "hours", "awardedOn"],
  "employment-verification": ["holder", "title", "fieldOfStudy", "startDate", "endDate", "awardedOn"],
} satisfies Record<TemplateId, readonly string[]>;

export const RowSchema = z.object({ holder: z.string().min(1).max(200), awardedOn: z.iso.date() }).passthrough();
export type IssueRow = z.infer<typeof RowSchema>;

export interface BatchIssueResult {
  row: number;
  ok: boolean;
  credentialId?: string;
  reference?: string;
  error?: string;
}

export async function parseBatchIssueCsv(text: string, template: TemplateId): Promise<{ header: string[]; rows: IssueRow[]; errors: { row: number; message: string }[] }> {
  let parsed;
  try {
    parsed = parseCsv(text);
  } catch (e) {
    const msg = e instanceof CsvParseError ? e.message : (e as Error).message;
    throw new CsvParseError(msg);
  }
  const expected = BatchIssueColumns[template];
  const missing = expected.filter((c) => !parsed.header.includes(c) && c !== "validUntil" && c !== "endDate");
  if (missing.length) throw new CsvParseError(`Missing required columns for ${template}: ${missing.join(", ")}`);
  const rows: IssueRow[] = [];
  const errors: { row: number; message: string }[] = [];
  parsed.rows.forEach((r, i) => {
    const out = RowSchema.safeParse(r);
    if (out.success) rows.push(out.data);
    else errors.push({ row: i + 2, message: out.error.issues.map((x) => `${x.path.join(".") || "(row)"}: ${x.message}`).join("; ") });
  });
  return { header: parsed.header, rows, errors };
}

export async function runBatchIssue(
  rows: IssueRow[],
  options: { template: TemplateId; issuerThumbprint: string; now?: Date; onProgress?: (done: number, total: number) => void },
): Promise<BatchIssueResult[]> {
  const results: BatchIssueResult[] = [];
  const now = options.now ?? new Date();
  const t = templateById(options.template);
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    try {
      // Only known template fields are kept; CSV is not a trust boundary.
      const values: Record<string, string> = {};
      for (const f of t.fields) if (typeof r[f.key] === "string") values[f.key] = String(r[f.key]);
      values.awardedOn = String(r.awardedOn);
      const vu = typeof r.validUntil === "string" ? r.validUntil : undefined;
      const res = await issueCredential({ issuerThumbprint: options.issuerThumbprint, template: options.template, subjectName: r.holder, values, validUntil: vu, now, allowDuplicate: true });
      // issueCredential() already records a credential-issued event; no need to add another.
      results.push({ row: i + 2, ok: true, credentialId: res.stored.id, reference: res.stored.reference });
    } catch (e) {
      results.push({ row: i + 2, ok: false, error: (e as Error).message });
    }
    options.onProgress?.(i + 1, rows.length);
  }
  return results;
}

/** Example CSV for a template. The server never sees this — it's a fixture to download. */
export function exampleCsv(template: TemplateId): string {
  const cols = BatchIssueColumns[template];
  const sample: Record<TemplateId, Record<string, string>[]> = {
    "university-degree": [
      { holder: "Avery Quill", title: "Bachelor of Science in Applied Computing", level: "Bachelor", fieldOfStudy: "Applied Computing", grade: "First Class", awardedOn: "2026-06-30", validUntil: "" },
      { holder: "Robin Vale", title: "Bachelor of Arts in History", level: "Bachelor", fieldOfStudy: "History", grade: "Upper Second", awardedOn: "2026-06-30", validUntil: "2036-06-30" },
    ],
    "academic-transcript": [{ holder: "Avery Quill", title: "BSc Applied Computing", modules: "Algorithms — 72; Applied Cryptography — 81", awardedOn: "2026-06-30" }],
    "professional-certification": [{ holder: "Ilan Okafor", title: "Certified Records Practitioner", level: "Practitioner", awardedOn: "2026-05-15", validUntil: "2029-05-15" }],
    "course-completion": [{ holder: "Kemi Oduya", title: "Applied Cryptography Workshop", hours: "24", awardedOn: "2026-11-25" }],
    "employment-verification": [{ holder: "Tobi Adeyemi", title: "Junior Data Analyst", fieldOfStudy: "Analytics", startDate: "2025-07-01", endDate: "", awardedOn: "2026-12-01" }],
  };
  return encodeCsv(cols, sample[template]);
}
