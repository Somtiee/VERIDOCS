# Circuit Specification: PolicyEngine circuits

Status: **implemented in Phase 07 (prompt 07)**. Code: `src/domain/circuit/tap02.ts` (netlist codec and evaluator), `src/domain/policy/*` (policy schema → circuit pipeline).

VERIDOCS compiles verification policies into **TAP-02 netlists** (NAND records only, combinational) and evaluates them locally in the browser. There is no blockchain, contract, fee, token, NFT or RPC functionality, and there never will be (CLAUDE.md constraint 3).

## 0. Provenance and compatibility claim

| Item | Value |
|------|-------|
| Specification | TAP-02, `TAPs/TAP-02.md`, status **Draft** |
| Repository commit inspected | `527477ecb7cf68ee9e86d8292669d57fe1680572` (TapeOutProtocol/TAPs HEAD, 2026-11-10) |
| Last commit touching TAP-02.md | `d8fb3de6f7bdd4a87652e03e2726aa209e400cb3` (2026-10-04) |
| TAP-02.md SHA-256 | `8db03f6298c58aae5a9adeaa3774c30ecdf9db1f276c3efd0079648444d8850f` |
| `assets/tap-02/vectors.json` SHA-256 | `1a02f5cf991c130a22dc6cc6ee93d0f8fe0720afed081665fa8b8018aefd203b` (matches the hash stated in the spec) |
| Licence | CC0 (vectors copied verbatim to `tests/fixtures/tap02/vectors.json`, provenance in `tests/fixtures/tap02/SOURCE.md`) |

**What we claim.** TAP-02 lets any producer emit a netlist made only of NAND records with `nState = 0`. That is the *combinational subset*, and VERIDOCS encodes it exactly:

- The decoder/evaluator passes **every** official vector: 5 valid vectors (`nand`, `constants`, `popcount8_3151`, `toggle`, `ref_with_state`), all 8 ill-formed vectors (rejected with the reference implementation's reason text), and all 5 packing cases.
- Every compiled policy netlist is re-loaded through the same validating decoder before use (`circuit.validated = true`).

**What we do not claim.**

- We do not claim full TAP-02 conformance. TAP-02 is a draft, and its official vectors are the only suite we ran.
- Nothing is evaluated on chain.
- REF records resolve only against a local in-memory library. The `isCPU` registry check cannot be performed offline.

UI and downloads describe the work as "TAP-02 netlist (Draft) … not a claim of full TAP-02 conformance".

## 1. Purpose and crypto boundary

A policy such as "valid signature AND trusted issuer AND not revoked AND (degree OR diploma)" is compiled to a NAND netlist and simulated gate by gate, so users can see how a decision is computed.

**The circuit verifies nothing cryptographically.**

- Signatures (ECDSA P-256), hashes (SHA-256) and document fingerprints are checked by the verification engine (Web Crypto).
- The circuit only consumes those results as Boolean inputs (`src/domain/policy/evidence.ts`).
- It is not a zero-knowledge proof.

## 2. Netlist format (TAP-02 §2–§3, as implemented)

- Records are concatenated with no header. Integers are big-endian; signal indices are `u24`.
- Signals: `0` = constant 0, `1` = constant 1, `2 … 2+nIn−1` = inputs, then element outputs in record order. Outputs are the **last `nOut` signals**.
- `0x00 NAND a:u24 b:u24` (7 B) → `NOT(s[a] AND s[b])`.
- `0x01 LATCH d:u24` (4 B) and `0x02 REF …` are decoded and evaluated to pass the official vectors. The policy compiler **never emits them**.

## 3. Well-formedness (enforced before evaluation, `tap02.load`)

1. Opcodes are known, and every record is complete (length checked before reading).
2. Pin counts are in range, and `2 + nIn + nOut ≤ S`.
3. NAND/REF inputs are strictly backward. LATCH `d` may reference forward (`< S`).
4. A REF target must exist in the local library with matching pin counts. The REF graph must be acyclic.
5. Local resource bounds (TAP-02 §7 requires *some* bound): ≤ 1,000,000 gates including REF expansion, REF depth ≤ 16, ≤ 8 MB of netlist. Exceeding one raises `ResourceLimitError`, distinct from `IllFormedNetlistError`.

## 4. Policy document: `veridocs-policy/1`

Strict Zod schema (`src/domain/policy/schema.ts`): `{format, id (slug), name, description, nodes[], output, layout?}`.

- **Nodes** are either a condition (`{kind:"condition", id, condition}`) or a gate (`{kind:"gate", id, op: AND|OR|NOT, inputs[]}`).
- **Layout** is editor-only. It is excluded from the policy fingerprint and from compilation.
- **Determinism:** the same policy core always yields byte-identical netlists. Tested.

Conditions (`src/domain/policy/conditions.ts`) form a closed discriminated union:

| Condition | Value comes from |
|-----------|------------------|
| `signature.valid` | engine *authenticity* layer |
| `issuer.trusted` | engine *trust* layer |
| `document.fingerprint.valid` | engine *integrity* layer. TRUE **only** if a PDF was actually compared (`DOCUMENT_MATCH`) |
| `credential.notExpired` | engine *validity* layer |
| `credential.notRevoked` | engine *status* layer |
| `qualification.required {kinds, levels?, fieldContains?}` | signed claims (UNKNOWN unless the signature verified) |
| `attribute.disclosed {name}` | signed claims / PrivacyPass inclusion proof |
| `credential.version {profiles, minVersion?}` | signed claims |

## 5. Pipeline (separate modules)

| Stage | Module | Output |
|-------|--------|--------|
| Parse + schema validation | `parser.ts` (`parsePolicyText`, `parsePolicyObject`) | typed policy or issues: `NOT_JSON`, `TOO_LARGE`, `SCHEMA` |
| Semantic analysis | `parser.ts` (`analyzePolicy`) | `DUPLICATE_ID`, `UNKNOWN_REFERENCE`, `OUTPUT_MISSING`, `ARITY`, `DUPLICATE_INPUT`, `CYCLE`, `DISCONNECTED`, `TOO_DEEP`, `TOO_MANY_CONDITIONS`, `EXPANSION_LIMIT` |
| Expression + normalization | `normalize.ts` | NNF, flattening, deduplication, constant folding. Complement laws are **not** applied (invalid in Kleene logic) |
| Compilation | `compiler.ts` | dual-rail NAND netlist |
| Circuit validation | `tap02.load` | re-decoded, well-formed netlist |
| Simulation | `simulate.ts` | outputs + every signal value |
| Truth table | `truth-table.ts` | paged rows, exhaustive equivalence |
| Evidence mapping | `evidence.ts` | per-condition TRUE / FALSE / UNKNOWN + basis |
| Explanation | `explain.ts` | step-by-step Kleene reasoning |
| Reports | `src/services/policy-report.ts` | `veridocs-policy-report/1` JSON and PDF |

## 6. Three-valued logic and the dual-rail convention

Evidence can be **unavailable** (no status list, no PDF supplied, an undisclosed attribute). It must never become a pass. Conditions therefore take Kleene values TRUE / FALSE / UNKNOWN, and each condition *i* uses two circuit inputs:

| Input 2i ("known TRUE") | Input 2i+1 ("known FALSE") | Meaning |
|---|---|---|
| 1 | 0 | TRUE |
| 0 | 1 | FALSE |
| 0 | 0 | UNKNOWN |
| 1 | 1 | **illegal** (rejected by `decodeAssignment`) |

- **AND:** T-rail = AND of T-rails, F-rail = OR of F-rails.
- **OR:** the dual.
- **NOT:** swaps the rails and costs **zero gates**.
- **Gate construction:** AND/OR are built from NANDs with hash-consing and balanced n-ary reduction. `NOT(NOT x)` is not re-emitted. Constants fold.
- **Outputs:** bit 0 = PASS, bit 1 = FAIL. Output `(0,0)` is **UNRESOLVED**.
- **Output order:** if PASS/FAIL are not already the last two signals, they are re-emitted as final gates (TAP-02 §3.3).

Policy outcomes are **SATISFIED / NOT_SATISFIED / UNRESOLVED**. These words are deliberately different from the seven verification states. A policy outcome never alters the verification state (CLAUDE.md constraint 8).

## 7. Limits (explicit; exceeding any is an error, never truncation)

| Limit | Value |
|-------|-------|
| Policy JSON | 256 KB |
| Nodes | 128 |
| Distinct conditions | 12 |
| Fan-in | 16 |
| Depth | 24 |
| Expanded nodes | 4,096 |
| NAND gates per policy | 20,000 |
| Truth-table enumeration | ≤ 10 variables (3¹⁰ rows, paged, ≤ 256 per page) |
| Exhaustive equivalence | ≤ 8 variables (3⁸ = 6,561 rows) |

## 8. Downloads

`veridocs-circuit/1` JSON contains:

- the policy id, name and SHA-256;
- the TAP-02 commits;
- the subset statement, compatibility note and dual-rail convention;
- `nIn`, `nOut`, `nState`, gate count, depth;
- `netlistHex` and `netlistSha256`;
- the input map and the gate list.

The hex is a TAP-02 netlist that any conforming evaluator can load.

## 9. Evidence (tests)

- **TAP-02 conformance tests** (`src/domain/circuit/tap02.test.ts`, 26 tests): all official vectors; `popcount8_3151` on all 256 inputs; resource bounds; REF depth; truncation; malformed hex.
- **Equivalence** (`src/domain/policy/engine.test.ts`): each of the five templates exhaustively (3ⁿ rows) against the original graph, the expression and the normalized expression. Also 300 seeded random DAG policies with shared sub-graphs.
- **Safety properties:** monotonicity (refining UNKNOWN never flips a decided outcome), determinism, outputs-last, zero-cost NOT, shared sub-expressions built once.
- **Negative tests:** malformed JSON, oversize, schema violations, unsupported operations, unknown conditions, duplicates, unknown references, arity, cycles, disconnected nodes, depth / condition / expansion limits, truth-table limits, illegal circuit inputs.
- **Evidence mapping:** revocation, unavailable status, uncompared fingerprint, invalid signature, untrusted, expired, PrivacyPass disclosure rules.
- **End to end** (`tests/e2e/policy-engine.spec.ts`, 4 browsers): revocation demo, Kleene simulation, cycle refusal, import/export, explorer download, verifier integration.
