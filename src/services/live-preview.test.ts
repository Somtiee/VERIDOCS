import { describe, expect, it } from "vitest";
import { scenarioById } from "@/data/demo/scenarios";
import { ephemeralPreviewKey, runLivePreview } from "./live-preview";

describe("landing live preview (real crypto, in memory)", () => {
  it("valid verifies, a modified copy is INVALID, a signed revocation is REVOKED", async () => {
    const key = await ephemeralPreviewKey();
    const run = (id: "valid" | "modified" | "revoked") => {
      const s = scenarioById(id);
      return runLivePreview(s.sealed, s.presented, key, { revoke: id === "revoked", now: new Date("2026-12-04T10:00:00Z") });
    };
    const v = await run("valid");
    expect(v.state).toBe("VERIFIED");
    expect(v.signature).toMatch(/^[A-Za-z0-9_-]{86}$/);
    expect((await run("modified")).state).toBe("INVALID");
    const r = await run("revoked");
    expect(r.state).toBe("REVOKED");
    expect(r.results.find((x) => x.layer === "status")?.code).toBe("REVOKED");
  });
});
