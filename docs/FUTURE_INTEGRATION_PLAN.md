# Future integration plan: X Layer / TapeOut

> **Superseded (2026-12-05):** TapeOut on X Layer is now integrated. This document describes the earlier state; see docs/TAPEOUT_INTEGRATION.md.

**Status: proposal only.** Nothing in this document is implemented.

Every phase below that touches a chain is **forbidden by the current CLAUDE.md** (hard constraints 1, 3 and 4). It may start only after the project owner deliberately amends those rules. Findings and evidence are in docs/TAPEOUT_ARCHITECTURE_AUDIT.md.

Labels:

- **[S]** Stated by an official source; not independently checked.
- **[A]** Assumption.
- **[R]** Recommendation (everything else).

## 0. Wording fixes (no constraint change needed)

These are safe to do now; they correct findings E1–E5 of the audit.

| Finding | File | Change |
| --- | --- | --- |
| E1 | `docs/PRODUCT_SPEC.md:69` | "TAP-02-inspired NAND/LATCH netlist" → "TAP-02 (Draft) NAND-only netlist (combinational subset)" |
| E2 | `docs/ARCHITECTURE.md:18` and `docs/RESEARCH_MANIFEST.md:26` | "TAP-02-inspired" → "TAP-02 Draft netlist format, combinational NAND subset, evaluated locally". Keep the existing note that no chain is used |
| E3 | Landing FAQ, `src/app/(marketing)/page.tsx:45` | "borrow ideas from" → "compile to the TapeOut TAP-02 draft netlist format (NAND-only subset) but run entirely locally" |
| E5 | Docs and copy that say "passes the official vectors" | Add "(constructed vectors, `chainVerified: false`; no on-chain comparison)" |
| E6 | Any external submission | Do not describe VERIDOCS as built on TapeOut or X Layer until §3 Phase 2 exists and is verified |

## 1. Decision gate (owner)

Before any chain work, the owner decides and records in CLAUDE.md:

1. **Scope.** Which chain capabilities are allowed? The options are:
   - (a) read-only public calls;
   - (b) tape-out of policy circuits from the user's own external wallet;
   - (c) neither.
2. **Network.** Whether an opt-in network mode may exist, and that core features must still work offline.
3. **Spending.** Read-only calls cost nothing [A: public RPCs are free to call, subject to rate limits]. Tape-out costs a fee, gas in OKB [S] and transistor tokens [S], which conflicts with "zero spending" unless it stays user-initiated and optional.
4. **Privacy rule.** Credential-derived data never goes to an RPC or the chain. Only public netlists and synthetic or what-if inputs do.

## 2. Facts to verify first

| Fact | Current knowledge | Source needed |
| --- | --- | --- |
| X Layer chain ID | 196 per the TAP-10 chain table [S]; not on the X Layer pages read | Official X Layer network-info page |
| Official RPC URL(s) and testnet availability | Not found | Same |
| TapeOut processor factory / circuit implementation on X Layer | Addresses listed in TAP-10; TAP-02's author says they did not compare them with the text or read their source [S] | Read the verified source on the X Layer explorer; check `isCPU`, `circuitInfo` behaviour |
| Tape-out fee and transistor tokens on X Layer | TAP-02 states 0.0002 BNB for BNB Smart Chain; X Layer unknown [S] | Contract source and state |
| A deployed circuit suitable for a VERIDOCS demo | Unknown | Explorer / TapeOut tooling |
| Hackathon rules and final deadline | Requires "TapeOut circuits, contracts or onchain data on X Layer" with addresses; deadline 2026-12-07 23:59 UTC, "provisional" [S] | Official event page |

## 3. Phased plan

### Phase 1: tape-out-ready export (offline; no constraint change)

- Extend the `veridocs-circuit/1` download with the exact `tapeout(bytes,uint32,uint32)` arguments (`netlistHex`, `nIn`, `nOut`) and the §5 input encoding for each what-if row.
- Make no network call and offer no wallet action. This is a file the user may take elsewhere.
- **Tests:**
  - round-trip `decode(encode)`;
  - `load()` of every template;
  - argument encoding checked against a known-answer vector produced by an independent ABI encoder (test-only dev dependency).

### Phase 2: read-only X Layer cross-check (needs decision 1a and 2)

- **Adapter.** `src/adapters/xlayer/` (not `src/domain`), using a free MIT ABI/RPC library (e.g. viem; record it in BUILD_ROADMAP and RESEARCH_MANIFEST). It provides:
  - `circuitInfo(id)` and `netlist(id)`, decoded with the existing `tap02.decode/load`;
  - `eval(id, packedInputs)` via `eth_call`.
- **Feature: "Compare with the deployed evaluator".**
  1. For a public circuit ID (or a VERIDOCS netlist someone has taped out), fetch the bytes and check their SHA-256 against the expected hash.
  2. Evaluate locally with `beat()`.
  3. Call `eval` on chain using synthetic or what-if inputs only.
  4. Show match or mismatch, labelled **live**, with chain ID, processor, circuit ID, block number and beacon implementation (TAP-02 §7).
- **Guardrails:**
  - off by default;
  - a CSP build flavour that adds only the pinned RPC origin to `connect-src`;
  - Zod plus size bounds on every RPC response;
  - `LOCAL_LIMITS` applied before any call;
  - no credential-derived inputs;
  - chain evidence never feeds `resolveOverallState` or policy outcomes.
- **Tests:**
  - unit tests against **recorded** RPC responses (fixtures labelled as recordings, with block number);
  - TAPs `assets/tap-02/chain-verification.json` used as a further known-answer set;
  - one opt-in live smoke test, excluded from the default suite;
  - E2E: network mode off → no request leaves the origin (the existing no-egress test stays green).

### Phase 3: optional tape-out via the user's own wallet (needs decision 1b and 3)

- An injected wallet (EIP-1193). VERIDOCS never creates, stores or sees chain keys, and the user approves every transaction in their wallet.
- Before submitting, a disclosure explains that the netlist becomes public and permanent, and states the fee, gas and token burn.
- Testnet first, if a TapeOut deployment exists on an X Layer testnet [unknown]. Otherwise a local EVM fork (e.g. Anvil, free) with the verified contract bytecode.
- After tape-out, read the circuit back (`netlist(id)`), byte-compare it with the local netlist, and store `{chainId, processor, circuitId, txHash}` locally.

### Phase 4: hardening and documentation

- Threat-model entries:
  - RPC trust;
  - upgradeable proxy (pin the implementation; refuse on change);
  - on-chain privacy;
  - gas/DoS.
- Update FEATURE_MATRIX, KNOWN_LIMITATIONS and DEMO_GUIDE (remove "never will be" if the decision changes) and AUDIT_REPORT.
- Conformance language stays: "format-compatible and cross-checked on N circuits at block B", never "TAP-02 conformant".

## 4. Effort estimate [A]

| Phase | Effort | Dependencies |
| --- | --- | --- |
| 0 wording | < 1 hour | none |
| 1 export | ~0.5 day | none |
| 2 read-only | ~2–3 days including tests | decision gate, verified RPC and addresses, a suitable deployed circuit |
| 3 tape-out | ~3–5 days | Phase 2, wallet, test funds, testnet or fork |
| 4 hardening | ~1–2 days | — |

Only Phases 0–1 fit before a 2026-12-07 deadline without new external facts. Phase 2 fits only if the decision is made immediately and the facts in §2 are confirmed quickly.

## 5. Acceptance criteria for "genuine X Layer integration"

All of the following must be true and evidenced:

1. A named X Layer processor address and circuit ID are used, and verified on the explorer.
2. VERIDOCS reads real on-chain data from it. A recorded response plus a live smoke-test log prove this.
3. The local and remote evaluations match on a documented input set.
4. Each result records the chain ID, block number and implementation address.
5. Offline mode still passes the full existing suite, and the no-egress test passes with network mode off.
6. No credential-derived data is sent off-device. A test asserts the RPC payloads.
7. The docs state precisely what is on chain and what is local.
