/**
 * TAP-02 netlist codec, well-formedness check and one-beat evaluator.
 *
 * Source: TapeOutProtocol/TAPs, TAPs/TAP-02.md (status: Draft, "updated
 * 2026-10-04"), last changed in commit d8fb3de6f7bdd4a87652e03e2726aa209e400cb3,
 * inspected at repository HEAD 527477ecb7cf68ee9e86d8292669d57fe1680572
 * (file SHA-256 8db03f62…850f). See docs/CIRCUIT_SPEC.md §0.
 *
 * Follows §2 (records, signal numbering), §3 (well-formedness), §4 (one
 * beat, LATCH, REF) and §5 (LSB-first packing, lenient reads). Error messages
 * match the reference implementation (assets/tap-02/reference.py, MIT) so the
 * official ill-formed vectors can be compared exactly.
 *
 * LOCAL ONLY. There is no chain access: §3 condition 6 (`isCPU(cpu)`) cannot be
 * checked, so a REF resolves only against a caller-supplied local library, and
 * any REF it cannot resolve is rejected. VERIDOCS policy circuits never emit
 * LATCH or REF. This module is pure TypeScript and allocates nothing in
 * proportion to an unchecked count field (§7.2).
 */

export const OP_NAND = 0x00;
export const OP_LATCH = 0x01;
export const OP_REF = 0x02;
export const MAX_SIGNALS = 1 << 24;
export const MAX_PINS = 1 << 16;
export const MAX_GATES_SPEC = 2 ** 32 - 1;

/** VERIDOCS resource bounds (TAP-02 §7.1 requires a bound; these are ours). */
export const LOCAL_LIMITS = {
  /** Total gates including REF expansion. */
  maxGates: 1_000_000,
  /** REF nesting depth. */
  maxRefDepth: 16,
  /** Netlist bytes accepted by the decoder. */
  maxBytes: 8 * 1024 * 1024,
} as const;

export type Limits = { maxGates: number; maxRefDepth: number; maxBytes: number };

/** The netlist violates TAP-02 §3: every conforming tool must reject it. */
export class IllFormedNetlistError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "IllFormedNetlistError";
  }
}

/** Well-formed (or not yet known to be ill-formed), but beyond VERIDOCS resource bounds. */
export class ResourceLimitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ResourceLimitError";
  }
}

export interface Element {
  op: typeof OP_NAND | typeof OP_LATCH | typeof OP_REF;
  /** NAND: [a, b]; LATCH: [d]; REF: ins. */
  ins: number[];
  /** REF only: 20-byte processor address as lowercase 0x-hex. */
  cpu?: string;
  /** REF only: circuit id (u64; kept as bigint). */
  cid?: bigint;
  nOut: number;
  /** Index of the first signal this element produces. */
  firstOut: number;
}

export interface Circuit {
  nIn: number;
  nOut: number;
  elements: Element[];
  nSignals: number;
  nState: number;
  /** NAND + LATCH, including REF expansion (TAP-02 §6 `gateCount`). */
  nGates: number;
  /** State offset for each element. */
  stateBase: number[];
  subs: Map<string, Circuit>;
  /** REF nesting depth (0 when the circuit has no REF). */
  refDepth: number;
}

export type Resolver = (cpu: string, cid: bigint) => Circuit | null | undefined;

export const refKey = (cpu: string, cid: bigint) => `${cpu.toLowerCase()}#${cid.toString()}`;

const hex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");

export function decode(data: Uint8Array, nIn: number, limits: Limits = LOCAL_LIMITS): Element[] {
  if (data.length > limits.maxBytes) throw new ResourceLimitError(`netlist of ${data.length} bytes exceeds the local limit of ${limits.maxBytes}`);
  let p = 0;
  let next = 2 + nIn;
  const els: Element[] = [];
  const take = (k: number) => {
    if (p + k > data.length) throw new IllFormedNetlistError(`truncated record at byte ${p}`);
    const b = data.subarray(p, p + k);
    p += k;
    return b;
  };
  const u24 = () => {
    const b = take(3);
    return (b[0] << 16) | (b[1] << 8) | b[2];
  };
  while (p < data.length) {
    const at = p;
    const op = take(1)[0];
    let e: Element;
    if (op === OP_NAND) {
      e = { op, ins: [u24(), u24()], nOut: 1, firstOut: next };
    } else if (op === OP_LATCH) {
      e = { op, ins: [u24()], nOut: 1, firstOut: next };
    } else if (op === OP_REF) {
      const cpu = "0x" + hex(take(20));
      const idBytes = take(8);
      let cid = BigInt(0);
      for (const b of idBytes) cid = (cid << BigInt(8)) | BigInt(b);
      const ni = take(1)[0];
      const no = take(1)[0];
      // Bounded by u8, and each u24 read is length-checked first.
      const ins: number[] = [];
      for (let i = 0; i < ni; i++) ins.push(u24());
      e = { op, ins, cpu, cid, nOut: no, firstOut: next };
    } else {
      throw new IllFormedNetlistError(`unknown opcode 0x${op.toString(16).padStart(2, "0")} at byte ${at}`);
    }
    next += e.nOut;
    els.push(e);
  }
  return els;
}

export function encode(els: readonly Pick<Element, "op" | "ins" | "cpu" | "cid" | "nOut">[]): Uint8Array {
  const out: number[] = [];
  const u24 = (s: number) => {
    if (!Number.isInteger(s) || s < 0 || s >= MAX_SIGNALS) throw new RangeError(`signal ${s} does not fit u24`);
    out.push((s >> 16) & 0xff, (s >> 8) & 0xff, s & 0xff);
  };
  for (const e of els) {
    out.push(e.op);
    if (e.op === OP_REF) {
      const cpu = (e.cpu ?? "").replace(/^0x/, "");
      if (!/^[0-9a-f]{40}$/i.test(cpu)) throw new RangeError("REF cpu must be 20 bytes");
      for (let i = 0; i < 40; i += 2) out.push(parseInt(cpu.slice(i, i + 2), 16));
      let cid = e.cid ?? BigInt(0);
      const idb: number[] = [];
      for (let i = 0; i < 8; i++) {
        idb.unshift(Number(cid & BigInt(0xff)));
        cid >>= BigInt(8);
      }
      out.push(...idb, e.ins.length, e.nOut);
    }
    for (const s of e.ins) u24(s);
  }
  return Uint8Array.from(out);
}

/** Decode and check well-formedness (TAP-02 §3), then the local resource bounds (§7.1). */
export function load(data: Uint8Array, nIn: number, nOut: number, resolve?: Resolver, limits: Limits = LOCAL_LIMITS): Circuit {
  const els = decode(data, nIn, limits);
  let produced = 0;
  for (const e of els) produced += e.nOut;
  const nSignals = 2 + nIn + produced;
  if (nSignals > MAX_SIGNALS) throw new IllFormedNetlistError("more than 2^24 signals");
  if (!(Number.isInteger(nIn) && Number.isInteger(nOut) && nIn >= 0 && nIn <= MAX_PINS && nOut >= 1 && nOut <= MAX_PINS)) throw new IllFormedNetlistError("nIn/nOut out of range");
  if (nSignals - 2 - nIn < nOut) throw new IllFormedNetlistError("too few signals for outputs");
  const c: Circuit = { nIn, nOut, elements: els, nSignals, nState: 0, nGates: 0, stateBase: [], subs: new Map(), refDepth: 0 };
  for (const e of els) {
    for (const s of e.ins) {
      const limit = e.op === OP_LATCH ? nSignals : e.firstOut;
      if (s >= limit) throw new IllFormedNetlistError(`signal ${s} referenced by element at ${e.firstOut} is not available`);
    }
    c.stateBase.push(c.nState);
    if (e.op === OP_LATCH) {
      c.nState += 1;
    } else if (e.op === OP_REF) {
      if (!resolve) throw new IllFormedNetlistError("REF without a resolver");
      const sub = resolve(e.cpu!, e.cid!);
      if (!sub) throw new IllFormedNetlistError("REF target is not a circuit of a registered processor");
      if (sub.nIn !== e.ins.length || sub.nOut !== e.nOut) throw new IllFormedNetlistError("REF arity does not match the target circuit");
      if (sub.nState > MAX_SIGNALS) throw new IllFormedNetlistError("REF size");
      c.subs.set(refKey(e.cpu!, e.cid!), sub);
      c.nState += sub.nState;
      c.nGates += sub.nGates;
      c.refDepth = Math.max(c.refDepth, sub.refDepth + 1);
    }
  }
  for (const e of els) if (e.op !== OP_REF) c.nGates += 1;
  if (c.nState > MAX_SIGNALS || c.nGates > MAX_GATES_SPEC) throw new IllFormedNetlistError("size overflow");
  if (c.refDepth > limits.maxRefDepth) throw new ResourceLimitError(`REF depth ${c.refDepth} exceeds the local limit of ${limits.maxRefDepth}`);
  if (c.nGates > limits.maxGates) throw new ResourceLimitError(`${c.nGates} gates exceed the local limit of ${limits.maxGates}`);
  return c;
}

export interface BeatResult {
  newState: Uint8Array;
  outputs: Uint8Array;
  /** Every signal of the top-level circuit after the beat (for step-through UIs). */
  signals: Uint8Array;
}

/** One beat (TAP-02 §4). `state` has length nState and `inputs` length nIn; values are 0/1. */
export function beat(c: Circuit, state: ArrayLike<number>, inputs: ArrayLike<number>): BeatResult {
  if (state.length !== c.nState) throw new RangeError(`state has ${state.length} bits; the circuit needs ${c.nState}`);
  if (inputs.length !== c.nIn) throw new RangeError(`inputs have ${inputs.length} bits; the circuit needs ${c.nIn}`);
  const s = new Uint8Array(c.nSignals);
  s[0] = 0;
  s[1] = 1;
  for (let i = 0; i < c.nIn; i++) {
    const v = inputs[i];
    if (v !== 0 && v !== 1) throw new RangeError(`input ${i} is not a bit`);
    s[2 + i] = v;
  }
  const newState = Uint8Array.from(state as ArrayLike<number>);
  let k = 2 + c.nIn;
  c.elements.forEach((e, idx) => {
    const base = c.stateBase[idx];
    if (e.op === OP_NAND) {
      s[k++] = 1 - (s[e.ins[0]] & s[e.ins[1]]);
    } else if (e.op === OP_LATCH) {
      s[k++] = state[base] ? 1 : 0;
    } else {
      const sub = c.subs.get(refKey(e.cpu!, e.cid!))!;
      const r = beat(sub, Array.from({ length: sub.nState }, (_, i) => (state[base + i] ? 1 : 0)), e.ins.map((x) => s[x]));
      newState.set(r.newState, base);
      for (const o of r.outputs) s[k++] = o;
    }
  });
  c.elements.forEach((e, idx) => {
    if (e.op === OP_LATCH) newState[c.stateBase[idx]] = s[e.ins[0]];
  });
  return { newState, outputs: s.slice(c.nSignals - c.nOut), signals: s };
}

/** §5: bit i is bit (i mod 8) of byte floor(i/8); exactly ceil(n/8) bytes, unused high bits zero. */
export function pack(bits: ArrayLike<number>): Uint8Array {
  const out = new Uint8Array(Math.ceil(bits.length / 8));
  for (let i = 0; i < bits.length; i++) if (bits[i]) out[i >> 3] |= 1 << (i & 7);
  return out;
}

/** §5 lenient read: missing bytes read as 0; extra bytes and padding bits are ignored. */
export function unpack(data: Uint8Array, n: number): Uint8Array {
  const out = new Uint8Array(n);
  for (let i = 0; i < n; i++) out[i] = i >> 3 < data.length ? (data[i >> 3] >> (i & 7)) & 1 : 0;
  return out;
}

export function hexToBytesStrict(h: string): Uint8Array {
  const s = h.startsWith("0x") ? h.slice(2) : h;
  if (s.length % 2 || /[^0-9a-f]/i.test(s)) throw new IllFormedNetlistError("netlist hex is malformed");
  const out = new Uint8Array(s.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(s.slice(i * 2, i * 2 + 2), 16);
  return out;
}

export const bytesToHex = hex;
