import { z } from "zod";

/**
 * VERIDOCS verification states. See docs/PRODUCT_SPEC.md §4 and
 * docs/THREAT_MODEL.md §2 for the meaning of each state.
 *
 * A VERIFIED result means: well-formed, signature valid for a key in the
 * local trusted issuer directory, within its validity window, and not known
 * to be revoked at the time of the check. It NEVER means the real-world
 * claims are true or that a paper document is genuine.
 */
export const VERIFICATION_STATES = [
  "VERIFIED",
  "INVALID",
  "UNKNOWN",
  "EXPIRED",
  "REVOKED",
  "UNTRUSTED_ISSUER",
  "INDETERMINATE",
] as const;

export const VerificationStateSchema = z.enum(VERIFICATION_STATES);
export type VerificationState = z.infer<typeof VerificationStateSchema>;

/** Independent verification layers. Each is reported separately. */
export const CHECK_LAYERS = [
  "structure", // schema / well-formedness
  "integrity", // fingerprint / digest match
  "authenticity", // signature valid for the referenced issuer key
  "trust", // issuer key present and trusted in the local directory
  "validity", // validFrom / validUntil window
  "status", // revocation status
] as const;
export type CheckLayer = (typeof CHECK_LAYERS)[number];

export const CHECK_OUTCOMES = ["pass", "fail", "unavailable", "skipped"] as const;
export type CheckOutcome = (typeof CHECK_OUTCOMES)[number];

export interface LayerResult {
  layer: CheckLayer;
  outcome: CheckOutcome;
  /** Stable machine-readable reason code, e.g. SIGNATURE_MISMATCH. */
  code: string;
}

/**
 * Trust sub-outcome. `fail` on the trust layer is split into "the issuer key
 * is not in the directory" (UNKNOWN) and "the issuer is in the directory but
 * not trusted / suspended" (UNTRUSTED_ISSUER) via the reason code.
 */
export const TRUST_CODES = {
  UNKNOWN_ISSUER: "ISSUER_NOT_IN_DIRECTORY",
  UNTRUSTED: "ISSUER_NOT_TRUSTED",
} as const;

/**
 * Resolve the overall state from per-layer results using a fixed precedence.
 * Precedence (first match wins):
 *   1. structure/integrity/authenticity fail  -> INVALID
 *   2. trust fail (issuer not in directory)   -> UNKNOWN
 *   3. trust fail (issuer not trusted)        -> UNTRUSTED_ISSUER
 *   4. status fail                            -> REVOKED
 *   5. validity fail with code EXPIRED        -> EXPIRED
 *   6. validity fail (other, e.g. not yet valid) -> INVALID
 *   7. any required layer unavailable/skipped -> INDETERMINATE
 *   8. all layers pass                        -> VERIFIED
 *
 * Revocation and expiry are only meaningful once authenticity and trust are
 * established, so a forged "revoked" credential reports INVALID, not REVOKED.
 */
export function resolveOverallState(results: readonly LayerResult[]): VerificationState {
  const byLayer = new Map<CheckLayer, LayerResult>();
  for (const r of results) byLayer.set(r.layer, r);

  const failed = (layer: CheckLayer) => byLayer.get(layer)?.outcome === "fail";

  if (failed("structure") || failed("integrity") || failed("authenticity")) return "INVALID";

  const trust = byLayer.get("trust");
  if (trust?.outcome === "fail") {
    return trust.code === TRUST_CODES.UNKNOWN_ISSUER ? "UNKNOWN" : "UNTRUSTED_ISSUER";
  }

  if (failed("status")) return "REVOKED";

  const validity = byLayer.get("validity");
  if (validity?.outcome === "fail") return validity.code === "EXPIRED" ? "EXPIRED" : "INVALID";

  for (const layer of CHECK_LAYERS) {
    const r = byLayer.get(layer);
    if (!r || r.outcome !== "pass") return "INDETERMINATE";
  }
  return "VERIFIED";
}
