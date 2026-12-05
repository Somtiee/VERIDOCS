import canonicalizeImpl from "canonicalize";
import { utf8Encode } from "./encoding";

/**
 * JSON Canonicalization Scheme (RFC 8785) via the `canonicalize` package.
 * Used so that the bytes that are hashed and signed are deterministic.
 *
 * Rejects values JCS cannot represent faithfully (undefined, functions,
 * non-finite numbers) instead of silently dropping them.
 */
export function canonicalize(value: unknown): string {
  assertJcsSafe(value, "$");
  const out = canonicalizeImpl(value);
  if (typeof out !== "string") throw new Error("Value cannot be canonicalized");
  return out;
}

export function canonicalBytes(value: unknown): Uint8Array {
  return utf8Encode(canonicalize(value));
}

function assertJcsSafe(value: unknown, path: string): void {
  if (value === null) return;
  switch (typeof value) {
    case "string":
    case "boolean":
      return;
    case "number":
      if (!Number.isFinite(value)) throw new Error(`Non-finite number at ${path}`);
      return;
    case "object":
      if (Array.isArray(value)) {
        value.forEach((v, i) => assertJcsSafe(v, `${path}[${i}]`));
        return;
      }
      for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
        if (v === undefined) throw new Error(`Undefined value at ${path}.${k}`);
        assertJcsSafe(v, `${path}.${k}`);
      }
      return;
    default:
      throw new Error(`Unsupported JSON type "${typeof value}" at ${path}`);
  }
}
