#!/usr/bin/env node
/**
 * Records a small, real X Layer TapeOut circuit and the deployed evaluator's outputs for
 * every input, at one block, into tests/fixtures/xlayer/recorded-eval.json. Read-only
 * (eth_call); used by src/domain/tapeout/contracts.test.ts as a recorded regression vector.
 *   node scripts/xlayer-record-fixture.mjs <processor> <circuitId>
 */
import { writeFileSync } from "node:fs";
import { createPublicClient, http, parseAbi, bytesToHex } from "viem";
import { xLayer } from "viem/chains";
const [cpu = "0x7761cE17a2e75C6910f1D5a77E6F66CD9Ca1274a", idArg = "1"] = process.argv.slice(2);
const id = BigInt(idArg);
const c = createPublicClient({ chain: xLayer, transport: http("https://rpc.xlayer.tech") });
const abi = parseAbi(["function name() view returns (string)", "function circuitInfo(uint256) view returns (uint32,uint32,uint32,uint32)", "function netlist(uint256) view returns (bytes)", "function eval(uint256,bytes) view returns (bytes)"]);
const block = await c.getBlockNumber();
const [nIn, nOut, nState, gateCount] = await c.readContract({ address: cpu, abi, functionName: "circuitInfo", args: [id], blockNumber: block });
if (nState !== 0 || nIn > 10) throw new Error("pick a small combinational circuit (nIn ≤ 10)");
const netlist = await c.readContract({ address: cpu, abi, functionName: "netlist", args: [id], blockNumber: block });
const name = await c.readContract({ address: cpu, abi, functionName: "name", blockNumber: block });
const rows = [];
for (let x = 0; x < 2 ** nIn; x++) {
  const bytes = new Uint8Array(Math.ceil(nIn / 8));
  for (let i = 0; i < nIn; i++) if ((x >> i) & 1) bytes[i >> 3] |= 1 << (i & 7);
  const inputs = bytesToHex(bytes);
  rows.push({ inputs, outputs: await c.readContract({ address: cpu, abi, functionName: "eval", args: [id, inputs], blockNumber: block }) });
}
const doc = { format: "veridocs-xlayer-recording/1", note: "Recorded with read-only eth_call from X Layer mainnet; test data only.", chainId: 196, rpc: "https://rpc.xlayer.tech", block: block.toString(), recordedAt: new Date().toISOString(), processor: cpu, processorName: name, circuitId: id.toString(), nIn, nOut, nState, gateCount, netlist, eval: rows };
writeFileSync("tests/fixtures/xlayer/recorded-eval.json", JSON.stringify(doc, null, 1) + "\n");
console.log(`recorded ${name} #${id}: nIn=${nIn} nOut=${nOut} gates=${gateCount}, ${rows.length} eval rows at block ${block}`);
