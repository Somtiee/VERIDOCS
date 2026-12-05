# Research Manifest

Retrieved: 2026-12-01. Each entry records the version and status **as observed on that date**, what was actually read, limitations, and the resulting implementation decision. Nothing here is a claim of conformance unless stated with evidence.

| ID | Source | Version / status observed | Read coverage |
|----|--------|---------------------------|---------------|
| R1 | TapeOutProtocol/TAPs repository | All indexed TAPs are **Draft**. Texts CC0-1.0; example code MIT. | README + index |
| R2 | TAP-02 "Circuit Netlist Format and Evaluation Semantics" | `status: Draft`, `created: 2026-09-28`, `updated: 2026-10-04`, requires TAP-01, CC0-1.0. No version field. | Full text. **Not read:** `assets/tap-02/vectors.json`, `reference.py`. |
| R3 | W3C Verifiable Credentials Data Model v2.0 | **W3C Recommendation, 15 May 2025** (`/TR/2025/REC-vc-data-model-2.0-20250515/`) | First ~40k chars verbatim; remainder via summary only — see limitations |
| R4 | MDN Web Crypto API (+ sign, generateKey, exportKey, digest, getRandomValues) | Living documentation | Full pages; compat tables not captured |
| R5 | Next.js docs | Docs reference Next.js 16; min Node **20.9**; Turbopack default; App Router recommended | Index + installation. Installed: `next@16.4.6` |
| R6 | React Flow | `@xyflow/react` **v13** (13.0.3 latest at retrieval), **MIT**. A paid "React Flow Pro" subscription exists | Home + learn pages |

## R1/R2 — TapeOut TAPs and TAP-02

**Findings (TAP-02):**
- A netlist is a header-less concatenation of records; `nIn`/`nOut` are stored alongside. Multi-byte integers big-endian; signal indices are `u24`.
- Signals: `0` = const 0, `1` = const 1, `2 .. 2+nIn-1` = inputs, then element outputs in record order.
- Records: `0x00 NAND a:u24 b:u24` (7 bytes); `0x01 LATCH d:u24` (4 bytes, one-beat delay); `0x02 REF cpu:20B id:u64 nIns:u8 nOuts:u8 ins:u24×nIns` (31+3·nIns bytes).
- Well-formedness (§3): NAND/REF inputs must refer backward; LATCH `d` may refer forward (feedback); size and state bounds (S ≤ 2^24, state ≤ 2^24 bits, gates ≤ 2^32−1). Tools MUST reject ill-formed netlists and MUST NOT produce them.
- One beat (§4): set constants and inputs; evaluate in order; LATCH outputs previous state; after all elements, each LATCH's new state = `s[d]`. Outputs are the last `nOut` signals.
- Bit packing (§5): LSB-first; outputs/state exactly `ceil(n/8)` bytes; lenient input reads.
- §7: tools must bound total gates and REF depth before evaluating untrusted netlists; check record lengths before reading; do not allocate proportional to unvalidated counts.
- On-chain parts (§6): BNB Smart Chain contracts, a `tapeout` call requiring a BNB fee, token burn and NFT mint. Open question: factory not yet sealed.

**Decision:** Implement a **local, offline** TAP-02-*inspired* encoder, well-formedness checker and one-beat evaluator for NAND and LATCH. REF is implemented against a **local in-memory circuit library**, not the chain; the 20-byte `cpu` field holds a local library identifier. **No** RPC, contract, fee, token, wallet or NFT functionality will ever be implemented (project constraint). VERIDOCS will not claim TAP-02 conformance: the TAP is a Draft, its test vectors were not read in this phase, and REF semantics depend on on-chain registration. Phase 07 will obtain `vectors.json` (CC0/MIT) and record its SHA-256 against the value stated in TAP-02 (`1a02f5cf…203b`) before using it as a test oracle.

**Limitations:** Draft; may change. Chain-verification claims in TAP-02 were not independently checked and are not repeated as fact.

**Phase 07 update (retrieved 2026-12-04 via the GitHub API, no account):** repository HEAD `527477ecb7cf68ee9e86d8292669d57fe1680572` (2026-11-10); TAP-02.md last changed in `d8fb3de6f7bdd4a87652e03e2726aa209e400cb3` (2026-10-04), still **Draft**; TAP-02.md SHA-256 `8db03f6298c58aae5a9adeaa3774c30ecdf9db1f276c3efd0079648444d8850f`. `assets/tap-02/vectors.json` (CC0) SHA-256 `1a02f5cf991c130a22dc6cc6ee93d0f8fe0720afed081665fa8b8018aefd203b` **matches** the hash in the spec; copied verbatim to `tests/fixtures/tap02/`. `reference.py` was read to match its rejection messages. Result: VERIDOCS's decoder/evaluator passes all 5 valid, 8 ill-formed and 5 packing vectors. Policy circuits use only the combinational NAND subset (`nState = 0`), which TAP-02 permits any producer to emit, so that subset is encoded exactly. Full conformance is still **not** claimed (draft spec; no on-chain evaluation; REF only against a local library). Details: docs/CIRCUIT_SPEC.md §0.

## R3 — W3C VC Data Model 2.0

**Findings (verbatim portion):** Recommendation of 15 May 2025. A conforming document MUST be secured by at least one securing mechanism. *Verification* evaluates whether a credential is an authentic and current statement of the issuer and **does not imply the truth of claims**; *validation* (business rules) is outside the spec's scope.

**Findings (summary portion, to be re-verified in Phase 03):** first `@context` item MUST be `https://www.w3.org/ns/credentials/v2`; `type`, `issuer`, `credentialSubject` required; `id`, `name`, `description`, `validFrom`, `validUntil`, `credentialStatus`, `credentialSchema`, `evidence`, `termsOfUse`, `refreshService`, `relatedResource` optional; securing mechanisms are Data Integrity (embedded proof) and VC-JOSE-COSE (enveloping).

**Decision:** VERIDOCS credentials are *structurally aligned* with VC 2.0 (context order, required properties, `validFrom`/`validUntil`), but are secured with a **VERIDOCS-local proof profile** (`VeridocsEcdsaP256JcsSignature`). We do not claim Data Integrity or VC-JOSE-COSE conformance. The verification/validation split maps directly to VERIDOCS's separation of *verification state* from *policy compliance*.

**Limitations:** ~90% of the spec text was not read verbatim in this phase. Phase 03 must re-read §4 (properties), §5.7 (ZKP), §8 (privacy) and Appendix A before freezing the schema.

## R4 — Web Crypto API (MDN)

**Findings:** SubtleCrypto requires a secure context (HTTPS or localhost); `getRandomValues` is the exception. sign/verify support RSASSA-PKCS1-v1_5, RSA-PSS, ECDSA, HMAC, Ed25519. ECDSA signatures are IEEE P1363 `r||s`, not DER. MDN's Ed25519 example wraps generation in try/catch because **not all browsers support it**. Digest: SHA-1 (do not use), SHA-256/384/512; no streaming. Export formats: raw, pkcs8, spki, jwk; exported keys are not encrypted. MDN warns the API is easy to misuse.

**Decision:** ECDSA **P-256 / SHA-256** for signatures (broad support); SHA-256 for fingerprints; `crypto.randomUUID`/`getRandomValues` for identifiers and salts; Ed25519 deferred until support can be feature-detected and tested. Private keys are generated **non-extractable** by default. HMAC is not used for issuer signatures.

## R5 — Next.js

**Findings:** App Router recommended; Turbopack default; Node ≥ 20.9; `next build` no longer runs the linter (Next 16). Bundled docs ship at `node_modules/next/dist/docs/` and must be consulted (see `AGENTS.md`).

**Decisions:** App Router, TypeScript strict, `src/` dir, `@/*` alias. `next/font/google` removed so builds need no network. Typecheck runs `next typegen` first (global `LayoutProps`/`PageProps` types are generated).

## R6 — React Flow

**Decision:** Use only the MIT `@xyflow/react` package. No Pro features or Pro examples; attribution is retained as the MIT library requests.

## R7 — Framer design references (Phase 02, retrieved 2026-12-01)

| Template | Observed | Used for |
|----------|----------|----------|
| Cleanproof (`/templates/73534/`) by TYG5 | Free. Evidence-first SaaS landing; cream base, navy type and bands, mustard-gold accents; IBM Plex Sans + Mono micro-labels | Primary inspiration: structure, palette logic, monospace labels |
| Convert (`/templates/convert/`) by Firdavs Abdunazarov | Free. SaaS site with docs/changelog; off-white, black sans type, dark-green accent | Editorial rhythm, docs layout |
| Verity (`/templates/verity/`) by Kadir Calik | Free. Dark, cinematic AI/SaaS template; animated shader backgrounds | Dark-mode atmosphere |

**Limitations:** page text only; preview images were not seen. **Decision:** principles only. VERIDOCS uses its own palette (given brand colours), its own typefaces (Fraunces, Instrument Sans, JetBrains Mono), an original logo, and no Framer assets or code. The landing deliberately omits Cleanproof-style certification chips, stat cards and testimonials, because VERIDOCS has no certifications, customers or usage figures.

## R8 — Next.js 16 behaviours found in bundled docs (Phase 02)

- **Activity:** with Cache Components, hidden routes stay mounted (`display:none`, up to 3). Transient UI (menus, dialogs) must reset in a `useLayoutEffect` cleanup; `Dialog` and `SiteHeader` do this.
- **Dynamic params:** `generateStaticParams` must return ≥ 1 param; `dynamicParams` is not supported.
- **Soft 404:** the shell streams with HTTP 200, so `notFound()` for an unknown id renders the not-found UI plus `robots noindex` rather than a 404 status. Accepted for now (records will live in IndexedDB from P04); hard 404s are a P10 item.
- **error.tsx** receives `retry()` (16.2+).
- **React Flow 13:** the colour-mode prop is `forceColorMode` (renamed from `colorMode`).

## R9 — Prompt 06B sources (retrieved 2026-12-04)

| Source | Observed | Used for |
| --- | --- | --- |
| `jsqr` 1.4.0 (npm, installed copy) | `license: "Apache-2.0"`, LICENSE file present; pure JS, no network or native code | QR decode fallback when `BarcodeDetector` is unavailable (Firefox, Safari). Lazy-loaded only when a scan starts. |
| MDN `BarcodeDetector` / `getUserMedia` / `enumerateDevices` | Shape Detection API is not in Firefox or Safari; `getUserMedia` needs a secure context (localhost counts) | Feature detection, camera error classification, stream cleanup |
| Next.js 16 bundled guide `content-security-policy.md` | Nonces force dynamic rendering; "without nonces" example uses `script-src 'self' 'unsafe-inline'`; experimental `sri` adds `integrity` to external scripts only | CSP decision. Measured: `script-src 'self'` + SRI produced 16–26 inline-script violations per route and no hydration (`scripts/csp-check.mjs`); shipped `'unsafe-inline'` and documented it. |
| Next.js 16 bundled guide `error.md` | `global-error` must render `<html>`/`<body>` and import its own styles; `retry()` prop | Root and marketing error boundaries |
| MDN Popover API | `popover="manual"` + `showPopover()` renders in the top layer, so ancestors with `overflow` cannot clip it | Menu clipping fix without z-index |
| MDN `StorageManager.estimate()` | Returns usage/quota estimates; values are approximate and browser-specific | Data Center storage figure (shown as an estimate) |

## R10 — TapeOut on X Layer (retrieved 2026-12-05)

| Source | Finding |
| --- | --- |
| OKX Build X page (X Layer TapeOut Accelerate) | Projects must use TapeOut circuits, contracts or on-chain data on X Layer and give the addresses; circuit projects submit the processor address and circuit id; own processor not required. Deadline 7 Dec 2026 23:59 UTC (provisional) |
| TapeKit `kernel/src/config.js` | Factory address `0x1f09…0761` on X Layer (chain 196) |
| X Layer RPCs `rpc.xlayer.tech`, `xlayerrpc.okx.com` | Chain id `0xc4`; CORS `*`; `eth_getLogs` limited to 100 blocks |
| Mainnet reads (eth_call / receipts) | Selectors, fees and events recorded in docs/TAPEOUT_INTEGRATION.md §4; evaluator cross-check 56/56 |
| `viem` 2.58.10 | MIT; includes `xLayer` chain; used for ABI, reads and wallet writes |

## Additional standards referenced (not fetched this phase; cited by number only)

RFC 9162 (Certificate Transparency 2.0) §2.1 Merkle tree hash, inclusion proof and verification algorithm — implemented step for step for PrivacyPass and cross-checked against an independent node:crypto implementation (Phase 06); the IETF SD-JWT work and BBS signatures were considered as background only, and no conformance to either is claimed; RFC 8785 (JCS) — verified locally by test against its published example; RFC 7638 (JWK thumbprint); RFC 4648 (base64url); FIPS 180-4 (SHA-256) — verified by test vectors; FIPS 186 / SEC 1 (ECDSA P-256); RFC 2606 (`.example` reserved domains); WCAG 2.2.
