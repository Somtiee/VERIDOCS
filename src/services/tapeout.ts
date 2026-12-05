/**
 * TapeOut on X Layer: read processors and circuits, evaluate circuits with the deployed
 * evaluator (`eval` via eth_call), and — signed by the user's own wallet — mint transistors,
 * tape out policy circuits and create a processor.
 *
 * Boundaries (CLAUDE.md, owner decision 2026-12-05):
 * - VERIDOCS never holds chain keys. Every write is an EIP-1193 request the user approves
 *   in their wallet; this module only prepares and simulates it.
 * - Only policy netlists (public logic, no personal data) are written on chain. Credential
 *   data never is. `eval` sends the policy's input bits to the public RPC; callers must
 *   disclose that before calling it.
 * - On-chain results are evidence about the policy circuit. They never alter a
 *   verification state or replace the local evaluation.
 */
import { createPublicClient, createWalletClient, custom, fallback, http, bytesToHex, hexToBytes, type Address, type EIP1193Provider, type Hex, type PublicClient } from "viem";
import { xLayer } from "viem/chains";
import { load, unpack } from "@/domain/circuit/tap02";
import { BEM_TOKEN, circuitIdFromLogs, erc20Abi, factoryAbi, FACTORY_CPU_FEE_SELECTOR, outcomeFromOutputs, processorAbi, processorFromLogs, TAPEOUT_FACTORY, TRANSISTOR_ID, transistorAbi, XLAYER_CHAIN_ID, XLAYER_RPC_URLS, transistorMintValue } from "@/domain/tapeout/contracts";
import type { PolicyOutcome } from "@/domain/policy/logic";

/** Upper bound on circuits scanned when looking for an already taped-out netlist. */
export const MAX_SCAN = 400;

let client: PublicClient | null = null;
export function xlayerClient(): PublicClient {
  client ??= createPublicClient({
    chain: xLayer,
    batch: { multicall: true },
    transport: fallback(XLAYER_RPC_URLS.map((u) => http(u, { timeout: 15_000, retryCount: 1 }))),
  }) as PublicClient;
  return client;
}

export interface ProcessorInfo {
  address: Address;
  name: string;
  symbol: string;
  registered: boolean;
  tapeoutFee: bigint;
  nextId: bigint;
  transistors: Address;
  mintPrice: bigint;
  supplyCap: bigint;
  block: bigint;
}

export async function readProcessor(address: Address): Promise<ProcessorInfo> {
  const c = xlayerClient();
  const block = await c.getBlockNumber();
  const registered = await c.readContract({ address: TAPEOUT_FACTORY, abi: factoryAbi, functionName: "isCPU", args: [address], blockNumber: block });
  if (!registered) throw new Error("This address is not a processor registered with the TapeOut factory on X Layer.");
  const [name, symbol, tapeoutFee, nextId, transistors] = await Promise.all([
    c.readContract({ address, abi: processorAbi, functionName: "name", blockNumber: block }),
    c.readContract({ address, abi: processorAbi, functionName: "symbol", blockNumber: block }),
    c.readContract({ address, abi: processorAbi, functionName: "TAPEOUT_FEE", blockNumber: block }),
    c.readContract({ address, abi: processorAbi, functionName: "nextId", blockNumber: block }),
    c.readContract({ address, abi: processorAbi, functionName: "transistors", blockNumber: block }),
  ]);
  const [mintPrice, supplyCap] = await Promise.all([
    c.readContract({ address: transistors, abi: transistorAbi, functionName: "mintPrice", blockNumber: block }),
    c.readContract({ address: transistors, abi: transistorAbi, functionName: "supplyCap", blockNumber: block }),
  ]);
  return { address, name, symbol, registered, tapeoutFee, nextId, transistors, mintPrice, supplyCap, block };
}

export async function transistorBalance(p: ProcessorInfo, account: Address): Promise<bigint> {
  return xlayerClient().readContract({ address: p.transistors, abi: transistorAbi, functionName: "balanceOf", args: [account, TRANSISTOR_ID] });
}

export interface OnChainCircuit {
  processor: Address;
  id: bigint;
  owner: Address;
  nIn: number;
  nOut: number;
  nState: number;
  gateCount: number;
}

/**
 * Find a circuit on the processor whose stored netlist is byte-identical to `netlist`
 * (same nIn/nOut). Newest first, at most MAX_SCAN circuits.
 */
export async function findTapedOut(p: ProcessorInfo, netlist: Uint8Array, nIn: number, nOut: number): Promise<OnChainCircuit | null> {
  const c = xlayerClient();
  const want = bytesToHex(netlist).toLowerCase();
  // Observed on mainnet (2026-12-05): nextId() returns the id of the most recent circuit, not the
  // next one to be assigned (processor 0x7335…308F: nextId = 21 right after circuit #21 was minted).
  // Scan from nextId + 1 down so either reading is covered; ids that do not exist revert and are skipped.
  const top = Number(p.nextId) + 1;
  const ids = Array.from({ length: Math.max(0, Math.min(MAX_SCAN, top)) }, (_, i) => BigInt(top - i)).filter((id) => id > BigInt(0));
  for (let i = 0; i < ids.length; i += 50) {
    const chunk = ids.slice(i, i + 50);
    const infos = await Promise.all(chunk.map((id) => c.readContract({ address: p.address, abi: processorAbi, functionName: "circuitInfo", args: [id] }).catch(() => null)));
    const candidates = chunk.filter((_, k) => {
      const inf = infos[k];
      return inf !== null && inf[0] === nIn && inf[1] === nOut && inf[2] === 0;
    });
    const nets = await Promise.all(candidates.map((id) => c.readContract({ address: p.address, abi: processorAbi, functionName: "netlist", args: [id] })));
    const hit = candidates.findIndex((_, k) => nets[k].toLowerCase() === want);
    if (hit >= 0) return readCircuit(p.address, candidates[hit]);
  }
  return null;
}

export async function readCircuit(processor: Address, id: bigint): Promise<OnChainCircuit> {
  const c = xlayerClient();
  const [[nIn, nOut, nState, gateCount], owner] = await Promise.all([
    c.readContract({ address: processor, abi: processorAbi, functionName: "circuitInfo", args: [id] }),
    c.readContract({ address: processor, abi: processorAbi, functionName: "ownerOf", args: [id] }),
  ]);
  return { processor, id, owner, nIn, nOut, nState, gateCount };
}

/** Re-read the stored netlist and check it locally (TAP-02 §3) before trusting its shape. */
export async function verifyStoredNetlist(circuit: OnChainCircuit, expected: Uint8Array): Promise<{ identical: boolean; wellFormed: boolean }> {
  const stored = hexToBytes(await xlayerClient().readContract({ address: circuit.processor, abi: processorAbi, functionName: "netlist", args: [circuit.id] }));
  let wellFormed = true;
  try {
    load(stored, circuit.nIn, circuit.nOut);
  } catch {
    wellFormed = false;
  }
  return { identical: bytesToHex(stored) === bytesToHex(expected), wellFormed };
}

export interface ChainEvaluation {
  outputsHex: Hex;
  outcome: PolicyOutcome | "INVALID_OUTPUT";
  block: bigint;
  processor: Address;
  id: bigint;
}

/** `eval(id, inputs)` on the deployed evaluator (eth_call: free, read-only, no wallet). */
export async function evaluateOnChain(circuit: OnChainCircuit, inputsPacked: Uint8Array): Promise<ChainEvaluation> {
  if (circuit.nState !== 0) throw new Error("Stateful circuits need `step`; VERIDOCS policy circuits are combinational.");
  const c = xlayerClient();
  const block = await c.getBlockNumber();
  const out = await c.readContract({ address: circuit.processor, abi: processorAbi, functionName: "eval", args: [circuit.id, bytesToHex(inputsPacked)], blockNumber: block });
  const bits = unpack(hexToBytes(out), circuit.nOut);
  const packed = new Uint8Array([bits[0] | ((bits[1] ?? 0) << 1)]);
  return { outputsHex: out, outcome: outcomeFromOutputs(packed), block, processor: circuit.processor, id: circuit.id };
}

/* ---------------------------------------------------------------- writes (user's wallet) */

export interface WalletSession {
  account: Address;
  provider: EIP1193Provider;
}

function walletClient(w: WalletSession) {
  return createWalletClient({ account: w.account, chain: xLayer, transport: custom(w.provider) });
}

async function ensureChain(w: WalletSession) {
  const id = await walletClient(w).getChainId();
  if (id !== XLAYER_CHAIN_ID) throw new Error("Switch your wallet to X Layer (chain 196) first.");
}

/** Buy `amount` transistors: mintPrice × amount plus the flat mint fee, paid in OKB to the transistor contract. */
export async function mintTransistors(w: WalletSession, p: ProcessorInfo, amount: bigint) {
  await ensureChain(w);
  const c = xlayerClient();
  const value = transistorMintValue(p.mintPrice, amount);
  const { request } = await c.simulateContract({ account: w.account, address: p.transistors, abi: transistorAbi, functionName: "mint", args: [TRANSISTOR_ID, amount], value });
  const hash = await walletClient(w).writeContract(request);
  const receipt = await c.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new Error("The transistor mint transaction failed.");
  return { hash, block: receipt.blockNumber, value };
}

/** Tape out a combinational policy netlist. Burns one transistor per gate and pays TAPEOUT_FEE. */
export async function tapeoutNetlist(w: WalletSession, p: ProcessorInfo, netlist: Uint8Array, nIn: number, nOut: number) {
  await ensureChain(w);
  load(netlist, nIn, nOut); // never submit an ill-formed netlist (TAP-02 §7)
  const c = xlayerClient();
  const { request } = await c.simulateContract({ account: w.account, address: p.address, abi: processorAbi, functionName: "tapeout", args: [bytesToHex(netlist), nIn, nOut], value: p.tapeoutFee });
  const hash = await walletClient(w).writeContract(request);
  const receipt = await c.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new Error("The tapeout transaction failed.");
  const id = circuitIdFromLogs(p.address, receipt.logs);
  if (id === null) throw new Error("Tapeout succeeded but no circuit id was found in the receipt.");
  return { hash, block: receipt.blockNumber, id };
}

export interface CreateProcessorInput {
  name: string;
  symbol: string;
  description: string;
  transistorCap: bigint;
  transistorPrice: bigint;
}

export async function processorCreationFee(): Promise<bigint> {
  const r = await xlayerClient().call({ to: TAPEOUT_FACTORY, data: FACTORY_CPU_FEE_SELECTOR });
  if (!r.data || r.data.length !== 66) throw new Error("Could not read the processor creation fee.");
  return BigInt(r.data);
}

export async function bemStatus(account: Address) {
  const c = xlayerClient();
  const [fee, balance, allowance] = await Promise.all([
    processorCreationFee(),
    c.readContract({ address: BEM_TOKEN, abi: erc20Abi, functionName: "balanceOf", args: [account] }),
    c.readContract({ address: BEM_TOKEN, abi: erc20Abi, functionName: "allowance", args: [account, TAPEOUT_FACTORY] }),
  ]);
  return { fee, balance, allowance };
}

/** Approve exactly the creation fee (never an unlimited allowance). */
export async function approveCreationFee(w: WalletSession, fee: bigint) {
  await ensureChain(w);
  const c = xlayerClient();
  const { request } = await c.simulateContract({ account: w.account, address: BEM_TOKEN, abi: erc20Abi, functionName: "approve", args: [TAPEOUT_FACTORY, fee] });
  const hash = await walletClient(w).writeContract(request);
  const receipt = await c.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new Error("The approval transaction failed.");
  return hash;
}

export async function createProcessor(w: WalletSession, input: CreateProcessorInput) {
  await ensureChain(w);
  const c = xlayerClient();
  const { request } = await c.simulateContract({ account: w.account, address: TAPEOUT_FACTORY, abi: factoryAbi, functionName: "createCPU", args: [input.name, input.symbol, input.description, input.transistorCap, input.transistorPrice] });
  const hash = await walletClient(w).writeContract(request);
  const receipt = await c.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new Error("The processor creation transaction failed.");
  const processor = processorFromLogs(receipt.logs);
  if (!processor) throw new Error("Processor created but its address was not found in the receipt.");
  return { hash, processor };
}

/** Short, user-facing reason from a viem error (revert strings such as "supply cap"). */
export function chainErrorMessage(e: unknown): string {
  const x = e as { shortMessage?: string; details?: string; message?: string; name?: string };
  if (x?.name === "UserRejectedRequestError" || /rejected|denied/i.test(x?.details ?? x?.message ?? "")) return "You rejected the request in your wallet. Nothing was sent.";
  const reason = /reverted(?: with reason string)?:?\s*'?([^'\n]+)'?/i.exec(x?.shortMessage ?? x?.details ?? "")?.[1];
  return (reason ? `The contract refused: ${reason}` : (x?.shortMessage ?? x?.message ?? "X Layer request failed")).slice(0, 240);
}
