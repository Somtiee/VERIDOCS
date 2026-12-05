# TapeOut on X Layer: integration

Status: **implemented 2026-12-05**, by owner decision (CLAUDE.md hard constraint 3), for the X Layer TapeOut Accelerate hackathon.

This document supersedes the "no chain" conclusions of docs/TAPEOUT_ARCHITECTURE_AUDIT.md and docs/FUTURE_INTEGRATION_PLAN.md, which describe the state before this work.

## 1. What is on chain and what is not

| Part | Where it runs |
| --- | --- |
| Policy circuits (TAP-02 NAND netlists compiled by the PolicyEngine) | **X Layer mainnet (chain 196).** Taped out to a TapeOut processor with `tapeout(netlist, nIn, nOut)`, signed by the user's wallet |
| Policy evaluation | **Both.** Locally (`tap02.beat`) and with the **deployed TapeOut evaluator**: `eval(id, inputs)` via `eth_call`. The two results are compared side by side |
| Processor (optional) | **X Layer.** Created with the TapeOut factory `createCPU`, signed by the user's wallet |
| Transistors (one burned per gate at tapeout) | **X Layer.** Minted on the processor's transistor contract `mint(0, n)` at the processor's `mintPrice` |
| App access | Requires a wallet connected to X Layer (`/app`). Public pages, `/verify` and `/docs` do not |
| Credentials, PDFs, issuer keys, trust registry, wallet store, PrivacyPass, reports | **Browser only** (IndexedDB). Never on chain |
| Credential signatures and verification | Web Crypto P-256 in the browser. The chain does not verify credentials |

Two kinds of data go to the chain:

- **Policy netlists** (public logic, written by `tapeout`).
- **The input bits of a policy evaluation** (read-only `eth_call` to the public RPC; never written to the chain).

Both are disclosed in the UI before the action.

## 2. User flow (`/app/circuits` → "TapeOut on X Layer")

1. **Connect.** Connect a wallet (any EIP-6963 wallet: OKX Wallet, MetaMask, …). The app asks the wallet to switch to or add X Layer.
2. **Choose a processor.** Pick an existing processor address, or create one: approve exactly the BEM creation fee, then call `createCPU`. The default comes from `NEXT_PUBLIC_TAPEOUT_PROCESSOR`.
3. **Review the facts.** The panel reads them live from X Layer:
   - processor name;
   - tapeout fee (`TAPEOUT_FEE()`);
   - transistor price (`mintPrice()`);
   - your transistor balance;
   - the circuit's gate count;
   - whether this exact netlist is already taped out. It scans the processor's circuits and compares bytes.
4. **Get transistors** if you have fewer than the gate count. A confirmation dialog shows the call and the cost, then your wallet asks for approval.
5. **Tape out.** The dialog states:
   - the call;
   - the fee;
   - that the transistors will be burned;
   - that the netlist becomes public and permanent.

   After mining, the app reads `netlist(id)` back and compares it byte for byte with the local netlist.
6. **Evaluate on X Layer.** Use what-if inputs, or inputs derived from verifying a local synthetic credential. The result shows:
   - the on-chain outcome;
   - whether it matches the local evaluator;
   - the output bytes;
   - the block number.

## 3. Costs (read live; values observed 2026-12-05)

| Action | Cost |
| --- | --- |
| Tapeout | `TAPEOUT_FEE()` = **0.0013 OKB** per circuit, plus gas (observed 0.000006–0.000015 OKB) |
| Transistors | The processor's `mintPrice()` × gates **plus a flat 0.00066 OKB per `mint` call** (measured by `eth_call` bisection; no getter identified). `mintPrice` is 0 on a processor created with price 0; **0.01 OKB** each on "Xehemoth", for example. VERIDOCS templates need **21–32** each, 131 for all five: mint them in one call |
| Create a processor | Factory fee **0.1 BEM** (ERC-20, 8 decimals, `0x60e6…3952`), plus gas ≈ 0.000016 OKB. Approval is for the exact fee |
| Evaluate / read | Free (`eth_call`) |

**Cheapest route to your own branded processor:**

1. Create "VERIDOCS Policy Circuits" with transistor price 0 (0.1 BEM plus gas).
2. Mint 131 transistors in one call (0.00066 OKB mint fee plus gas).
3. Tape out the five templates (5 × 0.0013 OKB plus gas).

In total that is about 0.1 BEM and about 0.007 OKB.

## 4. Evidence: read-only checks on X Layer mainnet (2026-12-05)

| Check | Result |
| --- | --- |
| `eth_chainId` on `https://rpc.xlayer.tech` and `https://xlayerrpc.okx.com` | `0xc4` (196). Both send `Access-Control-Allow-Origin: *` |
| Factory `0x1f09…0761` (TapeKit `kernel/src/config.js`) | `cpuCount()` = 487; `isSealed()` = false; `cpuAt(0)` = `0x839b…574e` ("OnlyTestXLayer", 122 circuits) |
| Selectors | `nextId`, `circuitInfo`, `netlist`, `eval`, `step`, `tapeout`, `cpuCount`, `cpuAt` recomputed with keccak-256: equal to TAP-02 §6 (unit test) |
| `tapeout` transactions on processor `0xdf4c…0bba` (blocks 77,708,358 / 366 / 374) | `value` = 0.0013 OKB. ERC-721 `Transfer` from 0x0 mints circuit ids 1–3 to the caller. The transistor contract burns id 0 by the gate count (38 for circuit 1) |
| `createCPU` transaction `0x4ae5c9b5…4b6d` (block 77,708,336) | Selector `0x47f9b5fd` = `createCPU(string,string,string,uint256,uint256)`. Arguments: name, symbol, description, cap 630, price 0. A 0.1 BEM transfer and a factory event whose topics hold processor, transistor contract and creator |
| Simulated `tapeout` from an empty address | Value 0 → revert "tapeout fee". With the fee → revert (no transistors) |
| Simulated transistor `mint(0,n)` | Reverts "insufficient" unless `value ≥ mintPrice × n + 0.00066 OKB` (bisected on two processors, n = 1, 2, 10, 131; also for price 0); exhausted processors revert "supply cap" |
| **Evaluator cross-check** (`node scripts/xlayer-crosscheck.mjs 6 3 8`, block 77,713,447) | **56/56** `eval` results from the deployed evaluator identical to VERIDOCS `tap02.beat`, on 7 circuits from 3 processors (1 to 2,355 gates, up to 133 inputs) |
| Recorded fixture (`tests/fixtures/xlayer/recorded-eval.json`, block 77,714,033) | All 16 input rows of "TRACE Growth Processor" #1 reproduced locally (unit test) |

What was **not** done by the developer: no transaction was signed or sent; no processor was created; nothing was taped out. Those actions need the owner's wallet and funds. Until the owner tapes out, the app shows "Not taped out on this processor yet".

## 5. Hackathon submission checklist

The X Layer Build X page says:

- projects must use "TapeOut circuits, contracts or onchain data on X Layer and provide the relevant addresses";
- circuit projects submit "the processor contract address and circuit ID";
- the deadline is 7 Dec 2026, 23:59 UTC ("provisional").

Steps:

- [ ] Create the VERIDOCS processor (or choose one). Record its address.
- [ ] Tape out the five policy templates. Record the circuit IDs from the success toasts or the panel.
- [ ] Set `NEXT_PUBLIC_TAPEOUT_PROCESSOR` in Vercel and redeploy.
- [ ] In the submission, list the processor address, circuit IDs, the app URL, and which TapeOut features are used:
  - `tapeout`, `eval`, `netlist`, `circuitInfo`;
  - transistors;
  - `createCPU`.
- [ ] Record a ≤ 3-minute demo video: connect wallet → compile policy → tape out → evaluate on X Layer → show the match.

## 6. Limits (also in KNOWN_LIMITATIONS.md)

- **Evaluator semantics, not a conformance claim.** The cross-check samples real circuits; it is not the full TAP-02 conformance procedure.
- **Upgradeable factory.** The TapeOut factory reported `isSealed() = false`. TapeKit states processors were frozen on 2026-10-22, but the factory implementation could still change. Results record the block number.
- **Unnamed fee getter.** The BEM fee getter is unnamed (selector `0xeb2a5d2c`). The app reads it at runtime and approves exactly that amount.
- **Privacy of evaluation.** `eval` sends the policy's input bits to the public RPC operator. With synthetic credentials this reveals which policy conditions a synthetic credential met, nothing else.
- **No wallet signing in tests.** E2E tests use a mock wallet and a stubbed RPC; they cannot test real signing. Live reads are covered by `scripts/xlayer-crosscheck.mjs`.
- **Testnet.** No TapeOut testnet deployment was found, so the integration targets mainnet.
