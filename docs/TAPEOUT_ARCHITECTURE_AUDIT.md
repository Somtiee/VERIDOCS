# TapeOut / TAP-02 architecture reconciliation audit

> **Superseded (2026-12-05):** TapeOut on X Layer is now integrated. This document describes the earlier state; see docs/TAPEOUT_INTEGRATION.md.

**Type:** read-only technical assessment. No source code was changed, no contract was deployed, no transaction was made, and nothing was submitted.
**Date:** 2026-12-05.
**Repository state:** `main` at `546928c`.
**Companions:** docs/TAP02_IMPLEMENTATION_MATRIX.md (section by section), docs/FUTURE_INTEGRATION_PLAN.md (recommendations).

## Evidence labels

Every finding is tagged with one of these labels.

| Label | Meaning |
| --- | --- |
| **[V]** Verified | Checked in this repository: the file was read, or the command was run |
| **[S]** Stated | Taken from an official external document. Not independently checked |
| **[A]** Assumption | An inference I made |
| **[R]** Recommendation | A suggested change |

## Sources read on 2026-12-05

From TapeOutProtocol/TAPs [S]:

- the README and the TAP index;
- `TAPs/TAP-01.md` and `TAPs/TAP-02.md` (full text);
- `TAPs/TAP-10.md` (only the first ~40,000 of ~107,000 characters were read verbatim, so TAP-10 details are marked as such).

All indexed TAPs are **Draft**.

From X Layer [S]:

- `web3.okx.com/xlayer/build-x-series`, the "X Layer TapeOut Accelerate" hackathon page;
- `web3.okx.com/xlayer/docs`.

Neither X Layer page gave chain IDs, RPC URLs or faucets.

---

## A. What TapeOut functionality is genuinely implemented?

**An offline TAP-02 Draft netlist library, and a policy compiler that emits TAP-02 bytes.** [V]

| Component | Evidence [V] |
| --- | --- |
| Codec for all three record types (NAND, LATCH, REF) | `src/domain/circuit/tap02.ts:90` (`decode`), `:133` (`encode`) |
| Well-formedness checker (§3) | `load`, `tap02.ts:159` |
| One-beat evaluator with sequential state (§4) | `beat`, `tap02.ts:203` |
| LSB-first packing (§5) | `pack`/`unpack`, `tap02.ts:236`, `:243` |
| Resource bounds (§7.1) | `LOCAL_LIMITS`, `tap02.ts:29` |
| Policy → dual-rail Kleene → NAND-only netlist compiler | `src/domain/policy/compiler.ts:165` (`encode(... OP_NAND ...)`). Every output is re-validated with `load()` (`:167`) |
| Netlist downloads (`veridocs-circuit/1`) stating spec commit, subset and limits | `src/domain/policy/engine.ts:112-125` |
| Circuit explorer and simulation UI | `/app/circuits`, `src/components/policy/circuit-explorer.tsx` |

**Tests.** `npx vitest run src/domain/circuit` ran 26 tests, all passing [V]. They cover:

- all 5 valid official vectors, including LATCH (`toggle`) and REF-with-state (`ref_with_state`);
- all 8 ill-formed vectors, rejected with the reference implementation's reason text;
- all 5 packing edge cases;
- an exhaustive 256-input check of the on-chain `popcount8_3151` bytes.

The fixture's SHA-256 is asserted to equal the hash printed in TAP-02 (`src/domain/circuit/tap02.test.ts:45-49`).

**Not implemented:** any part of TapeOut that touches a chain. That includes processors, `tapeout`, `eval` or `step` on a contract, the circuit NFT, transistor tokens, DeWEB, TapeSend, TapeKit, and TAP-10 and later.

## B. What is only locally simulated?

All circuit evaluation is local. [V]

- **Policy outcomes.** `simulate`, `truth-table` and the explorer's step-through run `beat()` in the browser (`src/domain/policy/simulate.ts`, `truth-table.ts`).
- **REF resolution.** It uses a caller-supplied in-memory library. TAP-02 §3 condition 6 (`isCPU(cpu)`: the processor must be registered on chain) is **not checkable offline**, and the code says so: "LOCAL ONLY. There is no chain access…" (`tap02.ts:14`). Without a resolver every REF is rejected (`:177`). VERIDOCS's own policies never emit REF.
- **The `popcount8_3151` circuit.** These are real on-chain bytes, copied from the spec's vector file and evaluated locally only.
- **The circuits page** labels this: "Local simulation only: no blockchain, tokens or fees." (`src/app/app/circuits/page.tsx`) [V]

## C. Which functionality has actual blockchain integration?

**None.** [V]

| Check | Result |
| --- | --- |
| Dependencies | `package.json` has no ethers, viem, web3, wagmi, wallet, OKX or Hardhat/Foundry packages. The full list: `@xyflow/react`, `canonicalize`, `idb`, `jsqr`, `next`, `pdf-lib`, `qrcode-generator`, `react`, `react-dom`, `zod`, fonts, plus test and build tools |
| Source code | A search of `src/` for `xlayer`, `X Layer`, `okx`, `rpc`, `eth_call`, `chainId`, `mainnet`, `testnet`, `window.ethereum` and 20-byte addresses matched only the English word "layers". There are **zero X Layer references** in source or docs (other than these new audit documents) |
| Network policy | The CSP is `connect-src 'self'` (`next.config.ts:30`, `vercel.json`), so the browser would refuse an RPC call even if code attempted one |
| Project rules | CLAUDE.md hard constraint 3: "TAP-02 on-chain features (tapeout, fees, NFTs, RPC) are permanently out of scope". Constraint 4: "User data never leaves the device" |

Compatible byte format ≠ integration. A VERIDOCS netlist *should* be acceptable to `tapeout()`, because it is well-formed NAND-only. That is an **[A]**: it has never been submitted to or evaluated on any processor.

## D. Which official specifications are supported?

| Spec | Support |
| --- | --- |
| **TAP-02** (Draft): netlist format and evaluation semantics | §2–§5 and §7.1–§7.2 implemented and tested offline [V]. §6 (contracts, tape-out) not implemented. Conformance is **not claimed**. Details: TAP02_IMPLEMENTATION_MATRIX.md |
| **TAP-01** (Process) | Not applicable (it governs how TAPs are written) |
| **TAP-10 … TAP-21** (DeWEB, TapeAPI, TapeSend, containers, MCP, receipts, proof-verified reads, …) | Not implemented [V]: no code references |

Version caveat [V/S]:

- The vectors were inspected at TAPs commit `527477ec`.
- On 2026-12-05 the TAP-02 header still says `updated: 2026-10-04`, but the file hash was not re-checked.
- 32 TAP pull requests are open [S], so the Draft may change.

## E. Claims that are misleading or inconsistent

Most user-facing copy is accurate and cautious. Two strong examples:

- `src/content/docs.ts:196`: "Compatibility: TAP-02 netlist (Draft), combinational NAND subset … Full TAP-02 conformance is not claimed".
- The download metadata: "Not evaluated on chain" (`engine.ts:124`).

The items below are wrong, inconsistent, or risky in a hackathon context.

| # | Location | Wording | Problem | Severity |
| --- | --- | --- | --- | --- |
| E1 | `docs/PRODUCT_SPEC.md:69` (M10) | "Compile policies to a TAP-02-inspired NAND/LATCH netlist" | The compiler emits **NAND only** (`compiler.ts:165`). LATCH exists only in the decoder | Low (inaccurate) |
| E2 | `docs/ARCHITECTURE.md:18` (AD-12), `docs/RESEARCH_MANIFEST.md:26` | "TAP-02-*inspired*" | Understates the work: the output is real TAP-02 bytes validated against the official vectors. It also contradicts CIRCUIT_SPEC §0 ("encodes it exactly") | Low (inconsistent) |
| E3 | `src/app/(marketing)/page.tsx:45` (landing FAQ) | "Policy circuits borrow ideas from the TapeOut TAP-02 draft" | Same understatement as E2 in public copy | Low |
| E4 | `docs/DEMO_GUIDE.md:56` | "No, and there never will be" | True under today's CLAUDE.md, but it becomes false if the owner adopts any part of FUTURE_INTEGRATION_PLAN | Info |
| E5 | `docs/KNOWN_LIMITATIONS.md:70`, `docs.ts:196` | "decoder passes the official vectors" | Accurate, but a reader may infer the results match the chain. The vectors are `chainVerified: false` (`tests/fixtures/tap02/vectors.json:2`). Say "constructed vectors; no on-chain comparison" | Low |
| E6 | **Any hackathon submission** | e.g. "built on TapeOut", "fully implemented with tapeout", "X Layer app" | **False today.** The TapeOut Accelerate page says a project "must use TapeOut circuits, contracts or onchain data on X Layer and provide the relevant addresses" [S]. VERIDOCS has no address, no circuit ID and no chain read, so as built it does **not** meet that stated requirement [V + S] | **High** if used |

**No change was made**, because this audit is read-only. The fixes for E1–E5 are wording changes recommended in FUTURE_INTEGRATION_PLAN §0.

## F. What would a genuine X Layer integration require?

See FUTURE_INTEGRATION_PLAN.md. In summary [R]:

1. **Owner decision.** A deliberate amendment of CLAUDE.md constraints 3 (no RPC/chain), 4 (local-first, nothing leaves the device) and possibly 1 (zero spending: tape-out costs a fee and gas). Without this, no integration work is permitted.
2. **A read-only chain adapter.** It reads `circuitInfo`/`netlist` and calls `eval` through `eth_call` on X Layer, and cross-checks VERIDOCS's local evaluation against the deployed evaluator. No wallet, no funds. This alone would satisfy "uses TapeOut circuits … on X Layer" **only if** a suitable deployed circuit and processor address are used and named [A].
3. **Optional write path.** Taping out VERIDOCS policy circuits needs an external wallet, OKB gas, the tape-out fee and transistor tokens [S], with a disclosure that netlists become public and permanent.
4. **Verified network facts.** Chain ID 196 appears only in TAP-10 [S], and no RPC URL was found. TAP-02 itself says of the X Layer and Base deployments that its author "has not read their source" [S].

## G. Reusable components

| Component | Reuse |
| --- | --- |
| `src/domain/circuit/tap02.ts` | Byte-exact codec and reference evaluator. Usable unchanged to decode on-chain `netlist(id)` bytes and to predict `eval`/`step` results for cross-checks. A REF `Resolver` backed by chain reads drops into `load(…, resolve)` |
| `src/domain/policy/compiler.ts` | Produces well-formed, tape-out-ready NAND netlists with metadata (`nIn`, `nOut`, gate count, depth) |
| `pack`/`unpack` | Exactly the §5 byte encoding `eval(id, inputs)` expects |
| `engine.ts` `circuitDocument` | Already records spec commit, subset and netlist SHA-256. It can be extended with chain context (block number, beacon implementation) |
| `tests/fixtures/tap02/*`, `tap02.test.ts` | Regression base. Add `chain-verification.json` from the TAPs repo as a further fixture |
| Zod validation, size bounds, `ResourceLimitError` | Apply to RPC responses (untrusted input) |
| `reports.ts`, `EvidencePanel`, "live vs simulated" labelling | Show chain-sourced evidence honestly |

## H. Necessary architectural changes

Recommendations [R]:

- **A new adapter layer** (e.g. `src/adapters/xlayer/`), outside `src/domain`, so the domain stays pure TypeScript per CLAUDE.md. JSON-RPC and ABI encoding would use a free, MIT-licensed library (e.g. viem), recorded in BUILD_ROADMAP and RESEARCH_MANIFEST.
- **Opt-in network mode.** Off by default, so the app still works fully offline. A static export has one global CSP, so either:
  - ship a second build flavour whose `connect-src` adds only the pinned RPC origin; or
  - add the RPC origin to the single CSP.

  Both weaken the current `connect-src 'self'` guarantee and must be documented.
- **A separate evidence type** (`ChainCircuitEvidence`: chain id, processor, circuit id, block number, beacon implementation, local-vs-remote match). It must **never** feed `resolveOverallState`: the seven verification states and policy outcomes stay as defined in CLAUDE.md.
- **Pinning.** Pin the processor factory, beacon and implementation addresses, record them per result (TAP-02 §7), and refuse results when the implementation changes. The factory is a UUPS proxy and was "not sealed" when read [S].
- **Wallet boundary** (write path only). Never generate or hold chain keys in the app. Use an external injected wallet. In-app P-256 credential keys stay unrelated.

## I. Security and privacy implications

| Risk | Detail |
| --- | --- |
| Privacy: RPC metadata [A] | Every `eth_call` reveals IP, timing and the call data to the RPC operator. If the inputs are a holder's dual-rail verification bits, the operator learns which conditions a credential passed. This breaks "user data never leaves the device". Mitigation: evaluate only synthetic or what-if inputs remotely, or keep real evaluation local and send only public test inputs for cross-checks |
| Privacy: on-chain permanence [S/A] | `tapeout` stores the netlist publicly and forever, and `beat` stores state and inputs in transactions. A policy circuit reveals the *policy structure* (which conditions, how combined), not credential data. Never put credential-derived inputs on chain |
| Trust in the RPC [A] | A malicious RPC can return false `netlist`/`eval` results. Cross-check against a pinned netlist hash and, ideally, two independent RPC endpoints |
| Upgradeable contracts [S] | UUPS factory, not sealed: evaluation semantics could change under a fixed address. Record and pin the implementation per TAP-02 §7 |
| Unverified deployment [S] | TAP-02 compared only BNB Smart Chain deployments. Its author has not read the X Layer contracts' source |
| Gas/DoS [S] | "Evaluation cost is not bounded by the netlist size" (~2,317 gas per gate). Keep `LOCAL_LIMITS` before any remote call |
| Funds and keys (write path) [A] | Real OKB for gas and fees. The prohibition on handling funds, plus CLAUDE.md, means users would act through their own wallet only |
| Honesty | Chain results must be labelled live, with chain, block and address, and never turn into "verified credential" language. The circuit evaluates a policy over verification results; it verifies nothing itself |

## J. Realistic implementation and testing plan

See FUTURE_INTEGRATION_PLAN.md §3–§5: phased, read-only first, with recorded-fixture tests, then optional testnet work.

**Timing [S/A].** The TapeOut Accelerate submission deadline is stated as 2026-12-07 23:59 UTC ("provisional"). The page also says existing projects qualify only with "substantial new development" during the event. Even the smallest compliant step (a read-only X Layer adapter) needs:

1. the owner's constraint change;
2. verified network facts;
3. a dependency added;
4. CSP and UI work and tests.

That is feasible in about two days only as a narrowly scoped, clearly labelled read-only feature, and only if a suitable deployed circuit exists.

---

## Overall assessment

**What VERIDOCS is technically capable of** [V]:

- A complete, tested, offline implementation of the TAP-02 Draft netlist format and evaluation semantics, including sequential LATCH and REF evaluation. It passes every official vector.
- A Kleene-correct policy compiler that emits well-formed, NAND-only (combinational) TAP-02 netlists, with honest metadata.

**What it is not** [V]:

- It is **not** a TapeOut or X Layer application.
- It has no blockchain integration, no contract interaction, no tape-out, no on-chain data and no deployed addresses.
- It does not claim, and has not earned, TAP-02 conformance. The project rules forbid chain features today.

**Accurate one-line description:** "VERIDOCS compiles credential-verification policies into TAP-02 (Draft) NAND netlists and evaluates them locally; it is format-compatible with TapeOut but not integrated with any chain."
