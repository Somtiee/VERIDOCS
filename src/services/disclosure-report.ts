/**
 * Evidence reports for PrivacyPass presentations (JSON + PDF), produced
 * locally. They contain only what the presentation already disclosed, the
 * checks, and the limitations of salted-Merkle selective disclosure.
 */
import { PDFDocument, StandardFonts, degrees, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { randomUrnUuid } from "@/lib/crypto/keys";
import { type PresentationReport, SD_LIMITATIONS } from "@/domain/privacy/disclosure";
import { APP_VERSION, pdfSafeText as safe, wrapText as wrap } from "./reports";

export const DISCLOSURE_REPORT_FORMAT = "veridocs-disclosure-report/1" as const;

export const PP_LAYER_LABEL: Record<string, string> = {
  structure: "Presentation structure",
  integrity: "Merkle inclusion proofs",
  authenticity: "Issuer signature on the root",
  trust: "Issuer trust",
  validity: "Validity window",
  status: "Revocation evidence",
};

export const PP_STATE_SUMMARY: Record<PresentationReport["state"], string> = {
  VERIFIED: "Every disclosed attribute is included under a root signed by an issuer key you trust; the credential is in date and current status evidence shows no revocation.",
  INVALID: "The presentation is malformed, a disclosed attribute does not match the signed root, or the root signature does not verify.",
  UNKNOWN: "The root signature is internally consistent, but the signing key is not in your trust registry.",
  UNTRUSTED_ISSUER: "The signing key is in your directory but is not trusted (or is suspended).",
  EXPIRED: "The disclosed attributes are authentic and trusted, but the credential is past its validUntil date.",
  REVOKED: "A signed revocation record exists for the underlying credential.",
  INDETERMINATE: "At least one check could not be completed (for example, revocation evidence is missing or stale), so no conclusion is drawn.",
};

const STATUS_SOURCE: Record<PresentationReport["status"]["source"], string> = {
  attestation: "Issuer-signed status attestation in the presentation",
  "issuer-records": "The issuer's own lifecycle records in this browser",
  "revocation-record": "Signed revocation record",
  none: "No current status evidence",
};

export interface DisclosureJsonReport {
  "@type": typeof DISCLOSURE_REPORT_FORMAT;
  id: string;
  app: string;
  checkedAt: string;
  notice: string;
  state: PresentationReport["state"];
  summary: string;
  presentation: { id?: string; createdAt?: string; sha256?: string };
  commitment?: {
    id: string;
    credentialId: string;
    issuer: { id: string; name: string; thumbprint?: string; trust?: string; keySource?: string };
    root: string;
    leafCount: number;
    treeAlgorithm: string;
    digestAlgorithm: string;
    validFrom: string;
    validUntil?: string;
    signedAt: string;
  };
  disclosed: { index: number; name: string; label: string; value: string; leafHash: string; inclusion: string; computedRoot?: string }[];
  withheldCount?: number;
  checks: { layer: string; label: string; outcome: string; code: string; reason: string }[];
  status: { source: string; attestationAsOf?: string; attestationAgeSeconds?: number; maxAgeSeconds: number; revokedAt?: string; revocationReason?: string; ignoredRecords: number };
  policy?: PresentationReport["policy"];
  limitations: string[];
}

export function buildDisclosureJsonReport(rep: PresentationReport): DisclosureJsonReport {
  const c = rep.presentation?.commitment;
  return {
    "@type": DISCLOSURE_REPORT_FORMAT,
    id: randomUrnUuid(),
    app: APP_VERSION,
    checkedAt: rep.checkedAt,
    notice: "Synthetic demo. This report records checks performed in a browser; it is NOT a statement that any real-world claim is true.",
    state: rep.state,
    summary: PP_STATE_SUMMARY[rep.state],
    presentation: { id: rep.presentation?.id, createdAt: rep.presentation?.createdAt, sha256: rep.presentationSha256 },
    commitment: c
      ? {
          id: c.id,
          credentialId: c.credentialId,
          issuer: { id: c.issuer.id, name: c.issuer.name, thumbprint: rep.issuer?.thumbprint, trust: rep.issuer?.trust, keySource: rep.issuer?.keySource },
          root: c.root,
          leafCount: c.leafCount,
          treeAlgorithm: c.treeAlgorithm,
          digestAlgorithm: c.digestAlgorithm,
          validFrom: c.validFrom,
          validUntil: c.validUntil,
          signedAt: c.createdAt,
        }
      : undefined,
    disclosed: rep.disclosed.map((d) => ({
      index: d.index,
      name: d.name,
      label: d.label,
      value: d.value,
      leafHash: d.inclusion.leafHash,
      inclusion: d.inclusion.ok ? "valid" : (d.inclusion.failure ?? "invalid"),
      computedRoot: d.inclusion.computedRoot,
    })),
    withheldCount: rep.withheldCount,
    checks: rep.results.map((r) => ({ layer: r.layer, label: PP_LAYER_LABEL[r.layer] ?? r.layer, outcome: r.outcome, code: r.code, reason: rep.notes[r.layer] ?? "" })),
    status: {
      source: STATUS_SOURCE[rep.status.source],
      attestationAsOf: rep.status.attestation?.asOf,
      attestationAgeSeconds: rep.status.attestationAgeMs === undefined ? undefined : Math.round(rep.status.attestationAgeMs / 1000),
      maxAgeSeconds: Math.round(rep.status.maxAgeMs / 1000),
      revokedAt: rep.status.revocation?.createdAt,
      revocationReason: rep.status.revocation?.reason,
      ignoredRecords: rep.status.ignored,
    },
    policy: rep.policy,
    limitations: [...SD_LIMITATIONS],
  };
}

// --- PDF ----------------------------------------------------------------------
const NAVY = rgb(0.063, 0.149, 0.227);
const MUTED = rgb(0.29, 0.353, 0.416);
const RED = rgb(0.706, 0.137, 0.094);
const GOLD = rgb(0.6, 0.45, 0.1);
const GREEN = rgb(0.059, 0.431, 0.263);
const OUTCOME_COLOR: Record<string, ReturnType<typeof rgb>> = { pass: GREEN, fail: RED, unavailable: GOLD, skipped: MUTED };
const OUTCOME_LABEL: Record<string, string> = { pass: "PASS", fail: "FAIL", unavailable: "UNAVAILABLE", skipped: "NOT CHECKED" };

export async function renderDisclosurePdf(json: DisclosureJsonReport): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const at = new Date(json.checkedAt);
  doc.setTitle(safe(`Selective disclosure report ${json.id.slice(-8)}`));
  doc.setSubject("Synthetic VERIDOCS PrivacyPass report. Not a statement of authenticity.");
  doc.setCreator("VERIDOCS");
  doc.setProducer("VERIDOCS educational prototype");
  doc.setCreationDate(at);
  doc.setModificationDate(at);
  const sans = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const mono = await doc.embedFont(StandardFonts.Courier);
  const serif = await doc.embedFont(StandardFonts.TimesRomanBold);

  let page: PDFPage = doc.addPage([595, 842]);
  const H = 842;
  const frame = (p: PDFPage) => {
    for (const [x, y] of [[80, 230], [60, 560]]) p.drawText("SYNTHETIC / EDUCATIONAL", { x, y, size: 34, font: bold, color: RED, opacity: 0.08, rotate: degrees(28) });
    p.drawRectangle({ x: 30, y: H - 56, width: 535, height: 26, color: rgb(0.98, 0.92, 0.9) });
    p.drawText("SYNTHETIC DEMO - NOT A STATEMENT OF AUTHENTICITY", { x: 48, y: H - 47, size: 10, font: bold, color: RED });
  };
  frame(page);
  let y = H - 85;
  const need = (space: number) => {
    if (y - space < 60) {
      page = doc.addPage([595, 842]);
      frame(page);
      y = H - 80;
    }
  };
  const text = (s: string, x: number, size: number, font: PDFFont, color = NAVY) => page.drawText(safe(s), { x, y, size, font, color });
  const para = (s: string, x: number, width: number, size = 9, font: PDFFont = sans, color = MUTED) => {
    for (const line of wrap(s, width)) {
      need(12);
      text(line, x, size, font, color);
      y -= size + 2;
    }
  };

  text("PRIVACYPASS - SELECTIVE DISCLOSURE REPORT", 40, 10, bold, MUTED);
  y -= 30;
  text("Selective disclosure report", 40, 22, serif);
  y -= 23;
  text(`State: ${json.state}`, 40, 13, bold, json.state === "VERIFIED" ? GREEN : json.state === "INVALID" || json.state === "REVOKED" ? RED : GOLD);
  y -= 18;
  para(json.summary, 40, 85, 10, sans, NAVY);
  y -= 8;

  const meta: [string, string][] = [
    ["Report id", json.id],
    ["Checked at", json.checkedAt],
    ["Presentation id", json.presentation.id ?? "-"],
    ["Presentation SHA-256", json.presentation.sha256 ?? "-"],
    ["Credential id", json.commitment?.credentialId ?? "-"],
    ["Issuer", json.commitment ? `${json.commitment.issuer.name}` : "-"],
    ["Issuer key thumbprint", json.commitment?.issuer.thumbprint ?? "-"],
    ["Commitment root", json.commitment?.root ?? "-"],
    ["Tree", json.commitment ? `${json.commitment.treeAlgorithm}, ${json.commitment.digestAlgorithm}, ${json.commitment.leafCount} leaves` : "-"],
    ["Valid from / until", json.commitment ? `${json.commitment.validFrom} - ${json.commitment.validUntil ?? "no expiry"}` : "-"],
  ];
  for (const [k, v] of meta) {
    need(24);
    text(k, 40, 8, bold, MUTED);
    const lines = wrap(v, 62);
    lines.forEach((l, i) => page.drawText(safe(l), { x: 160, y: y - i * 11, size: 8.5, font: /id|SHA|root|thumbprint/i.test(k) ? mono : sans, color: NAVY }));
    y -= 12 + (lines.length - 1) * 11;
  }

  y -= 10;
  need(30);
  text(`Disclosed attributes (${json.disclosed.length}; ${json.withheldCount ?? 0} withheld)`, 40, 11, bold);
  y -= 16;
  for (const d of json.disclosed) {
    need(36);
    text(d.label, 40, 9, bold, MUTED);
    text(d.inclusion === "valid" ? "INCLUDED" : `NOT INCLUDED (${d.inclusion})`, 470, 8, bold, d.inclusion === "valid" ? GREEN : RED);
    y -= 12;
    para(d.value, 40, 85, 10, sans, NAVY);
    page.drawText(safe(`leaf ${d.index} · ${d.leafHash}`), { x: 40, y, size: 7, font: mono, color: MUTED });
    y -= 14;
  }

  y -= 6;
  need(30);
  text("Independent checks", 40, 11, bold);
  y -= 6;
  for (const c of json.checks) {
    need(40);
    y -= 14;
    page.drawRectangle({ x: 40, y: y - 3, width: 8, height: 13, color: OUTCOME_COLOR[c.outcome] });
    text(c.label, 55, 10, bold);
    page.drawText(OUTCOME_LABEL[c.outcome], { x: 55 + bold.widthOfTextAtSize(safe(c.label), 10) + 10, y, size: 9, font: bold, color: OUTCOME_COLOR[c.outcome] });
    y -= 12;
    para(c.reason || "-", 55, 82);
  }

  y -= 8;
  need(40);
  text("Revocation evidence", 40, 11, bold);
  y -= 14;
  para(`Source: ${json.status.source}${json.status.attestationAsOf ? `; status as of ${json.status.attestationAsOf}` : ""}; freshness limit ${Math.round(json.status.maxAgeSeconds / 3600)} h${json.status.revokedAt ? `; revoked ${json.status.revokedAt}: ${json.status.revocationReason}` : ""}.`, 40, 90);
  if (json.policy) {
    y -= 6;
    need(30);
    text("Verifier policy (reported separately; does not change the state)", 40, 11, bold);
    y -= 14;
    para(json.policy.satisfied ? `All required attributes disclosed: ${json.policy.required.join(", ")}.` : `Missing required attributes: ${json.policy.missing.join(", ")}.`, 40, 90);
  }

  y -= 10;
  need(40);
  text("Limitations", 40, 11, bold);
  y -= 14;
  for (const l of json.limitations) para(`- ${l}`, 40, 100, 8);

  return doc.save({ useObjectStreams: false });
}
