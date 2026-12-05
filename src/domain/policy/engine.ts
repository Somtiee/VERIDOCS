/**
 * PolicyEngine facade. Pipeline (each stage in its own module):
 *   parser → schema validation → graph analysis → expression extraction →
 *   normalization → dual-rail NAND compilation → TAP-02 well-formedness check
 *   → simulation / truth tables → evidence mapping → explanation → report.
 * Policy outcomes never change a verification state.
 */
import { sha256Hex } from "@/lib/crypto/digest";
import { canonicalize } from "@/lib/crypto/canonical";
import { CircuitTooLargeError, compileDualRail, type PolicyCircuit } from "./compiler";
import { describeCondition } from "./conditions";
import { type ConditionEvidence } from "./evidence";
import { evaluateGraph, type ExplanationStep } from "./explain";
import { outcomeOf, type PolicyOutcome, type Tri } from "./logic";
import { type BExpr, evaluateExpr, exprStats, extractVariables, normalize, type PolicyVariable, printExpr, toExpression } from "./normalize";
import { analyzePolicy, type PolicyIssue } from "./parser";
import { type Policy, policyCore } from "./schema";
import { simulate, type SimulationResult } from "./simulate";

export interface CompiledPolicy {
  policy: Policy;
  ok: boolean;
  issues: PolicyIssue[];
  variables: PolicyVariable[];
  expression?: BExpr;
  normalized?: BExpr;
  circuit?: PolicyCircuit;
  text?: { original: string; normalized: string; passRail: string; failRail: string };
  stats: { conditions: number; logicGates: number; logicDepth: number; nandGates: number; nandDepth: number };
}

/** Short variable names for expressions: c1, c2, … */
export const varName = (v: number) => `c${v + 1}`;

export function compilePolicy(policy: Policy): CompiledPolicy {
  const issues = analyzePolicy(policy);
  const logicGates = policy.nodes.filter((n) => n.kind === "gate").length;
  const empty = { conditions: 0, logicGates, logicDepth: 0, nandGates: 0, nandDepth: 0 };
  if (issues.length) return { policy, ok: false, issues, variables: [], stats: empty };
  const variables = extractVariables(policy);
  const expression = toExpression(policy, variables);
  const normalized = normalize(expression);
  let circuit: PolicyCircuit;
  try {
    circuit = compileDualRail(normalized, variables.length);
  } catch (e) {
    if (e instanceof CircuitTooLargeError) return { policy, ok: false, issues: [{ code: "EXPANSION_LIMIT", message: e.message }], variables, stats: empty };
    throw e;
  }
  const dualRail = (e: BExpr, rail: "T" | "F"): string => {
    switch (e.op) {
      case "var":
        return `${varName(e.v)}.${rail}`;
      case "const":
        return (rail === "T") === e.value ? "1" : "0";
      case "not":
        return dualRail(e.arg, rail === "T" ? "F" : "T");
      default: {
        const op = (e.op === "and") === (rail === "T") ? " ∧ " : " ∨ ";
        const parts = e.args.map((a) => {
          const s = dualRail(a, rail);
          return a.op === "and" || a.op === "or" ? `(${s})` : s;
        });
        return parts.join(op);
      }
    }
  };
  return {
    policy,
    ok: true,
    issues: [],
    variables,
    expression,
    normalized,
    circuit,
    text: { original: printExpr(expression, varName), normalized: printExpr(normalized, varName), passRail: dualRail(normalized, "T"), failRail: dualRail(normalized, "F") },
    stats: { conditions: variables.length, logicGates, logicDepth: exprStats(expression).depth, nandGates: circuit.gateCount, nandDepth: circuit.depth },
  };
}

export interface PolicyEvaluation {
  outcome: PolicyOutcome;
  /** Kleene evaluation of the normalized expression (reference). */
  reference: PolicyOutcome;
  /** True when the circuit and the reference agree (they always should; checked every time). */
  consistent: boolean;
  simulation: SimulationResult;
  nodeValues: Map<string, Tri>;
  steps: ExplanationStep[];
  evidence: ConditionEvidence[];
}

export function evaluateCompiled(compiled: CompiledPolicy, evidence: ConditionEvidence[]): PolicyEvaluation {
  if (!compiled.ok || !compiled.circuit || !compiled.normalized) throw new Error("Policy has errors and cannot be evaluated.");
  const assignment: Tri[] = compiled.variables.map((v) => evidence.find((e) => e.variable === v.index)?.value ?? "U");
  const simulation = simulate(compiled.circuit, assignment);
  const reference = outcomeOf(evaluateExpr(compiled.normalized, assignment));
  const graph = evaluateGraph(compiled.policy, compiled.variables, assignment);
  return { outcome: simulation.outcome, reference, consistent: reference === simulation.outcome, simulation, nodeValues: graph.values, steps: graph.steps, evidence };
}

/** Human-readable policy text: one line per condition, then the expression. */
export function policyText(compiled: CompiledPolicy): string[] {
  return compiled.variables.map((v) => `${varName(v.index)} = ${describeCondition(v.condition)}`);
}

/** SHA-256 of the RFC 8785 canonical policy (layout excluded). */
export const policyFingerprint = (p: Policy) => sha256Hex(canonicalize(policyCore(p)));

const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");

/** Downloadable circuit representation. */
export async function circuitDocument(compiled: CompiledPolicy) {
  if (!compiled.ok || !compiled.circuit) throw new Error("Policy has errors.");
  const c = compiled.circuit;
  return {
    format: "veridocs-circuit/1",
    policy: { id: compiled.policy.id, name: compiled.policy.name, sha256: await policyFingerprint(compiled.policy) },
    encoding: {
      standard: "TAP-02 netlist (Draft)",
      specCommit: "d8fb3de6f7bdd4a87652e03e2726aa209e400cb3",
      repositoryCommit: "527477ecb7cf68ee9e86d8292669d57fe1680572",
      subset: "NAND records only; combinational (nState = 0); no LATCH, no REF",
      compatibility: "Decoder and evaluator pass every vector in assets/tap-02/vectors.json (sha256 1a02f5cf…203b), and matched the deployed TapeOut evaluator on X Layer in a live read-only cross-check (scripts/xlayer-crosscheck.mjs). Not a claim of full TAP-02 conformance.",
      tapeout: "tapeout(bytes netlist, uint32 nIn, uint32 nOut) on a TapeOut processor on X Layer (chain 196); this file itself is not on chain.",
      convention: "VERIDOCS dual-rail: input 2i = condition i known TRUE, input 2i+1 = known FALSE; (0,0) = UNKNOWN, (1,1) illegal. Output bit 0 = PASS, bit 1 = FAIL; (0,0) = UNRESOLVED.",
    },
    nIn: c.nIn,
    nOut: c.nOut,
    nState: c.nState,
    gateCount: c.gateCount,
    depth: c.depth,
    netlistHex: "0x" + hex(c.netlist),
    netlistSha256: await sha256Hex(c.netlist),
    inputs: c.inputs.map((i) => ({ signal: i.signal, condition: varName(i.variable), rail: i.rail, description: describeCondition(compiled.variables[i.variable].condition) })),
    outputs: [
      { bit: 0, signal: c.outputs[0], meaning: "PASS (policy satisfied)" },
      { bit: 1, signal: c.outputs[1], meaning: "FAIL (policy not satisfied)" },
    ],
    expression: compiled.text,
    notice: "Local educational circuit. It combines verification results computed by the VERIDOCS cryptographic engine; it performs no cryptographic verification itself. It can be taped out to TapeOut on X Layer and evaluated on chain; on-chain results never change a verification state.",
  };
}
