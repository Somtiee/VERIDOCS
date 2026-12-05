import { bytesToHex, utf8Encode } from "./encoding";

/**
 * SHA-256 via the native Web Crypto API (FIPS 180-4). No custom hashing.
 * Requires a secure context in browsers (HTTPS or localhost).
 */
export async function sha256(data: Uint8Array): Promise<Uint8Array> {
  const subtle = getSubtle();
  // Copy into a fresh ArrayBuffer so SharedArrayBuffer-backed views are rejected safely.
  const buf = new Uint8Array(data).buffer;
  return new Uint8Array(await subtle.digest("SHA-256", buf));
}

export async function sha256Hex(data: Uint8Array | string): Promise<string> {
  return bytesToHex(await sha256(typeof data === "string" ? utf8Encode(data) : data));
}

export function getSubtle(): SubtleCrypto {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error(
      "Web Crypto SubtleCrypto is unavailable. VERIDOCS requires a secure context (HTTPS or localhost).",
    );
  }
  return subtle;
}
