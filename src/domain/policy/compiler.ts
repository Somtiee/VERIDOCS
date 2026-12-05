/**
 * Policy compiler: normalized Kleene expression → dual-rail NAND circuit →
 * TAP-02 netlist bytes (NAND records only, nState = 0).
 *
 * Dual-rail encoding (docs/CIRCUIT_SPEC.md §5): each condition i becomes two
 * circuit inputs, Tᵢ = "known TRUE" (signal 2+2i) and Fᵢ = "known FALSE"
 * (signal 3+2i). UNKNOWN is (0,0); (1,1) is an illegal input. Then
 *   AND: T = ∧Tₖ, F = ∨Fₖ     OR: T = ∨Tₖ, F = ∧Fₖ     NOT: swap rails.
 * These are monotone, so the circuit computes strong Kleene logic exactly and
 * can never turn UNKNOWN into a pass. Outputs: bit 0 = PASS (root T rail),
 * bit 1 = FAIL (root F rail); (0,0) = UNRESOLVED.
 *
 * NAND expansion: NOT x = NAND(x,x); AND = NOT(NAND(x,y)); OR = NAND(NOT x, NOT y).
 * N-ary operators are reduced as balanced trees (lower depth). Gates are
 * hash-consed (identical NAND inputs share one gate) and NOT(NOT x) = x.
 * TAP-02 §3.3/§4.4 make the outputs the LAST nOut signals, so the outputs are
 * re-emitted as final gates when they are not already last.
 */
import { encode, load, OP_NAND, type Circuit } from "@/domain/circuit/tap02";
import type { BExpr } from "./normalize";
import { POLICY_LIMITS } from "./schema";

export const CIRCUIT_FORMAT = "veridocs-circuit/1" as const;

export interface CircuitGate {
  /** Output signal index. */
  out: number;
  a: number;
  b: number;
  /** Why the gate exists, for step-by-step explanations. */
  role: "NOT" | "AND" | "OR" | "OUTPUT";
  rail: "T" | "F" | "out";
}

export interface CircuitInput {
  signal: number;
  variable: number;
  rail: "T" | "F";
}

export interface PolicyCircuit {
  nIn: number;
  nOut: 2;
  nState: 0;
  gates: CircuitGate[];
  inputs: CircuitInput[];
  /** [PASS, FAIL] signal indices; always the last two signals. */
  outputs: [number, number];
  netlist: Uint8Array;
  gateCount: number;
  /** Longest NAND path from any input to an output. */
  depth: number;
  signalCount: number;
  /** The decoded, well-formedness-checked TAP-02 circuit. */
  validated: Circuit;
}

export class CircuitTooLargeError extends Error {
  constructor(n: number) {
    super(`The compiled circuit needs more than ${n} NAND gates.`);
    this.name = "CircuitTooLargeError";
  }
}

export function compileDualRail(expr: BExpr, variableCount: number, maxGates: number = POLICY_LIMITS.maxGates): PolicyCircuit {
  const nIn = 2 * variableCount;
  const gates: CircuitGate[] = [];
  const cons = new Map<string, number>();
  const notOf = new Map<number, number>(); // s = NAND(x,x)  ⇒ notOf[s] = x
  let next = 2 + nIn;
  let role: CircuitGate["role"] = "AND";
  let rail: CircuitGate["rail"] = "T";

  const emit = (a: number, b: number, r: CircuitGate["role"], rl: CircuitGate["rail"]) => {
    if (gates.length >= maxGates) throw new CircuitTooLargeError(maxGates);
    const out = next++;
    gates.push({ out, a, b, role: r, rail: rl });
    return out;
  };
  const nand = (x: number, y: number): number => {
    if (x === 0 || y === 0) return 1;
    if (x === 1 && y === 1) return 0;
    if (x === 1) return not(y);
    if (y === 1) return not(x);
    const [a, b] = x <= y ? [x, y] : [y, x];
    const k = `${a},${b}`;
    const hit = cons.get(k);
    if (hit !== undefined) return hit;
    const out = emit(a, b, role, rail);
    cons.set(k, out);
    if (a === b) notOf.set(out, a);
    return out;
  };
  const not = (x: number): number => {
    if (x === 0) return 1;
    if (x === 1) return 0;
    const inner = notOf.get(x);
    if (inner !== undefined) return inner;
    const saved = role;
    role = "NOT";
    const out = nand(x, x);
    role = saved;
    return out;
  };
  const and2 = (x: number, y: number) => (x === y ? x : not(nand(x, y)));
  const or2 = (x: number, y: number) => (x === y ? x : nand(not(x), not(y)));
  const reduce = (xs: number[], f: (x: number, y: number) => number): number => {
    if (xs.length === 1) return xs[0];
    const mid = Math.ceil(xs.length / 2);
    return f(reduce(xs.slice(0, mid), f), reduce(xs.slice(mid), f));
  };
  const allOf = (xs: number[], r: CircuitGate["rail"]) => {
    role = "AND";
    rail = r;
    return reduce(xs, and2);
  };
  const anyOf = (xs: number[], r: CircuitGate["rail"]) => {
    role = "OR";
    rail = r;
    return reduce(xs, or2);
  };

  const build = (e: BExpr): [number, number] => {
    switch (e.op) {
      case "var":
        if (e.v < 0 || e.v >= variableCount) throw new RangeError(`Variable ${e.v} out of range`);
        return [2 + 2 * e.v, 3 + 2 * e.v];
      case "const":
        return e.value ? [1, 0] : [0, 1];
      case "not": {
        const [t, f] = build(e.arg);
        return [f, t];
      }
      case "and": {
        const kids = e.args.map(build);
        return [allOf(kids.map((k) => k[0]), "T"), anyOf(kids.map((k) => k[1]), "F")];
      }
      case "or": {
        const kids = e.args.map(build);
        return [anyOf(kids.map((k) => k[0]), "T"), allOf(kids.map((k) => k[1]), "F")];
      }
    }
  };

  const [passSig, failSig] = build(expr);

  // Outputs must be the last two signals, in order [PASS, FAIL].
  const last = next - 1;
  let outputs: [number, number];
  if (failSig === last && passSig === last - 1 && passSig >= 2 + nIn) {
    outputs = [passSig, failSig];
  } else {
    role = "NOT";
    rail = "out";
    // A copy of signal s as a fresh final gate: re-emit its defining NAND, or NOT(NOT s).
    const plan = [passSig, failSig].map((s) => {
      const def = gates.find((g) => g.out === s);
      if (def) return [def.a, def.b] as const;
      const n = not(s);
      return [n, n] as const;
    });
    outputs = [emit(plan[0][0], plan[0][1], "OUTPUT", "out"), emit(plan[1][0], plan[1][1], "OUTPUT", "out")];
  }

  const netlist = encode(gates.map((g) => ({ op: OP_NAND, ins: [g.a, g.b], nOut: 1 })));
  // Circuit validation: the compiler MUST NOT emit an ill-formed netlist (TAP-02 §3); load() throws if it did.
  const validated = load(netlist, nIn, 2);

  const depthOf = new Map<number, number>();
  let depth = 0;
  for (const g of gates) {
    const d = 1 + Math.max(depthOf.get(g.a) ?? 0, depthOf.get(g.b) ?? 0);
    depthOf.set(g.out, d);
    depth = Math.max(depth, d);
  }

  const inputs: CircuitInput[] = [];
  for (let v = 0; v < variableCount; v++) inputs.push({ signal: 2 + 2 * v, variable: v, rail: "T" }, { signal: 3 + 2 * v, variable: v, rail: "F" });

  return { nIn, nOut: 2, nState: 0, gates, inputs, outputs, netlist, gateCount: gates.length, depth, signalCount: next, validated };
}
