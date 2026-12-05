/**
 * Issuer keys: ECDSA P-256 with SHA-256 via the native Web Crypto API.
 * - Private keys are generated NON-EXTRACTABLE: their bytes can never be
 *   exported, logged or placed in a package.
 * - Public keys travel as JWK. Imports are validated strictly before use.
 * - Key identifiers are RFC 7638 JWK thumbprints (SHA-256, base64url).
 * See docs/CRYPTOGRAPHY.md.
 */
import { z } from "zod";
import { canonicalize } from "./canonical";
import { sha256 } from "./digest";
import { base64UrlToBytes, bytesToBase64Url, utf8Encode } from "./encoding";
import { getSubtle } from "./digest";

export const ECDSA_P256 = { name: "ECDSA", namedCurve: "P-256" } as const;
export const ECDSA_SHA256 = { name: "ECDSA", hash: "SHA-256" } as const;

const B64U_32 = z.string().regex(/^[A-Za-z0-9_-]{43}$/, "must be 32 bytes base64url");

/** Public P-256 JWK. Strict: private members (d) or other fields are rejected. */
export const PublicJwkSchema = z.strictObject({
  kty: z.literal("EC"),
  crv: z.literal("P-256"),
  x: B64U_32,
  y: B64U_32,
  key_ops: z.array(z.literal("verify")).optional(),
  ext: z.literal(true).optional(),
});
export type PublicJwk = z.infer<typeof PublicJwkSchema>;

export interface IssuerKeyPair {
  privateKey: CryptoKey;
  publicKey: CryptoKey;
  publicJwk: PublicJwk;
  thumbprint: string;
}

/** Generates a P-256 key pair whose private half can never leave the browser. */
export async function generateIssuerKeyPair(): Promise<IssuerKeyPair> {
  const subtle = getSubtle();
  const pair = (await subtle.generateKey(ECDSA_P256, false, ["sign", "verify"])) as CryptoKeyPair;
  const publicJwk = await exportPublicJwk(pair.publicKey);
  return { privateKey: pair.privateKey, publicKey: pair.publicKey, publicJwk, thumbprint: await jwkThumbprint(publicJwk) };
}

export async function exportPublicJwk(publicKey: CryptoKey): Promise<PublicJwk> {
  if (publicKey.type !== "public") throw new Error("Refusing to export a non-public key");
  const jwk = await getSubtle().exportKey("jwk", publicKey);
  return PublicJwkSchema.parse({ kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y });
}

export class InvalidPublicKeyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidPublicKeyError";
  }
}

/**
 * Validates and imports a public JWK. Rejects wrong key types/curves, private
 * material, malformed coordinates and points that are not on the curve
 * (Web Crypto performs the curve check during import).
 */
export async function importPublicJwk(input: unknown): Promise<{ key: CryptoKey; jwk: PublicJwk; thumbprint: string }> {
  if (input && typeof input === "object" && "d" in input) throw new InvalidPublicKeyError("Private key material is not accepted");
  const parsed = PublicJwkSchema.safeParse(input);
  if (!parsed.success) throw new InvalidPublicKeyError(`Invalid public key: ${parsed.error.issues[0]?.path.join(".") || "jwk"} ${parsed.error.issues[0]?.message ?? ""}`.trim());
  const jwk = { kty: "EC", crv: "P-256", x: parsed.data.x, y: parsed.data.y };
  let key: CryptoKey;
  try {
    key = await getSubtle().importKey("jwk", jwk, ECDSA_P256, true, ["verify"]);
  } catch {
    throw new InvalidPublicKeyError("Invalid public key: point is not on the P-256 curve");
  }
  return { key, jwk: parsed.data, thumbprint: await jwkThumbprint(parsed.data) };
}

/** RFC 7638 §3: SHA-256 over the JSON of the required members, lexicographic, no whitespace. */
export async function jwkThumbprint(jwk: Pick<PublicJwk, "crv" | "kty" | "x" | "y">): Promise<string> {
  const members = { crv: jwk.crv, kty: jwk.kty, x: jwk.x, y: jwk.y };
  return bytesToBase64Url(await sha256(utf8Encode(canonicalize(members))));
}

/** ECDSA P-256/SHA-256 signature, IEEE P1363 r||s (64 bytes), base64url. */
export async function signBytes(privateKey: CryptoKey, data: Uint8Array): Promise<string> {
  const sig = await getSubtle().sign(ECDSA_SHA256, privateKey, new Uint8Array(data).buffer);
  return bytesToBase64Url(new Uint8Array(sig));
}

export async function verifyBytes(publicKey: CryptoKey, signatureB64u: string, data: Uint8Array): Promise<boolean> {
  let sig: Uint8Array;
  try {
    sig = base64UrlToBytes(signatureB64u);
  } catch {
    return false;
  }
  if (sig.length !== 64) return false;
  return getSubtle().verify(ECDSA_SHA256, publicKey, new Uint8Array(sig).buffer, new Uint8Array(data).buffer);
}

/** Cryptographically secure random bytes as base64url (Web Crypto CSPRNG). */
export function randomToken(bytes = 16): string {
  const b = new Uint8Array(bytes);
  globalThis.crypto.getRandomValues(b);
  return bytesToBase64Url(b);
}

/** RFC 4122 v4 UUID from the Web Crypto CSPRNG. */
export function randomUrnUuid(): string {
  return `urn:uuid:${globalThis.crypto.randomUUID()}`;
}
