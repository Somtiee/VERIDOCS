import { describe, expect, it } from "vitest";
import { evaluate, type Expr, nandCost, predicates } from "./expression";
import { compileToNand, evaluateNand, simulateNand } from "./nand";

type K = "a" | "b" | "c" | "d";
const KEYS: K[] = ["a", "b", "c", "d"];
const P = (key: K): Expr<K> => ({ op: "PRED", key });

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

function randomExpr(r: () => number, depth: number): Expr<K> {
  if (depth === 0 || r() < 0.3) return P(KEYS[Math.floor(r() * KEYS.length)]);
  const pick = r();
  if (pick < 0.2) return { op: "NOT", arg: randomExpr(r, depth - 1) };
  const n = 1 + Math.floor(r() * 3);
  return { op: pick < 0.6 ? "AND" : "OR", args: Array.from({ length: n }, () => randomExpr(r, depth - 1)) };
}

function allInputs(): Record<K, boolean>[] {
  return Array.from({ length: 16 }, (_, m) => ({ a: !!(m & 1), b: !!(m & 2), c: !!(m & 4), d: !!(m & 8) }));
}

describe("compileToNand", () => {
  it("is equivalent to the direct evaluator on 300 random policies × all 16 inputs", () => {
    const r = rng(20261201);
    for (let n = 0; n < 300; n++) {
      const expr = randomExpr(r, 4);
      const c = compileToNand(expr, KEYS);
      for (const inp of allInputs()) expect(evaluateNand(c, inp)).toBe(evaluate(expr, inp));
    }
  });

  it("emits exactly nandCost() gates", () => {
    const r = rng(7);
    for (let n = 0; n < 100; n++) {
      const expr = randomExpr(r, 4);
      expect(compileToNand(expr, KEYS).gates.length).toBe(nandCost(expr));
    }
  });

  it("only references earlier signals (topological, TAP-02 backward rule)", () => {
    const c = compileToNand({ op: "OR", args: [{ op: "AND", args: [P("a"), P("b")] }, { op: "NOT", arg: P("c") }] }, KEYS);
    for (const g of c.gates) {
      expect(g.a).toBeLessThan(g.out);
      expect(g.b).toBeLessThan(g.out);
    }
  });

  it("fails closed for empty groups (constant 0)", () => {
    const c = compileToNand({ op: "AND", args: [] } as Expr<K>, KEYS);
    expect(c.output).toBe(0);
    expect(evaluateNand(c, allInputs()[15])).toBe(false);
  });

  it("exposes every intermediate signal for step-through", () => {
    const expr: Expr<K> = { op: "AND", args: [P("a"), P("b")] };
    const c = compileToNand(expr, predicates(expr));
    const s = simulateNand(c, { a: true, b: true } as Record<K, boolean>);
    expect(s.slice(0, 4)).toEqual([false, true, true, true]);
    expect(s[c.output]).toBe(true);
  });

  it("rejects inputs that are not declared", () => {
    expect(() => compileToNand(P("d"), ["a"] as K[])).toThrow();
  });
});
