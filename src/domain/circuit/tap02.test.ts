import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  beat,
  type Circuit,
  decode,
  encode,
  hexToBytesStrict,
  IllFormedNetlistError,
  load,
  OP_LATCH,
  OP_NAND,
  OP_REF,
  pack,
  refKey,
  ResourceLimitError,
  unpack,
} from "./tap02";

const VECTORS_PATH = join(process.cwd(), "tests/fixtures/tap02/vectors.json");
const raw = readFileSync(VECTORS_PATH);
interface Ref { cpu: string; id: number; nIn: number; nOut: number; netlist: string }
interface Vectors {
  format: string;
  chainVerified: boolean;
  valid: { name: string; nIn: number; nOut: number; nState: number; netlist: string; refs: Ref[]; truthTable?: { inputs: string; outputs: string }[]; beats?: { inputs: string; state: string; newState: string; outputs: string }[] }[];
  illFormed: { name: string; nIn: number; nOut: number; netlist: string; reason: string; refs: Ref[] }[];
  packingEdgeCases: { circuit: string; cases: { case: string; inputs: string; outputs: string }[] };
}
const V = JSON.parse(raw.toString("utf8")) as Vectors;

const fromHex = (h: string) => hexToBytesStrict(h);
const toHex = (b: Uint8Array) => Buffer.from(b).toString("hex");

function library(refs: Ref[]) {
  const lib = new Map<string, Circuit>();
  const resolve = (cpu: string, cid: bigint) => lib.get(refKey(cpu, cid));
  for (const r of refs) lib.set(refKey(r.cpu, BigInt(r.id)), load(fromHex(r.netlist), r.nIn, r.nOut, resolve));
  return resolve;
}

describe("TAP-02 official vectors (tap-netlist-vectors/1)", () => {
  it("fixture is byte-identical to the file whose hash TAP-02 states", () => {
    expect(createHash("sha256").update(raw).digest("hex")).toBe("1a02f5cf991c130a22dc6cc6ee93d0f8fe0720afed081665fa8b8018aefd203b");
    expect(V.format).toBe("tap-netlist-vectors/1");
    expect(V.valid.length).toBe(5);
    expect(V.illFormed.length).toBe(8);
  });

  for (const v of V.valid) {
    it(`valid: ${v.name} decodes, re-encodes byte for byte, and evaluates as specified`, () => {
      const bytes = fromHex(v.netlist);
      const resolve = library(v.refs);
      const c = load(bytes, v.nIn, v.nOut, resolve);
      expect(c.nState).toBe(v.nState);
      expect(toHex(encode(decode(bytes, v.nIn)))).toBe(toHex(bytes));
      if (v.truthTable) {
        expect(v.nState).toBe(0);
        for (const row of v.truthTable) {
          const r = beat(c, [], unpack(fromHex(row.inputs), v.nIn));
          expect(toHex(pack(r.outputs))).toBe(row.outputs);
        }
      }
      if (v.beats) {
        for (const b of v.beats) {
          const r = beat(c, unpack(fromHex(b.state), v.nState), unpack(fromHex(b.inputs), v.nIn));
          expect(toHex(pack(r.newState))).toBe(b.newState);
          expect(toHex(pack(r.outputs))).toBe(b.outputs);
        }
      }
    });
  }

  it("popcount8_3151 (on-chain bytes, 55 NAND) computes the population count for all 256 inputs", () => {
    const v = V.valid.find((x) => x.name === "popcount8_3151")!;
    const c = load(fromHex(v.netlist), 8, 4);
    expect(c.nGates).toBe(55);
    expect(fromHex(v.netlist).length).toBe(385);
    for (let x = 0; x < 256; x++) {
      const out = beat(c, [], unpack(Uint8Array.of(x), 8)).outputs;
      const n = out[0] | (out[1] << 1) | (out[2] << 2) | (out[3] << 3);
      expect(n).toBe(x.toString(2).replace(/0/g, "").length);
    }
  });

  for (const v of V.illFormed) {
    it(`ill-formed: ${v.name} is rejected with the reference reason`, () => {
      const resolve = library(v.refs);
      let err: unknown;
      try {
        load(fromHex(v.netlist), v.nIn, v.nOut, resolve);
      } catch (e) {
        err = e;
      }
      expect(err).toBeInstanceOf(IllFormedNetlistError);
      expect((err as Error).message).toBe(v.reason);
    });
  }

  for (const pc of V.packingEdgeCases.cases) {
    it(`packing: ${pc.case}`, () => {
      const v = V.valid.find((x) => x.name === V.packingEdgeCases.circuit)!;
      const c = load(fromHex(v.netlist), v.nIn, v.nOut);
      expect(toHex(pack(beat(c, [], unpack(fromHex(pc.inputs), v.nIn)).outputs))).toBe(pc.outputs);
    });
  }
});

describe("TAP-02 local hardening (§7)", () => {
  it("outputs are exactly ceil(n/8) bytes with zero high bits", () => {
    expect(toHex(pack([1, 0, 1]))).toBe("05");
    expect(pack(Array(9).fill(1)).length).toBe(2);
    expect(toHex(pack(Array(9).fill(1)))).toBe("ff01");
  });

  it("rejects a gate count beyond the local bound before evaluating (resource limit, not ill-formed)", () => {
    const els = Array.from({ length: 50 }, (_, i) => ({ op: OP_NAND as typeof OP_NAND, ins: [i + 1, i + 1], nOut: 1 }));
    const bytes = encode(els);
    expect(() => load(bytes, 0, 1, undefined, { maxGates: 10, maxRefDepth: 16, maxBytes: 1 << 20 })).toThrow(ResourceLimitError);
    expect(load(bytes, 0, 1).nGates).toBe(50);
  });

  it("bounds REF nesting depth (a short netlist is not assumed cheap)", () => {
    const cpu = "0x" + "aa".repeat(20);
    const lib = new Map<string, Circuit>();
    const resolve = (c: string, id: bigint) => lib.get(refKey(c, id));
    lib.set(refKey(cpu, BigInt(1)), load(encode([{ op: OP_NAND, ins: [2, 2], nOut: 1 }]), 1, 1));
    for (let i = 2; i <= 20; i++) {
      const bytes = encode([{ op: OP_REF, cpu, cid: BigInt(i - 1), ins: [2], nOut: 1 }]);
      const lim = { maxGates: 1e6, maxRefDepth: 16, maxBytes: 1 << 20 };
      if (i - 1 <= 16) lib.set(refKey(cpu, BigInt(i)), load(bytes, 1, 1, resolve, lim));
      else {
        expect(() => load(bytes, 1, 1, resolve, lim)).toThrow(ResourceLimitError);
        break;
      }
    }
  });

  it("rejects a REF when no local library is supplied and checks truncation before reading", () => {
    const bytes = encode([{ op: OP_REF, cpu: "0x" + "00".repeat(20), cid: BigInt(1), ins: [2], nOut: 1 }]);
    expect(() => load(bytes, 1, 1)).toThrow("REF without a resolver");
    expect(() => decode(bytes.subarray(0, 30), 1)).toThrow("truncated record at byte 30"); // opcode 1 + cpu 20 + id 8 + nIns 1 → nOuts missing
    expect(() => decode(Uint8Array.of(OP_LATCH, 0, 0), 0)).toThrow("truncated record at byte 1");
  });

  it("rejects malformed hex and non-bit inputs", () => {
    expect(() => hexToBytesStrict("0x0g")).toThrow(IllFormedNetlistError);
    expect(() => hexToBytesStrict("abc")).toThrow(IllFormedNetlistError);
    const c = load(encode([{ op: OP_NAND, ins: [2, 3], nOut: 1 }]), 2, 1);
    expect(() => beat(c, [], [1, 2])).toThrow(RangeError);
    expect(() => beat(c, [], [1])).toThrow(RangeError);
  });

  it("refuses to encode a signal index that does not fit u24", () => {
    expect(() => encode([{ op: OP_NAND, ins: [1 << 24, 0], nOut: 1 }])).toThrow(RangeError);
  });
});
