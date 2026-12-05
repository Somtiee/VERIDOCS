/**
 * Boolean expression extraction and normalization.
 *
 * graph → expression tree (shared sub-graphs are expanded, bounded by
 * POLICY_LIMITS.maxExpandedNodes) → normal form:
 *   1. negation normal form (De Morgan; double negation removed),
 *   2. nested AND/AND and OR/OR flattened,
 *   3. duplicate operands removed (idempotence),
 *   4. constants folded,
 *   5. single-operand AND/OR unwrapped.
 * Every rule is valid in strong Kleene logic. Complement rules (x ∧ ¬x = 0)
 * are NOT valid there and are never applied. Operand order is preserved, so
 * the result is deterministic.
 */
import { conditionKey, nodeMap } from "./parser";
import type { Condition } from "./conditions";
import { and3, not3, or3, type Tri } from "./logic";
import type { Policy } from "./schema";

export type BExpr =
  | { op: "and" | "or"; args: BExpr[] }
  | { op: "not"; arg: BExpr }
  | { op: "var"; v: number }
  | { op: "const"; value: boolean };

export interface PolicyVariable {
  index: number;
  key: string;
  condition: Condition;
  /** Every policy node that reads this input. */
  nodeIds: string[];
}

/** Distinct conditions in deterministic order (order of first reference in a depth-first walk from the output). */
export function extractVariables(p: Policy): PolicyVariable[] {
  const nodes = nodeMap(p);
  const vars: PolicyVariable[] = [];
  const byKey = new Map<string, PolicyVariable>();
  const visited = new Set<string>();
  const stack = [p.output];
  while (stack.length) {
    const id = stack.pop()!;
    if (visited.has(id)) continue;
    visited.add(id);
    const n = nodes.get(id);
    if (!n) continue;
    if (n.kind === "condition") {
      const key = conditionKey(n.condition);
      let v = byKey.get(key);
      if (!v) {
        v = { index: vars.length, key, condition: n.condition, nodeIds: [] };
        byKey.set(key, v);
        vars.push(v);
      }
      v.nodeIds.push(n.id);
    } else {
      for (let i = n.inputs.length - 1; i >= 0; i--) stack.push(n.inputs[i]);
    }
  }
  return vars;
}

/** Expression of an analysed (acyclic, connected) policy. */
export function toExpression(p: Policy, vars: PolicyVariable[]): BExpr {
  const nodes = nodeMap(p);
  const varOf = new Map<string, number>();
  for (const v of vars) for (const id of v.nodeIds) varOf.set(id, v.index);
  const memo = new Map<string, BExpr>();
  const build = (id: string): BExpr => {
    const cached = memo.get(id);
    if (cached) return cached;
    const n = nodes.get(id);
    if (!n) throw new Error(`Unknown node ${id}`);
    let e: BExpr;
    if (n.kind === "condition") e = { op: "var", v: varOf.get(n.id)! };
    else if (n.op === "NOT") e = { op: "not", arg: build(n.inputs[0]) };
    else e = { op: n.op === "AND" ? "and" : "or", args: n.inputs.map(build) };
    memo.set(id, e);
    return e;
  };
  return build(p.output);
}

export function evaluateExpr(e: BExpr, a: readonly Tri[]): Tri {
  switch (e.op) {
    case "var": {
      const v = a[e.v];
      if (v !== "T" && v !== "F" && v !== "U") throw new RangeError(`No value for variable ${e.v}`);
      return v;
    }
    case "const":
      return e.value ? "T" : "F";
    case "not":
      return not3(evaluateExpr(e.arg, a));
    case "and":
      return and3(e.args.map((x) => evaluateExpr(x, a)));
    case "or":
      return or3(e.args.map((x) => evaluateExpr(x, a)));
  }
}

export const exprKey = (e: BExpr): string => {
  switch (e.op) {
    case "var":
      return `v${e.v}`;
    case "const":
      return e.value ? "1" : "0";
    case "not":
      return `!${exprKey(e.arg)}`;
    default:
      return `${e.op}(${e.args.map(exprKey).join(",")})`;
  }
};

export function normalize(e: BExpr): BExpr {
  return simplify(nnf(e, false));
}

function nnf(e: BExpr, neg: boolean): BExpr {
  switch (e.op) {
    case "var":
      return neg ? { op: "not", arg: e } : e;
    case "const":
      return { op: "const", value: neg ? !e.value : e.value };
    case "not":
      return nnf(e.arg, !neg);
    case "and":
    case "or": {
      const op = neg ? (e.op === "and" ? "or" : "and") : e.op;
      return { op, args: e.args.map((x) => nnf(x, neg)) };
    }
  }
}

function simplify(e: BExpr): BExpr {
  if (e.op !== "and" && e.op !== "or") return e;
  const absorbing = e.op === "or"; // OR is absorbed by TRUE, AND by FALSE
  const out: BExpr[] = [];
  const keys = new Set<string>();
  const push = (x: BExpr) => {
    const k = exprKey(x);
    if (!keys.has(k)) {
      keys.add(k);
      out.push(x);
    }
  };
  for (const raw of e.args) {
    const x = simplify(raw);
    if (x.op === e.op) x.args.forEach(push);
    else if (x.op === "const") {
      if (x.value === absorbing) return { op: "const", value: absorbing };
      // identity element: drop
    } else push(x);
  }
  if (out.length === 0) return { op: "const", value: !absorbing };
  return out.length === 1 ? out[0] : { op: e.op, args: out };
}

/** Human-readable text with words, e.g. "signature AND (degree OR diploma) AND NOT studentId". */
export function printExpr(e: BExpr, name: (v: number) => string, parentOp?: "and" | "or"): string {
  switch (e.op) {
    case "var":
      return name(e.v);
    case "const":
      return e.value ? "TRUE" : "FALSE";
    case "not":
      return `NOT ${e.arg.op === "var" || e.arg.op === "const" || e.arg.op === "not" ? printExpr(e.arg, name) : `(${printExpr(e.arg, name)})`}`;
    default: {
      const s = e.args.map((x) => printExpr(x, name, e.op)).join(e.op === "and" ? " AND " : " OR ");
      return parentOp && parentOp !== e.op ? `(${s})` : s;
    }
  }
}

export function exprStats(e: BExpr): { operators: number; depth: number } {
  if (e.op === "var" || e.op === "const") return { operators: 0, depth: 0 };
  if (e.op === "not") {
    const s = exprStats(e.arg);
    return { operators: s.operators + 1, depth: s.depth + 1 };
  }
  const kids = e.args.map(exprStats);
  return { operators: 1 + kids.reduce((n, k) => n + k.operators, 0), depth: 1 + Math.max(0, ...kids.map((k) => k.depth)) };
}
