# Build Roadmap

Each phase = one prompt. A phase ends with `npm run validate` + `npm run test:e2e` green and a GO/NO-GO report. A NO-GO blocks the next phase.

> **Prompt ≠ phase.** Prompt 03 was a design-elevation pass recorded as **Phase 02.5**, so feature phase numbers (and every “Phase NN” label in the UI) are unchanged; prompt numbers shift by one from here.
>
> **Prompt 06 delivered Phase 06 (PrivacyPass) and prompt 07 delivered Phase 07 (PolicyEngine) ahead of Phase 05**, at the user's request. Phase 05 (camera QR, status list, expiry notifications) remains next.
>
> **Renumbering (Phase 02):** Prompt 02 was dedicated to brand, design system and interface. All later phases moved back by one. UI copy and preview badges use the numbering below.

| Phase | Prompt | Scope | Modules | Exit gate | Status |
|-------|--------|-------|---------|-----------|--------|
| P01 | 01 | Foundation: research, specs, tooling, crypto primitives (digest, JCS, encoding), state model, schema | – | All checks green | ✅ Done |
| P02 | 02 | Brand, design system, 11 public pages, app shell + 15 app routes, preview labelling, responsive/a11y test sweep | UI for all | 5-width sweep, axe both themes, dialogs | ✅ Done |
| P02.5 | 03 | **Design elevation**: research of live references, brand v2, rebuilt landing (10 sections), premium app shell (breadcrumbs, org context, notifications, bottom nav, sheets), verification workspace, credential management v2, PolicyEngine editor + circuit explorer, real NAND compiler, 12-width + 3-engine + axe QA | UI for all | Full suite green, visual QA inspected | ✅ Done |
| P03 | 04 | **Crypto core & issuance** (done): P-256 keys, RFC 7638 thumbprints, sign/verify, frozen signing input, 5 templates, deterministic watermarked PDF + non-circular fingerprint, signed packages, opaque QR references, IndexedDB, issuer directory + separate trust registry, signed revocation/renewal, version history, wallet, demo seeding/deletion | M1, M2, M3 (+ M5, M6, M7, M14 pulled forward) | 31 unit + 6 E2E issuance tests in 3 engines | ✅ Done |
| P04 | 05 | **Verification experience, organisation dashboard, batch flows and reporting** (done): CSV layer with formula-injection protection; batch verification (ids/references/JSON); bulk issuance from CSV; activity log driven by real events; dashboard computed from local records; professional verification result screen with PDF preview, timeline and downloadable PDF/JSON reports (stable result ids); verification events logged. | M11, M12, M13 (pulled forward) | 93 unit tests + new verification-ux E2E across 3 engines | ✅ Done |
| P05 | 06B | **Lifecycle & QR** (done in prompt 06B): camera QR scanning (BarcodeDetector + lazy jsQR fallback, device/front-rear choice, stream cleanup), image upload, typed reference; signed status lists (`veridocs-status-list/1`) with publish/import/export, signature, version-rollback and freshness checks; expiry and status-list notifications with preferences and history (while the app is open) | M4, M6 | QR image + fake-camera E2E; status-list unit tests | ✅ Done (06B) |
| P06 | 06 | **PrivacyPass selective disclosure** (done, pulled ahead of P05): `veridocs-sd/1` salted RFC 9162 Merkle commitments, issuer-signed root envelope, signed status attestations with freshness, strict presentations, holder workspace (selection, preview, exposure summary, export), verifier workspace (import, policy, proof inspection, JSON/PDF reports), IndexedDB v3. Nonce/audience binding **deferred** (needs a holder key; documented as T-07) | M8 | 39 new unit tests + PrivacyPass E2E in four browser projects | ✅ Done |
| P07 | 07 | **PolicyEngine + circuits** (done, pulled ahead of P05): `veridocs-policy/1` schema with 8 conditions and AND/OR/NOT; parser, normalizer, dual-rail Kleene → TAP-02 NAND compiler, validating loader, simulator, truth tables, evidence mapping, explanations, JSON/PDF policy reports; editable React Flow builder (drag-and-drop, invalid/cyclic connection refusal, keyboard structured editor), 5 templates, import/export, saving (IndexedDB v4); circuit explorer; verifier integration; revocation demo. TAP-02 decoder passes every official vector (commit `527477ec`) | M9, M10 | Exhaustive equivalence (3ⁿ) + 300 random DAGs, all TAP-02 vectors, policy-engine E2E in four browser projects | ✅ Done |
| P08 | 06B | **Persistence & organisations** (done in prompt 06B): IndexedDB v5 with v4→v5 migration, quota errors, corrupted-record reporting, atomic cascades; organisations create/edit/switch/safe-delete/export (view filter, not tenancy); issuer directory import (dry-run plan, untrusted) and export; validated backup/restore without private keys; holder binding (`veridocs-sd-presentation/2`, T-07) | remaining M14, M8 | Migration + persistence unit tests, journey E2E | ✅ Done (06B) |
| P09 | 06B | **Experience** (done in prompt 06B): 20-article docs portal (search, TOC, highlighting, copy, prev/next, mobile sheet, 3 playgrounds); 11-step guided demo on the real engines; Security & Data Center; real landing preview; all remaining mocks removed | M15, M16, M17 | Guided-demo E2E in four projects, backup/restore E2E | ✅ Done (06B) |
| P10 | 06B | **Hardening** (prompt 06B): CSP + security headers (script-src keeps `'unsafe-inline'`, measured and documented), hard 404s via `src/proxy.ts`, root/marketing error boundaries, `npm audit` 0, secret scan, threat-model review (T-42…T-46), lab performance re-measured, LICENSE/SECURITY/.env.example/DEPLOYMENT | all | CSP active (partial), release checklist in DEPLOYMENT.md | ✅ Done (06B), with documented partials: strict script-src, manual a11y audit pending |

## Dependencies

| Package | Licence | Phase | Purpose | Status |
|---------|---------|-------|---------|--------|
| `@fontsource-variable/fraunces`, `/instrument-sans` 5.3 | OFL-1.1 | P02 | Self-hosted brand typography (no network fonts); wght axis + Fraunces italic only | Installed |
| `@fontsource-variable/jetbrains-mono` | OFL-1.1 | P02 | — | **Removed in P02.5** (digests use the platform monospace) |
| `@axe-core/playwright` 4.14 (`axe-core`) | MPL-2.0 | P02 (pulled forward from P10) | Accessibility checks | Installed (dev) |
| `qrcode-generator` 2.0.4 | MIT | P03 | QR encoding (vector modules in PDF and SVG) | Installed |
| `jsqr` 1.4.0 | Apache-2.0 (verified in installed package) | 06B | QR decode fallback, lazy-loaded | Added |
| `viem` 2.58.10 | MIT | TapeOut | X Layer reads (`eth_call`), ABI encoding, EIP-1193 wallet writes; ships the `xLayer` chain definition. Free, no API key | Added |

Any new dependency must be free, OSS-licensed, offline-capable, and recorded here and in RESEARCH_MANIFEST.
