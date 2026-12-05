import { readFileSync } from "node:fs";
import { join } from "node:path";
import { decodeFunctionData, encodeFunctionData, hexToBytes, toFunctionSelector, bytesToHex, type Hex } from "viem";
import { describe, expect, it } from "vitest";
import { beat, load, pack, unpack } from "@/domain/circuit/tap02";
import { compilePolicy } from "@/domain/policy/engine";
import { POLICY_TEMPLATES } from "@/domain/policy/templates";
import { circuitIdFromLogs, CPU_CREATED_TOPIC, outcomeFromOutputs, processorAbi, processorFromLogs, TAPEOUT_FACTORY, TRANSFER_TOPIC, transistorMintValue } from "./contracts";

const pad = (a: string) => `0x${a.replace(/^0x/, "").toLowerCase().padStart(64, "0")}` as Hex;

describe("TapeOut contract interface", () => {
  it("processor selectors equal the ones TAP-02 §6 states", () => {
    const stated: Record<string, string> = {
      "nextId()": "0x61b8ce8c",
      "circuitInfo(uint256)": "0x084d60f1",
      "netlist(uint256)": "0x3fc4be56",
      "eval(uint256,bytes)": "0x934d06ea",
      "step(uint256,bytes,bytes)": "0xe8281a1a",
      "tapeout(bytes,uint32,uint32)": "0x7bd3ac1d",
      "cpuCount()": "0xa94da8a7",
      "cpuAt(uint256)": "0x4bc7cbbd",
    };
    for (const [sig, sel] of Object.entries(stated)) expect(toFunctionSelector(sig)).toBe(sel);
    // createCPU selector observed in the mainnet creation transaction (2026-12-05).
    expect(toFunctionSelector("createCPU(string,string,string,uint256,uint256)")).toBe("0x47f9b5fd");
  });

  it("every VERIDOCS template encodes to tapeout calldata that decodes back to the identical, well-formed netlist", () => {
    for (const t of POLICY_TEMPLATES) {
      const c = compilePolicy(t).circuit;
      expect(c).toBeTruthy();
      if (!c) continue;
      const data = encodeFunctionData({ abi: processorAbi, functionName: "tapeout", args: [bytesToHex(c.netlist), c.nIn, c.nOut] });
      expect(data.slice(0, 10)).toBe("0x7bd3ac1d");
      const d = decodeFunctionData({ abi: processorAbi, data });
      expect(d.functionName).toBe("tapeout");
      const [netlist, nIn, nOut] = d.args as [Hex, number, number];
      expect(netlist).toBe(bytesToHex(c.netlist));
      const loaded = load(hexToBytes(netlist), nIn, nOut);
      expect(loaded.nState).toBe(0);
      expect(loaded.nGates).toBe(c.gateCount);
    }
  });

  it("prices a transistor mint as price × amount plus the flat fee measured on chain", () => {
    // Minimum accepted values found by eth_call bisection on X Layer (2026-12-05).
    expect(transistorMintValue(BigInt(0), BigInt(131))).toBe(BigInt("660000000000000"));
    expect(transistorMintValue(BigInt("1000000000000"), BigInt(1))).toBe(BigInt("661000000000000"));
    expect(transistorMintValue(BigInt("1000000000000"), BigInt(131))).toBe(BigInt("791000000000000"));
  });

  it("maps the PASS/FAIL output rails to the policy outcome", () => {
    expect(outcomeFromOutputs(Uint8Array.of(0b01))).toBe("SATISFIED");
    expect(outcomeFromOutputs(Uint8Array.of(0b10))).toBe("NOT_SATISFIED");
    expect(outcomeFromOutputs(Uint8Array.of(0b00))).toBe("UNRESOLVED");
    expect(outcomeFromOutputs(Uint8Array.of(0b11))).toBe("INVALID_OUTPUT");
    expect(outcomeFromOutputs(new Uint8Array())).toBe("UNRESOLVED");
  });

  it("recovers the circuit id and the new processor from recorded mainnet receipt logs", () => {
    // From tx on processor 0xdf4c…0bba (tapeout, block 77708358) and its createCPU tx (block 77708336).
    const processor = "0xdf4c2852925495ae4ce86e30e3634b0107a20bba";
    const creator = "0x8bb2886f055fe24c6146b1018420150b3a2286f8";
    const transfer = { address: processor, topics: [TRANSFER_TOPIC, pad("0"), pad(creator), pad("1")] as Hex[] };
    const unrelated = { address: "0x01cb7fe36c232f90954bb86d13ba40cbf8ba8b90", topics: ["0xc3d58168c5ae7397731d063d5bbf3d657854427343f4c083240f7aacaa2d0f62", pad(processor), pad(creator), pad("0")] as Hex[] };
    expect(circuitIdFromLogs(processor, [unrelated, transfer])).toBe(BigInt(1));
    expect(circuitIdFromLogs(processor, [unrelated])).toBeNull();
    // A transfer between holders is not a mint.
    expect(circuitIdFromLogs(processor, [{ address: processor, topics: [TRANSFER_TOPIC, pad(creator), pad(creator), pad("1")] }])).toBeNull();
    const created = { address: TAPEOUT_FACTORY, topics: [CPU_CREATED_TOPIC, pad(processor), pad("0x01cb7fe36c232f90954bb86d13ba40cbf8ba8b90"), pad(creator)] as Hex[] };
    expect(processorFromLogs([unrelated, created])).toBe(processor);
    expect(processorFromLogs([unrelated])).toBeNull();
  });
});

describe("recorded X Layer evaluation (tests/fixtures/xlayer/recorded-eval.json)", () => {
  const rec = JSON.parse(readFileSync(join(process.cwd(), "tests/fixtures/xlayer/recorded-eval.json"), "utf8")) as {
    chainId: number;
    block: string;
    nIn: number;
    nOut: number;
    nState: number;
    gateCount: number;
    netlist: Hex;
    eval: { inputs: Hex; outputs: Hex }[];
  };

  it("the local TAP-02 evaluator reproduces every output the deployed evaluator returned", () => {
    expect(rec.chainId).toBe(196);
    const c = load(hexToBytes(rec.netlist), rec.nIn, rec.nOut);
    expect(c.nGates).toBe(rec.gateCount);
    expect(rec.eval).toHaveLength(2 ** rec.nIn);
    for (const row of rec.eval) {
      const out = pack(beat(c, [], unpack(hexToBytes(row.inputs), rec.nIn)).outputs);
      expect(bytesToHex(out)).toBe(row.outputs);
    }
  });
});
