# Requirements Traceability Matrix

Links every feature to its phase, acceptance criteria and required tests. Update **Status** at each phase gate. Test IDs: `U-` unit, `P-` property, `E-` E2E, `A-` axe. Phase numbers follow the renumbered roadmap (docs/BUILD_ROADMAP.md).

**UI status legend:** *Real* = backed by working logic; *Preview* = interface exists and is labelled simulated; *Planned* = not built.

## Foundation and interface

| Req | Feature | Phase | Acceptance | Tests | Status |
|-----|---------|-------|------------|-------|--------|
| F-00a | Verification state model + precedence | P01 | G-4 | U `src/domain/verification/status.test.ts` | Done |
| F-00b | SHA-256, JCS, base64url | P01 | M3-1 (partial) | U `src/lib/crypto/crypto-foundation.test.ts` | Done |
| F-00c | Credential schema `veridocs-vc/1` | P01 | G-3 | U `src/domain/credential/schema.test.ts` | Done (proof frozen P03) |
| F-00d | Policy expression evaluator + NAND cost | P02 | M10-1 (oracle) | U `src/domain/policy/expression.test.ts` | Done |
| F-UI-01 | Brand: logo, mark, favicon, tokens, fonts | P02 | UI-1 | E `smoke.spec.ts` (assets served) | Done |
| F-UI-02 | 11 public pages incl. landing sections | P02 | UI-2, UI-3 | E `routes.spec.ts` (5 widths), `smoke.spec.ts` | Done |
| F-UI-03 | Landing verification preview | P02 → 06B | UI-4 | U `src/services/live-preview.test.ts`; E `features.spec.ts` tamper + file digest | Done: real ephemeral P-256 signing, verification and revocation in memory (06B) |
| F-UI-04 | App shell: collapsible sidebar, mobile drawer, command palette, theme | P02 | UI-5, UI-6, G-7 | E `navigation.spec.ts` | Done |
| F-UI-05 | Accessible modal dialogs | P02 | UI-6 | E `navigation.spec.ts` (`:modal`, focus, Esc) | Done |
| F-UI-06 | Loading / empty / error / success states | P02 | UI-7 | E `features.spec.ts` (empty, success), `loading.tsx`, `error.tsx` | Done |
| F-UI-07 | Responsive tables | P02 | UI-8 | E `routes.spec.ts` overflow sweep | Done |
| F-UI-08 | Mock-feature labelling | P02 → 06B | UI-9 | E `routes.spec.ts` "labels simulated features" | Done; 06B removed the remaining mocks (`ROUTES_REQUIRING_PREVIEW_LABEL` empty) |
| F-UI-09 | No egress while browsing | P02 | G-1 | E `features.spec.ts` "no request leaves the origin" | Done |
| F-00e | NAND compiler + simulator (logical) | P02.5 | M10-1 | U `src/domain/policy/nand.test.ts` (300 random policies × 16 inputs) | Done |
| F-00g | Organisations, issuer keys, persistence (IndexedDB) | P03 | M14-1 | U persistence, corrupted and missing records | Done |
| F-00f | Editable policy tree | P02.5 | M9-1 | U `src/domain/policy/tree.test.ts` | Done |
| F-00h | CSV with formula injection protection | P04 | G-1 | U `src/lib/csv.test.ts` (9 tests) | Done |
| F-00i | Activity log + dashboard snapshot (real) | P04 | M11-1 | U `src/services/batch.test.ts` activity + reports | Done |
| F-UI-10 | Design system v2, brand v2, social image | P02.5 | UI-1, D-1 | E `smoke.spec.ts` | Done |
| F-UI-11 | Landing v2 (10 sections) | P02.5 | D-2 | E `smoke`, `features` (tamper), routes sweep | Done |
| F-UI-12 | App shell v2: breadcrumbs, org switcher, notifications, bottom nav, More sheet | P02.5 → 06B | D-3, D-5 | E `navigation.spec.ts`, `journey.spec.ts` | Done; org switcher and notification history real (06B) |
| F-UI-13 | Verification workspace + demo report | P02.5 | D-4 | E `features.spec.ts` (5 packages, report) | Done: real verification is F-02; Teaching scenarios are labelled simulated (report notice "SIMULATED DEMO") |
| F-UI-14 | Credential management v2 | P02.5 → 06B | D-4 | E `features.spec.ts` (real records: search, state filter, empty, drawer) | Done: real local records only (demo records removed 06B) |
| F-UI-15 | PolicyEngine editor + circuit explorer | P02.5 → P07 | D-6 | E `policy-engine.spec.ts` | Done (rebuilt and saving added in P07) |
| F-UI-16 | 12-width sweep, 3 engines, axe light/dark | P02.5 | G-5, G-6 | `routes.spec.ts`, projects in `playwright.config.ts` | Done |
| F-19 | Accessibility AA (automated) | P02 → 06B | G-5 | A `routes.spec.ts` (every route in `routes.ts` × 2 themes) | Automated pass; **manual screen-reader audit pending** (not performed) |

## Modules

| Req | Feature | Phase | Acceptance | Required tests | Threats | UI today |
|-----|---------|-------|------------|----------------|---------|----------|
| F-01 | M1 Credential issuance (5 templates, PDF, signing) | P03 | M1-1, M1-2 | U `services/credentials.test.ts` (issuance, templates, duplicates); E `issuance.spec.ts` | T-01, T-17, T-24 | **Real**: `/app/issue` |
| F-02 | M2 Issuer signature verification | P03 | M2-1, M2-2 | U valid/invalid/corrupted signature, modified claims, swapped proof metadata, unknown member; E tampered package | T-01, T-02, T-21, T-26 | **Real**: `/app/verify`, `/verify` (Signed package) |
| F-03 | M3 Document fingerprinting (non-circular) | P03 | M3-1, M3-2 | U deterministic PDF, modified PDF → DOCUMENT_MISMATCH; E modified PDF | T-11 | **Real** |
| F-04 | M4 QR verification (opaque references) | P03 / 06B (camera + image scan) | M4-1, M4-2 | U payload has no personal data; E `/verify#ref=` resolves, fresh browser cannot; E `qr-scan.spec.ts` (image decode, foreign link inert, no code), `qr-camera.spec.ts` (fake device; every track stops) | T-10, T-23 | **Real**: camera (BarcodeDetector / jsQR), image upload, typed reference |
| F-05 | M5 Credential wallet | P03 (pulled forward) | M5-1 | U duplicates, malformed import; E add/verify/remove | T-14 | **Real**: `/app/wallet` (demo cards removed 06B) |
| F-06 | M6 Expiry, revocation, status lists, notifications | P03 / 06B | M6-1, M6-2 | U EXPIRED, NOT_YET_VALID, REVOKED, forged records ignored; U `src/services/persistence.test.ts` (status list publish/import/stale/invalid/rollback, notifications); E revoke via UI, `journey.spec.ts` | T-05, T-06, T-22, T-45 | **Real**: signed records + signed status lists (import/export, freshness), expiry notifications while the app is open |
| F-07 | M7 Version history | P03 (pulled forward) | M7-1 | U renewal links v1→v2, SUPERSEDED | – | **Real** (Credentials → Version history) |
| F-08 | M8 PrivacyPass + holder binding | P06 / 06B | M8-1, M8-2, PP-1…PP-9 | U `merkle.test.ts` (7), `disclosure.test.ts` (26), `holder.test.ts` (13), `src/services/privacy-pass.test.ts` (6); E `privacy-pass.spec.ts` (3), `journey.spec.ts` (holder-bound + replay) | T-07, T-08, T-31…T-36, T-46 | **Real**; `/2` holder-bound presentations with local replay detection (06B) |
| F-09 | M9 PolicyEngine builder | P07 | M9-1, PE-1…PE-8 | U `src/domain/policy/engine.test.ts` (parser, normalizer, negative/limit cases), `edit.test.ts` (connection refusal, cycles), `src/services/policies.test.ts` (save/load/delete, corrupted record, v3→v4 migration, reports, revocation demo); E `policy-engine.spec.ts` (demo, Kleene simulation, cycle refusal, import/export, verifier integration; four browser projects) | T-37…T-41 | **Real** P07 (prompt 07): `/app/policies`, `/app/policies/[template]`, `/app/policies/editor`, `/app/policies/demo`; policy panel on `/app/verify` and `/app/privacy-pass/verify` |
| F-10 | M10 Circuit compile & simulate | P07 | M10-1, M10-2 | U `src/domain/circuit/tap02.test.ts` (all official TAP-02 vectors, bounds); P exhaustive 3ⁿ equivalence for 5 templates + 300 random DAG policies, monotonicity; E explorer step/run/download | T-09, T-38 | **Real** P07: `/app/circuits` (TAP-02 NAND netlist, gate list, diagram, truth table, downloads) |
| F-11 | M11 Organization dashboard | P04 | M11-1 | `services/dashboard.ts` snapshot (unit), `verification-ux.spec.ts` dashboard totals | – | **Real**: `/app` computed from local records |
| F-12 | M12 Bulk verification + bulk issuance | P04 | M12-1 | U `services/batch.test.ts`, E `verification-ux.spec.ts` batch + bulk | T-11 | **Real**: `/app/bulk-verify`, `/app/bulk-issue` |
| F-13 | M13 Evidence reports (PDF + JSON) | P04 | M13-1 | U `services/batch.test.ts` reports, E `verification-ux.spec.ts` downloads | T-16 | **Real**: `/app/reports`, report actions on every result screen |
| F-14 | M14 Trusted issuer directory + separate trust registry | P03 (pulled forward) | M14-1, M14-2 | U untrusted by default, suspend, import validation, public-only export; E create → trust | T-02–T-04, T-25 | **Real**: `/app/issuers` |
| F-15 | M15 Developer documentation | 06B | M15-1 | E `routes.spec.ts` (/docs + 3 articles × 12 widths, axe), `static-ids.test.ts` | – | **Real**: 20 articles, sidebar, search, TOC, highlighting, copy, prev/next, mobile sheet, 3 playgrounds |
| F-16 | M16 Guided demo | 06B | M16-1 | U `src/services/guided-demo.test.ts`; E `guided-demo.spec.ts` (all 11 steps, 4 browser projects) | – | **Real**: 11 steps on the real engines, isolated demo workspace, reset |
| F-17 | M17 Security & Data Center | P03 / 06B | M17-1, M17-2 | U deletion, backup/restore/tamper (`persistence.test.ts`), v4→v5 migration; E `journey.spec.ts` (backup → wipe → restore, tampered rejected) | T-14, T-18, T-42 | **Real**: key inventory, storage estimate, backup/restore (no private keys), demo reset, deletion |
| F-18 | Offline / no egress | P02–P10 | G-1, G-2 | E-no-egress | T-13 | Asserted for browsing |
| F-20 | CSP + headers + hard 404s | 06B | G-8 | `scripts/csp-check.mjs` (0 violations, hydrated, 8 routes); E `smoke.spec.ts` headers + 404 status | T-12, T-20 | **Partial**: CSP with `script-src 'unsafe-inline'` (documented); hard 404s via `src/proxy.ts` |
| F-21 | Organisations: create, edit, switch, safe delete, export | 06B | — | U `persistence.test.ts` (scope, cascade, export); E `journey.spec.ts` (create two, switch, filter) | T-44 | **Real**: `/app/organizations`, switcher (view filter, not tenancy) |
| F-22 | Issuer directory import/export | 06B | M14-2 | U `persistence.test.ts` (dry-run plan, conflicts, untrusted import, invalid files) | T-43 | **Real**: `/app/issuers` |
| F-23 | Persistence hardening (v5, migrations, quota, corrupted records) | 06B | — | U `src/repositories/migration.test.ts`, `persistence.test.ts` | T-27, T-42 | **Real** |
| F-24 | Pre-release audit fixes (A-01…A-17) | Audit 2026-12-05 | — | E `audit.spec.ts` (AUD-01 dashboard link, AUD-02 oversize file refused, AUD-03 backup restores trust as untrusted); U `persistence.test.ts` (trust restore), `payload.test.ts` / `credentials.test.ts` (QR origin), `src/lib/deploy-config.test.ts` (vercel.json headers = next.config) | T-02, T-12 | **Real**; see docs/AUDIT_REPORT.md |
| F-25 | Static export (`npm run build:static`) | Audit 2026-12-05 | — | E full desktop-chromium suite with `E2E_STATIC=1` against `out/` | T-12 | **Real** (Chromium-verified) |
| F-26 | TapeOut on X Layer: wallet gate, tapeout, transistors, processor creation, on-chain `eval` | TapeOut 2026-12-05 | — | U `src/domain/tapeout/contracts.test.ts` (selectors, calldata round-trip, outcome mapping, log parsing, recorded mainnet eval), `src/lib/deploy-config.test.ts` (RPC origins); E `wallet.spec.ts` (gate, chain switch, no wallet, axe, panel, disconnect), `features.spec.ts` (only read-only RPC traffic); live `scripts/xlayer-crosscheck.mjs` | T-47…T-50 | **Real**; signing not covered by automated tests |
