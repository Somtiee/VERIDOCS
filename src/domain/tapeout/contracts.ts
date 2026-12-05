/**
 * TapeOut on X Layer: contract addresses, ABIs and pure helpers.
 *
 * Sources and verification (2026-12-05, read-only eth_call on X Layer mainnet):
 * - Processor factory address and chain: TapeOutProtocol/TapeKit `kernel/src/config.js`
 *   (XLAYER_MAINNET) and TAPs TAP-10; confirmed on chain: eth_chainId = 0xc4,
 *   `cpuCount()` = 487, `cpuAt(0)` is a registered processor.
 * - Processor read interface and `tapeout` selector: TAP-02 §6 (selectors recomputed
 *   with keccak-256 and equal to the TAP: 0x61b8ce8c, 0x084d60f1, 0x3fc4be56,
 *   0x934d06ea, 0x7bd3ac1d).
 * - `TAPEOUT_FEE()` (0.0013 OKB), `transistors()`, transistor `mint(uint256,uint256)`,
 *   `mintPrice()`, `supplyCap()` and factory `createCPU(string,string,string,uint256,uint256)`
 *   with its BEM fee: observed in mainnet transactions and getters (see
 *   docs/TAPEOUT_INTEGRATION.md "Evidence"). They are not part of TAP-02.
 *
 * Pure TypeScript (viem's ABI helpers only): no network, DOM or React.
 */
import { parseAbi, type Address, type Hex } from "viem";
import type { PolicyOutcome } from "@/domain/policy/logic";

export const XLAYER_CHAIN_ID = 196;
export const XLAYER_CHAIN_ID_HEX = "0xc4";
/** Official public RPC endpoints (TapeKit config; both send CORS `*`, checked 2026-12-05). */
export const XLAYER_RPC_URLS = ["https://rpc.xlayer.tech", "https://xlayerrpc.okx.com"] as const;
export const XLAYER_EXPLORER = "https://www.oklink.com/xlayer";

export const TAPEOUT_FACTORY: Address = "0x1f09daefa827f02cbb40967cc91b259763760761";
/** ERC-20 (8 decimals) charged by the factory when a processor is created. */
export const BEM_TOKEN: Address = "0x60e62efa9405d6873c5deabd4e6cc91c25363952";
export const BEM_DECIMALS = 8;
/**
 * Unnamed zero-argument factory getter that returned 10,000,000 (= 0.1 BEM, the amount
 * transferred by the observed `createCPU` transaction). Read at runtime, never assumed.
 */
export const FACTORY_CPU_FEE_SELECTOR: Hex = "0xeb2a5d2c";
/** Factory event emitted by `createCPU`; topics[1] = processor, topics[2] = transistors, topics[3] = creator. */
export const CPU_CREATED_TOPIC: Hex = "0x2e8868f18a1eaf0222b5b09484fdf12163e9741393f8457cd79d2ae42b2d2290";
/** ERC-721 Transfer, emitted by the processor when `tapeout` mints the circuit NFT. */
export const TRANSFER_TOPIC: Hex = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
/** Transistors are ERC-1155 id 0 of the processor's transistor contract. */
export const TRANSISTOR_ID = BigInt(0);

/**
 * Flat fee every transistor `mint` call pays on top of `mintPrice × amount`, in wei (0.00066 OKB).
 * Not exposed by a getter we could identify; measured on chain 2026-12-05 by eth_call bisection on
 * two processors (price 0 and price 1e12 wei): the minimum accepted value was exactly
 * `price × amount + 660000000000000` for amounts 1, 2, 10 and 131 (anything less reverts
 * "insufficient"). The app simulates every mint first, so a changed fee fails safely before signing.
 */
export const TRANSISTOR_MINT_FEE = BigInt("660000000000000");

/** Exact OKB value a `mint(0, amount)` call must send. */
export function transistorMintValue(mintPrice: bigint, amount: bigint): bigint {
  return mintPrice * amount + TRANSISTOR_MINT_FEE;
}

export const factoryAbi = parseAbi([
  "function cpuCount() view returns (uint256)",
  "function cpuAt(uint256 i) view returns (address)",
  "function isCPU(address cpu) view returns (bool)",
  "function bem() view returns (address)",
  "function createCPU(string name, string symbol, string description, uint256 transistorCap, uint256 transistorPrice)",
]);

export const processorAbi = parseAbi([
  "function name() view returns (string)",
  "function symbol() view returns (string)",
  "function nextId() view returns (uint256)",
  "function TAPEOUT_FEE() view returns (uint256)",
  "function transistors() view returns (address)",
  "function circuitInfo(uint256 id) view returns (uint32 nIn, uint32 nOut, uint32 nState, uint32 gateCount)",
  "function netlist(uint256 id) view returns (bytes)",
  "function eval(uint256 id, bytes inputs) view returns (bytes)",
  "function ownerOf(uint256 id) view returns (address)",
  "function tapeout(bytes netlist, uint32 nIn, uint32 nOut) payable returns (uint256)",
]);

export const transistorAbi = parseAbi([
  "function balanceOf(address account, uint256 id) view returns (uint256)",
  "function mintPrice() view returns (uint256)",
  "function supplyCap() view returns (uint256)",
  "function creator() view returns (address)",
  "function mint(uint256 id, uint256 amount) payable",
]);

export const erc20Abi = parseAbi([
  "function balanceOf(address) view returns (uint256)",
  "function allowance(address owner, address spender) view returns (uint256)",
  "function approve(address spender, uint256 amount) returns (bool)",
]);

const ADDRESS = /^0x[0-9a-fA-F]{40}$/;
export const isAddressLike = (s: string): s is Address => ADDRESS.test(s);

/**
 * Map the two output bits of a VERIDOCS policy circuit (bit 0 = PASS rail, bit 1 = FAIL
 * rail, docs/CIRCUIT_SPEC.md §5) to the policy outcome. (1,1) cannot come from a
 * well-formed dual-rail circuit with legal inputs and is reported as such.
 */
export function outcomeFromOutputs(outputs: Uint8Array): PolicyOutcome | "INVALID_OUTPUT" {
  const b = outputs[0] ?? 0;
  const pass = b & 1;
  const fail = (b >> 1) & 1;
  if (pass && fail) return "INVALID_OUTPUT";
  return pass ? "SATISFIED" : fail ? "NOT_SATISFIED" : "UNRESOLVED";
}

/** Recover the circuit id minted by `tapeout` from the receipt logs (ERC-721 Transfer from 0x0). */
export function circuitIdFromLogs(processor: Address, logs: readonly { address: string; topics: readonly Hex[] }[]): bigint | null {
  for (const l of logs) {
    if (l.address.toLowerCase() !== processor.toLowerCase() || l.topics[0] !== TRANSFER_TOPIC || l.topics.length !== 4) continue;
    if (BigInt(l.topics[1]) !== BigInt(0)) continue;
    return BigInt(l.topics[3]);
  }
  return null;
}

/** Recover the processor created by `createCPU` from the receipt logs. */
export function processorFromLogs(logs: readonly { address: string; topics: readonly Hex[] }[]): Address | null {
  for (const l of logs) {
    if (l.address.toLowerCase() !== TAPEOUT_FACTORY || l.topics[0] !== CPU_CREATED_TOPIC || !l.topics[1]) continue;
    return `0x${l.topics[1].slice(26)}` as Address;
  }
  return null;
}

export const explorerAddress = (a: string) => `${XLAYER_EXPLORER}/address/${a}`;
export const explorerTx = (h: string) => `${XLAYER_EXPLORER}/tx/${h}`;
