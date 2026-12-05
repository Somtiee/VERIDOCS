#!/usr/bin/env node
/**
 * Live, read-only cross-check: VERIDOCS's TAP-02 evaluator (src/domain/circuit/tap02.ts)
 * against the deployed TapeOut evaluator on X Layer mainnet (chain 196).
 * For sampled combinational circuits it reads netlist(id) and circuitInfo(id), decodes and
 * loads the bytes locally, then compares eval(id, inputs) via eth_call with the local
 * beat() for random inputs. Sends nothing but eth_call/eth_blockNumber; no wallet, no funds.
 *
 *   node scripts/xlayer-crosscheck.mjs [processors=6] [circuitsPerProcessor=4] [inputsPerCircuit=8]
 */
import { createPublicClient, http, fallback, parseAbi, bytesToHex, hexToBytes } from "viem";
import { xLayer } from "viem/chains";
import { load, beat, pack } from "../src/domain/circuit/tap02.ts";

const [P = 6, C = 4, N = 8] = process.argv.slice(2).map(Number);
const FACTORY = "0x1f09daefa827f02cbb40967cc91b259763760761";
const client = createPublicClient({ chain: xLayer, transport: fallback([http("https://rpc.xlayer.tech"), http("https://xlayerrpc.okx.com")]) });
const abi = parseAbi([
  "function cpuCount() view returns (uint256)", "function cpuAt(uint256) view returns (address)",
  "function nextId() view returns (uint256)", "function name() view returns (string)",
  "function circuitInfo(uint256) view returns (uint32 nIn, uint32 nOut, uint32 nState, uint32 gateCount)",
  "function netlist(uint256) view returns (bytes)", "function eval(uint256, bytes) view returns (bytes)",
]);
const block = await client.getBlockNumber();
const count = Number(await client.readContract({ address: FACTORY, abi, functionName: "cpuCount", blockNumber: block }));
let compared = 0, matched = 0, circuits = 0, skipped = 0;
const rnd = (n) => Array.from({ length: n }, () => (Math.random() < 0.5 ? 0 : 1));
for (let p = 0; p < P; p++) {
  const idx = BigInt(Math.floor((p / P) * count));
  const cpu = await client.readContract({ address: FACTORY, abi, functionName: "cpuAt", args: [idx], blockNumber: block });
  const name = await client.readContract({ address: cpu, abi, functionName: "name", blockNumber: block });
  const next = Number(await client.readContract({ address: cpu, abi, functionName: "nextId", blockNumber: block }));
  for (let k = 0, id = next - 1; k < C && id >= 1; id--) {
    const [nIn, nOut, nState, gates] = await client.readContract({ address: cpu, abi, functionName: "circuitInfo", args: [BigInt(id)], blockNumber: block });
    if (nState !== 0 || gates > 5000 || nIn > 256) { skipped++; continue; }
    const bytes = hexToBytes(await client.readContract({ address: cpu, abi, functionName: "netlist", args: [BigInt(id)], blockNumber: block }));
    let c;
    try { c = load(bytes, nIn, nOut); } catch (e) { console.log(`  ${name} #${id}: local load refused (${e.message}) — skipped (REF or invalid)`); skipped++; continue; }
    if (c.nGates !== gates) console.log(`  ${name} #${id}: gateCount local ${c.nGates} ≠ chain ${gates}`);
    k++; circuits++;
    let ok = 0;
    for (let t = 0; t < N; t++) {
      const bits = rnd(nIn);
      const local = bytesToHex(pack(beat(c, [], bits).outputs));
      const remote = await client.readContract({ address: cpu, abi, functionName: "eval", args: [BigInt(id), bytesToHex(pack(bits))], blockNumber: block });
      compared++; if (local === remote) { matched++; ok++; } else console.log(`  MISMATCH ${name} #${id} inputs ${bytesToHex(pack(bits))}: local ${local} chain ${remote}`);
    }
    console.log(`${cpu} "${name}" circuit #${id}: nIn=${nIn} nOut=${nOut} gates=${gates} → ${ok}/${N} match`);
  }
}
console.log(`\nX Layer block ${block}: ${circuits} circuits, ${matched}/${compared} eval results identical to the local evaluator (${skipped} skipped: stateful, REF or large).`);
process.exit(matched === compared && compared > 0 ? 0 : 1);
