# Threat Model

Method: assets → actors → trust boundaries → threats (STRIDE-tagged) → mitigations → residual risk. Reviewed each phase.

## 1. Assets

| ID | Asset | Sensitivity |
|----|-------|-------------|
| A1 | Issuer private signing keys (IndexedDB, non-extractable `CryptoKey`) | Critical |
| A2 | Trusted issuer directory (which keys are trusted) | Critical |
| A3 | Status lists (revocation) | High |
| A4 | Holder wallet contents (synthetic personal data) | Medium |
| A5 | Verification results and evidence reports | Medium |
| A6 | Uploaded documents (processed in memory only) | Medium |
| A7 | Integrity of the application code itself | Critical |

## 2. Distinctions the product must never blur

1. **Document integrity** — the bytes match a SHA-256 fingerprint. Says nothing about who produced them.
2. **Issuer authenticity** — a signature verifies under a specific public key.
3. **Issuer trust** — the verifier has chosen to trust that key for that issuer. This is a local, user-controlled decision.
4. **Credential validity** — within validity window and not revoked per the latest *known* status.
5. **Policy compliance** — the credential's claims satisfy a verifier's rules.

None of these proves the real-world claim is true. A valid hash alone is never presented as authenticity.

## 3. Actors

Honest issuer, holder, verifier; **malicious holder** (forges/alters credentials); **impersonating issuer** (look-alike names, self-generated keys); **malicious file/QR author**; **XSS/supply-chain attacker** (code in origin); **shared-device user**; **clock manipulator**.

## 4. Trust boundaries

TB1 user input/files/QR/imported JSON → parser. TB2 app code → IndexedDB. TB3 browser → network (only static asset loading; no data egress). TB4 npm supply chain → bundle.

## 5. Threats and mitigations

| ID | Threat (STRIDE) | Mitigation | Phase |
|----|-----------------|------------|-------|
| T-01 | Altered credential field (T) | JCS canonical bytes are signed; any change → INVALID | P03 |
| T-02 | Forged signature with attacker key claiming a real-looking issuer (S) | Trust is by key thumbprint in directory, not by name; unknown key → UNKNOWN | P03–P04 |
| T-03 | Look-alike issuer names (S) | Directory shows key thumbprint + fictional label; names never used for trust decisions | P04 |
| T-04 | Directory poisoning via import (T) | Imports require explicit per-issuer confirmation; imported issuers default to *untrusted* | P04 |
| T-05 | Revoked credential presented while status list is stale (R) | Signed status lists (`veridocs-status-list/1`) carry `validFrom`/`nextUpdate`; a stale, invalid or unverifiable list → `unavailable` (INDETERMINATE), never a pass; version rollback against lists already seen is refused; age shown in the report | 06B ✅ |
| T-06 | Clock manipulation to defeat expiry (T) | Show the verification time used; evidence report records it; allow verifier-specified time | P05 |
| T-07 | Replay of a selective-disclosure presentation (S) | **Mitigated locally (06B).** `veridocs-sd-presentation/2`: issuer-signed holder-key binding + holder signature over commitment, disclosures, verifier challenge (16-byte nonce, `verifierId`, short expiry) and validity window. Challenges are consumed atomically in the verifier's IndexedDB, so replay is detected **only by that verifier browser**; no global replay claim. Legacy `/1` presentations still verify but are labelled not holder-bound; verifiers may require binding (policy, never alters the state) | 06B ✅ (local scope disclosed) |
| T-08 | Correlation across presentations (I) | **Not unlinkable, by design of this profile.** The credential id, root and signature repeat across presentations; the holder's exposure summary lists every correlation handle before export | P06 ✅ (disclosed) |
| T-09 | Malicious netlist DoS (D) | Record lengths checked before reading; ≤ 1,000,000 gates incl. REF expansion, REF depth ≤ 16, ≤ 8 MB, all enforced before evaluation (`ResourceLimitError`) | P07 ✅ |
| T-10 | Malicious QR payload (T/E) | Fragment-only references; decoded text classified (`classifyQrPayload`), size-limited; foreign URLs shown as inert text and never opened (E2E asserts no request to the host); image uploads ≤ 10 MB, downscaled; camera frames decoded in memory, never stored or sent; streams stopped on close/hidden tab (E2E asserts every track ends) | 06B ✅ |
| T-11 | Malicious uploaded file (D/E) | Size cap, files only hashed (bytes), never rendered as HTML; PDF parse isolated with try/catch & limits | P03/P08 |
| T-12 | XSS stealing use of signing keys (E) | Non-extractable keys (cannot be exfiltrated, but can be *used* while XSS persists); CSP pins every resource type to `'self'`, `object-src 'none'`, `frame-ancestors 'none'`, `base-uri`/`form-action 'self'`, `connect-src 'self'` plus the two official X Layer RPC origins (no other exfiltration by fetch). **Partial:** `script-src` keeps `'unsafe-inline'` because Next.js streams inline RSC scripts; nonces would force dynamic rendering and a measured `script-src 'self'` + SRI build broke hydration (docs/DEPLOYMENT.md). No `dangerouslySetInnerHTML` except the static theme bootstrap | 06B (partial, documented) |
| T-13 | Supply-chain compromise (E) | Minimal deps, lockfile, `npm audit` run before each release (no CI is configured), license check, no runtime CDN scripts | ongoing |
| T-14 | Shared device data exposure (I) | Wipe-all in the Data Center clears every store, private keys included, in one transaction. It cannot be blocked by other tabs (06B: replaced a `deleteDatabase` call that could hang). No data in URLs except fragment QR payloads; warning on export | 06B ✅ |
| T-15 | Misleading UI overstates assurance (R) | Copy rules in DESIGN_SYSTEM; tests assert caveat text | P01+ |
| T-16 | Fabricated evidence report (R) | Reports include digests of all inputs and the full layer results so they can be recomputed; reports are not themselves signed claims of authenticity | P08 |
| T-17 | Real personal data entered by users (I) | Banners, `synthetic: true` requirement, no ID-document fields, local-only storage | P03+ |
| T-18 | Key loss (non-extractable keys, cleared storage) (D) | Explicit warnings in the Data Center and backup dialogs; key inventory shows which keys exist only here; private keys are never exported (no extractable-export option, by decision) | 06B ✅ (accepted) |
| T-19 | Demo/preview data mistaken for real verification results (R) | 06B removed the bundled demo credential records, wallet cards and preview screens; the landing preview and guided demo compute real results; remaining teaching scenarios and the analytics illustration are labelled; E2E keeps the label rule (`ROUTES_REQUIRING_PREVIEW_LABEL`, now empty) | 06B ✅ |
| T-20 | Unknown record URL returns HTTP 200 (soft 404 under Cache Components) (I) | `src/proxy.ts` answers unknown `/docs/:slug` and `/app/policies/:id` with a real 404; unknown routes 404 natively; local records are looked up client-side and show record-not-found states | 06B ✅ |
| T-21 | Attacker ships a package whose embedded public key "proves" their own forged credential (S) | Embedded keys are used only if their recomputed thumbprint equals the proof's, and the result is UNKNOWN unless that key is in the local registry as trusted | P03 ✅ |
| T-22 | Forged or replayed revocation/renewal records (T/R) | A record counts only if schema-valid, bound to the credential id and issuer, and signed by the same key thumbprint; others are ignored and counted | P03 ✅ |
| T-23 | Personal data leaked through QR codes (I) | QR carries only a 128-bit random reference in the URL fragment; resolution is local-only | P03 ✅ |
| T-24 | Private key exfiltration via exports/logs (I) | Keys generated non-extractable; storage refuses extractable keys; JWK schema rejects `d`; packages contain public keys only | P03 ✅ |
| T-25 | Self-generated keys silently treated as trusted (S) | Separate trust registry; every new or imported key starts untrusted; trust is an explicit user action | P03 ✅ |
| T-26 | Smuggled unsigned fields in credentials (T) | Strict schemas: unknown members → INVALID; signature computed over the object as received | P03 ✅ |
| T-27 | Corrupted or tampered IndexedDB records (T) | Every read is Zod-validated; corrupted records are reported, never trusted; duplicate ids/references rejected | P03 ✅ |
| T-28 | Spreadsheet formula injection through CSV exports (E) | `src/lib/csv.ts` prefixes cells beginning with `=`, `+`, `-`, `@`, tab or CR with `'` and quotes them; every export path uses this encoder | P04 ✅ |
| T-29 | Fabricated or stale dashboard figures treated as real metrics (R) | Dashboard counts and recent lists are computed from local records via `services/dashboard.ts` on every load; empty state before any records exists | P04 ✅ |
| T-31 | Forged commitment root or altered disclosed value (T) | RFC 9162 inclusion proof per disclosed leaf (integrity) **and** ECDSA signature over the envelope that holds the root (authenticity); both are checked independently | P06 ✅ |
| T-32 | Undisclosed values or salts leaking in an export (I) | Strict presentation schema with no field for them; holder secrets live only in the `commitments` store; tests assert that no undisclosed salt appears in an export | P06 ✅ |
| T-33 | Holder strips revocation records from a presentation (R) | Status passes only with a fresh issuer-signed attestation (default ≤ 24 h) or the issuer's own local records; otherwise STATUS_STALE / STATUS_UNKNOWN → INDETERMINATE, never VERIFIED | P06 ✅ |
| T-34 | Attribute authenticity mistaken for presenter identity (S) | Stated on the holder and verifier screens and in every disclosure report: a valid proof does not identify the presenter | P06 ✅ (disclosed) |
| T-35 | Metadata leakage: tree size, leaf positions, validity dates (I) | Listed in the exposure summary ("Always revealed") and in SD_LIMITATIONS; no padding in this profile | P06 (disclosed) |
| T-36 | Duplicate attribute names letting a holder choose a favourable value (T) | Builder rejects duplicates; verifier rejects repeated names or indexes and out-of-order names | P06 ✅ |
| T-30 | Verification reports attributed as official statements (R) | Every report carries a `urn:uuid` result id, a fixed "not a statement of authenticity" disclaimer block, and lists input fingerprints so recipients can independently recompute them | P04 ✅ |
| T-37 | Unavailable evidence silently counted as a pass (T) | Strong-Kleene three-valued inputs with dual-rail encoding: unavailable / skipped layers, uncompared fingerprints, unauthenticated claims and undisclosed kinds map to UNKNOWN; UNKNOWN can only yield UNRESOLVED or NOT_SATISFIED. Monotonicity is property-tested | P07 ✅ |
| T-38 | Policy-file resource exhaustion: huge, deep, cyclic or exponentially shared graphs (D) | 256 KB, 128 nodes, 12 conditions, fan-in 16, depth 24, 4,096 expanded nodes, 20,000 gates; iterative cycle detection; truth tables ≤ 10 variables, paged | P07 ✅ |
| T-39 | Policy outcome confused with, or allowed to alter, the verification state (T) | Separate vocabulary (SATISFIED / NOT_SATISFIED / UNRESOLVED); `checkPolicy` never touches `resolveOverallState`; activity events and reports say "verification state unchanged"; E2E asserts the state stays VERIFIED | P07 ✅ |
| T-40 | Circuit presented as cryptographic proof (R) | The circuit only consumes engine results; the honesty note on every policy screen and the report limitations say it verifies nothing; never called zero-knowledge | P07 ✅ (disclosed) |
| T-41 | Imported or handed-over policy / evidence injected unvalidated (T) | Policies parsed by strict Zod schema + semantic analysis; sessionStorage hand-offs re-validated (`PolicySchema`, `EvidenceInputSchema`); stored policies validated on read (corrupted records reported, not trusted) | P07 ✅ |

| T-42 | Tampered or smuggled backup file (T/E) | `veridocs-backup/1`: size limit, strict per-store schemas, SHA-256 over JCS of the stores, unknown or `keys` stores rejected, all-or-nothing restore in one transaction; digest is integrity against accident only (not a signature), disclosed in the UI | 06B ✅ |
| T-43 | Issuer-directory import used to inject trust (S/T) | `veridocs-issuer-directory/1`: ≤ 2 MB / 500 entries, `.example` https ids, fictional names, thumbprints recomputed, duplicates rejected, embedded status lists verified, dry-run plan first; imported issuers are **always untrusted** | 06B ✅ |
| T-44 | Organisation switch mistaken for access control (I) | Organisations are a view filter only; stated on the Organisations page, in the Data Center and docs; exports carry public data only (`privateKeysIncluded: false`) | 06B ✅ (disclosed) |
| T-45 | Notification spoofing or overclaiming (R) | Notifications come only from local checks (expiry, status-list freshness) with deterministic ids; history in IndexedDB; the UI states that checks run only while the app is open (no background push) | 06B ✅ |
| T-46 | Holder-key possession presented as legal identity (R) | Binding result text and docs say it proves control of a key, not who the presenter is | 06B ✅ (disclosed) |
| T-47 | Malicious or wrong RPC answer for on-chain evaluation (S/T) | Only the two official X Layer RPCs are allowed (`connect-src`, unit-tested); every on-chain result is shown next to the local evaluator's result with a match/mismatch flag, the processor, circuit id and block; chain results never alter the verification state | TapeOut ✅ |
| T-48 | User tricked into signing an unintended transaction (S/E) | Writes are limited to `mint`, `tapeout`, exact-amount BEM `approve` and `createCPU` on verified addresses (`src/domain/tapeout/contracts.ts`); each is simulated first, then an in-app dialog states the call, cost and permanence before the wallet prompt; no unlimited approvals; the app never holds keys | TapeOut ✅ |
| T-49 | TapeOut factory or processor changes behaviour (T) | Factory reports `isSealed() = false`; netlists are re-read after tapeout and compared byte for byte; results record the block number; residual risk documented in docs/TAPEOUT_INTEGRATION.md §6 | TapeOut (partial, documented) |
| T-50 | Evaluation inputs leak which conditions a credential met (I) | `eval` sends only the policy's input bits via `eth_call` (never a transaction); disclosed in the panel before evaluation; credentials are synthetic | TapeOut ✅ (disclosed) |

## 6. Security assumptions

- The browser and OS are not compromised; Web Crypto implementations are correct.
- The app is served over HTTPS (or localhost) from an origin the user trusts.
- Verifiers decide trust themselves; VERIDOCS ships fictional issuers only.
- The system clock is approximately correct unless the verifier overrides it.

## 7. Residual risks (accepted, documented)

Same-origin script execution can use stored keys; local-only revocation cannot prove a status is current; salted-hash selective disclosure is linkable; holder-bound replay detection is local to one verifier browser, and legacy `/1` presentations remain replayable bearer artefacts (PRIVACY_PASS §9); `script-src 'unsafe-inline'` remains (T-12); the platform is educational and not audited.
