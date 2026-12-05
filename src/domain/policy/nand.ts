/**
 * Policy expression → NAND gate list, per docs/CIRCUIT_SPEC.md §5:
 *   NOT x   = NAND(x, x)
 *   AND x y = t = NAND(x, y); NAND(t, t)
 *   OR  x y = NAND(NAND(x, x), NAND(y, y))
 * N-ary gates fold left. Signals use the TAP-02 numbering idea:
 * 0 = constant 0, 1 = constant 1, 2.. = inputs, then gate outputs in order.
 * Gates only reference earlier signals (topological by construction).
 *
 * This is the logical compiler only. TAP-02 byte encoding, well-formedness
 * bounds, LATCH and REF are Phase 07.
 */
import type { Expr } from "./expression";

export interface NandGate {
  /** Output signal index. */
  out: number;
  a: number;
  b: number;
  /** Which policy operator produced the gate (for explanation). */
  origin: "NOT" | "AND" | "OR";
}

export interface NandCircuit<K extends string> {
  inputs: K[];
  gates: NandGate[];
  output: number;
  signalCount: number;
}

export function compileToNand<K extends string>(expr: Expr<K>, inputs: K[]): NandCircuit<K> {
  const gates: NandGate[] = [];
  let next = 2 + inputs.length;
  const nand = (a: number, b: number, origin: NandGate["origin"]) => {
    const out = next++;
    gates.push({ out, a, b, origin });
    return out;
  };
  const not = (x: number) => nand(x, x, "NOT");
  const and = (x: number, y: number) => {
    const t = nand(x, y, "AND");
    return nand(t, t, "AND");
  };
  const or = (x: number, y: number) => nand(nand(x, x, "OR"), nand(y, y, "OR"), "OR");

  const build = (e: Expr<K>): number => {
    switch (e.op) {
      case "PRED": {
        const i = inputs.indexOf(e.key);
        if (i < 0) throw new Error(`Unknown input ${e.key}`);
        return 2 + i;
      }
      case "NOT":
        return not(build(e.arg));
      case "AND":
      case "OR": {
        // Fail closed: empty AND/OR evaluate to constant 0 (matches evaluate()).
        if (e.args.length === 0) return 0;
        let acc = build(e.args[0]);
        for (const arg of e.args.slice(1)) acc = e.op === "AND" ? and(acc, build(arg)) : or(acc, build(arg));
        return acc;
      }
    }
  };

  const output = build(expr);
  return { inputs, gates, output, signalCount: next };
}

/** Evaluates every signal; returns the full signal vector (for step-through UIs). */
export function simulateNand<K extends string>(c: NandCircuit<K>, values: Record<K, boolean>): boolean[] {
  const s: boolean[] = new Array(c.signalCount).fill(false);
  s[0] = false;
  s[1] = true;
  c.inputs.forEach((k, i) => (s[2 + i] = values[k] === true));
  for (const g of c.gates) s[g.out] = !(s[g.a] && s[g.b]);
  return s;
}

export function evaluateNand<K extends string>(c: NandCircuit<K>, values: Record<K, boolean>): boolean {
  return simulateNand(c, values)[c.output];
}
