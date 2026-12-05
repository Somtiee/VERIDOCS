/**
 * Truth tables and exhaustive equivalence checking, within explicit resource
 * limits. A Kleene table over n conditions has 3ⁿ rows; the two-valued
 * (Boolean) sub-table has 2ⁿ rows.
 */
import type { PolicyCircuit } from "./compiler";
import { outcomeOf, type PolicyOutcome, type Tri } from "./logic";
import { type BExpr, evaluateExpr } from "./normalize";
import { simulate } from "./simulate";

export const TRUTH_TABLE_LIMITS = {
  /** Largest n for which rows are enumerated at all (3^10 = 59,049). */
  maxVariables: 10,
  /** Largest n for exhaustive equivalence in tests and the explorer (3^8 = 6,561). */
  maxExhaustiveVariables: 8,
  maxPageSize: 256,
} as const;

export class TruthTableLimitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TruthTableLimitError";
  }
}

export type TableMode = "kleene" | "boolean";
const DIGITS: Record<TableMode, Tri[]> = { kleene: ["F", "T", "U"], boolean: ["F", "T"] };

export const rowCount = (n: number, mode: TableMode) => (mode === "kleene" ? 3 : 2) ** n;

/** Row r's assignment; the first variable is the most significant digit. */
export function rowAssignment(r: number, n: number, mode: TableMode): Tri[] {
  const base = DIGITS[mode].length;
  const out: Tri[] = new Array(n);
  for (let i = n - 1; i >= 0; i--) {
    out[i] = DIGITS[mode][r % base];
    r = Math.floor(r / base);
  }
  return out;
}

export interface TruthRow {
  row: number;
  inputs: Tri[];
  /** Strong Kleene evaluation of the normalized expression. */
  expected: PolicyOutcome;
  /** TAP-02 beat of the compiled circuit. */
  circuit: PolicyOutcome;
}

export function truthTablePage(expr: BExpr, circuit: PolicyCircuit, n: number, opts: { mode: TableMode; offset: number; limit: number }): { rows: TruthRow[]; total: number } {
  if (n > TRUTH_TABLE_LIMITS.maxVariables) throw new TruthTableLimitError(`Truth tables are limited to ${TRUTH_TABLE_LIMITS.maxVariables} conditions (this policy has ${n}).`);
  const total = rowCount(n, opts.mode);
  const limit = Math.max(0, Math.min(opts.limit, TRUTH_TABLE_LIMITS.maxPageSize));
  const rows: TruthRow[] = [];
  for (let r = Math.max(0, opts.offset); r < Math.min(total, opts.offset + limit); r++) {
    const inputs = rowAssignment(r, n, opts.mode);
    rows.push({ row: r, inputs, expected: outcomeOf(evaluateExpr(expr, inputs)), circuit: simulate(circuit, inputs).outcome });
  }
  return { rows, total };
}

export interface EquivalenceReport {
  checked: number;
  mismatches: TruthRow[];
}

/** Every one of the 3ⁿ assignments: circuit ≡ reference expression. Refuses n above the limit. */
export function exhaustiveEquivalence(reference: BExpr, circuit: PolicyCircuit, n: number, maxVariables: number = TRUTH_TABLE_LIMITS.maxExhaustiveVariables): EquivalenceReport {
  if (n > maxVariables) throw new TruthTableLimitError(`Exhaustive checking is limited to ${maxVariables} conditions (3^${maxVariables} rows); this policy has ${n}.`);
  const total = rowCount(n, "kleene");
  const mismatches: TruthRow[] = [];
  for (let r = 0; r < total; r++) {
    const inputs = rowAssignment(r, n, "kleene");
    const expected = outcomeOf(evaluateExpr(reference, inputs));
    const got = simulate(circuit, inputs).outcome;
    if (expected !== got && mismatches.length < 20) mismatches.push({ row: r, inputs, expected, circuit: got });
  }
  return { checked: total, mismatches };
}
