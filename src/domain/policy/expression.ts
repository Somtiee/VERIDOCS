/**
 * Minimal boolean policy expression evaluator used by the PolicyEngine
 * preview. Pure and deterministic. The NAND-netlist compiler that must agree
 * with this evaluator is specified in docs/CIRCUIT_SPEC.md (Phase 07).
 */
export type Expr<K extends string = string> =
  | { op: "AND" | "OR"; args: Expr<K>[] }
  | { op: "NOT"; arg: Expr<K> }
  | { op: "PRED"; key: K };

export function evaluate<K extends string>(expr: Expr<K>, inputs: Record<K, boolean>): boolean {
  switch (expr.op) {
    case "PRED":
      return inputs[expr.key] === true;
    case "NOT":
      return !evaluate(expr.arg, inputs);
    case "AND":
      return expr.args.length > 0 && expr.args.every((a) => evaluate(a, inputs));
    case "OR":
      return expr.args.some((a) => evaluate(a, inputs));
  }
}

/** Distinct predicate keys in first-appearance order. */
export function predicates<K extends string>(expr: Expr<K>, acc: K[] = []): K[] {
  if (expr.op === "PRED") {
    if (!acc.includes(expr.key)) acc.push(expr.key);
  } else if (expr.op === "NOT") predicates(expr.arg, acc);
  else expr.args.forEach((a) => predicates(a, acc));
  return acc;
}

/** Count of NAND gates the Phase-07 compiler would emit (NOT=1, AND=2, OR=3 per binary op). */
export function nandCost<K extends string>(expr: Expr<K>): number {
  switch (expr.op) {
    case "PRED":
      return 0;
    case "NOT":
      return 1 + nandCost(expr.arg);
    case "AND":
    case "OR": {
      const inner = expr.args.reduce((n, a) => n + nandCost(a), 0);
      const binaryOps = Math.max(0, expr.args.length - 1);
      return inner + binaryOps * (expr.op === "AND" ? 2 : 3);
    }
  }
}
