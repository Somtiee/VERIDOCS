/**
 * Synthetic PDF certificate generation (pdf-lib, MIT; standard fonts only, no
 * network). Every page carries "DEMO / NOT AN OFFICIAL DOCUMENT".
 *
 * NON-CIRCULAR FINGERPRINTING (docs/CREDENTIAL_SCHEMA.md §8):
 *   1. id + opaque reference are generated first;
 *   2. the PDF is rendered from the UNSIGNED draft and contains only the
 *      reference QR — never its own hash or the signature;
 *   3. SHA-256(PDF bytes) is written into credential.documentFingerprint;
 *   4. the credential is signed last.
 * Rendering is deterministic (fixed metadata dates), so the same draft yields
 * the same bytes.
 */
import { PDFDocument, type PDFFont, type PDFPage, StandardFonts, degrees, rgb } from "pdf-lib";
import qrcode from "qrcode-generator";
import { qrPayload } from "@/domain/credential/envelope";
import type { UnsignedCredential } from "@/domain/credential/schema";
import { templateById } from "@/domain/credential/templates";

export const WATERMARK = "DEMO / NOT AN OFFICIAL DOCUMENT";
const NAVY = rgb(0.063, 0.149, 0.227);
const TEAL = rgb(0.031, 0.498, 0.451);
const GOLD = rgb(0.722, 0.604, 0.369);
const MUTED = rgb(0.29, 0.353, 0.416);
const RED = rgb(0.706, 0.137, 0.094);

/** Standard PDF fonts are WinAnsi; replace anything outside Latin-1 so rendering never throws. */
const safe = (s: string) => s.replace(/[–—]/g, "-").replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[^\x20-\x7E\xA0-\xFF]/g, "?");

function fmt(iso: string) {
  const d = new Date(iso.length === 10 ? `${iso}T00:00:00Z` : iso);
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

function centered(page: PDFPage, text: string, y: number, font: PDFFont, size: number, color = NAVY) {
  const t = safe(text);
  let s = size;
  while (font.widthOfTextAtSize(t, s) > page.getWidth() - 160 && s > 8) s -= 0.5;
  page.drawText(t, { x: (page.getWidth() - font.widthOfTextAtSize(t, s)) / 2, y, size: s, font, color });
}

/** Draws a QR code as vector modules (scannable, no raster images). */
export function drawQr(page: PDFPage, payload: string, x: number, y: number, size: number) {
  const qr = qrcode(0, "M");
  qr.addData(payload);
  qr.make();
  const n = qr.getModuleCount();
  const quiet = 4;
  const m = size / (n + quiet * 2);
  page.drawRectangle({ x, y, width: size, height: size, color: rgb(1, 1, 1) });
  for (let r = 0; r < n; r++)
    for (let c = 0; c < n; c++)
      if (qr.isDark(r, c)) page.drawRectangle({ x: x + (c + quiet) * m, y: y + size - (r + quiet + 1) * m, width: m, height: m, color: rgb(0, 0, 0) });
}

export interface PdfInput {
  credential: UnsignedCredential; // draft: no documentFingerprint, no proof
  reference: string;
  issuedAt: string;
}

export async function renderCertificatePdf({ credential, reference, issuedAt }: PdfInput): Promise<Uint8Array> {
  const t = templateById(credential.template ?? "university-degree");
  const a = credential.credentialSubject.achievement;
  const doc = await PDFDocument.create();
  const fixed = new Date(issuedAt);
  doc.setTitle(safe(`${t.documentTitle} - ${a.title} (synthetic demo)`));
  doc.setSubject("Synthetic VERIDOCS demo credential. Not an official document.");
  doc.setKeywords(["VERIDOCS", "synthetic", "demo", "not-official"]);
  doc.setProducer("VERIDOCS educational prototype");
  doc.setCreator("VERIDOCS");
  doc.setAuthor(safe(credential.issuer.name));
  doc.setCreationDate(fixed);
  doc.setModificationDate(fixed);

  const page = doc.addPage([842, 595]); // A4 landscape
  const serif = await doc.embedFont(StandardFonts.TimesRoman);
  const serifBold = await doc.embedFont(StandardFonts.TimesRomanBold);
  const serifItalic = await doc.embedFont(StandardFonts.TimesRomanItalic);
  const sans = await doc.embedFont(StandardFonts.Helvetica);
  const sansBold = await doc.embedFont(StandardFonts.HelveticaBold);
  const mono = await doc.embedFont(StandardFonts.Courier);
  const W = page.getWidth();
  const H = page.getHeight();

  page.drawRectangle({ x: 0, y: 0, width: W, height: H, color: rgb(0.965, 0.957, 0.933) });
  page.drawRectangle({ x: 22, y: 22, width: W - 44, height: H - 44, borderColor: GOLD, borderWidth: 1.5 });
  page.drawRectangle({ x: 30, y: 30, width: W - 60, height: H - 60, borderColor: GOLD, borderWidth: 0.5, opacity: 0 });

  // Watermarks (behind content): diagonal, light.
  // Positioned so the rotated text (~575pt wide) stays inside the page.
  for (const [x, y] of [[110, 95], [215, 225]]) {
    page.drawText(WATERMARK, { x, y, size: 34, font: sansBold, color: RED, opacity: 0.09, rotate: degrees(24) });
  }
  // Banner
  page.drawRectangle({ x: 30, y: H - 58, width: W - 60, height: 28, color: rgb(0.98, 0.92, 0.9) });
  centered(page, `SYNTHETIC ${WATERMARK} - FOR EDUCATIONAL USE ONLY`, H - 49, sansBold, 10, RED);

  centered(page, credential.issuer.name.toUpperCase(), H - 98, sansBold, 12, NAVY);
  centered(page, t.documentTitle, H - 140, serifBold, 30, NAVY);

  const isEmployment = a.kind === "employment-verification";
  centered(page, isEmployment ? "This statement confirms that" : "This certifies that", H - 178, serifItalic, 13, MUTED);
  centered(page, credential.credentialSubject.name, H - 218, serifBold, 32, NAVY);
  centered(page, isEmployment ? "is or was employed in the role of" : a.kind === "transcript" ? "completed the programme" : "has been awarded", H - 248, serifItalic, 13, MUTED);
  centered(page, a.title, H - 282, serif, 22, TEAL);
  const sub = [a.level, a.fieldOfStudy, a.grade ? `with ${a.grade}` : undefined].filter(Boolean).join("  |  ");
  if (sub) centered(page, sub, H - 308, sans, 11, NAVY);

  // Details (transcript modules, hours, employment dates)
  if (a.details?.length) {
    const rows = a.details.slice(0, 12);
    let y = H - 340;
    const x = 220;
    for (const d of rows) {
      page.drawText(safe(d.label).slice(0, 60), { x, y, size: 9.5, font: sans, color: NAVY });
      const v = safe(d.value).slice(0, 60);
      page.drawText(v, { x: W - 220 - sans.widthOfTextAtSize(v, 9.5), y, size: 9.5, font: sansBold, color: NAVY });
      page.drawLine({ start: { x, y: y - 4 }, end: { x: W - 220, y: y - 4 }, thickness: 0.3, color: GOLD });
      y -= 15;
    }
    if (a.details.length > 12) page.drawText(`+ ${a.details.length - 12} more in the signed credential`, { x, y, size: 8, font: sans, color: MUTED });
  }

  // Footer: dates, identifiers, QR
  const fy = 70;
  page.drawText("Awarded / dated", { x: 70, y: fy + 46, size: 8, font: sansBold, color: MUTED });
  page.drawText(safe(fmt(a.awardedOn)), { x: 70, y: fy + 32, size: 11, font: serif, color: NAVY });
  page.drawText("Valid until", { x: 230, y: fy + 46, size: 8, font: sansBold, color: MUTED });
  page.drawText(credential.validUntil ? safe(fmt(credential.validUntil)) : "No expiry", { x: 230, y: fy + 32, size: 11, font: serif, color: NAVY });
  page.drawText(`Credential ID  ${credential.id}`, { x: 70, y: fy + 8, size: 7.5, font: mono, color: MUTED });
  page.drawText(`Issued ${issuedAt}  |  version ${credential.version}`, { x: 70, y: fy - 4, size: 7.5, font: mono, color: MUTED });
  page.drawText("The signed credential package, not this PDF, is the proof. This PDF's SHA-256 is recorded inside it.", { x: 70, y: fy - 18, size: 7.5, font: sans, color: MUTED });

  const qrSize = 104;
  const qx = W - 70 - qrSize;
  drawQr(page, qrPayload(reference), qx, fy - 6, qrSize);
  const cap = `ref ${reference}`;
  page.drawText(cap, { x: qx + (qrSize - mono.widthOfTextAtSize(cap, 6.5)) / 2, y: fy - 15, size: 6.5, font: mono, color: MUTED });
  const note = "Resolves only where the package is available";
  page.drawText(note, { x: qx + qrSize - sans.widthOfTextAtSize(note, 6.5), y: fy - 24, size: 6.5, font: sans, color: MUTED });

  return doc.save({ useObjectStreams: false });
}

export function pdfFilename(c: UnsignedCredential) {
  const slug = c.credentialSubject.achievement.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
  return `veridocs-demo-${slug || "credential"}-${c.id.slice(-8)}.pdf`;
}
