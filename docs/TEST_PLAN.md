# Test Plan

## 1. Levels

| Level | Tool | Location | Runs |
|-------|------|----------|------|
| Unit (domain, crypto) | Vitest, Node env (native Web Crypto) | `src/**/*.test.ts` | `npm test` |
| Integration (services + repositories) | Vitest + `fake-indexeddb` | `src/**/*.test.ts` | `npm test` |
| Property | Vitest + seeded generator (no extra dep) | `src/domain/circuit/*.test.ts` | `npm test` |
| E2E | Playwright: desktop Chromium + Pixel 7 emulation | `tests/e2e/` | `npm run build && npm run test:e2e` |
| Accessibility | `@axe-core/playwright` (since P02) | `tests/e2e/routes.spec.ts` | E2E |
| Static | `tsc` (strict) + ESLint (next core-web-vitals + TS) | – | `npm run typecheck`, `npm run lint` |

## 2. Required test categories

1. **Known-answer vectors**: SHA-256 (FIPS 180-4), JCS (RFC 8785), base64url; ECDSA fixed vectors via TEST-ONLY keys (P03); TAP-02 vectors (P07).
2. **Tamper matrix**: every credential field mutated → INVALID; proof metadata swapped → INVALID; signature from other key → UNKNOWN/INVALID as specified.
3. **State matrix**: each of the seven states produced by at least one fixture and one E2E flow.
4. **Precedence**: forged + revoked → INVALID; trusted + revoked + expired → REVOKED.
5. **Negative input**: oversized files, malformed JSON/QR, non-urn ids, unknown opcodes, cyclic REF.
6. **Copy assertions**: integrity caveat present wherever a fingerprint result is shown.
7. **Privacy**: no network requests carrying credential data (Playwright request interception asserts only same-origin static GETs).
8. **Responsive**: no horizontal overflow at 320 / 375 / 768 / 1280 px; both themes.
9. **Persistence**: migrations, export → wipe → import round-trip.

## 3. Coverage targets

`src/domain` and `src/lib`: ≥ 90 % lines from P03 onward (`npm run test:coverage`). UI: covered by E2E flows rather than line coverage.

## 4. Fixtures

`tests/fixtures/` — synthetic only, `.example` domains, `(fictional)`/`(synthetic)` labels. TEST-ONLY keys are prefixed `TEST_ONLY_` and must never be imported by `src/`.

## 5. E2E suites (from Phase 02)

| File | Covers |
|------|--------|
| `tests/e2e/routes.spec.ts` | 26 routes × 5 widths (status, h1, overflow, runtime errors); axe on 26 routes × light/dark (fails on serious/critical); preview-label presence; not-found handling |
| `tests/e2e/navigation.spec.ts` | Marketing nav, mobile menu, footer links, sidebar collapse persistence, mobile drawer modal/focus/Escape, command palette, issuer dialog focus containment |
| `tests/e2e/features.spec.ts` | Tamper preview, SHA-256 of "abc" with no upload, issue-form errors and success, verifier never Verified, search empty state, settings theme + erase confirmation, no external requests |
| `tests/e2e/policy-engine.spec.ts` | PolicyEngine (P07): revocation demo, Kleene simulation, cycle refusal, import/export, circuit explorer + TAP-02 download, verifier integration |
| `tests/e2e/smoke.spec.ts` | Tagline, seven states, banned social-proof phrases, theme persistence, security headers, brand assets |
| `tests/e2e/screenshots.spec.ts` | Opt-in visual capture: `SCREENSHOTS=1 npx playwright test screenshots --project=desktop-chromium` → `artifacts/ui/{desktop,tablet,mobile,dark-mode,light-mode}/` (Phase 02 captures remain in `docs/screenshots/phase-02/`) |
| `tests/e2e/helpers.ts` | `gotoReady` waits for `html[data-hydrated]` before interacting |

Playwright serves the production build on port **3217** with `reuseExistingServer: false`, so it never attaches to another project's dev server.

## 5b. Phase 07 results (PolicyEngine)

| Check | Result |
|-------|--------|
| `npm run validate` (typecheck, lint, unit, build) | Pass. Lint: 0 errors, 1 pre-existing warning (`package-verifier.tsx`) |
| Unit (Vitest) | **197 tests** (132 → 197): `tap02.test.ts` 26 (all official TAP-02 vectors), `engine.test.ts` 28, `edit.test.ts` 3, `policies.test.ts` 8 |
| Width + axe sweep (Chromium, 31 routes incl. `/app/policies/academic-qualification`, `/app/policies/editor?new=1`, `/app/policies/demo`) | Pass after fixes (see below) |
| Full E2E, final run (2026-12-04, four browser projects) | **264 passed, 3 failed, 2 skipped** (machine under load: 28.9 min vs ~17 min normally). All 3 failures were in Firefox: two Playwright/Firefox driver crashes during context close (`browserContext.close: Test ended`, juggler `NS_ERROR_FAILURE`) and one 10 s timeout on dashboard totals. Re-run in Firefox ×3 each: **9/9 passed** |
| Full E2E, gate run (2026-12-04, same build, four browser projects) | **267 passed, 0 failed**, 2 skipped by design (14.1 min) |
| `policy-engine.spec.ts` (demo, Kleene simulation, cycle refusal, import/export, explorer download, verifier integration) | 24/24 across Chromium desktop, Pixel 7, Firefox, WebKit iPhone 14 |

Fixed during the phase:

- axe `aria-prohibited-attr` on React Flow handles.
- Contrast of reduced-opacity netlist values.
- 4 px overflow at 320 px on `/app/circuits` (long button label).
- Empty full-screen canvas on phones: React Flow fitted a 0×0 box before the dialog laid out. The canvas now re-fits on resize.
- Node overlap in the auto-layout.
- Duplicated "(synthetic)" label in the demo.
- Pre-existing: the issuer list's `overflow-hidden` clipped the row menu, so clicks fell through intermittently (PrivacyPass E2E failed ~1 in 3). Now 6/6.

Known follow-up: the credentials table (`credentials-browser.tsx`) wraps row menus in `overflow-hidden`, the same clipping pattern.

## 5a. Phase 06 results (PrivacyPass selective disclosure)

| Check | Result |
|-------|--------|
| Unit (Vitest) | **132 tests** (93 → 132): `merkle.test.ts` 7, `disclosure.test.ts` 26, `privacy-pass.test.ts` 6 |
| Width + axe sweep (Chromium, 28 routes incl. `/app/privacy-pass/verify`) | 94/94 pass |
| Functional cross-browser (Chromium desktop, Pixel 7, Firefox, WebKit iPhone 14), incl. `privacy-pass.spec.ts` | **154 passed, 0 failed**, 2 skipped by design |
| Fixed during the phase | WebKit flake in `issuance.spec.ts` (1 in 4 runs) traced to a ~38 px layout shift when the synthetic-PDF picker loaded above the Verify button. The skeleton now matches the loaded height; the test passes 8/8 on repeat |

Covered attack and failure cases (unit): valid selective disclosure (two attributes; each attribute alone); modified disclosed value; modified salt; values swapped between disclosures; short, long and altered Merkle paths; wrong and out-of-range leaf index; forged commitment root (tree rebuilt by an attacker); corrupted signature; envelope signed by another key under the issuer's key id; self-consistent forgery under an attacker key (→ UNKNOWN, never VERIFIED); duplicate names rejected by the builder; repeated disclosure; duplicate names committed by a misbehaving issuer; out-of-order names; malformed packages (not JSON, wrong format, smuggled `attributes` field, missing salt, non-hex path, empty disclosures, `leafCount` 0, `synthetic: false`, > 512 KB); missing attributes (holder side) and missing required attributes (policy, state unchanged); untrusted, suspended and unknown issuers; expired credential; stale attestation (STATUS_STALE), configurable freshness, no evidence (STATUS_UNKNOWN), issuer's own local records; signed revocation in the presentation or held locally; forged, unrelated and future-dated attestations ignored; independent test vector; RFC 9162 tree agreement with a separate node:crypto implementation (1–20 leaves); v2 → v3 database migration.

E2E: the holder discloses institution + qualification only. A **fresh browser context** imports only the issuer's public key, trusts it, verifies the file (VERIFIED, two attributes, six evidence rows, status attestation), inspects both proofs, downloads JSON and PDF reports, then rejects a modified value (INVALID). The holder → verifier handoff shows missing required attributes reported separately. Empty states are covered.

## 6. Phase 04 results (verification experience & reporting)

| Check | Result |
|-------|--------|
| npm run validate | pass: typecheck, lint, **93 unit tests** (31 → 93; +9 CSV, +15 batch/reports, +activity integration), build of 46 pages |
| Width + axe sweep (Chromium, 27 routes × 12 widths) | 92/92 pass |
| Functional cross-browser (Chromium desktop + Pixel 7 + Firefox + WebKit iPhone 14) | (see below) |

Unit coverage of the new behaviours:
- CSV: formula-injection guard (=+-@\t\r), quoting/escaping, round-trip, BOM + CRLF/LF/CR, malformed detection with precise errors, Zod row validation.
- Batch verification: id / QR reference / credential JSON / package JSON / JSON array; error rows retain their place; summary counts.
- Batch issuance: template columns enforced, per-row errors don't cancel the batch, example CSV parses for every template, formula-guarded cells round-trip.
- Activity log: each real event is recorded (seed, create org, trust change, issue, revoke, verify, wallet add/remove).
- Reports: JSON with stable urn:uuid id, input fingerprints, disclaimers, exact check layer order. PDF watermarked, titled, carries evidence table and limitations.

E2E (tests/e2e/verification-ux.spec.ts): real dashboard totals (empty → seeded), professional result screen with evidence rows, PDF preview, timeline and PDF+JSON downloads (valid output verified), batch verification with error row, bulk issuance (valid + invalid), activity log with CSV export.

## 6b. Phase 03 results (cryptographic foundation)

| Check | Result |
|-------|--------|
| npm run validate | pass: typecheck, lint, **74 unit tests** (31 new in src/services/credentials.test.ts), build of 45 pages |
| Width + axe sweep (Chromium) | 93/93: 27 routes × 12 widths, axe light + dark, label checks |
| Functional (Chromium desktop, Pixel 7, Firefox, WebKit iPhone 14) | **122 passed, 0 failed**, 2 skipped by design. Includes tests/e2e/issuance.spec.ts (6 tests × 4 projects) |
| PDF visual check | Rendered in Firefox pdf.js: artifacts/ui/phase-03/pdf-certificate-firefox-pdfjs.png |

Unit coverage of the required cases: valid/invalid/corrupted signatures; modified claims; swapped proof metadata; unknown members; modified PDF; unknown issuer (no key and mismatched embedded key); untrusted and suspended issuers; expired and not-yet-valid; revoked (local and package-carried); forged and tampered lifecycle records; malformed packages (6 variants); invalid public keys (7 variants incl. off-curve and private d); duplicates (credentials, wallet, key import); persistence; corrupted and missing records; complete deletion; deterministic PDF; QR payload free of personal data; exact signing-input bytes.

## 6a. Phase 02.5 results

| Check | Result |
|-------|--------|
| `npm run validate` | pass: typecheck, lint, **43 unit tests** (incl. 300-policy NAND equivalence), build of 45 pages |
| Width + axe sweep (Chromium) | 96/96: 26 routes × 12 widths, 52 axe scans (light + dark), 17 label checks, not-found |
| Functional (Chromium, Pixel 7, Firefox, WebKit iPhone 14) | 102 passed, 0 failed, 2 skipped by design |
| Lighthouse 13.6.0 | Accessibility 1.00, Best Practices 1.00 on 4 routes; Performance not measurable (NO_NAVSTART) |
| Screenshots | 89 in `artifacts/ui/`, inspected (docs/VISUAL_QA_REPORT.md) |

See docs/VISUAL_QA_REPORT.md and docs/PERFORMANCE_REPORT.md.

## 6b. Phase 02 results

| Check | Result |
|-------|--------|
| `npm run validate` | pass (typecheck, lint, 34 unit tests, build of 44 static pages) |
| `npm run test:e2e` | 135 passed, 0 failed, 171 skipped by design (single-project sweeps + opt-in screenshots) |
| Visual review | 37 screenshots inspected; issues found and fixed: header buttons not hiding on mobile (display conflict), fieldset overflow at 320 px, palette close button overlapping, duplicate palette labels, double focus ring |
| axe | 0 serious/critical violations on 26 routes in both themes after fixing gold contrast, focusable scroll regions, label/name mismatch, nested interactive role |

## 7. Phase 01 results

| Check | Result |
|-------|--------|
| `npm run typecheck` | pass |
| `npm run lint` | pass |
| `npm test` | 3 files, 30 tests pass |
| `npm run build` | pass (static `/`) |
| `npm run test:e2e` | 8 tests pass (4 × desktop, 4 × mobile) |
| `npm run test:coverage` | 96.3 % lines, 93.5 % branches (`src/domain`, `src/lib`) |
| `npm audit --omit=dev` | 0 vulnerabilities |
