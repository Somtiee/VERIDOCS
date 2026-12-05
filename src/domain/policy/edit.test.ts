import { describe, expect, it } from "vitest";
import { addCondition, addGate, blankPolicy, canConnect, connect, disconnect, removeNode, setGateOp, setOutput } from "./edit";
import { compilePolicy } from "./engine";
import { parsePolicyObject } from "./parser";
import { POLICY_TEMPLATES } from "./templates";

describe("policy graph editing", () => {
  it("prevents invalid connections with a reason", () => {
    const t = POLICY_TEMPLATES[0]; // degree/diploma → award; all = AND(…, award, …)
    expect(canConnect(t, "sig", "sig")).toMatchObject({ ok: false, reason: expect.stringMatching(/itself/) });
    expect(canConnect(t, "award", "sig")).toMatchObject({ ok: false, reason: expect.stringMatching(/inputs/) });
    expect(canConnect(t, "sig", "all")).toMatchObject({ ok: false, reason: expect.stringMatching(/already connected/) });
    expect(canConnect(t, "all", "award")).toMatchObject({ ok: false, reason: expect.stringMatching(/circular/) });
    expect(canConnect(t, "ghost", "all")).toMatchObject({ ok: false });
    expect(canConnect(t, "sig", "award")).toEqual({ ok: true });
    const pp = POLICY_TEMPLATES[3];
    expect(canConnect(pp, "inst", "minimal")).toMatchObject({ ok: false, reason: expect.stringMatching(/exactly one input/) });
    expect(() => connect(t, "all", "award")).toThrow(/circular/);
  });

  it("builds a policy from a blank one using only edit operations, and it compiles", () => {
    let p = blankPolicy("my-test");
    expect(compilePolicy(p).ok).toBe(true);
    const a = addCondition(p, "credential.notRevoked");
    const g = addGate(a.policy, "NOT");
    p = connect(g.policy, a.id, g.id);
    // the new NOT is disconnected until wired to the output path
    expect(parsePolicyObject(p).issues.map((i) => i.code)).toContain("DISCONNECTED");
    p = connect(p, g.id, "and1");
    expect(compilePolicy(p).ok).toBe(true);
    p = setGateOp(p, "and1", "OR");
    expect(compilePolicy(p).ok).toBe(true);
    p = disconnect(p, g.id, "and1");
    expect(parsePolicyObject(p).ok).toBe(false);
    p = removeNode(removeNode(p, g.id), a.id);
    expect(compilePolicy(p).ok).toBe(true);
    expect(p.layout?.[a.id]).toBeUndefined();
  });

  it("removing the output node or emptying a gate is reported, never silently repaired", () => {
    const p = removeNode(blankPolicy("x"), "and1");
    expect(parsePolicyObject(p).issues.map((i) => i.code)).toContain("OUTPUT_MISSING");
    const q = removeNode(removeNode(blankPolicy("x"), "c1"), "c2");
    expect(parsePolicyObject(q).ok).toBe(false);
    expect(setOutput(blankPolicy("x"), "c1").output).toBe("c1");
    expect(setGateOp(blankPolicy("x"), "and1", "NOT").nodes.find((n) => n.id === "and1")).toMatchObject({ inputs: ["c1"] });
  });
});
