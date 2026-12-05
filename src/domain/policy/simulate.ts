/**
 * Circuit simulation: Kleene assignment → dual-rail input bits → one TAP-02
 * beat (src/domain/circuit/tap02.ts §4 evaluator) → policy outcome.
 */
import { beat, pack } from "@/domain/circuit/tap02";
import type { PolicyCircuit } from "./compiler";
import { type PolicyOutcome, type Tri } from "./logic";

export class InvalidCircuitInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidCircuitInputError";
  }
}

/** T → (1,0), F → (0,1), U → (0,0). */
export function encodeAssignment(a: readonly Tri[], variableCount: number): Uint8Array {
  if (a.length !== variableCount) throw new InvalidCircuitInputError(`Expected ${variableCount} condition values, received ${a.length}.`);
  const bits = new Uint8Array(2 * variableCount);
  a.forEach((v, i) => {
    if (v === "T") bits[2 * i] = 1;
    else if (v === "F") bits[2 * i + 1] = 1;
    else if (v !== "U") throw new InvalidCircuitInputError(`Condition ${i} has the value ${JSON.stringify(v)}; expected T, F or U.`);
  });
  return bits;
}

/** Inverse of encodeAssignment; rejects the illegal rail pair (1,1). */
export function decodeAssignment(bits: ArrayLike<number>): Tri[] {
  if (bits.length % 2) throw new InvalidCircuitInputError("Dual-rail inputs come in pairs.");
  const out: Tri[] = [];
  for (let i = 0; i < bits.length; i += 2) {
    const t = bits[i];
    const f = bits[i + 1];
    if ((t !== 0 && t !== 1) || (f !== 0 && f !== 1)) throw new InvalidCircuitInputError(`Input pair ${i / 2} is not made of bits.`);
    if (t && f) throw new InvalidCircuitInputError(`Condition ${i / 2} is marked both TRUE and FALSE.`);
    out.push(t ? "T" : f ? "F" : "U");
  }
  return out;
}

export function outcomeFromBits(pass: number, fail: number): PolicyOutcome {
  if (pass && fail) throw new Error("Circuit produced PASS and FAIL together (impossible for a dual-rail policy circuit).");
  return pass ? "SATISFIED" : fail ? "NOT_SATISFIED" : "UNRESOLVED";
}

export interface SimulationResult {
  outcome: PolicyOutcome;
  inputBits: Uint8Array;
  /** Packed per TAP-02 §5 (LSB first): bit 0 PASS, bit 1 FAIL. */
  outputsPacked: string;
  inputsPacked: string;
  /** Every signal value after the beat; index = TAP-02 signal number. */
  signals: Uint8Array;
}

const toHex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");

export function simulate(c: PolicyCircuit, assignment: readonly Tri[]): SimulationResult {
  const inputBits = encodeAssignment(assignment, c.nIn / 2);
  const r = beat(c.validated, [], inputBits);
  return {
    outcome: outcomeFromBits(r.outputs[0], r.outputs[1]),
    inputBits,
    outputsPacked: toHex(pack(r.outputs)),
    inputsPacked: toHex(pack(inputBits)),
    signals: r.signals,
  };
}
