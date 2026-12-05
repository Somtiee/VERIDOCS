/**
 * Verification reports. Two formats, both produced locally:
 *
 *  - **JSON**  : a full, machine-readable record of every check and input.
 *  - **PDF**   : a human-readable version of the same record, watermarked
 *                SYNTHETIC/EDUCATIONAL and marked as NOT A STATEMENT OF
 *                AUTHENTICITY.
 *
 * Every report has a stable result identifier (urn:uuid) and lists the
 * fingerprints of its inputs, so a recipient can recompute them.
 */
import { PDFDocument, StandardFonts, degrees, rgb } from "pdf-lib";
import { sha256Hex } from "@/lib/crypto/digest";
import { randomUrnUuid } from "@/lib/crypto/keys";
import type { VerificationReport } from "./verify";

export const REPORT_FORMAT = "veridocs-verification-report/1" as const;
export const APP_VERSION = "veridocs/0.3";

export const REPORT_DISCLAIMERS = [
  "Educational prototype; not audited.",
  "This report records checks performed in a browser. It is NOT a statement that any real-world claim is true.",
  "A matching SHA-256 fingerprint shows the bytes are unchanged; it does not show who produced them or why they differ.",
  "Trust is a local user decision, recorded in a separate registry; it is not a statement about any real institution.",
  "Revocation is only as current as the signed lifecycle records held in this browser or included in the package.",
];

const LAYER_LABEL: Record<string, string> = {
  structure: "Structure",
  integrity: "Document fingerprint",
  authenticity: "Issuer signature",
  trust: "Issuer trust",
  status: "Revocation evidence",
  validity: "Validity window",
};

export interface JsonReportInputs {
  packageSha256?: string;
  documentSha256?: string;
  packageFilename?: string;
  documentFilename?: string;
}

export interface JsonReport {
  "@type": typeof REPORT_FORMAT;
  id: string;
  app: string;
  checkedAt: string;
  notice: string;
  disclaimers: string[];
  state: VerificationReport["state"];
  summary: string;
  credential: {
    id?: string;
    issuer?: { id: string; name: string; thumbprint: string };
    subject?: { id: string; name: string };
    title?: string;
    validFrom?: string;
    validUntil?: string;
    version?: number;
    previousVersion?: string;
    documentFingerprint?: { algorithm: string; digestHex: string; byteLength: number };
  };
  inputs: JsonReportInputs;
  issuer?: VerificationReport["issuer"];
  checks: {
    layer: string;
    label: string;
    outcome: "pass" | "fail" | "unavailable" | "skipped";
    code: string;
    reason: string;
  }[];
  lifecycle: { revocation?: VerificationReport["lifecycle"]["revocation"]; renewal?: VerificationReport["lifecycle"]["renewal"]; ignoredRecords: number };
}

export async function buildJsonReport(report: VerificationReport, inputs: JsonReportInputs = {}): Promise<JsonReport> {
  const summaryMap: Record<VerificationReport["state"], string> = {
    VERIFIED: "All six checks pass. The bytes are unchanged and the signature is valid under an issuer key you trust.",
    INVALID: "At least one of structure, document fingerprint or signature failed; the credential does not stand up.",
    UNKNOWN: "The signature is internally consistent but the signing key is not in your trust registry.",
    UNTRUSTED_ISSUER: "The signing key is in your directory but is not trusted (or is suspended).",
    EXPIRED: "The credential is authentic and was trusted, but is past its validUntil date.",
    REVOKED: "A signed revocation record exists for this credential.",
    INDETERMINATE: "One or more checks could not be completed; the result is undetermined.",
  };
  return {
    "@type": REPORT_FORMAT,
    id: randomUrnUuid(),
    app: APP_VERSION,
    checkedAt: report.checkedAt,
    notice: "Synthetic demo credential report. See disclaimers below.",
    disclaimers: REPORT_DISCLAIMERS,
    state: report.state,
    summary: summaryMap[report.state],
    credential: report.credential
      ? {
          id: report.credential.id,
          issuer: report.issuer ? { id: report.issuer.id, name: report.issuer.name, thumbprint: report.issuer.thumbprint } : undefined,
          subject: { id: report.credential.credentialSubject.id, name: report.credential.credentialSubject.name },
          title: report.credential.credentialSubject.achievement.title,
          validFrom: report.credential.validFrom,
          validUntil: report.credential.validUntil,
          version: report.credential.version,
          previousVersion: report.credential.previousVersion,
          documentFingerprint: report.credential.documentFingerprint,
        }
      : {},
    inputs,
    issuer: report.issuer,
    checks: report.results.map((r) => ({
      layer: r.layer,
      label: LAYER_LABEL[r.layer] ?? r.layer,
      outcome: r.outcome,
      code: r.code,
      reason: report.notes[r.layer] ?? "",
    })),
    lifecycle: {
      revocation: report.lifecycle.revocation,
      renewal: report.lifecycle.renewal,
      ignoredRecords: report.lifecycle.ignored,
    },
  };
}

// --- PDF report --------------------------------------------------------------
const NAVY = rgb(0.063, 0.149, 0.227);
const MUTED = rgb(0.29, 0.353, 0.416);
const RED = rgb(0.706, 0.137, 0.094);
const GOLD = rgb(0.722, 0.604, 0.369);
const GREEN = rgb(0.059, 0.431, 0.263);
const GREY = rgb(0.4, 0.4, 0.4);
const safe = (s: string) =>
  s
    .replace(/[–—]/g, "-")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, "?");

const OUTCOME_COLOR: Record<string, ReturnType<typeof rgb>> = {
  pass: GREEN,
  fail: RED,
  unavailable: GOLD,
  skipped: MUTED,
};

const OUTCOME_LABEL: Record<string, string> = {
  pass: "PASS",
  fail: "FAIL",
  unavailable: "UNAVAILABLE",
  skipped: "NOT CHECKED",
};

export async function renderReportPdf(json: JsonReport): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const now = new Date(json.checkedAt);
  doc.setTitle(safe(`Verification report ${json.id.slice(-8)}`));
  doc.setSubject("Synthetic VERIDOCS demo verification report. Not a statement of authenticity.");
  doc.setCreator("VERIDOCS");
  doc.setProducer("VERIDOCS educational prototype");
  doc.setCreationDate(now);
  doc.setModificationDate(now);

  const sans = await doc.embedFont(StandardFonts.Helvetica);
  const sansBold = await doc.embedFont(StandardFonts.HelveticaBold);
  const mono = await doc.embedFont(StandardFonts.Courier);
  const serif = await doc.embedFont(StandardFonts.TimesRomanBold);

  const page = doc.addPage([595, 842]); // A4 portrait
  const W = page.getWidth();
  const H = page.getHeight();

  // Watermark (diagonal, behind content).
  for (const [x, y] of [[80, 230], [60, 560]]) {
    page.drawText("SYNTHETIC / EDUCATIONAL", { x, y, size: 34, font: sansBold, color: RED, opacity: 0.08, rotate: degrees(28) });
  }
  // Banner.
  page.drawRectangle({ x: 30, y: H - 56, width: W - 60, height: 26, color: rgb(0.98, 0.92, 0.9) });
  page.drawText("SYNTHETIC DEMO - NOT A STATEMENT OF AUTHENTICITY", { x: 48, y: H - 47, size: 10, font: sansBold, color: RED });

  // Title block.
  page.drawText("VERIFICATION REPORT", { x: 40, y: H - 85, size: 10, font: sansBold, color: MUTED });
  page.drawText("Verification report", { x: 40, y: H - 115, size: 22, font: serif, color: NAVY });
  page.drawText(safe(`State: ${json.state}`), { x: 40, y: H - 138, size: 13, font: sansBold, color: OUTCOME_COLOR[json.state === "VERIFIED" ? "pass" : json.state === "INVALID" || json.state === "REVOKED" ? "fail" : "skipped"] });
  const summaryLines = wrap(json.summary, 85);
  summaryLines.forEach((line, i) => page.drawText(safe(line), { x: 40, y: H - 158 - i * 13, size: 10, font: sans, color: NAVY }));

  // Meta grid.
  let y = H - 158 - summaryLines.length * 13 - 22;
  const meta: [string, string][] = [
    ["Report id", json.id],
    ["Checked at", json.checkedAt],
    ["App", json.app],
    ["Credential id", json.credential.id ?? "—"],
    ["Issuer", json.credential.issuer ? `${json.credential.issuer.name}` : "—"],
    ["Issuer key thumbprint", json.credential.issuer?.thumbprint ?? "—"],
    ["Subject", json.credential.subject ? `${json.credential.subject.name}` : "—"],
    ["Title", json.credential.title ?? "—"],
    ["Valid from / until", `${json.credential.validFrom ?? "—"} - ${json.credential.validUntil ?? "no expiry"}`],
    ["Version", json.credential.version ? `v${json.credential.version}${json.credential.previousVersion ? ` (replaces ${json.credential.previousVersion.slice(-8)})` : ""}` : "—"],
  ];
  for (const [k, v] of meta) {
    page.drawText(safe(k), { x: 40, y, size: 8, font: sansBold, color: MUTED });
    const lines = wrap(v, 60);
    lines.forEach((line, i) => page.drawText(safe(line), { x: 160, y: y - i * 11, size: 9, font: /thumbprint|id/i.test(k) ? mono : sans, color: NAVY }));
    y -= 12 + (lines.length - 1) * 11;
  }

  y -= 10;
  page.drawText("Fingerprints of the inputs (SHA-256)", { x: 40, y, size: 10, font: sansBold, color: NAVY });
  y -= 14;
  const fp: [string, string][] = [
    ["Credential document", json.credential.documentFingerprint?.digestHex ?? "—"],
    ["Signed package file", json.inputs.packageSha256 ?? "(not supplied as a file)"],
    ["Document file supplied", json.inputs.documentSha256 ?? "(not supplied)"],
  ];
  for (const [k, v] of fp) {
    page.drawText(safe(k), { x: 40, y, size: 8, font: sansBold, color: MUTED });
    page.drawText(safe(v), { x: 40, y: y - 11, size: 8, font: mono, color: v === "—" || v.startsWith("(") ? GREY : NAVY });
    y -= 26;
  }

  y -= 6;
  page.drawText("Independent checks", { x: 40, y, size: 10, font: sansBold, color: NAVY });
  y -= 6;
  for (const c of json.checks) {
    y -= 18;
    const color = OUTCOME_COLOR[c.outcome];
    page.drawRectangle({ x: 40, y: y - 4, width: 8, height: 14, color });
    page.drawText(safe(c.label), { x: 55, y: y + 2, size: 10, font: sansBold, color: NAVY });
    page.drawText(OUTCOME_LABEL[c.outcome], { x: 55 + sansBold.widthOfTextAtSize(safe(c.label), 10) + 10, y: y + 2, size: 9, font: sansBold, color });
    const lines = wrap(c.reason || "—", 80);
    lines.forEach((line, i) => page.drawText(safe(line), { x: 55, y: y - 10 - i * 11, size: 9, font: sans, color: MUTED }));
    y -= 2 + lines.length * 11;
  }

  if (json.lifecycle.revocation || json.lifecycle.renewal || json.lifecycle.ignoredRecords > 0) {
    y -= 16;
    page.drawText("Lifecycle", { x: 40, y, size: 10, font: sansBold, color: NAVY });
    y -= 12;
    if (json.lifecycle.revocation) {
      page.drawText(safe(`Revoked ${json.lifecycle.revocation.createdAt.slice(0, 10)}: ${json.lifecycle.revocation.reason}`), { x: 40, y, size: 9, font: sans, color: NAVY });
      y -= 11;
    }
    if (json.lifecycle.renewal) {
      page.drawText(safe(`Superseded by ${json.lifecycle.renewal.successorId ?? "(linked)"} — ${json.lifecycle.renewal.reason}`), { x: 40, y, size: 9, font: sans, color: NAVY });
      y -= 11;
    }
    if (json.lifecycle.ignoredRecords > 0) {
      page.drawText(safe(`${json.lifecycle.ignoredRecords} invalid or forged record(s) were ignored`), { x: 40, y, size: 9, font: sans, color: MUTED });
      y -= 11;
    }
  }

  // Footer: disclaimers.
  let fy = 90;
  page.drawText("Limitations and disclaimers", { x: 40, y: fy, size: 9, font: sansBold, color: MUTED });
  fy -= 11;
  for (const line of REPORT_DISCLAIMERS) {
    const wrapped = wrap(line, 95);
    for (const l of wrapped) {
      page.drawText(safe("• " + l), { x: 40, y: fy, size: 8, font: sans, color: MUTED });
      fy -= 10;
    }
  }

  return doc.save({ useObjectStreams: false });
}

function wrap(text: string, max: number): string[] {
  const words = (text ?? "").split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (next.length > max) {
      if (line) lines.push(line);
      line = w.length > max ? w.slice(0, max) : w;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines.length ? lines : [""];
}

/** Computes the input fingerprints for a report. Both arguments are optional. */
export async function fingerprintInputs(pkgText?: string, document?: Uint8Array): Promise<JsonReportInputs> {
  const out: JsonReportInputs = {};
  if (pkgText) out.packageSha256 = await sha256Hex(new TextEncoder().encode(pkgText));
  if (document) out.documentSha256 = await sha256Hex(document);
  return out;
}

/** Shared PDF text helpers (WinAnsi-safe text and word wrapping). */
export const pdfSafeText = safe;
export const wrapText = wrap;
