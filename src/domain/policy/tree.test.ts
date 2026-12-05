import { describe, expect, it } from "vitest";
import { evaluate, type Expr } from "./expression";
import { addChild, find, fromExpr, move, remove, toExpr, update } from "./tree";

type K = "a" | "b" | "c";
const E: Expr<K> = { op: "AND", args: [{ op: "PRED", key: "a" }, { op: "NOT", arg: { op: "OR", args: [{ op: "PRED", key: "b" }, { op: "PRED", key: "c" }] } }] };
const ALL = Array.from({ length: 8 }, (_, m) => ({ a: !!(m & 1), b: !!(m & 2), c: !!(m & 4) }));

describe("policy tree", () => {
  it("round-trips Expr → tree → Expr with identical truth tables", () => {
    const back = toExpr(fromExpr(E));
    for (const v of ALL) expect(evaluate(back, v)).toBe(evaluate(E, v));
  });

  it("adds a condition to a group and to a condition's parent", () => {
    const t = fromExpr(E);
    const withC = addChild(t, t.id, { id: "x", kind: "cond", key: "c", not: false });
    expect(t.kind === "group" && withC.kind === "group" && withC.children.length).toBe(3);
    const firstCond = t.kind === "group" ? t.children[0].id : "";
    const added = addChild(t, firstCond, { id: "y", kind: "cond", key: "b", not: false });
    expect(find(added, "y")).not.toBeNull();
  });

  it("removes, negates and reorders nodes immutably", () => {
    const t = fromExpr(E);
    if (t.kind !== "group") throw new Error();
    const [first, second] = t.children;
    expect(remove(t, first.id).kind === "group" && (remove(t, first.id) as typeof t).children.length).toBe(1);
    const negated = update(t, first.id, (n) => ({ ...n, not: !n.not }));
    expect(find(negated, first.id)?.not).toBe(true);
    expect(find(t, first.id)?.not).toBe(false);
    const moved = move(t, second.id, -1);
    expect(moved.kind === "group" && moved.children[0].id).toBe(second.id);
    expect(move(t, first.id, -1)).toBe(t);
  });
});
