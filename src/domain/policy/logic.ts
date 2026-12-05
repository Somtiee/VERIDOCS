/**
 * Strong Kleene three-valued logic. UNKNOWN ("U") is how an unavailable or
 * indeterminate check is carried through a policy: it is never converted to a
 * pass. AND is FALSE if any input is FALSE, TRUE only if all are TRUE, else
 * UNKNOWN; OR is the dual; NOT swaps TRUE and FALSE and keeps UNKNOWN.
 *
 * Note: x AND NOT x is UNKNOWN (not FALSE) when x is UNKNOWN, so complement
 * laws must never be used to simplify policies (docs/CIRCUIT_SPEC.md §6).
 */
export type Tri = "T" | "F" | "U";
export const TRI_VALUES: readonly Tri[] = ["T", "F", "U"];

export const not3 = (x: Tri): Tri => (x === "T" ? "F" : x === "F" ? "T" : "U");

export function and3(xs: readonly Tri[]): Tri {
  if (xs.some((x) => x === "F")) return "F";
  return xs.every((x) => x === "T") ? "T" : "U";
}

export function or3(xs: readonly Tri[]): Tri {
  if (xs.some((x) => x === "T")) return "T";
  return xs.every((x) => x === "F") ? "F" : "U";
}

export const TRI_LABEL: Record<Tri, string> = { T: "TRUE", F: "FALSE", U: "UNKNOWN" };

/** Policy outcome. Deliberately different words from the seven verification states. */
export type PolicyOutcome = "SATISFIED" | "NOT_SATISFIED" | "UNRESOLVED";
export const outcomeOf = (t: Tri): PolicyOutcome => (t === "T" ? "SATISFIED" : t === "F" ? "NOT_SATISFIED" : "UNRESOLVED");
export const OUTCOME_LABEL: Record<PolicyOutcome, string> = { SATISFIED: "Policy satisfied", NOT_SATISFIED: "Policy not satisfied", UNRESOLVED: "Policy unresolved" };
