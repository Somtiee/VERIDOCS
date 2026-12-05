/**
 * Classification of decoded QR text. Pure: no navigation, no network.
 *
 * A VERIDOCS QR carries only an opaque 22-character reference, either bare or
 * in the fragment of the public verify URL. Anything else is reported to the
 * user as untrusted text; the app never follows URLs found in a QR code.
 */
import { appOrigin } from "@/lib/app-origin";

export const MAX_QR_TEXT = 4096;
const REF = /^[A-Za-z0-9_-]{22}$/;

export type QrPayload =
  | { kind: "reference"; reference: string; source: "veridocs-url" | "bare" }
  | { kind: "foreign-url"; text: string; host: string }
  | { kind: "text"; text: string }
  | { kind: "empty" }
  | { kind: "too-long"; length: number };

/**
 * `appOrigins`: origins whose /verify links count as VERIDOCS references
 * (default: this deployment's origin). localhost is always accepted for
 * development. Any other host is reported as a foreign URL and never opened.
 */
export function classifyQrPayload(input: string, appOrigins: string[] = [appOrigin()]): QrPayload {
  if (input.length > MAX_QR_TEXT) return { kind: "too-long", length: input.length };
  // Strip control characters a scanner may append; never interpret markup.
  const text = input.replace(/[\u0000-\u001f\u007f]/g, "").trim();
  if (!text) return { kind: "empty" };
  if (REF.test(text)) return { kind: "reference", reference: text, source: "bare" };

  let url: URL | null = null;
  try {
    url = new URL(text);
  } catch {
    url = null;
  }
  if (url && (url.protocol === "https:" || url.protocol === "http:")) {
    const hosts = appOrigins.flatMap((o) => {
      try {
        return [new URL(o).host];
      } catch {
        return [];
      }
    });
    const sameApp = hosts.includes(url.host) || url.hostname === "localhost" || url.hostname === "127.0.0.1";
    const m = url.hash.match(/^#ref=([A-Za-z0-9_-]{22})$/);
    if (sameApp && url.pathname === "/verify" && m && !url.search) return { kind: "reference", reference: m[1], source: "veridocs-url" };
    return { kind: "foreign-url", text: text.slice(0, 300), host: url.host };
  }
  return { kind: "text", text: text.slice(0, 300) };
}

export function describeQrPayload(p: QrPayload): string {
  switch (p.kind) {
    case "reference":
      return "VERIDOCS credential reference found.";
    case "foreign-url":
      return `This QR code points to another website (${p.host}). VERIDOCS does not open links from QR codes.`;
    case "text":
      return "This QR code does not contain a VERIDOCS credential reference.";
    case "empty":
      return "The QR code is empty.";
    case "too-long":
      return `The QR content is too long (${p.length} characters) to be a VERIDOCS reference.`;
  }
}
