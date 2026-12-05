# Feature matrix

Status after the pre-release audit (2026-12-05; per-requirement PASS/FAIL/BLOCKED in docs/AUDIT_REPORT.md §6). **Real** means backed by working logic and tests. **Labelled** means intentionally illustrative and marked as such in the UI. **Out of scope** means permanently excluded by the project constraints. Tests are listed in docs/TRACEABILITY_MATRIX.md.

| Area | Feature | Status | Where |
| --- | --- | --- | --- |
| Issuance | 5 templates, P-256 signing, deterministic PDF, signed packages, bulk CSV issuance | Real | `/app/issue`, `/app/bulk-issue` |
| Verification | Signed package, typed reference, QR reference link, PDF + package, JSON structure check, batch | Real | `/verify`, `/app/verify`, `/app/bulk-verify` |
| Verification | Seven states via `resolveOverallState`, evidence panel, PDF/JSON reports | Real | all result screens, `/app/reports` |
| Verification | Teaching scenarios (simulated outcomes for learning) | Labelled | `/app/verify` → Teaching scenarios |
| QR | Camera scanning (BarcodeDetector, jsQR fallback), front/rear camera, device choice, stream cleanup; tested with Chromium's fake camera only | Real | `/verify`, `/app/verify` |
| QR | Image upload scanning, typed reference, foreign URLs shown inert | Real | same |
| Lifecycle | Signed revocation/renewal records, version history | Real | `/app/credentials` |
| Lifecycle | Signed status lists: publish, import, export, signature + version + freshness | Real | `/app/issuers` |
| Lifecycle | Expiry/status notifications with preferences and history (while the app is open) | Real | bell in app shell, `/app/settings` |
| Trust | Issuer directory with separate trust registry; untrusted by default | Real | `/app/issuers` |
| Trust | Directory import (dry-run plan, untrusted) / export | Real | `/app/issuers` |
| Organisations | Create, edit, switch (view filter), safe delete, export | Real | `/app/organizations`, switcher |
| Wallet | Local credential store; add, re-verify, remove | Real | `/app/wallet` |
| PrivacyPass | Selective disclosure (`veridocs-sd/1`), proofs, reports | Real | `/app/privacy-pass`, `/app/privacy-pass/verify` |
| PrivacyPass | Holder binding (`veridocs-sd-presentation/2`), challenges, local replay detection | Real | same |
| PolicyEngine | Policy editor (canvas + structured), Kleene simulation, truth tables, saved policies | Real | `/app/policies/**` |
| Circuits | TAP-02 NAND netlist (Draft, combinational subset), explorer, downloads | Real | `/app/circuits` |
| Dashboard | Snapshot from local records; activity log | Real | `/app`, `/app/activity` |
| Data | Security & Data Center: key inventory, storage estimate, backup/restore, demo reset, deletion | Real | `/app/settings` |
| Learning | 11-step guided demo on the real engines | Real | `/demo` |
| Learning | Docs portal: 20 articles, search, TOC, playgrounds | Real | `/docs` |
| Landing | Hero preview (ephemeral key, real signature/verification) | Real | `/` |
| Landing | Analytics illustration (synthetic series), policy circuit illustration | Labelled | `/` |
| Security | CSP + security headers; hard 404s; error boundaries | Real (CSP partial: `script-src 'unsafe-inline'`) | `next.config.ts`, `src/proxy.ts`; static: `vercel.json` |
| Security | File-size limits before reading; backup restore never silently restores trust | Real (audit A-03, A-04) | `src/client/read-file.ts`, `/app/settings` |
| Deployment | Static export for file-only hosts (Vercel-compatible, not deployed) | Real | `npm run build:static` → `out/` |
| Accessibility | Automated axe (light/dark) + 12-width sweep | Real | `tests/e2e/routes.spec.ts` |
| Accessibility | Manual screen-reader / forced-colors audit | **Pending (not performed)** | docs/ACCESSIBILITY.md |
| TapeOut | Wallet connection (EIP-6963), X Layer gate for `/app` | Real | `/app` |
| TapeOut | Tape out policy circuits, mint transistors, create a processor (user-signed) | Real (on chain, user's wallet) | `/app/circuits` |
| TapeOut | Evaluate a policy circuit on X Layer (`eval`) and compare with local result | Real (live read) | `/app/circuits` |
| — | Other chains, swaps, custody, credential data on chain | Out of scope | — |
| — | Server sync, hosted status endpoints, background push | Not implemented | docs/KNOWN_LIMITATIONS.md |
