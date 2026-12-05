# VERIDOCS — Permanent Project Rules

@AGENTS.md

VERIDOCS is an educational credential issuance and verification platform. Tagline: *Trust the proof, not just the document.*

## Hard constraints (never violate)

1. **Zero spending by the project.** No paid APIs, paid tiers (e.g. React Flow Pro), or services requiring a card. On-chain costs (OKB gas, tapeout fee, transistor price, processor fee in BEM) are paid only by the user's wallet for actions they confirm; the app always shows the cost first.
2. **Synthetic data only.** Fictional institutions on `.example` domains, labelled "(fictional)"/"(synthetic)". Every credential has `synthetic: true`. Never add fields for, prompt for, or accept real identity documents or government identifiers.
3. **Blockchain scope = TapeOut on X Layer only** (owner decision 2026-12-05, for the X Layer TapeOut Accelerate hackathon). Allowed: read TapeOut processors/circuits on X Layer mainnet (chain 196) via the official public RPCs, `eval` via eth_call, and — signed only by the user's own injected wallet (EIP-1193) after an explicit in-app confirmation — mint processor transistors, `tapeout` policy netlists and create a processor. Never: hold, generate or request chain keys or seed phrases; custody funds; swap/trade/bridge; put credential data, personal data or credential-derived values on chain in a transaction; add any other chain, token or contract. All chain code lives in `src/domain/tapeout`, `src/services/tapeout.ts`, `src/client/wallet.ts` and `src/components/{wallet,policy/tapeout-panel}`. "Wallet" in the credential sense remains the local credential store.
4. **Local-first data.** Credentials, documents, issuer keys and trust decisions stay in the browser. The `/app` section requires a connected wallet on X Layer (public pages, `/verify` and `/docs` do not). The only remote origins allowed are the two official X Layer RPCs (`connect-src`, asserted in `src/lib/deploy-config.test.ts`). No runtime CDN scripts or network fonts. On-chain evaluation sends only a policy's input bits and must be disclosed in the UI.
5. **No fabrication.** Never fake integrations, verification results, test results, or standards conformance. Do not claim conformance to W3C Data Integrity, VC-JOSE-COSE, SD-JWT, Bitstring Status List or TAP-02 without passing their official test suites.
6. **Standard cryptography only** via native Web Crypto (ECDSA P-256, SHA-256), RFC 8785 JCS, RFC 7638 thumbprints. Never invent algorithms or hand-roll primitives. Never use SHA-1 or HMAC for issuer proofs.
7. **Honest assurance.** A valid hash is never presented as proof of authenticity. Keep integrity, authenticity, trust, validity and policy compliance separate (docs/THREAT_MODEL.md §2).
8. **Exactly seven verification states:** VERIFIED, INVALID, UNKNOWN, EXPIRED, REVOKED, UNTRUSTED_ISSUER, INDETERMINATE — resolved only by `resolveOverallState` in `src/domain/verification/status.ts`. Policy compliance — local or evaluated on X Layer — is reported separately and never alters the state.
9. **Responsive + accessible:** WCAG 2.2 AA, ≥ 320 px without horizontal overflow, light and dark mode, states shown by icon + text + colour.

## Engineering rules

- Next.js 16 App Router: read `node_modules/next/dist/docs/` before using framework APIs (see AGENTS.md).
- `src/domain` and `src/lib` are pure TypeScript: no React, Next or DOM-storage imports.
- Validate every external input (files, QR, imports, forms) with Zod before use.
- Private keys: `extractable: false` by default. Never log key material or credential subjects.
- New dependency → must be free, OSS-licensed, offline-capable; record in docs/BUILD_ROADMAP.md and docs/RESEARCH_MANIFEST.md.
- Fixtures in `tests/fixtures/` only; TEST-ONLY keys never imported by `src/`.
- Update docs/TRACEABILITY_MATRIX.md status when a feature lands; add tests listed there.

## Interface rules (from Phase 02)

- **Label every mock.** Any screen or control not backed by real logic must render `<PreviewNotice>` / `<PreviewBadge>` with its delivery phase; assigned demo states use `VerificationStateBadge simulated`. E2E enforces this (`ROUTES_REQUIRING_PREVIEW_LABEL` in `tests/e2e/routes.ts`): update the list when a route becomes real or new.
- **No fabricated social proof or evidence:** no customer logos, usage statistics, endorsements, testimonials, or demo evidence reports.
- Demo seed data lives only in `src/data/demo` and is fictional; browser-only helpers live in `src/client`.
- Use design tokens (`bg-surface`, `text-brand-text`, …), never raw hex in components. Raw `text-gold` is decorative only in light mode; use `text-gold-text` for text.
- Modals use `components/ui/dialog.tsx` (native `<dialog>`). Transient open state must reset when a route is hidden (Next `<Activity>`).
- Don't put responsive `hidden sm:…` display classes on `Button`/`ButtonLink`; wrap them in a span.
- Fieldsets that contain flexible content need `min-w-0`.
- New routes must be added to `tests/e2e/routes.ts` so they get the width sweep and axe checks.

## Design rules (mandatory, from Phase 02.5)

Every phase must preserve the VERIDOCS design system (docs/DESIGN_SYSTEM.md, docs/UI_COMPONENTS.md). Before declaring a phase GO:

1. **Tokens only.** Use semantic tokens and utilities (`bg-surface-raised`, `text-brand-text`, `display-lg`, `label-caps`, `digest`, `shadow-md`, `rounded-lg`). No raw hex, no new font families, no gradients/orbs/glow/glass stacks.
2. **Reuse components.** Use `Dialog` (variants incl. `sheet`/`fullscreen`), `Menu`, `Tabs`/`Segmented`, `BarChart`/`ProportionBar`, state components, `VerificationStateBadge`, `EvidencePanel`. A new primitive must be added to docs/UI_COMPONENTS.md.
3. **Light and dark.** Every new surface is checked in both themes (axe runs both).
4. **Mobile, tablet, desktop.** No page-level horizontal overflow at 320–1920px; grids declare `grid-cols-1` as their base; 44px touch targets; 16px inputs on phones; primary app sections reachable from the bottom nav; wide tools need a mobile alternative (see the policy editor's structured view).
5. **States.** Every async or data view has loading, empty, error and success states.
6. **Accessibility.** WCAG 2.2 AA: semantic HTML, labels, visible focus, APG patterns for menus/tabs/dialogs/comboboxes, chart data tables, keyboard alternatives for any drag or canvas interaction, `prefers-reduced-motion`.
7. **Motion.** CSS tokens only; communicate state; never gate content behind animation; no scroll-triggered reveals.
8. **Honesty.** Label live vs simulated per result; never show fabricated customers, statistics, certifications or evidence.
9. **Tests.** Add new routes to `tests/e2e/routes.ts` (12-width sweep + axe light/dark); add functional E2E for new flows in the cross-browser suites; recapture affected screenshots (`SCREENSHOTS=1 npx playwright test screenshots --project=desktop-chromium`) and inspect them visually, not just generate them.
10. **Performance.** Lazy-load heavy client libraries (React Flow is `next/dynamic`); re-measure with `scripts/measure-performance.mjs` when bundles change.

## CSV & reporting rules (from Phase 04)

- CSV encoding/decoding only through `src/lib/csv.ts`. Cells that start with `=`, `+`, `-`, `@`, tab or carriage return are prefixed with `'` and quoted: this is enforced in tests and must never be bypassed in exports.
- Dashboard figures must come from `src/services/dashboard.ts` snapshots (real records). No hard-coded counts, no demo data presented as real.
- Verification events go through `recordVerification` so the activity log and dashboard reflect reality. Mutating operations (issue, trust change, wallet add/remove) call `recordEvent` with a precise `kind` and `refs`.
- Reports: JSON and PDF only via `src/services/reports.ts`. Every report has a stable `urn:uuid` id, input fingerprints, and the standard limitations block.

## PrivacyPass rules (from Phase 06)

- Selective disclosure follows docs/PRIVACY_PASS.md (`veridocs-sd/1`) exactly: JCS leaf data, RFC 9162 tree (0x00/0x01), 16-byte CSPRNG salts, root signed via `signDocument`. Any change needs a new `sdVersion`, an updated test vector, and updated docs.
- Never call it zero-knowledge or unlinkable. Always show the correlation and holder-identity limits (`SD_LIMITATIONS`).
- Presentations must never carry undisclosed values or salts. Holder salts stay in the `commitments` store. Log attribute names, never values.
- Missing or stale revocation evidence is `unavailable` (INDETERMINATE), never a pass. Required-attribute policy never alters the state.

## TapeOut / X Layer rules (from the 2026-12-05 integration)

- Addresses, selectors and fees in `src/domain/tapeout/contracts.ts` must be verified on chain (read-only) before change; record evidence in docs/TAPEOUT_INTEGRATION.md.
- Every write is simulated (`simulateContract`) first, then confirmed in an in-app dialog stating the call, cost and permanence, then signed in the user's wallet. Approvals are for the exact amount, never unlimited.
- Never submit a netlist that fails `tap02.load`. Re-read the stored netlist after tapeout and compare bytes.
- Chain results are labelled "On-chain · X Layer" with processor, circuit id and block; they are evidence about the policy circuit only.
- E2E never touches the live chain: `tests/e2e/fixtures.ts` injects a mock wallet and stubs the RPC. Live checks: `scripts/xlayer-crosscheck.mjs`.

## PolicyEngine rules (from Phase 07)

- Policies are `veridocs-policy/1` (strict schema, `src/domain/policy/schema.ts`). New condition types or fields need a new format version, docs/CIRCUIT_SPEC.md and tests.
- Pipeline stays split: parser → normalize → compiler → `tap02.load` validation → simulate / truth table → evidence → explain → report. Circuits are NAND-only, `nState = 0`, outputs last.
- Three-valued (Kleene) dual-rail inputs. Unavailable evidence is UNKNOWN, never TRUE. Never apply complement laws in normalization.
- Policy outcomes are SATISFIED / NOT_SATISFIED / UNRESOLVED and never alter the verification state. The circuit consumes engine results and must not claim to verify anything.
- Compatibility wording: "TAP-02 netlist (Draft), combinational NAND subset; decoder passes the official vectors at commit `527477ec`". Never claim full TAP-02 conformance. Keep the limits in `POLICY_LIMITS` / `TRUTH_TABLE_LIMITS` / `LOCAL_LIMITS`.
- Policies cross screens only via `stashPolicyHandoff` and are re-validated on receipt. Saved policies go through `src/services/policies.ts`.

## Crypto & data rules (from Phase 03)

- Keys: P-256, generated **non-extractable**; never export, log or package private keys. Public keys only as strict JWK.
- Never trust a key implicitly: new and imported keys are `untrusted` in the separate trust registry until the user decides.
- Sign and verify only via `domain/credential/envelope.ts` (signing input = JCS of the document with proof minus proofValue). Verify the object **as received**.
- Schemas are strict; do not add fields without updating docs/CREDENTIAL_SCHEMA.md and the tests.
- QR payloads carry only the opaque reference in the URL fragment: no personal data.
- All IndexedDB access goes through `src/repositories/db.ts` (validated reads); UI goes through `src/services/*`.
- **React Compiler:** never use non-null assertions (`x!.y`) on nullable state inside closures; the compiler may read the dependency during render. Capture and guard instead.

## Commands

- `npm run dev` — dev server (Turbopack)
- `npm run validate` — typecheck + lint + unit tests + build (must be green)
- `npm run test:e2e` — Playwright on port 3217 (Chromium desktop sweep + Chromium/Firefox/WebKit functional suites); requires a prior build
- `SCREENSHOTS=1 npx playwright test screenshots --project=desktop-chromium` — visual review captures
- `npm run test:coverage` — coverage for `src/domain` and `src/lib`

## Phase gate

Each phase ends with a report: decisions, research, dependencies, security assumptions, limitations, files, test results, GO/NO-GO. **Never declare GO if any required check failed.** Roadmap: docs/BUILD_ROADMAP.md.
