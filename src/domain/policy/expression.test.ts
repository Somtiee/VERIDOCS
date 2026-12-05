import { describe, expect, it } from "vitest";
import { evaluate, type Expr, nandCost, predicates } from "./expression";

type K = "a" | "b" | "c";
const all = (a: boolean, b: boolean, c: boolean) => ({ a, b, c });

describe("policy expression", () => {
  it("evaluates AND/OR/NOT over all input combinations", () => {
    const expr: Expr<K> = { op: "AND", args: [{ op: "PRED", key: "a" }, { op: "OR", args: [{ op: "PRED", key: "b" }, { op: "NOT", arg: { op: "PRED", key: "c" } }] }] };
    for (let m = 0; m < 8; m++) {
      const a = !!(m & 1), b = !!(m & 2), c = !!(m & 4);
      expect(evaluate(expr, all(a, b, c))).toBe(a && (b || !c));
    }
  });
  it("treats an empty AND as false (fail closed) and an empty OR as false", () => {
    expect(evaluate({ op: "AND", args: [] } as Expr<K>, all(true, true, true))).toBe(false);
    expect(evaluate({ op: "OR", args: [] } as Expr<K>, all(true, true, true))).toBe(false);
  });
  it("lists distinct predicates in order", () => {
    const expr: Expr<K> = { op: "OR", args: [{ op: "PRED", key: "b" }, { op: "PRED", key: "a" }, { op: "PRED", key: "b" }] };
    expect(predicates(expr)).toEqual(["b", "a"]);
  });
  it("estimates NAND cost per CIRCUIT_SPEC §5", () => {
    expect(nandCost<K>({ op: "NOT", arg: { op: "PRED", key: "a" } })).toBe(1);
    expect(nandCost<K>({ op: "AND", args: [{ op: "PRED", key: "a" }, { op: "PRED", key: "b" }, { op: "PRED", key: "c" }] })).toBe(4);
    expect(nandCost<K>({ op: "OR", args: [{ op: "PRED", key: "a" }, { op: "PRED", key: "b" }] })).toBe(3);
  });
});
