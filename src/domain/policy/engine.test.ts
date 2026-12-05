import { describe, expect, it } from "vitest";
import { load } from "@/domain/circuit/tap02";
import type { LayerResult } from "@/domain/verification/status";
import { CircuitTooLargeError, compileDualRail } from "./compiler";
import type { Condition } from "./conditions";
import { circuitDocument, compilePolicy, evaluateCompiled, policyFingerprint } from "./engine";
import { type EvidenceInput, manualEvidence, mapEvidence } from "./evidence";
import { evaluateGraph } from "./explain";
import { and3, not3, or3, type Tri, TRI_VALUES } from "./logic";
import { type BExpr, evaluateExpr, extractVariables, normalize, printExpr, toExpression } from "./normalize";
import { parsePolicyObject, parsePolicyText } from "./parser";
import { type Policy, POLICY_FORMAT, POLICY_LIMITS, type PolicyNode } from "./schema";
import { decodeAssignment, encodeAssignment, InvalidCircuitInputError, simulate } from "./simulate";
import { POLICY_TEMPLATES } from "./templates";
import { exhaustiveEquivalence, rowAssignment, rowCount, truthTablePage, TruthTableLimitError } from "./truth-table";

const C = (i: number): Condition => ({ type: "attribute.disclosed", params: { name: `detail:c${i}` } });
const policy = (nodes: PolicyNode[], output: string, extra: Partial<Policy> = {}): Policy => ({ format: POLICY_FORMAT, id: "t", name: "Test", description: "", nodes, output, ...extra });
const cond = (id: string, i: number): PolicyNode => ({ kind: "condition", id, condition: C(i) });
const gate = (id: string, op: "AND" | "OR" | "NOT", inputs: string[]): PolicyNode => ({ kind: "gate", id, op, inputs });

/** Deterministic PRNG (mulberry32) so property tests are reproducible. */
function rng(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Random connected DAG policy: `nVars` conditions, up to `nGates` gates, sharing allowed. */
function randomPolicy(r: () => number, nVars: number, nGates: number): Policy {
  const nodes: PolicyNode[] = [];
  const pool: string[] = [];
  for (let i = 0; i < nVars; i++) {
    nodes.push(cond(`c${i}`, i));
    pool.push(`c${i}`);
  }
  const used = new Set<string>();
  for (let g = 0; g < nGates; g++) {
    const opR = r();
    const op = opR < 0.2 ? "NOT" : opR < 0.6 ? "AND" : "OR";
    const k = op === "NOT" ? 1 : 2 + Math.floor(r() * 3);
    const ins = new Set<string>();
    // prefer unused nodes so everything ends up connected
    const unused = pool.filter((p) => !used.has(p));
    while (ins.size < Math.min(k, pool.length)) ins.add(unused.length && r() < 0.7 ? unused[Math.floor(r() * unused.length)] : pool[Math.floor(r() * pool.length)]);
    if (op !== "NOT" && ins.size < 2) continue;
    const id = `g${g}`;
    nodes.push(gate(id, op, [...ins]));
    ins.forEach((i) => used.add(i));
    pool.push(id);
  }
  const roots = pool.filter((p) => !used.has(p));
  const out = roots.length === 1 ? roots[0] : "root";
  if (roots.length > 1) nodes.push(gate("root", r() < 0.5 ? "AND" : "OR", roots));
  return policy(nodes, out);
}

const allAssignments = (n: number) => Array.from({ length: rowCount(n, "kleene") }, (_, r) => rowAssignment(r, n, "kleene"));

describe("Kleene logic", () => {
  it("matches the strong Kleene truth tables", () => {
    expect(and3(["T", "U"])).toBe("U");
    expect(and3(["F", "U"])).toBe("F");
    expect(or3(["T", "U"])).toBe("T");
    expect(or3(["F", "U"])).toBe("U");
    expect(not3("U")).toBe("U");
    expect(and3([])).toBe("T");
  });
});

describe("templates", () => {
  it("there are five required templates and each compiles to a well-formed TAP-02 netlist", () => {
    expect(POLICY_TEMPLATES.map((t) => t.id)).toEqual(["academic-qualification", "professional-certification", "employment-credential", "privacypass-attributes", "document-integrity"]);
    for (const t of POLICY_TEMPLATES) {
      expect(parsePolicyObject(t).ok).toBe(true);
      const c = compilePolicy(t);
      expect(c.ok, t.id).toBe(true);
      const v = load(c.circuit!.netlist, c.circuit!.nIn, 2);
      expect(v.nState).toBe(0);
      expect(c.circuit!.outputs).toEqual([c.circuit!.signalCount - 2, c.circuit!.signalCount - 1]);
    }
  });

  it("each template's circuit is exhaustively equivalent (3^n rows) to its original and normalized expressions and to the drawn graph", () => {
    for (const t of POLICY_TEMPLATES) {
      const c = compilePolicy(t);
      const n = c.variables.length;
      expect(exhaustiveEquivalence(c.expression!, c.circuit!, n).mismatches).toEqual([]);
      for (const a of allAssignments(n)) {
        const g = evaluateGraph(t, c.variables, a).values.get(t.output);
        expect(evaluateExpr(c.normalized!, a)).toBe(g);
      }
    }
  });

  it("compiles deterministically, and the fingerprint ignores layout", async () => {
    const t = POLICY_TEMPLATES[0];
    expect(compilePolicy(t).circuit!.netlist).toEqual(compilePolicy(structuredClone(t)).circuit!.netlist);
    expect(await policyFingerprint(t)).toBe(await policyFingerprint({ ...t, layout: {} }));
    expect(await policyFingerprint(t)).not.toBe(await policyFingerprint({ ...t, name: "Changed" }));
  });

  it("produces a downloadable circuit document with the netlist, convention and compatibility note", async () => {
    const doc = await circuitDocument(compilePolicy(POLICY_TEMPLATES[3]));
    expect(doc.format).toBe("veridocs-circuit/1");
    expect(doc.netlistHex).toMatch(/^0x(00[0-9a-f]{12})+$/);
    expect(doc.encoding.compatibility).toMatch(/Not a claim of full TAP-02 conformance/);
    expect(doc.inputs).toHaveLength(2 * 7);
  });
});

describe("compiler ≡ evaluator (property tests, seeded)", () => {
  it("random DAG policies (1–6 conditions, shared sub-graphs) agree on every Kleene assignment", () => {
    const r = rng(20261204);
    let checked = 0;
    for (let i = 0; i < 300; i++) {
      const p = randomPolicy(r, 1 + Math.floor(r() * 6), 1 + Math.floor(r() * 9));
      const c = compilePolicy(p);
      expect(c.ok, JSON.stringify(c.issues)).toBe(true);
      const eq = exhaustiveEquivalence(c.expression!, c.circuit!, c.variables.length);
      expect(eq.mismatches).toEqual([]);
      checked += eq.checked;
    }
    expect(checked).toBeGreaterThan(10_000);
  });

  it("normalization preserves meaning and yields negation normal form", () => {
    const r = rng(7);
    for (let i = 0; i < 200; i++) {
      const p = randomPolicy(r, 1 + Math.floor(r() * 5), 2 + Math.floor(r() * 8));
      const vars = extractVariables(p);
      const e = toExpression(p, vars);
      const n = normalize(e);
      const nnf = (x: BExpr, under = false): boolean => (x.op === "not" ? !under && x.arg.op === "var" : x.op === "and" || x.op === "or" ? x.args.every((a) => nnf(a)) : true);
      expect(nnf(n)).toBe(true);
      for (const a of allAssignments(vars.length)) expect(evaluateExpr(n, a)).toBe(evaluateExpr(e, a));
    }
  });

  it("never turns UNKNOWN into a pass: refining an UNKNOWN input never flips a decided outcome (monotonicity)", () => {
    const r = rng(99);
    for (let i = 0; i < 60; i++) {
      const p = randomPolicy(r, 2 + Math.floor(r() * 4), 2 + Math.floor(r() * 6));
      const c = compilePolicy(p);
      for (const a of allAssignments(c.variables.length)) {
        const out = simulate(c.circuit!, a).outcome;
        if (out === "UNRESOLVED") continue;
        a.forEach((v, k) => {
          if (v !== "U") return;
          for (const w of ["T", "F"] as Tri[]) {
            const b = [...a];
            b[k] = w;
            expect(simulate(c.circuit!, b).outcome).toBe(out);
          }
        });
      }
    }
  });

  it("a policy that is a single condition, and constants, still put the outputs last (TAP-02 §3.3)", () => {
    const c = compilePolicy(policy([cond("only", 0)], "only"));
    expect(c.ok).toBe(true);
    expect(c.circuit!.gateCount).toBeGreaterThan(0);
    expect(TRI_VALUES.map((v) => simulate(c.circuit!, [v]).outcome)).toEqual(["SATISFIED", "NOT_SATISFIED", "UNRESOLVED"]);
    for (const value of [true, false]) {
      const k = compileDualRail({ op: "const", value }, 0);
      expect(simulate(k, []).outcome).toBe(value ? "SATISFIED" : "NOT_SATISFIED");
      expect(k.outputs).toEqual([k.signalCount - 2, k.signalCount - 1]);
    }
  });

  it("NOT costs no gates (rail swap) and shared sub-expressions are built once", () => {
    const a = compilePolicy(policy([cond("x", 0), cond("y", 1), gate("g", "AND", ["x", "y"])], "g")).circuit!;
    const b = compilePolicy(policy([cond("x", 0), cond("y", 1), gate("g", "AND", ["x", "y"]), gate("n", "NOT", ["g"])], "n")).circuit!;
    expect(b.gateCount).toBeLessThanOrEqual(a.gateCount + 2);
    const shared = compilePolicy(policy([cond("x", 0), cond("y", 1), gate("g", "AND", ["x", "y"]), gate("h", "OR", ["g", "x"]), gate("k", "AND", ["g", "h"])], "k"));
    expect(shared.ok).toBe(true);
    expect(exhaustiveEquivalence(shared.expression!, shared.circuit!, 2).mismatches).toEqual([]);
  });

  it("two nodes with the same condition are one circuit input", () => {
    const c = compilePolicy(policy([cond("a", 0), cond("b", 0), cond("z", 1), gate("g", "AND", ["a", "z"]), gate("h", "OR", ["b", "g"])], "h"));
    expect(c.variables).toHaveLength(2);
    expect(c.variables[0].nodeIds.sort()).toEqual(["a", "b"]);
  });
});

describe("malformed, unsupported and hostile policies", () => {
  const base = POLICY_TEMPLATES[1];
  const codes = (r: ReturnType<typeof parsePolicyObject>) => r.issues.map((i) => i.code);

  it("rejects non-JSON, oversized and schema-invalid documents", () => {
    expect(parsePolicyText("{nope").issues[0].code).toBe("NOT_JSON");
    expect(parsePolicyText(" ".repeat(POLICY_LIMITS.maxBytes + 1)).issues[0].code).toBe("TOO_LARGE");
    expect(codes(parsePolicyObject({ ...base, format: "veridocs-policy/2" }))).toContain("SCHEMA");
    expect(codes(parsePolicyObject({ ...base, extra: 1 }))).toContain("SCHEMA");
    expect(codes(parsePolicyObject({ ...base, nodes: [] }))).toContain("SCHEMA");
  });

  it("rejects unsupported operations and unknown conditions", () => {
    expect(codes(parsePolicyObject({ ...base, nodes: [...base.nodes.slice(0, -1), { kind: "gate", id: "all", op: "XOR", inputs: ["sig", "trusted"] }] }))).toContain("SCHEMA");
    expect(codes(parsePolicyObject({ ...base, nodes: [...base.nodes, { kind: "gate", id: "q", op: "NAND", inputs: ["sig", "trusted"] }] }))).toContain("SCHEMA");
    expect(codes(parsePolicyObject({ ...base, nodes: [{ kind: "condition", id: "sig", condition: { type: "zkp.verified", params: {} } }, ...base.nodes.slice(1)] }))).toContain("SCHEMA");
    expect(codes(parsePolicyObject({ ...base, nodes: [{ kind: "condition", id: "sig", condition: { type: "signature.valid", params: { algorithm: "HMAC" } } }, ...base.nodes.slice(1)] }))).toContain("SCHEMA");
    expect(codes(parsePolicyObject({ ...base, nodes: [{ kind: "latch", id: "l", input: "sig" }, ...base.nodes] }))).toContain("SCHEMA");
  });

  it("reports duplicate ids, unknown references, a missing output, arity and duplicate inputs", () => {
    expect(codes(parsePolicyObject(policy([cond("a", 0), cond("a", 1), gate("g", "AND", ["a", "a"])], "g")))).toEqual(expect.arrayContaining(["DUPLICATE_ID", "DUPLICATE_INPUT"]));
    expect(codes(parsePolicyObject(policy([cond("a", 0), gate("g", "AND", ["a", "ghost"])], "g")))).toContain("UNKNOWN_REFERENCE");
    expect(codes(parsePolicyObject(policy([cond("a", 0)], "nowhere")))).toContain("OUTPUT_MISSING");
    expect(codes(parsePolicyObject(policy([cond("a", 0), cond("b", 1), gate("n", "NOT", ["a", "b"])], "n")))).toContain("ARITY");
    expect(codes(parsePolicyObject(policy([cond("a", 0), gate("g", "AND", ["a"])], "g")))).toContain("ARITY");
  });

  it("detects cyclic graphs (self-loop and longer cycles)", () => {
    const self = parsePolicyObject(policy([cond("a", 0), gate("g", "AND", ["a", "g"])], "g"));
    expect(codes(self)).toContain("CYCLE");
    const ring = parsePolicyObject(policy([cond("a", 0), gate("x", "AND", ["a", "z"]), gate("y", "OR", ["x", "a"]), gate("z", "NOT", ["y"])], "x"));
    expect(ring.issues.find((i) => i.code === "CYCLE")?.message).toMatch(/x → .* → x|y → .* → y|z → .* → z/);
    expect(compilePolicy(ring.policy!).ok).toBe(false);
  });

  it("detects disconnected nodes", () => {
    const r = parsePolicyObject(policy([cond("a", 0), cond("b", 1), cond("lonely", 2), gate("g", "AND", ["a", "b"])], "g"));
    expect(r.issues).toEqual([expect.objectContaining({ code: "DISCONNECTED", nodeId: "lonely" })]);
  });

  it("enforces depth, condition-count and expansion limits (resource exhaustion)", () => {
    const deep: PolicyNode[] = [cond("a", 0)];
    for (let i = 0; i < 30; i++) deep.push(gate(`n${i}`, "NOT", [i ? `n${i - 1}` : "a"]));
    expect(codes(parsePolicyObject(policy(deep, "n29")))).toContain("TOO_DEEP");

    const many: PolicyNode[] = Array.from({ length: 13 }, (_, i) => cond(`c${i}`, i));
    many.push(gate("g", "AND", many.slice(0, 13).map((n) => n.id).slice(0, 13)));
    expect(codes(parsePolicyObject(policy(many, "g")))).toEqual(expect.arrayContaining(["TOO_MANY_CONDITIONS"]));

    // Each level references the previous one twice → 2^20 expanded nodes from 40 actual nodes.
    const diamond: PolicyNode[] = [cond("a", 0), cond("b", 1), gate("l0", "AND", ["a", "b"])];
    for (let i = 1; i <= 20; i++) diamond.push(gate(`p${i}`, "NOT", [`l${i - 1}`]), gate(`l${i}`, "AND", [`l${i - 1}`, `p${i}`]));
    expect(codes(parsePolicyObject(policy(diamond, "l20")))).toContain("EXPANSION_LIMIT");

    expect(() => compileDualRail({ op: "and", args: Array.from({ length: 12 }, (_, v) => ({ op: "var", v }) as BExpr) }, 12, 5)).toThrow(CircuitTooLargeError);
    expect(() => compileDualRail({ op: "var", v: 3 }, 2)).toThrow(RangeError);
  });

  it("limits truth tables and exhaustive checks explicitly", () => {
    const c = compilePolicy(POLICY_TEMPLATES[0]);
    expect(() => truthTablePage(c.normalized!, c.circuit!, 11, { mode: "kleene", offset: 0, limit: 10 })).toThrow(TruthTableLimitError);
    expect(() => exhaustiveEquivalence(c.normalized!, c.circuit!, 9)).toThrow(TruthTableLimitError);
    const page = truthTablePage(c.normalized!, c.circuit!, c.variables.length, { mode: "boolean", offset: 0, limit: 10_000 });
    expect(page.total).toBe(2 ** c.variables.length);
    expect(page.rows.length).toBe(Math.min(256, page.total));
    expect(truthTablePage(c.normalized!, c.circuit!, c.variables.length, { mode: "kleene", offset: 0, limit: 10_000 }).rows.length).toBe(256);
    expect(page.rows.every((r) => r.expected === r.circuit)).toBe(true);
  });

  it("rejects incorrect circuit inputs", () => {
    const c = compilePolicy(POLICY_TEMPLATES[1]);
    expect(() => simulate(c.circuit!, ["T"])).toThrow(InvalidCircuitInputError);
    expect(() => simulate(c.circuit!, ["T", "T", "T", "T", "yes" as Tri])).toThrow(InvalidCircuitInputError);
    expect(() => decodeAssignment([1, 1])).toThrow(/both TRUE and FALSE/);
    expect(() => decodeAssignment([1])).toThrow(InvalidCircuitInputError);
    expect(decodeAssignment(encodeAssignment(["T", "F", "U"], 3))).toEqual(["T", "F", "U"]);
  });
});

describe("evidence mapping preserves uncertainty", () => {
  const ok = (layer: LayerResult["layer"], code = "OK"): LayerResult => ({ layer, outcome: "pass", code });
  const results = (over: Partial<Record<LayerResult["layer"], LayerResult>> = {}): LayerResult[] =>
    (["structure", "integrity", "authenticity", "trust", "validity", "status"] as const).map((l) => over[l] ?? ok(l, l === "integrity" ? "DOCUMENT_MATCH" : "OK"));
  const credential = (over: Partial<EvidenceInput> = {}): EvidenceInput => ({
    source: "credential",
    state: "VERIFIED",
    results: results(),
    notes: {},
    attributes: [
      { name: "qualification.kind", value: "degree", proven: true },
      { name: "qualification.level", value: "Bachelor", proven: true },
      { name: "institution", value: "Northbridge Institute of Technology (fictional)", proven: true },
      { name: "qualification", value: "BSc", proven: true },
    ],
    profile: "veridocs-vc/1",
    version: 1,
    checkedAt: "2026-12-04T00:00:00Z",
    ...over,
  });
  const academic = compilePolicy(POLICY_TEMPLATES[0]);
  const run = (input: EvidenceInput, c = academic) => evaluateCompiled(c, mapEvidence(c.variables, input));

  it("a verified degree satisfies the academic policy; circuit and reference agree", () => {
    const e = run(credential());
    expect(e.outcome).toBe("SATISFIED");
    expect(e.consistent).toBe(true);
    expect(e.evidence.every((x) => x.value === "T" || x.condition.type === "qualification.required")).toBe(true);
  });

  it("revocation turns the outcome to NOT_SATISFIED", () => {
    const e = run(credential({ state: "REVOKED", results: results({ status: { layer: "status", outcome: "fail", code: "REVOKED" } }) }));
    expect(e.evidence.find((x) => x.condition.type === "credential.notRevoked")?.value).toBe("F");
    expect(e.outcome).toBe("NOT_SATISFIED");
  });

  it("unavailable status stays UNKNOWN and the policy is UNRESOLVED, never satisfied", () => {
    const e = run(credential({ state: "INDETERMINATE", results: results({ status: { layer: "status", outcome: "unavailable", code: "STATUS_STALE" } }) }));
    expect(e.evidence.find((x) => x.condition.type === "credential.notRevoked")?.value).toBe("U");
    expect(e.outcome).toBe("UNRESOLVED");
  });

  it("a fingerprint that was not compared is UNKNOWN, not a pass", () => {
    const integrity = compilePolicy(POLICY_TEMPLATES[4]);
    const e = run(credential({ results: results({ integrity: ok("integrity", "DOCUMENT_NOT_SUPPLIED") }) }), integrity);
    expect(e.evidence.find((x) => x.condition.type === "document.fingerprint.valid")?.value).toBe("U");
    expect(e.outcome).toBe("UNRESOLVED");
    expect(run(credential(), integrity).outcome).toBe("SATISFIED");
  });

  it("an invalid signature makes claims UNKNOWN and the policy NOT_SATISFIED (signature FALSE)", () => {
    const e = run(credential({ state: "INVALID", results: results({ authenticity: { layer: "authenticity", outcome: "fail", code: "SIGNATURE_MISMATCH" } }) }));
    expect(e.evidence.filter((x) => x.origin === "claims").every((x) => x.value === "U")).toBe(true);
    expect(e.outcome).toBe("NOT_SATISFIED");
  });

  it("untrusted and expired credentials do not satisfy the policy", () => {
    expect(run(credential({ state: "UNTRUSTED_ISSUER", results: results({ trust: { layer: "trust", outcome: "fail", code: "ISSUER_NOT_TRUSTED" } }) })).outcome).toBe("NOT_SATISFIED");
    expect(run(credential({ state: "EXPIRED", results: results({ validity: { layer: "validity", outcome: "fail", code: "EXPIRED" } }) })).outcome).toBe("NOT_SATISFIED");
  });

  it("PrivacyPass: undisclosed qualification kind is UNKNOWN; undisclosed attribute is FALSE; invalid proof is FALSE", () => {
    const pp = compilePolicy(POLICY_TEMPLATES[3]);
    const pres = (attrs: EvidenceInput["attributes"]): EvidenceInput => ({ ...credential(), source: "presentation", profile: "veridocs-sd/1", version: undefined, results: results({ integrity: ok("integrity", "INCLUSION_VALID") }), attributes: attrs });
    const good = run(pres([{ name: "institution", value: "X (fictional)", proven: true }, { name: "qualification", value: "BSc", proven: true }]), pp);
    expect(good.outcome).toBe("SATISFIED");
    const leaky = run(pres([{ name: "institution", value: "X", proven: true }, { name: "qualification", value: "BSc", proven: true }, { name: "holder.studentId", value: "urn:uuid:x", proven: true }]), pp);
    expect(leaky.outcome).toBe("NOT_SATISFIED");
    const forged = run(pres([{ name: "institution", value: "X", proven: false }, { name: "qualification", value: "BSc", proven: true }]), pp);
    expect(forged.evidence.find((x) => x.description.includes("Institution"))?.value).toBe("F");
    const qual = mapEvidence(academic.variables, pres([{ name: "institution", value: "X", proven: true }]));
    expect(qual.find((x) => x.condition.type === "qualification.required")?.value).toBe("U");
    expect(qual.find((x) => x.condition.type === "credential.version")?.value).toBe("F");
  });

  it("manual evidence is labelled as manual, and the explanation says why AND is UNKNOWN", () => {
    const c = compilePolicy(POLICY_TEMPLATES[1]);
    const ev = manualEvidence(c.variables, ["T", "T", "T", "U", "T"]);
    expect(ev.every((e) => e.origin === "manual")).toBe(true);
    const r = evaluateCompiled(c, ev);
    expect(r.outcome).toBe("UNRESOLVED");
    expect(r.steps.at(-1)!.text).toMatch(/UNKNOWN: no input is FALSE/);
  });

  it("prints human-readable expressions", () => {
    const c = compilePolicy(POLICY_TEMPLATES[3]);
    expect(c.text!.normalized).toBe("c1 AND c2 AND c3 AND c4 AND c5 AND c6 AND NOT c7");
    expect(c.text!.failRail).toContain("c7.T");
    expect(printExpr({ op: "or", args: [{ op: "var", v: 0 }, { op: "and", args: [{ op: "var", v: 1 }, { op: "not", arg: { op: "var", v: 2 } }] }] }, (v) => `x${v}`)).toBe("x0 OR (x1 AND NOT x2)");
  });
});
