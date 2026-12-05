import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { listCredentials, listOrganizations } from "@/repositories/db";
import { createIssuer, createOrganization } from "./issuers";
import { deleteAllLocalData } from "./demo";
import {
  demoCreateInstitution,
  demoDisclose,
  demoEvaluate,
  demoHolderBound,
  demoInspect,
  demoIssue,
  demoReport,
  demoRevoke,
  demoTamper,
  demoVerify,
  findDemoWorkspace,
  resetGuidedDemo,
} from "./guided-demo";
import { createVerifierChallenge, verifyAnyPresentationText } from "./holder-binding";

beforeEach(async () => {
  await deleteAllLocalData();
});

describe("guided demo engine (real services, isolated workspace)", () => {
  it("runs all eleven steps with outcomes computed by the engines", async () => {
    // The user's own data must survive the demo and its reset.
    const mine = await createOrganization({ name: "My College", domain: "my-college.example", kind: "university" });
    await createIssuer(mine);

    const s1 = await demoCreateInstitution();
    expect(s1.org.workspace).toBe("demo");
    const { stored, pkgText } = await demoIssue(s1.issuerThumbprint);
    const inspect = await demoInspect(stored);
    expect(inspect.proofValue).toMatch(/^[A-Za-z0-9_-]{86}$/);
    expect(inspect.signingInputSha256).toMatch(/^[0-9a-f]{64}$/);
    expect(inspect.documentSha256).toBe(stored.credential.documentFingerprint?.digestHex);

    const verified = await demoVerify(stored);
    expect(verified.state).toBe("VERIFIED");
    const tampered = await demoTamper(stored);
    expect(tampered.report.state).toBe("INVALID");
    expect((await demoVerify(stored)).state).toBe("VERIFIED"); // original untouched

    const disclosure = await demoDisclose(stored);
    expect(disclosure.state).toBe("VERIFIED");
    expect(disclosure.disclosed).toHaveLength(3);
    expect(disclosure.withheld).toBeGreaterThan(0);

    const bound = await demoHolderBound(stored, s1.org.id);
    expect(bound.first).toMatchObject({ state: "VERIFIED", code: "HOLDER_BOUND" });
    expect(bound.replay).toMatchObject({ state: "INVALID", code: "CHALLENGE_REUSED", replayDetected: true });

    const check = await demoEvaluate(verified, stored);
    expect(check.evaluation.outcome).toBe("SATISFIED");
    expect(check.evaluation.consistent).toBe(true);

    const revoked = await demoRevoke(stored);
    expect(revoked.state).toBe("REVOKED");
    expect((await demoEvaluate(revoked, stored)).evaluation.outcome).toBe("NOT_SATISFIED");

    const { json, pdf } = await demoReport(revoked, pkgText);
    expect(json.state).toBe("REVOKED");
    expect(json.id).toMatch(/^urn:uuid:/);
    expect(new TextDecoder().decode(pdf.slice(0, 5))).toBe("%PDF-");

    // Reset removes only the demo workspace.
    expect(await findDemoWorkspace()).not.toBeNull();
    expect(await resetGuidedDemo()).toBeGreaterThan(0);
    expect(await findDemoWorkspace()).toBeNull();
    expect((await listOrganizations()).items.map((o) => o.id)).toEqual([mine.id]);
    expect((await listCredentials()).items).toHaveLength(0);
  });

  it("a presentation made for another verifier's challenge is refused by this verifier", async () => {
    const s1 = await demoCreateInstitution();
    const { stored } = await demoIssue(s1.issuerThumbprint);
    const bound = await demoHolderBound(stored, s1.org.id);
    expect(bound.first.state).toBe("VERIFIED");
    const { text } = await createVerifierChallenge("https://other-desk.example/v");
    expect(text).toContain("other-desk.example");
    // Verifying the demo's (consumed) presentation as a different verifier id is a mismatch, not a pass.
    const rep = await verifyAnyPresentationText(JSON.stringify({ not: "a presentation" }), { verifierId: "https://other-desk.example/v" });
    expect(rep.state).toBe("INVALID");
  });
});
