/**
 * Policy evaluation reports (JSON + PDF), produced locally. A report records
 * the policy (and its fingerprint), the compiled circuit, every input with the
 * evidence it came from, the outcome, and the unchanged verification state.
 */
import { PDFDocument, StandardFonts, degrees, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { sha256Hex } from "@/lib/crypto/digest";
import { randomUrnUuid } from "@/lib/crypto/keys";
import { canonicalize } from "@/lib/crypto/canonical";
import { varName } from "@/domain/policy/engine";
import { OUTCOME_LABEL, type PolicyOutcome, TRI_LABEL } from "@/domain/policy/logic";
import { APP_VERSION, pdfSafeText as safe, wrapText as wrap } from "./reports";
import type { PolicyCheck } from "./policies";

export const POLICY_REPORT_FORMAT = "veridocs-policy-report/1" as const;

export const POLICY_LIMITATIONS = [
  "Educational prototype; not audited.",
  "The policy circuit combines results computed by the VERIDOCS verification engine. It performs no signature or hash verification itself.",
  "Policy compliance is reported separately and never changes the verification state.",
  "UNKNOWN inputs (unavailable, stale or undisclosed evidence) are carried through strong Kleene logic and are never treated as a pass.",
  "The netlist uses the TAP-02 Draft byte format (NAND records only). The decoder and evaluator pass the TAP-02 vectors; nothing was evaluated on chain, and full TAP-02 conformance is not claimed.",
  "Synthetic data only. This report is not a statement that any real-world claim is true.",
] as const;

export interface PolicyJsonReport {
  "@type": typeof POLICY_REPORT_FORMAT;
  id: string;
  app: string;
  createdAt: string;
  notice: string;
  outcome: PolicyOutcome;
  outcomeLabel: string;
  verificationState: string;
  verificationStateNote: string;
  subject: PolicyCheck["subject"];
  policy: { id: string; name: string; description: string; sha256: string; expression: string; normalized: string };
  circuit: { format: string; gateCount: number; depth: number; nIn: number; nOut: number; netlistSha256: string; inputsPacked: string; outputsPacked: string; consistentWithReference: boolean };
  inputs: { condition: string; description: string; value: string; origin: string; layer?: string; outcome?: string; code?: string; basis: string }[];
  steps: { node: string; value: string; explanation: string }[];
  fingerprints: { policySha256: string; netlistSha256: string; evidenceSha256: string };
  limitations: string[];
}

export async function buildPolicyJsonReport(check: PolicyCheck, now = new Date()): Promise<PolicyJsonReport> {
  const { compiled, evaluation } = check;
  const c = compiled.circuit!;
  const inputs = evaluation.evidence.map((e) => ({
    condition: varName(e.variable),
    description: e.description,
    value: TRI_LABEL[e.value],
    origin: e.origin,
    ...(e.layer ? { layer: e.layer } : {}),
    ...(e.outcome ? { outcome: e.outcome } : {}),
    ...(e.code ? { code: e.code } : {}),
    basis: e.basis,
  }));
  const netlistSha256 = await sha256Hex(c.netlist);
  return {
    "@type": POLICY_REPORT_FORMAT,
    id: randomUrnUuid(),
    app: APP_VERSION,
    createdAt: now.toISOString(),
    notice: "Synthetic demo. Policy evaluation of locally computed verification results.",
    outcome: evaluation.outcome,
    outcomeLabel: OUTCOME_LABEL[evaluation.outcome],
    verificationState: check.subject.state,
    verificationStateNote: "Reported by the verification engine and unchanged by the policy.",
    subject: check.subject,
    policy: { id: compiled.policy.id, name: compiled.policy.name, description: compiled.policy.description, sha256: check.policySha256, expression: compiled.text!.original, normalized: compiled.text!.normalized },
    circuit: { format: "TAP-02 netlist (Draft), NAND-only, dual-rail", gateCount: c.gateCount, depth: c.depth, nIn: c.nIn, nOut: c.nOut, netlistSha256, inputsPacked: evaluation.simulation.inputsPacked, outputsPacked: evaluation.simulation.outputsPacked, consistentWithReference: evaluation.consistent },
    inputs,
    steps: evaluation.steps.map((s) => ({ node: s.nodeId, value: TRI_LABEL[s.value], explanation: s.text })),
    fingerprints: { policySha256: check.policySha256, netlistSha256, evidenceSha256: await sha256Hex(canonicalize(inputs)) },
    limitations: [...POLICY_LIMITATIONS],
  };
}

const NAVY = rgb(0.063, 0.149, 0.227);
const MUTED = rgb(0.29, 0.353, 0.416);
const RED = rgb(0.706, 0.137, 0.094);
const GOLD = rgb(0.6, 0.45, 0.1);
const GREEN = rgb(0.059, 0.431, 0.263);
const OUTCOME_COLOR: Record<PolicyOutcome, ReturnType<typeof rgb>> = { SATISFIED: GREEN, NOT_SATISFIED: RED, UNRESOLVED: GOLD };
const VALUE_COLOR: Record<string, ReturnType<typeof rgb>> = { TRUE: GREEN, FALSE: RED, UNKNOWN: GOLD };

export async function renderPolicyPdf(json: PolicyJsonReport): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const at = new Date(json.createdAt);
  doc.setTitle(safe(`Policy evaluation report ${json.id.slice(-8)}`));
  doc.setSubject("Synthetic VERIDOCS policy evaluation. Not a statement of authenticity.");
  doc.setCreator("VERIDOCS");
  doc.setProducer("VERIDOCS educational prototype");
  doc.setCreationDate(at);
  doc.setModificationDate(at);
  const sans = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const mono = await doc.embedFont(StandardFonts.Courier);
  const serif = await doc.embedFont(StandardFonts.TimesRomanBold);
  const H = 842;
  let page: PDFPage = doc.addPage([595, H]);
  const frame = (p: PDFPage) => {
    for (const [x, y] of [[80, 230], [60, 560]]) p.drawText("SYNTHETIC / EDUCATIONAL", { x, y, size: 34, font: bold, color: RED, opacity: 0.08, rotate: degrees(28) });
    p.drawRectangle({ x: 30, y: H - 56, width: 535, height: 26, color: rgb(0.98, 0.92, 0.9) });
    p.drawText("SYNTHETIC DEMO - POLICY RESULT, NOT A VERIFICATION STATE", { x: 48, y: H - 47, size: 10, font: bold, color: RED });
  };
  frame(page);
  let y = H - 85;
  const need = (space: number) => {
    if (y - space < 60) {
      page = doc.addPage([595, H]);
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

  text("POLICYENGINE - EVALUATION REPORT", 40, 10, bold, MUTED);
  y -= 30;
  text(json.policy.name, 40, 20, serif);
  y -= 22;
  text(json.outcomeLabel, 40, 13, bold, OUTCOME_COLOR[json.outcome]);
  y -= 16;
  para(`Verification state: ${json.verificationState}. ${json.verificationStateNote}`, 40, 90, 9.5, sans, NAVY);
  y -= 6;
  const meta: [string, string][] = [
    ["Report id", json.id],
    ["Created at", json.createdAt],
    ["Subject", `${json.subject.label} (${json.subject.source})`],
    ["Policy SHA-256", json.policy.sha256],
    ["Netlist SHA-256", json.fingerprints.netlistSha256],
    ["Evidence SHA-256", json.fingerprints.evidenceSha256],
    ["Circuit", `${json.circuit.gateCount} NAND gates, depth ${json.circuit.depth}, ${json.circuit.nIn} inputs, 2 outputs`],
    ["Packed inputs / outputs", `${json.circuit.inputsPacked || "(none)"} / ${json.circuit.outputsPacked}`],
    ["Expression", json.policy.normalized],
  ];
  for (const [k, v] of meta) {
    need(24);
    text(k, 40, 8, bold, MUTED);
    const lines = wrap(v, 62);
    lines.forEach((l, i) => page.drawText(safe(l), { x: 165, y: y - i * 11, size: 8.5, font: /SHA|id|Packed/i.test(k) ? mono : sans, color: NAVY }));
    y -= 12 + (lines.length - 1) * 11;
  }

  y -= 10;
  need(30);
  text("Inputs (computed before the circuit runs)", 40, 11, bold);
  y -= 16;
  for (const i of json.inputs) {
    need(40);
    text(`${i.condition}  ${i.description}`, 40, 9, bold);
    text(i.value, 470, 9, bold, VALUE_COLOR[i.value] ?? MUTED);
    y -= 12;
    para(`${i.origin === "verification-engine" ? `Engine ${i.layer} layer: ${i.outcome} (${i.code}). ` : i.origin === "manual" ? "Manual what-if value. " : "Signed claims. "}${i.basis}`, 52, 88, 8);
    y -= 5;
  }

  y -= 6;
  need(30);
  text("Step-by-step evaluation", 40, 11, bold);
  y -= 16;
  for (const s of json.steps) para(`${s.node}: ${s.explanation}`, 40, 92, 8.5, sans, NAVY);

  y -= 10;
  need(30);
  text("Limitations", 40, 11, bold);
  y -= 15;
  for (const l of json.limitations) para(`- ${l}`, 40, 92, 8.5);
  return doc.save({ useObjectStreams: false });
}

export const policyReportFilename = (json: PolicyJsonReport, ext: "json" | "pdf") => `veridocs-policy-report-${json.policy.id}-${json.id.slice(-8)}.${ext}`;
