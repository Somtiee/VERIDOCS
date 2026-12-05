# Architecture

## 1. Decisions (ADR summary)

| ID | Decision | Rationale |
|----|----------|-----------|
| AD-01 | Next.js 16 App Router, TypeScript strict, statically rendered shell; all crypto and storage client-side | Offline-capable, deployable as static/edge pages, no server holds personal data |
| AD-02 | Native Web Crypto only (ECDSA P-256, SHA-256) | Standard primitives, no custom crypto, no WASM crypto dependency |
| AD-03 | RFC 8785 JCS via `canonicalize` (Apache-2.0) | Deterministic signing input for JSON |
| AD-04 | IndexedDB via `idb` (ISC) behind repository interfaces | Stores structured data and non-extractable `CryptoKey`s; swappable adapters |
| AD-05 | Zod 4 schemas at every trust boundary (import, QR, file, form) | Reject malformed input before processing |
| AD-06 | `@xyflow/react` v13 (MIT) for the policy canvas | Mature, accessible-enough, no Pro features |
| AD-07 | `pdf-lib` (MIT) for evidence reports | Pure JS, works offline |
| AD-08 | Vitest (unit/integration, Node env with native Web Crypto) + Playwright (E2E, desktop + mobile) | Fast domain tests, real-browser verification |
| AD-09 | Domain layer has no React/Next imports | Testability; enforced by lint rule in Phase 02 |
| AD-10 | System font stacks, no `next/font/google` | Builds and runs without network |
| AD-11 | Class-based dark mode with CSS variable tokens | Explicit user choice, persisted, no flash |
| AD-12 | Policy circuits are TAP-02 netlists (combinational NAND subset), evaluated locally and, optionally, taped out and evaluated on TapeOut on X Layer (2026-12-05) | Owner decision for the hackathon; chain code isolated in `src/domain/tapeout`, `src/services/tapeout.ts`, `src/client/wallet.ts`, `src/components/{wallet,policy/tapeout-panel}`; TAP-02 is Draft |
| AD-13 | Self-hosted fonts via `@fontsource-variable` (supersedes the system-font part of AD-10) | Distinctive typography with no network dependency |
| AD-14 | Route groups: `(marketing)` with site header/footer; `/app` with `AppShell` | Separate chrome, shared root layout and theme bootstrap |
| AD-15 | Native `<dialog>.showModal()` for all modals | Built-in inert background, Escape and top layer; fewer dependencies |
| AD-16 | Bundled demo seed data in `src/data/demo`, always labelled | Realistic UI before persistence exists, without passing it off as real |
| AD-17 | No UI component library; small in-house primitives + inline icons | Full control of accessibility and tokens; minimal supply chain |
| AD-18 | Motion via CSS keyframes and tokens, not an animation library | Zero bundle cost, compositor-friendly, trivially disabled under reduced motion |
| AD-19 | Charts are hand-built SVG with data-table alternatives, not a chart library | Few, simple charts; accessibility and bundle size |
| AD-20 | React Flow loaded with `next/dynamic` (`ssr: false`) only inside the policy editor; not mounted in closed dialogs | Keeps ~heavy canvas code off every other route |
| AD-21 | Verification demo packages compute structure + integrity for real and merge per-layer *labelled* simulated outcomes | Real interactions where possible without pre-empting the Phase 03 signing design |
| AD-22 | Policy editing uses an immutable tree model (`domain/policy/tree.ts`) and a logical NAND compiler (`domain/policy/nand.ts`), both unit-tested | Canvas, structured editor and simulator share one source of truth |
| AD-30 | **Phase 07:** policies are a versioned graph document (`veridocs-policy/1`), compiled through separate modules (parser → normalize → dual-rail Kleene compiler → `tap02.load` → simulate) to TAP-02 NAND netlists. AD-22's tree model and logical compiler remain only for the marketing illustrations | Unavailable evidence stays UNKNOWN; the same validating decoder that passes the official TAP-02 vectors checks every compiled circuit; policy outcomes are kept apart from the seven verification states |
| AD-24 | Services layer (`src/services/*`) orchestrates domain + repositories; components never touch IndexedDB directly | Testable in Node with fake-indexeddb; one code path for UI and tests |
| AD-25 | Separate `trust` store; nothing is trusted on creation or import | Trust is a user decision, not a side-effect of possessing a key |
| AD-26 | Per-credential signed lifecycle records instead of status lists (for now) | Works offline and travels inside packages; status lists remain an option for P05 |
| AD-27 | Packages embed the public key for convenience but verification never trusts it by itself | Portability without silent trust |
| AD-23 | Two font families (Fraunces wght + italic, Instrument Sans wght); platform monospace | Distinct identity with minimal font transfer |

## 2. Layering

```
src/
  app/                 Next.js routes (UI composition only)
    (marketing)/       11 public pages + header/footer layout
    app/               15 application routes + AppShell layout, loading, error, not-found
  components/          Reusable accessible UI components
    ui/                Button, Dialog, Toast, ResponsiveTable, states, preview labels, icons
    app-shell/         Sidebar, mobile drawer, command palette, nav model
    marketing/         Landing sections, page templates
    verification/      Layer list, verify preview, file fingerprint
    app/               Screen-level client components (issue form, verifiers, policy graph…)
  client/              Browser-only helpers (theme store); may touch localStorage
  data/demo/           Labelled synthetic seed data for previews
  design/              Design tokens (TS)
  domain/              Pure models + rules (no I/O, no React)
    credential/        Zod schemas, types, version chain rules
    verification/      States, layer results, precedence
    issuer/            Issuer + key models, trust states           (P03)
    disclosure/        Selective-disclosure models                 (P05)
    policy/            Policy graph model                          (P06)
    circuit/           Netlist model, compiler, evaluator          (P06)
  lib/
    crypto/            Web Crypto wrappers: digest, encoding, JCS, keys, sign/verify
  services/            Orchestration: issue, verify, disclose, report  (P02+)
  repositories/        Interfaces + IndexedDB / in-memory adapters     (P03)
tests/
  fixtures/            Synthetic credentials, issuers, keys (TEST ONLY)
  e2e/                 Playwright specs
```

Dependency rule: `app → components → services → (domain, lib, repositories)`; `domain` depends only on `zod` and `lib/crypto` types.

## 3. Key flows

**Issue:** form → `UnsignedCredentialSchema.parse` → optional file fingerprint (SHA-256 of bytes, local) → `canonicalBytes(credential without proof)` → `ECDSA P-256/SHA-256 sign` → attach `proof` → store in issuer log.

**Verify:** parse (structure) → recompute canonical bytes (integrity) → resolve key by `verificationMethod` thumbprint in directory (trust) → `verify` (authenticity) → status list lookup (status) → time window (validity) → `resolveOverallState` → optional PolicyEngine circuit → evidence report.

**Selective disclosure:** issuer commits salted digests of each disclosable claim; holder presents chosen disclosures; verifier recomputes digests and checks membership in the signed set.

## 4. Persistence

IndexedDB database `veridocs` (versioned migrations): `issuers`, `issuerKeys` (private keys as non-extractable `CryptoKey`), `credentials` (issued log), `wallet`, `statusLists`, `policies`, `circuits`, `verifications`, `settings`. Every store supports export (JSON, private keys excluded unless explicitly extractable) and wipe.

## 5. Runtime requirements

Secure context (HTTPS or `localhost`) for SubtleCrypto. Modern evergreen browsers per Next.js 16 support matrix (Chrome/Edge 111+, Firefox 111+, Safari 16.4+).
