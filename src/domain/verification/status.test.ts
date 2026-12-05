import { describe, expect, it } from "vitest";
import {
  CHECK_LAYERS,
  type LayerResult,
  resolveOverallState,
  TRUST_CODES,
  VERIFICATION_STATES,
} from "./status";

const allPass = (): LayerResult[] => CHECK_LAYERS.map((layer) => ({ layer, outcome: "pass", code: "OK" }));
const withLayer = (r: LayerResult): LayerResult[] => [...allPass().filter((x) => x.layer !== r.layer), r];

describe("verification states", () => {
  it("defines exactly the seven required states", () => {
    expect([...VERIFICATION_STATES].sort()).toEqual(
      ["EXPIRED", "INDETERMINATE", "INVALID", "REVOKED", "UNKNOWN", "UNTRUSTED_ISSUER", "VERIFIED"].sort(),
    );
  });
});

describe("resolveOverallState", () => {
  it("is VERIFIED only when every layer passes", () => {
    expect(resolveOverallState(allPass())).toBe("VERIFIED");
  });
  it("is INDETERMINATE when any layer is missing", () => {
    expect(resolveOverallState(allPass().slice(1))).toBe("INDETERMINATE");
    expect(resolveOverallState([])).toBe("INDETERMINATE");
  });
  it("is INDETERMINATE when status is unavailable", () => {
    expect(resolveOverallState(withLayer({ layer: "status", outcome: "unavailable", code: "NO_STATUS_LIST" }))).toBe(
      "INDETERMINATE",
    );
  });
  it.each(["structure", "integrity", "authenticity"] as const)("is INVALID when %s fails", (layer) => {
    expect(resolveOverallState(withLayer({ layer, outcome: "fail", code: "X" }))).toBe("INVALID");
  });
  it("is UNKNOWN when the issuer is not in the directory", () => {
    expect(
      resolveOverallState(withLayer({ layer: "trust", outcome: "fail", code: TRUST_CODES.UNKNOWN_ISSUER })),
    ).toBe("UNKNOWN");
  });
  it("is UNTRUSTED_ISSUER when the issuer is known but not trusted", () => {
    expect(resolveOverallState(withLayer({ layer: "trust", outcome: "fail", code: TRUST_CODES.UNTRUSTED }))).toBe(
      "UNTRUSTED_ISSUER",
    );
  });
  it("is REVOKED when status fails", () => {
    expect(resolveOverallState(withLayer({ layer: "status", outcome: "fail", code: "REVOKED" }))).toBe("REVOKED");
  });
  it("is EXPIRED when validity fails with EXPIRED", () => {
    expect(resolveOverallState(withLayer({ layer: "validity", outcome: "fail", code: "EXPIRED" }))).toBe("EXPIRED");
  });
  it("is INVALID when not yet valid", () => {
    expect(resolveOverallState(withLayer({ layer: "validity", outcome: "fail", code: "NOT_YET_VALID" }))).toBe(
      "INVALID",
    );
  });
  it("never reports REVOKED or EXPIRED for a forged credential", () => {
    const results: LayerResult[] = [
      ...allPass().filter((r) => !["authenticity", "status", "validity"].includes(r.layer)),
      { layer: "authenticity", outcome: "fail", code: "SIGNATURE_MISMATCH" },
      { layer: "status", outcome: "fail", code: "REVOKED" },
      { layer: "validity", outcome: "fail", code: "EXPIRED" },
    ];
    expect(resolveOverallState(results)).toBe("INVALID");
  });
  it("a passing integrity check alone is never VERIFIED", () => {
    expect(resolveOverallState([{ layer: "integrity", outcome: "pass", code: "DIGEST_MATCH" }])).toBe(
      "INDETERMINATE",
    );
  });
});
