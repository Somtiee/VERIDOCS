# Acceptance Criteria

IDs are referenced by `docs/TRACEABILITY_MATRIX.md`. "E2E" = Playwright; "U" = Vitest.

## Global (G)

- **G-1** All functionality works on `localhost` with network disabled after install.
- **G-2** No paid service, account, token, wallet or chain interaction exists in code.
- **G-3** Every person/institution displayed is marked fictional/synthetic; credentials require `synthetic: true`.
- **G-4** No UI or report presents a hash match as authenticity.
- **G-5** WCAG 2.2 AA: zero critical/serious axe violations on all routes, both themes.
- **G-6** No horizontal overflow at 320 px; touch targets ≥ 44 px.
- **G-7** Light/dark mode toggle, persisted, no flash.
- **G-8** `npm run validate` and `npm run test:e2e` green.

## Interface (UI) — Phase 02

| ID | Criterion |
|----|-----------|
| UI-1 | Original SVG logo, mark and favicon are served; design tokens exist in TS and CSS |
| UI-2 | All 11 public and 15 app routes render with an `h1`, no runtime errors, and no horizontal overflow at 320/375/768/1024/1440 px |
| UI-3 | Landing has navigation, hero, interactive verification preview, lifecycle, three use cases, PrivacyPass demo, policy circuit, security section, demo CTA, footer; and no testimonials, customer logos or usage statistics |
| UI-4 | Landing preview: editing a field turns the result Invalid; unedited stays Indeterminate (never Verified on hash alone) |
| UI-5 | Desktop sidebar collapses, persists, keeps accessible link names; mobile drawer and marketing menu navigate and close |
| UI-6 | Dialogs are modal (`:modal`), take focus, close on Escape and return focus; the command palette filters and navigates by keyboard |
| UI-7 | Loading, empty, error and success states exist and are announced (`role=status`/`alert`) |
| UI-8 | Tables become cards below `md` without overflow |
| UI-9 | Every route with simulated data shows a preview notice or badge |

## Design elevation (D) — Phase 02.5

| ID | Criterion |
|----|-----------|
| D-1 | Original logo, symbol, wordmark, light/dark lockups, favicon and social image; two font families; documented tokens for colour, type, space, radius, shadow and motion |
| D-2 | Landing has the 10 required sections; every interactive demo is live or labelled simulated; no fabricated customers, statistics, endorsements or certifications |
| D-3 | App shell has collapsible sidebar, breadcrumbs, command palette, global search, notifications, theme selection and organisation context |
| D-4 | Verification workspace is split-screen on desktop and outcome-first on mobile, with expandable evidence and a downloadable report |
| D-5 | Mobile bottom navigation (Home, Credentials, Verify, PrivacyPass, More) with safe-area insets and a More sheet |
| D-6 | Policy editor has a palette, canvas, inspector, zoom/fit, simulation and a keyboard/mobile structured editor |
| D-7 | No page-level overflow at 12 widths (320–1920); zero serious/critical axe issues in both themes; functional suites pass in Chromium, Firefox and WebKit |

## Verification experience (V) — Phase 04

| ID | Criterion |
|----|-----------|
| V-1 | Verification offers at least 5 methods: synthetic PDF selection, credential reference lookup, signed package import, QR reference (link / fragment), batch (ids/references/JSON) |
| V-2 | The engine checks 6 layers independently: structure, document fingerprint, issuer signature, issuer trust, validity dates, revocation evidence; precise reasons are produced for each |
| V-3 | Unavailable evidence is reported as *unavailable*, not as a pass; UNKNOWN is distinct from INVALID |
| V-4 | The result screen includes: outcome + state badge, independent evidence rows, issuer info with thumbprint, credential timeline, verification timestamp, document preview, downloadable PDF and JSON reports |
| V-5 | Reports include document fingerprint, every check, timestamps, limitations and a stable `urn:uuid` result identifier |
| V-6 | Simulated, non-real elements are labelled as "teaching scenarios" or `PreviewNotice` |
| V-7 | CSV exports are safe against formula injection (OWASP) |
| V-8 | Organisation dashboard metrics are computed from local records; **never** hard-coded; show an explicit empty state before data exists |

## PrivacyPass (PP) — Phase 06

| ID | Criterion |
|----|-----------|
| PP-1 | Profile `veridocs-sd/1` is specified (attribute names, ordering, leaf and node domain separation, salts, proofs, envelope, verification, duplicates, versioning) in docs/PRIVACY_PASS.md with an independently computed test vector |
| PP-2 | Only standard parts: SHA-256, RFC 8785, RFC 9162, ECDSA P-256 via Web Crypto. Never described as zero-knowledge |
| PP-3 | The holder can choose a credential and any subset of its attributes (e.g. institution + qualification only), preview the result, and see an exposure summary that lists the correlation handles |
| PP-4 | Exported presentations contain no undisclosed value or salt (strict schema, tested) |
| PP-5 | Verifiers detect modified values, invalid paths, forged roots, incorrect signatures, duplicate leaves and malformed packages (INVALID), and untrusted or unknown issuers and expired credentials (their own states) |
| PP-6 | Missing or stale revocation evidence is reported as STATUS_UNKNOWN / STATUS_STALE → INDETERMINATE, never VERIFIED |
| PP-7 | Required attributes are reported as policy, separately from the state |
| PP-8 | Proof inspection shows each leaf, sibling, step and the computed vs signed root; JSON and PDF evidence reports include the limitations |
| PP-9 | End-to-end: two attributes disclosed in one browser are verified in a fresh browser context that holds only the issuer's public key (trusted explicitly) |

## PolicyEngine (PE) — Phase 07

| ID | Criterion |
|----|-----------|
| PE-1 | Policies are a deterministic, versioned format (`veridocs-policy/1`, strict schema); layout never changes the compiled circuit or fingerprint |
| PE-2 | Eight conditions (signature, trusted issuer, document fingerprint, not expired, not revoked, required qualification, required disclosed attribute, accepted credential version) and AND / OR / NOT compile to NAND-only TAP-02 netlists that the validating loader accepts |
| PE-3 | Compiled circuits are exhaustively equivalent to the drawn policy on every TRUE/FALSE/UNKNOWN assignment (≤ 8 variables) |
| PE-4 | Unavailable evidence is UNKNOWN and never produces SATISFIED |
| PE-5 | The circuit consumes engine results and never claims to verify signatures or hashes; the policy outcome never alters the verification state |
| PE-6 | The editor supports drag-and-drop and a keyboard structured editor, refuses invalid and circular connections with a reason, and shows live simulation, gate count, depth, truth table and step-by-step explanation |
| PE-7 | Five templates; import/export; saving; malformed, unsupported, cyclic, disconnected, too deep and oversized policies are rejected with specific issues |
| PE-8 | Demo: issue a synthetic degree → verify → policy SATISFIED → revoke → REVOKED and policy NOT_SATISFIED |

## Modules

| ID | Criterion |
|----|-----------|
| M1-1 | Issuing produces a credential that passes `SignedCredentialSchema` and verifies VERIFIED with its issuer trusted |
| M1-2 | Invalid form input is rejected with field-level, accessible errors |
| M2-1 | Mutating any signed field yields INVALID |
| M2-2 | Signature by a key absent from the directory yields UNKNOWN |
| M3-1 | Same file → same SHA-256; one-byte change → different digest and integrity fail |
| M3-2 | Files are never transmitted (network assertion) |
| M4-1 | A generated QR, scanned from image, round-trips to the same verification result |
| M4-2 | Oversized/malformed QR payloads are rejected without navigation |
| M5-1 | Wallet persists across reload; export → wipe → import restores it |
| M6-1 | Past `validUntil` → EXPIRED; future `validFrom` → INVALID (NOT_YET_VALID) |
| M6-2 | Revoked index in imported status list → REVOKED; no list → INDETERMINATE |
| M7-1 | Re-issue links `previousVersion`; old version is shown as superseded |
| M8-1 | Holder can reveal a subset; verifier sees only revealed claims and VERIFIED |
| M8-2 | Altered or foreign disclosure → INVALID |
| M9-1 | A policy drawn on the canvas saves, reloads and is keyboard-operable |
| M10-1 | Compiled netlist output equals direct policy evaluation for all input combinations (exhaustive for ≤ 8 conditions, 3ⁿ rows; enumeration capped at 10) |
| M10-2 | Ill-formed netlists are rejected per CIRCUIT_SPEC §3 |
| M11-1 | Dashboard metrics match underlying local records |
| M12-1 | 500 credentials verify in < 10 s on a mid-range laptop; per-item states exported |
| M13-1 | Evidence report contains all layer results, input digests, timestamp, app version; JSON recomputes to the same state |
| M14-1 | Imported issuers default to untrusted; trust is by key thumbprint |
| M14-2 | Suspended issuer → UNTRUSTED_ISSUER |
| M15-1 | Developer docs render schema, states, crypto and circuit format |
| M16-1 | Guided demo completes end-to-end from a clean profile |
| M17-1 | Wipe-all removes every IndexedDB store and localStorage key (verified) |
| M17-2 | Key inventory lists keys without exposing private material |
