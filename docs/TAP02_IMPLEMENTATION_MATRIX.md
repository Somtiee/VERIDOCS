# TAP-02 implementation matrix

Read-only assessment, 2026-12-05. It compares `src/domain/circuit/tap02.ts` and the policy compiler with **TAP-02 "Circuit Netlist Format and Evaluation Semantics"** (TapeOutProtocol/TAPs, `TAPs/TAP-02.md`, status **Draft**).

The implementation was built against repository commit `527477ec` (the TAP-02 text last changed in commit `d8fb3de6`, 2026-10-04). On 2026-12-05 the published TAP-02 header still reads `updated: 2026-10-04`. The file hash was **not** re-checked on that date.

**Legend**

| Mark | Meaning |
| --- | --- |
| **V** | Verified in this repository: code read and tests run (`npx vitest run src/domain/circuit`: 26 passed) |
| **S** | Stated by the specification; not tested here |
| **A** | Assumption |
| **—** | Not implemented |

## 1. Section-by-section

| TAP-02 section | Requirement (summarised) | VERIDOCS status | Evidence |
| --- | --- | --- | --- |
| §2 Records | NAND `0x00` (a,b: u24), LATCH `0x01` (d: u24), REF `0x02` (cpu 20 B, id u64, nIns u8, nOuts u8, ins u24×nIns). Big-endian. No header, padding or terminator | **V** All three record types decoded and encoded byte for byte | `tap02.ts:90` `decode`, `:133` `encode`; the test "re-encodes byte for byte" runs for all 5 valid vectors (`tap02.test.ts:52-73`) |
| §2 Signal numbering | 0 = const 0, 1 = const 1, inputs from 2, element outputs in record order | **V** | `decode` starts `next = 2 + nIn`; `beat` sets `s[0]=0, s[1]=1` (`tap02.ts:203` onward) |
| §2 Limits | 0 ≤ nIn ≤ 65,536; 1 ≤ nOut ≤ 65,536 | **V** | `load`, the `MAX_PINS` check (`tap02.ts:25`, `:159` onward) |
| §3 Backward references | NAND and REF inputs < first produced signal; LATCH `d` may point forward | **V** | `load` uses `limit = e.op === OP_LATCH ? nSignals : e.firstOut`; ill-formed vector `nand_forward_reference` |
| §3 Outputs from elements | Outputs must not be inputs or constants | **V** | Vectors `output_is_an_input`, `more_outputs_than_elements` |
| §3 REF target registered (`isCPU(cpu)`) and pin match | The target must be a circuit of a registered processor on chain | **Partial (local only).** Checked against a caller-supplied in-memory library, never against a chain registry. Without a resolver every REF is rejected | `tap02.ts:14` ("LOCAL ONLY…"), `:177`, `:179`; vectors `ref_target_not_registered`, `ref_arity_mismatch` |
| §3 Size limits | State ≤ 2^24 bits, gates ≤ 2^32−1 | **V** | `MAX_SIGNALS`, `MAX_GATES_SPEC`, "size overflow" check in `load` |
| §4 One beat | (state, inputs) → (newState, outputs); LATCH is a one-beat delay; REF state laid out in record order | **V** | `beat` (`tap02.ts:203`); vectors `toggle` (LATCH with forward `d`) and `ref_with_state` pass |
| §4 Combinational definition | No LATCH, directly or via REF ⇒ `nState = 0` | **V** | Computed in `load`; compiler asserts `nState: 0` (`compiler.ts:44`, `:180`) |
| §5 Packing | LSB-first; outputs and new state exactly ⌈n/8⌉ bytes; lenient reads of inputs and state | **V** | `pack` (`:236`), `unpack` (`:243`); 5 official packing edge cases pass |
| §6 Contract interface | `nextId`, `circuitInfo`, `netlist`, `eval`, `step`, `beat` (on chain) | **—** | No ABI, RPC or contract code anywhere in the repository (see TAPEOUT_ARCHITECTURE_AUDIT §C) |
| §6 Tape-out | `tapeout(bytes netlist, uint32 nIn, uint32 nOut) payable`. The text names a fee of 0.0002 BNB, transistor-token burn and an NFT mint (S) | **—** | Permanently excluded by CLAUDE.md hard constraint 3 |
| §6 Conformance | Defined for *implementations* that reject everything §3 rejects and otherwise return §4's results | **Not claimed.** The local evaluator matches every official vector, but the vectors are `chainVerified: false` and no comparison with a deployed evaluator was made | `tests/fixtures/tap02/vectors.json:2`; CIRCUIT_SPEC §0 |
| §7.1 Bound work before evaluating | Bound gates and REF depth | **V** VERIDOCS bounds: 1,000,000 gates, REF depth 16, 8 MB netlist | `LOCAL_LIMITS` (`tap02.ts:29`); tests at `tap02.test.ts:118`, `:125` |
| §7.2 Check lengths before reading | No allocation proportional to unchecked counts | **V** | `take()` length check; test "truncated record at byte 1" |
| §7 Record block number and beacon implementation | Verifiers SHOULD record chain context | **—** | Not applicable: no chain reads |
| §7 State the TAP version | Tools state which TAP version they follow | **V** | `circuitDocument` writes `specCommit`/`repositoryCommit` (`src/domain/policy/engine.ts:112-125`) |

## 2. Producer (compiler) profile

| Property | Status | Evidence |
| --- | --- | --- |
| Emits only NAND records | **V** | `compiler.ts:165` maps every gate to `OP_NAND` |
| `nState = 0` (combinational) | **V** | `compiler.ts:44`, `:180` |
| Never emits an ill-formed netlist (§7 "MUST NOT produce") | **V** | Every netlist is re-loaded through `load()` (`compiler.ts:167`). Property tests in `src/domain/policy/nand.test.ts` and `engine.test.ts` |
| Outputs are the last `nOut` signals | **V** | Output re-emission described in `compiler.ts` header; CIRCUIT_SPEC §3 |
| Uses LATCH or REF | **No** (by design) | `engine.ts:123` "no LATCH, no REF" |
| Dual-rail input convention | VERIDOCS-specific (not part of TAP-02) | `compiler.ts` header; `engine.ts` `convention` field |
| Size envelope | ≤ 12 conditions ⇒ nIn ≤ 24, nOut = 2 | `POLICY_LIMITS.maxConditions` (`src/domain/policy/schema.ts:20`) |

## 3. Official test vectors

`tests/fixtures/tap02/vectors.json` is a verbatim copy whose SHA-256 is asserted to equal the hash printed in TAP-02 (`tap02.test.ts:45-49`).

| Group | Cases | Result |
| --- | --- | --- |
| Valid | `nand`, `constants`, `popcount8_3151` (bytes of on-chain circuit #3151, 55 NAND), `toggle` (LATCH), `ref_with_state` (REF with state) | 5/5 pass: decode, byte-exact re-encode, `nState`, truth tables and beats |
| Ill-formed | `unknown_opcode`, `truncated_record`, `nand_forward_reference`, `nOut_zero`, `output_is_an_input`, `more_outputs_than_elements`, `ref_arity_mismatch`, `ref_target_not_registered` | 8/8 rejected with the reference implementation's exact reason text |
| Packing | 5 edge cases | 5/5 pass |
| Extra | popcount8_3151 checked for all 256 inputs | pass |

**What the vectors do not prove** (from the vector file and TAP-02):

- They are `chainVerified: false`: constructed by the spec author, not read back from a chain.
- TAP-02 reports its own mainnet comparison (24 circuits on BNB Smart Chain). VERIDOCS did not repeat it, and has not run any VERIDOCS netlist on a deployed processor.
- The REF cases resolve against the vectors' embedded `refs`, not against a registry.

## 4. Summary

- **Implemented and verified:** the TAP-02 Draft netlist **format** and **evaluation semantics** (§2–§5, §7.1–§7.2) as an offline TypeScript library, including LATCH and REF. Every official vector passes.
- **Producer subset:** VERIDOCS *produces* only the combinational NAND subset.
- **Not implemented:** everything on-chain in §6 (contract interface, tape-out, fees, NFTs, registry lookups) and the chain-context recording in §7.
- **Correct claim:** "TAP-02 netlist (Draft), combinational NAND subset; decoder passes the official vectors at commit `527477ec`." This is the wording already used in `src/content/docs.ts:196`.
- **Incorrect claims:** "TAP-02 conformant", "taped out" or "runs on TapeOut".
