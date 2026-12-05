# Prompt 06B — Completion report

Date: 2026-12-04. Scope: the outstanding in-scope work of Phases 05, 08, 09 and 10 plus deferred items (Prompt 06B, PARTs 01–14). Nothing was deployed, published, pushed or committed.

Evidence is in docs/TEST_EVIDENCE.md, docs/TRACEABILITY_MATRIX.md, docs/FEATURE_MATRIX.md and docs/PERFORMANCE_REPORT.md.

## 1. Features completed

- **QR scanning.**
  - Camera scanning: `BarcodeDetector` where available, lazy jsQR fallback, device selection, front/rear camera, 200 ms decode loop, stream stopped on close, hidden tab or unmount.
  - Image upload (≤ 10 MB, downscaled to 1280 px) and typed references.
  - Non-reference payloads are shown as inert text.
- **Lifecycle.**
  - Signed status lists (`veridocs-status-list/1`): publish, import and export, with signature, issuer, version-rollback and freshness checks.
  - Report evidence distinguishes current, stale, invalid and none; stale or invalid lists give INDETERMINATE.
  - Expiry and status-list notifications with preferences (7–90 days, by kind) and history (read, clear). Checked only while the app is open.
- **Organisations.** Create, edit (unique names), switch (a view filter, never tenancy), safe delete with an impact summary in one transaction, and public-only export.
- **Persistence.**
  - IndexedDB v5 with a tested v4→v5 migration, quota errors, and corrupted-record reporting.
  - Validated backup/restore (`veridocs-backup/1`): merge or replace, all-or-nothing, no private keys, integrity digest.
  - All-store wipe.
- **Issuer directory.** Import (`veridocs-issuer-directory/1`, dry-run plan, conflicts reported, always untrusted) and export.
- **PrivacyPass holder binding.** `veridocs-sd-presentation/2`: holder keys, issuer-signed bindings, verifier challenges, holder proofs and local replay detection. See §5.
- **Guided demo.** 11 steps on the real engines. See §8.
- **Docs portal.** 20 articles. See §9.
- **Security & Data Center.** See §10.
- **Landing hero preview.** Real in-memory signing, verification and revocation with an ephemeral non-extractable key.
- **Hardening.**
  - CSP and security headers.
  - Real 404s for unknown docs and policy templates (`src/proxy.ts`).
  - Root and marketing error boundaries.
- **Repository files.** LICENSE (MIT), SECURITY.md, .env.example, docs/DEPLOYMENT.md, docs/KNOWN_LIMITATIONS.md, docs/FEATURE_MATRIX.md, docs/TEST_EVIDENCE.md.

## 2. Deferred features resolved

| Deferred item | Resolution |
| --- | --- |
| T-07 replay of PrivacyPass presentations | Holder-bound `/2` presentations; replay detected in the verifying browser (local scope stated) |
| Camera QR scanning (P05) | Implemented and tested (image decode in 4 browser projects; fake-camera stream lifecycle in Chromium) |
| Status-list option (P05) | Implemented (signed lists, freshness) |
| Expiry notifications (P05) | Implemented (in-app, while open) |
| Persistence hardening / multi-org / directory import (P08) | Implemented |
| Docs, guided demo, Security & Data Center (P09) | Implemented |
| CSP, hard 404s (P10) | Implemented; strict `script-src` measured as incompatible (documented partial) |

## 3. Bugs fixed

1. **Credentials row menu clipped inside cards.** `Menu` now uses the native Popover API (top layer, fixed position from the trigger rect, clamped to the viewport, flips up, follows scroll/resize). No z-index.
2. **"Delete all local data" could hang indefinitely.** `deleteDatabase` was blocked by any connection that did not close; reproduced under E2E load. Two fixes:
   - The `versionchange` handler now closes the connection that received the event.
   - Deletion clears every store in one transaction, which other connections cannot block.
3. **`/demo` horizontal overflow on phones.** Absolutely positioned `sr-only` labels escaped the scrolling step strip, so mobile browsers zoomed out and taps missed. Fixes:
   - Every `overflow-x-auto` container is now `relative`.
   - Long non-wrapping button labels were shortened.
   - Overflow is now asserted after every guided-demo step, at the device width and at 320 px.
4. **Soft 404s.** Unknown docs slugs and policy templates returned HTTP 200; they now return 404.
5. **Mobile form inputs.** The credentials filter inputs were 40 px high with 14 px text; they are now 44 px with 16 px text on phones.
6. **Filtered empty state.** The credentials list had no message when filters matched nothing; it now shows "No credentials match" with "Clear filters". There is also an organisation-specific empty state.
7. **Stale copy.** Docs claimed "per-request nonces", and the security page said features "arrive in Phase 03/10". Both were corrected to match what ships.
8. **Duplicate command-palette entry** for Organisations removed.
9. **Mount-only effect** in the package verifier documented (lint warning resolved without changing behaviour).

## 4. Security improvements

- **CSP.** Every source is pinned to `'self'`; `object-src 'none'`, `frame-ancestors 'none'`, `base-uri`/`form-action 'self'`, `connect-src 'self'`; no wildcards.
  - `script-src` keeps `'unsafe-inline'`. With a strict `script-src 'self'` plus SRI, a measurement found 16–26 violations per route and no hydration; the shipped policy has 0 violations and hydrates on 8/8 routes.
  - Nonces were rejected because they force dynamic rendering.
- **Other headers.** HSTS, CORP, COOP, X-Frame-Options, Permissions-Policy (`camera=(self)` only).
- **Imports.** Backup, directory and status-list imports use strict schemas, size and count limits, and recomputed thumbprints; imported issuers stay untrusted.
- **Keys.** Private keys never appear in backups, organisation exports or directory exports (unit-tested and asserted in E2E). Holder keys are non-extractable, and storage refuses extractable ones.
- **QR.** Foreign URLs are never opened (E2E asserts no request is sent to that host); camera frames are never stored or sent; every track stops on close (E2E).
- **Audits and scans.** `npm audit`: 0 vulnerabilities. The secret scan was clean. No `console.log` in `src`.
- **Threat model.** Updated: T-05, T-07, T-10, T-12, T-14, T-18, T-19 and T-20 revised; T-42 to T-46 added.

## 5. PrivacyPass replay protection

`src/domain/privacy/holder.ts` and docs/PRIVACY_PASS.md §9.1:

- **Holder key.** P-256, non-extractable.
- **Binding.** The issuer signs `VeridocsHolderBinding` (commitment id and root → holder JWK).
- **Challenge.** The verifier creates `veridocs-challenge/1`: a 16-byte CSPRNG nonce, `verifierId`, and a 10-minute expiry.
- **Holder proof.** The holder signs the JCS of the commitment, the exact disclosures, the challenge, the verifier id, the binding id and the validity window.
- **Verification.** The verifier runs the existing layers, then checks the binding, holder key, holder signature, verifier id and timestamps. Finally it consumes the challenge atomically in IndexedDB.
- **Result codes.** `HOLDER_BOUND`, `CHALLENGE_REUSED`, `VERIFIER_MISMATCH`, `CHALLENGE_EXPIRED` and others.
- **Scope.**
  - `/1` presentations still verify and are labelled not holder-bound.
  - "Require holder binding" is a policy and never changes the state.
  - **Replay detection is local to the verifying browser.** No global claim is made, and the result never claims legal identity.
- **Tests.**
  - 13 unit tests (valid, reuse, expiry, wrong verifier, unknown challenge, bad holder signature, modified attributes, key mismatch, foreign binding, invalid issuer signature, untrusted issuer, legacy, challenge format).
  - E2E: `journey.spec.ts` (VERIFIED and holder-bound, then the same file reported as a replay) and `guided-demo.spec.ts` step 7.

## 6. Organisation management

`/app/organizations` and the shell `OrgSwitcher`. Services: `src/services/organizations.ts` and `scope.ts`.

- The active organisation is stored in localStorage.
- Credentials, policies, activity and dashboard are filtered by it.
- Deleting an organisation cascades in one transaction, after an impact dialog.
- Exports carry public data only (`privateKeysIncluded: false`).
- Organisations are stated everywhere as a view filter, not a security boundary.
- Tests: unit tests in `persistence.test.ts`; E2E in `journey.spec.ts` (two organisations, switch, filtered list, back to all).

## 7. QR scanning

`src/client/qr-decode.ts`, `src/components/local/qr-scanner.tsx`, used on `/verify` and `/app/verify`.

- Camera errors are classified (permission, none, in use, insecure, unsupported) with an alternative offered.
- Payloads are classified by `classifyQrPayload`, and only an opaque reference is resolved.
- Tests (E2E):
  - `qr-scan.spec.ts`: reference decoded from a generated QR image, foreign link shown inert with no request sent, image without a code.
  - `qr-camera.spec.ts`: Chromium fake device; the stream goes live in the dialog and every track ends on close.
- A physical camera was **not** tested (see §16).

## 8. Guided demo

`/demo` with `src/services/guided-demo.ts` and `src/components/marketing/guided-demo.tsx`.

- The 11 steps: create institution, issue, inspect, verify, tamper, disclose, holder-bound challenge and replay, choose policy, compile and evaluate the circuit, revoke and re-verify, download the PDF report.
- The demo runs in its own fictional workspace, which can be reset from the Data Center.
- Accessibility: progress bar, focus moved to each step heading, live results region.
- Tests: 2 unit tests; E2E in 4 browser projects asserting the states VERIFIED, INVALID and REVOKED, the replay, a policy outcome, the PDF, and no overflow.

## 9. Developer documentation

- `/docs` with 20 articles (`src/content/docs.ts`) in 5 groups.
- Sticky sidebar, and a mobile "Browse docs" sheet.
- Client-side search; table of contents (inline below xl, sticky at xl and up); previous/next links.
- Token-based syntax highlighting with a copy button.
- Three playgrounds: RFC 8785 JCS with SHA-256, QR payload classification, and `resolveOverallState`.
- Pages are statically generated, and unknown slugs return 404.
- Covered by the width sweep and axe checks (index plus 3 articles).

## 10. Security & Data Center

`/app/settings`:

- key inventory (issuer and holder keys, with "exists only in this browser");
- storage estimate;
- backup export;
- validated restore (merge or replace dialog; a tampered file is rejected and nothing changes, as E2E asserts);
- guided-demo reset;
- notification settings;
- data inventory and wipe;
- security, privacy and limitations text with links.

## 11. UI/UX improvements

- Menus render in the top layer and are never clipped.
- Notifications are a real modal sheet.
- The organisation switcher is in the sidebar and the More sheet.
- Credentials list: filtered and organisation empty states; 44 px, 16 px filter inputs on phones.
- Landing analytics and the policy circuit are labelled as illustrations; the landing issue form links to real signing.
- Guided-demo overflow fixed; horizontal scrollers contain their content.
- Error pages have recovery actions.
- New design-system rules: layering, horizontal scrollers, label length, honesty copy.

## 12. Mobile screenshot paths

Captured with `SCREENSHOTS=1 npx playwright test screenshots --project=desktop-chromium` (Pixel 7 viewport for mobile) and inspected visually. There are 31 light-mode mobile captures in `artifacts/ui/mobile/` and 15 dark-mode ones in `artifacts/ui/dark-mode/mobile/`. The ones most relevant to 06B:

- `artifacts/ui/mobile/verify-qr.jpg`: QR scan, image and typed-reference controls
- `artifacts/ui/mobile/guided-demo-intro.jpg`, `artifacts/ui/mobile/guided-demo-step4.jpg`
- `artifacts/ui/mobile/organizations.jpg`, `artifacts/ui/dark-mode/mobile/organizations.jpg`
- `artifacts/ui/mobile/credentials-row-menu.jpg`: the row menu, no longer clipped
- `artifacts/ui/mobile/credentials.jpg`, `artifacts/ui/mobile/credential-bottom-sheet.jpg`
- `artifacts/ui/mobile/settings.jpg`: Security and Data Center
- `artifacts/ui/mobile/docs-index.jpg`, `artifacts/ui/mobile/docs-article.jpg`
- `artifacts/ui/mobile/privacy-pass.jpg`, `artifacts/ui/mobile/wallet.jpg`
- `artifacts/ui/mobile/verify-valid.jpg`, `artifacts/ui/mobile/verify-invalid.jpg`, `artifacts/ui/mobile/verify-revoked.jpg`
- `artifacts/ui/mobile/not-found.jpg`, `artifacts/ui/mobile/error-state.jpg`
- `artifacts/ui/mobile/landing-320.jpg`, `artifacts/ui/mobile/nav-app-more-sheet.jpg`

Inspection note: in full-page captures, the fixed bottom navigation appears partway down the image. For example, see `dark-mode/mobile/organizations.jpg`. This is how Playwright stitches fixed elements into a full-page capture; on a real device the nav stays at the bottom of the viewport. The stale `credential-details.jpg` and `notifications-menu.jpg` were removed together with the screens they showed.

## 13. Actual test results

| Check | Result |
| --- | --- |
| `npm run validate` (tsc, eslint, vitest, build) | **Pass.** Exit 0; 24 files / 234 unit tests. Last run after the final source edit. |
| `npm audit`, both with and without `--omit=dev` | 0 vulnerabilities |
| E2E, both Chromium projects (incl. 12-width sweep and axe light/dark) | **Pass.** 0 failures in full run 3 |
| E2E, Firefox and WebKit functional suites | **Pass with one flake, now fixed.** Run 4: 96 passed, 1 flaky, 0 failed. The flaky WebKit test then passed 5/5 after its wait was widened. |
| E2E, PART 13 browser journey | Pass in all 4 projects (run 3; run 4 for Firefox/WebKit) |
| A single fully green four-project run | **Not achieved on this machine.** Under parallel load, Firefox and WebKit time out intermittently, and every such failure passed on re-run. |

Full run log, root-cause measurements and every test change: docs/TEST_EVIDENCE.md, "E2E run log".

Main finding: Playwright's Windows WebKit build is 25–200× slower than Chromium at IndexedDB writes and Web Crypto. For example, one write transaction takes about 85 ms against under 1 ms in Chromium, so demo seeding takes 45–65 s there.

**Test changes.** Only wait budgets changed; no assertion was removed or weakened:

- a shared `seedDemo` helper (150 s);
- default expect timeouts of 20 s for Firefox and 30 s for WebKit;
- a wider wait for the policy what-if radio.

Firefox context-teardown timeouts come from Playwright's Firefox driver and remain open.

## 14. Production build results

`npm run build` (Next.js 16.4.6, Turbopack) succeeded. Routes prerender as static or Partial Prerender; `/docs/[slug]` is generated for the 20 articles. `npm run validate` exits 0 (tsc, eslint, 24 test files / 234 unit tests, build).

## 15. Performance measurements

Lab only: `scripts/measure-performance.mjs`, Chromium, desktop and Pixel 7 at 4× CPU, median of 3. All 18 route/profile rows are within LCP ≤ 2.5 s, INP proxy ≤ 200 ms and CLS ≤ 0.1.

- Worst LCP: 1.46 s.
- Worst INP proxy: 176 ms.
- Worst CLS: 0.09 (mobile `/app/verify`).
- JS budgets were documented. Compressed JS grew to about 450–690 KB from 233 KB in Phase 02.5; this is reported as a regression, and `pdf-lib` is not lazy-loaded.

Details: docs/PERFORMANCE_REPORT.md. No field data.

## 16. Remaining limitations

See docs/KNOWN_LIMITATIONS.md. Key items:

- CSP `script-src 'unsafe-inline'`.
- Replay detection is per browser only.
- Organisations are not tenancy.
- Backups are neither encrypted nor signed.
- Notifications run only while the app is open.
- A physical camera was not tested.
- The manual accessibility audit is pending.
- The JS bundle grew.
- Lab performance only.
- Educational software, not audited.

## 17. Outstanding requirements: explicit status

| # | Requirement (Prompt 06B) | Status | Evidence |
| --- | --- | --- | --- |
| 01 | Repository reconciliation and baseline | PASS | Baseline recorded at the start of 06B; validate green |
| 02a | Real QR scanning (BarcodeDetector + OSS fallback, image, manual, permissions, cameras, cleanup, no navigation, no retention) | PASS | `qr-scan.spec.ts`, `qr-camera.spec.ts`; §7 |
| 02b | Signed status lists with import/export, signature, version, freshness; four evidence states | PASS | `persistence.test.ts`; `statusEvidence` in reports |
| 02c | Expiry notifications, preferences, history; no background claim | PASS | Notification bell (E2E), settings, unit tests |
| 02d | Renewal linkage | PASS | Version history and renewal records (P03 tests, still green) |
| 03a | Organisations: create, edit, switch, safe delete, scoping, export | PASS | `journey.spec.ts`, `persistence.test.ts` |
| 03b | Persistence: versioning, migrations, transactions, corrupted records, quota, duplicates, backup/restore, no private keys | PASS | `migration.test.ts`, `persistence.test.ts`, journey backup/restore |
| 03c | Issuer directory import/export, validated, untrusted on import | PASS | `persistence.test.ts` |
| 04 | PrivacyPass holder binding, versioned, no global replay claim | PASS | §5 |
| 05 | Guided demo (11 steps, real engines) | PASS | `guided-demo.spec.ts` (4 projects) |
| 06 | Docs portal (20 sections, sidebar, search, TOC, highlighting, copy, prev/next, mobile, playgrounds) | PASS | Routes sweep and axe; `static-ids.test.ts` |
| 07 | Security & Data Center | PASS | §10; journey |
| 08a | Credentials menu clipping (robust, no z-index) | PASS | Popover API `Menu`; journey and issuance revoke flows |
| 08b | Landing verification preview real | PASS | `live-preview.test.ts` |
| 08c | Demo wallet cards removed | PASS | `/app/wallet` uses real records only |
| 08d | Remaining preview screens connected or labelled; no TODO/FIXME | PASS | `ROUTES_REQUIRING_PREVIEW_LABEL` empty; grep clean |
| 09 | UI polish at 12 widths, screenshots inspected | PASS | 12-width sweep (320–1920 px) without overflow, plus axe in light and dark mode; screenshots inspected (§12) |
| 10a | Restrictive CSP compatible with Next 16 / Vercel, no wildcard | PASS (partial: `script-src 'unsafe-inline'`, measured and documented) | §4; DEPLOYMENT.md |
| 10b | Headers, input limits, safe errors, 404s, not-found states, error boundaries, logging | PASS | `smoke.spec.ts`; §3 |
| 10c | Dependency review | PASS | `npm audit` 0 |
| 10d | Lazy-loading and performance budgets, measured | PASS (with a reported bundle-growth regression) | PERFORMANCE_REPORT.md |
| 11a | Automated and interaction accessibility checks | PASS | axe in both themes on every route; keyboard and modal E2E |
| 11b | Manual / assistive-technology audit | BLOCKED: needs a human screen-reader review, documented as pending and not fabricated | ACCESSIBILITY.md |
| 12 | README, LICENSE, SECURITY, .env.example, deployment docs, secret scan; no deploy | PASS (the LICENSE holder and choice need the owner's confirmation) | Repository root; TEST_EVIDENCE.md |
| 13 | Full regression including the browser journey | PASS with a caveat: every test passes, but no single four-project run was fully green, because of intermittent Firefox/WebKit timeouts under load | §13; TEST_EVIDENCE.md run log |
| 14 | Docs and traceability updated; final report | PASS | This file and the docs listed |

## 18. GO / NO-GO for Prompt 07

**GO for Prompt 07, with three items carried open.** None of them is a failed required check.

**Why GO:**

- Validation passed: typecheck, lint, 234 unit tests and the production build.
- npm audit is clean.
- Both Chromium projects have zero E2E failures, including the width sweep and axe checks in both themes.
- Every Firefox and WebKit test passes. The one flake had a measured cause, was fixed, and was stress-tested 5/5.
- Every PART of 06B is PASS except 11b, and no constraint was relaxed.

**Carried open, and not to be described as done:**

1. **11b, manual assistive-technology audit: BLOCKED.** It needs a human tester; it was not performed and is not claimed.
2. **10a, CSP: partial.** `script-src` keeps `'unsafe-inline'` because the strict policy measurably breaks hydration. This is documented in DEPLOYMENT.md and KNOWN_LIMITATIONS.md.
3. **E2E stability.** On this 4-core machine, no single four-project run was fully green: Firefox and WebKit time out intermittently under load. A CI run (which uses `retries: 2`) or a faster machine should confirm a clean run.

If the project owner treats the manual audit or a single fully green run as a hard gate for Prompt 07, the answer is NO-GO until those are done.
