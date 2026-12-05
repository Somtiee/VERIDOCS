# Pre-release audit report

> Note: this audit predates the TapeOut on X Layer integration (same day, later). For the chain features see docs/TAPEOUT_INTEGRATION.md.

**Date:** 2026-12-05. **Scope:** the whole repository before a public educational demo. **Auditor:** the development assistant (Claude), working from the code and running the tests. This is **not an independent or third-party audit, and it is not a security certification**. No certification of any kind is claimed.

Method: every requirement in docs/TRACEABILITY_MATRIX.md was checked again independently. Claims in earlier phase reports were not taken on trust. Each feature was re-exercised by unit tests, by Playwright in four browser projects and by manual walkthroughs in the browser. The code was read for the security review. Defects were fixed and the relevant checks were run again. Command output is in docs/TEST_EVIDENCE.md ("Pre-release audit" section).

## 1. Decision

**GO for a public educational demo**, under the conditions in §7. No required check failed in the final runs. The remaining open items are documented limitations, not defects that block release: CSP `'unsafe-inline'`, the `@context` domain, the manual accessibility audit and physical-camera testing.

## 2. Findings

Severity is the impact in a public demo on synthetic data. All "Fixed" items have a regression test or a re-run check.

| ID | Severity | Area | Finding | Status |
| --- | --- | --- | --- | --- |
| A-01 | Medium | Functional | Dashboard "recent credentials" linked to `/app/credentials/[id]`, a route that no longer existed, so every link went to a 404. | **Fixed.** Links go to `/app/credentials#open=<id>`, which opens the credential's dialog. E2E `audit.spec.ts` AUD-01 |
| A-02 | High | Security / honesty | QR codes and certificate PDFs hard-coded `https://veridocs.vercel.app`, a domain this project does not control. Scanning a printed code would have sent people to a third party. | **Fixed.** Origin comes from `NEXT_PUBLIC_APP_ORIGIN` or the running origin (`src/lib/app-origin.ts`). The old domain is classified as a foreign URL and shown inert. Unit tests in `payload.test.ts` and `credentials.test.ts` |
| A-03 | Medium | Resource exhaustion | All nine file inputs read whole files with no size limit. A multi-GB file could freeze or crash the tab. | **Fixed.** `src/client/read-file.ts` checks the size **before** reading. Limits: package/PDF 15 MB, CSV 2 MB, presentation 512 KB, policy 256 KB, directory 2 MB, backup 200 MB. E2E AUD-02 (16 MB refused) |
| A-04 | High | Unauthorized trust change | Restoring a backup restored "trusted" issuer decisions. Backups are unsigned, so anyone who could edit a backup file could make a key trusted. | **Fixed.** Trusted entries are restored as **untrusted**, with the note "Restored from a backup: confirm trust again", unless the user ticks "Also restore N trusted decision(s)". Unit `persistence.test.ts`; E2E AUD-03 and `journey.spec.ts` |
| A-05 | Medium | CSV injection | The bulk-issue results export and the example CSV used hand-rolled CSV builders, bypassing the formula-injection guard. | **Fixed.** Both use `encodeCsv` from `src/lib/csv.ts` |
| A-06 | Low | Privacy | The activity summary for an issuance contained the credential subject's name, against the "never log credential subjects" rule. | **Fixed.** Summary is now the title and version only |
| A-07 | Low | Resource exhaustion | A PrivacyPass presentation was hashed before its size was checked. | **Fixed.** Size check first (`disclosure.ts`, `holder.ts`) |
| A-08 | Medium | Honesty | `SD_LIMITATIONS` still said "there is no holder binding in this profile" after holder binding shipped in 06B. | **Fixed.** Text now separates bearer `/1` from holder-bound `/2`, and says replay detection is local to one browser |
| A-09 | Low | Identifiers | The `veridocs-vc/1` `@context` contains `https://veridocs.vercel.app/contexts/veridocs-v1`. It is never fetched, but the domain is not controlled by the project. | **Open, documented.** Changing it changes signed bytes, so it needs a new profile version. KNOWN_LIMITATIONS and the DEPLOYMENT checklist |
| A-10 | Medium | Accessibility | Error toasts disappeared after 6 s (WCAG 2.2.1 Timing Adjustable). | **Fixed.** Error toasts stay until dismissed and use `role="alert"` |
| A-11 | Low | Responsive | `/app/bulk-issue` overflowed horizontally at 320 px ("Download example CSV for this template"). | **Fixed.** Label shortened; the 320 px capture is clean |
| A-12 | Low | Accessibility | Breadcrumb links and the React Flow attribution link were smaller than 24 × 24 px (WCAG 2.5.8). | **Fixed.** The inline text link on the landing page is exempt under 2.5.8 |
| A-13 | Low | Honesty | Hero copy "A new standard for digital trust" implied a standard. | **Fixed.** Now "Credentials with proof you can check." |
| A-14 | Low | Honesty | THREAT_MODEL and other docs referred to CI, which does not exist. | **Fixed.** Docs say "no CI configured" |
| A-15 | Low | UX | With no verifications yet, the dashboard chart rendered an empty frame with no explanation. | **Fixed.** Empty-state note |
| A-16 | Low | Deployment | `metadataBase` was missing, so social-image URLs fell back with a build warning. | **Fixed.** Derived from `appOrigin()` |
| A-17 | Medium | Deployment | There was no static build for file-only hosting. When one was added, 34 E2E tests failed on it: on Windows, Next 16 writes segment-prefetch files into nested folders (it replaces only `/` in a path that contains `\`), so the client router's requests returned 404. | **Fixed.** `npm run build:static` plus a flattening step (a no-op on Linux). Static E2E: 153 passed, 0 failed |
| A-18 | Medium | Security headers | CSP `script-src` includes `'unsafe-inline'`. | **Accepted, documented.** A strict policy measurably breaks hydration (DEPLOYMENT.md). Mitigations are listed there and in THREAT_MODEL T-12 |
| A-19 | — | Accessibility | Manual screen-reader, keyboard-only and forced-colors audit. | **BLOCKED.** It needs a human with assistive technology. Automated checks pass |

## 3. PART A: functional verification

Each flow was exercised again in the final runs. "E" = Playwright, "U" = vitest.

| Flow | Evidence | Result |
| --- | --- | --- |
| Issuance and signatures | U `credentials.test.ts`; E `issuance.spec.ts`, `journey.spec.ts` | PASS |
| Issuer trust registration | U `persistence.test.ts` (untrusted by default, import untrusted, A-04); E `journey.spec.ts` trust → VERIFIED, untrust → UNTRUSTED_ISSUER | PASS |
| PDF fingerprinting | U deterministic PDF and modified PDF → mismatch; E `features.spec.ts` FIPS 180-4 "abc" vector, no request body sent | PASS |
| Package imports | E valid, tampered and unrelated-PDF packages; AUD-02 oversize | PASS |
| QR references | U payload has no personal data, foreign URLs inert; E `qr-scan.spec.ts`, `qr-camera.spec.ts` (Chromium fake camera) | PASS (no physical camera) |
| Wallet | E add, re-verify, remove; U duplicates and malformed import | PASS |
| Expiry and revocation | U EXPIRED, REVOKED, forged records ignored, stale status → INDETERMINATE | PASS |
| Version history | U renewal v1 → v2, SUPERSEDED | PASS |
| Bulk verification and bulk issuance | U `batch.test.ts`; E `verification-ux.spec.ts` | PASS |
| PrivacyPass selective disclosure | U 52 tests (Merkle, disclosure, holder, service); E `privacy-pass.spec.ts`, guided demo | PASS |
| PolicyEngine editor | E `policy-engine.spec.ts` (canvas and structured editing, Kleene what-if, saving) | PASS |
| NAND circuit compilation and simulation | U official TAP-02 vectors, exhaustive 3ⁿ equivalence; E circuit explorer | PASS |
| PDF and JSON reports | U reports (`urn:uuid`, fingerprints, limitations); E downloads | PASS |
| Local data deletion | U deletion; E `journey.spec.ts` backup → delete → restore | PASS |
| Navigation, menus, dialogs, command palette | E `navigation.spec.ts` | PASS |
| Internal links | `scripts/link-check.mjs` on a seeded production server: 54 pages, 0 broken links (31 literal links plus 54 rendered) | PASS (after A-01) |

## 4. PART B: security review

| Topic | What was checked | Result |
| --- | --- | --- |
| Cryptographic assumptions | Only Web Crypto ECDSA P-256 / SHA-256, `canonicalize` (RFC 8785 JCS) and RFC 7638 thumbprints. No custom algorithm, no SHA-1, no HMAC proofs. | Sound |
| Private key handling | Keys generated `extractable: false`. No export, logging or backup path. Exports carry the public JWK only (strict schema). | Sound |
| Signature verification | The signing input is the JCS of the document with the proof minus `proofValue`, so the signature covers the proof metadata. Verification runs on the object as received. Key confusion and swapped proof metadata are covered by tests. | Sound |
| Merkle proofs | RFC 9162 §2.1.3.2 inclusion verification. Tree size and root come from the signed commitment, never from the presentation. | Sound |
| Untrusted parsing and validation | Every external input is size-checked (A-03, A-07), then validated with Zod using strict schemas. | Sound after the fixes |
| XSS | React escaping throughout. The only `dangerouslySetInnerHTML` is the static theme bootstrap. Decoded QR URLs are never opened. CSP blocks remote sources (`'unsafe-inline'` residual, A-18). | Acceptable, documented |
| CSV injection | All CSV goes through `src/lib/csv.ts` (A-05) | Sound after the fix |
| Dependency vulnerabilities | `npm audit`: 0 vulnerabilities | Pass on 2026-12-05 |
| Private data exposure | Synthetic data only. Subject names are not logged (A-06). QR codes carry an opaque reference only. No network egress while browsing (E). | Sound |
| Secrets in public assets | Regex scan of 741 files in `src`, `public`, `out`, `scripts`, `docs` and `tests`: no PEM keys, JWTs, cloud or API tokens, or private JWK `d` members outside `tests/fixtures`; no TEST-ONLY fixture key in `src` or `out` | Pass |
| Stale revocation evidence | A missing, stale, invalid or rolled-back status list gives INDETERMINATE and never counts as a pass | Sound |
| Unauthorized trust changes | Trust changes only through explicit UI actions. Imports are untrusted. Backup restore no longer restores trust silently (A-04). | Sound after the fix |

## 5. PART C: UI/UX review

- **Reference templates.** Cleanproof (Framer 73534: cream and navy, evidence-first) and Convert (product frame, docs-led). VERIDOCS already follows the same approach: restrained palette, product shown in a frame, evidence before claims. Testimonials and logo walls in those templates are deliberately **not** copied: fabricated social proof is forbidden here.
- **Captures.** `scripts/ui-audit.mjs` captured every route at 320, 375, 390, 768, 1024 and 1440 px in light and dark, with seeded data: 396 images in `artifacts/ui-audit/`. After the fixes there is no page-level overflow, no clipped text and no unnamed control. Targets are ≥ 24 px except the exempt inline link. Representative captures were inspected visually: landing, dashboard, PrivacyPass, policy editor, circuits and settings, in both themes.
- **Automated accessibility.** axe in light and dark on every route, plus the 12-width overflow sweep (`routes.spec.ts`). Keyboard and focus are covered by `navigation.spec.ts` (dialogs, menus, palette, Esc and focus return). Reduced motion is respected through CSS tokens.
- **Not done.** A manual assistive-technology audit (A-19).

## 6. PASS / FAIL / BLOCKED per requirement

"PASS" means real logic with passing tests in the final runs. **Nothing below passes on mocked core behaviour.** The only simulated surfaces are the teaching scenarios and the landing illustrations; they are labelled in the UI and are not counted as features.

| ID | Feature | Result | Note |
| --- | --- | --- | --- |
| F-00a | Verification state model and precedence | PASS | |
| F-00b | SHA-256, JCS, base64url | PASS | |
| F-00c | Credential schema `veridocs-vc/1` | PASS | `@context` domain (A-09) |
| F-00d | Policy expression evaluator | PASS | |
| F-00e | NAND compiler and simulator | PASS | |
| F-00f | Editable policy tree | PASS | |
| F-00g | Organisations, keys, IndexedDB persistence | PASS | |
| F-00h | CSV with formula-injection protection | PASS | after A-05 |
| F-00i | Activity log and dashboard snapshot | PASS | after A-06 |
| F-01 | Credential issuance | PASS | |
| F-02 | Issuer signature verification | PASS | |
| F-03 | Document fingerprinting | PASS | |
| F-04 | QR verification | PASS | Physical camera **BLOCKED** (fake device only) |
| F-05 | Wallet | PASS | Device-local |
| F-06 | Expiry, revocation, status lists, notifications | PASS | No central or cross-device revocation (not implemented, not claimed) |
| F-07 | Version history | PASS | |
| F-08 | PrivacyPass and holder binding | PASS | Not zero-knowledge; replay detection only in the verifying browser |
| F-09 | PolicyEngine builder | PASS | |
| F-10 | Circuit compilation and simulation | PASS | TAP-02 Draft, combinational subset only |
| F-11 | Organisation dashboard | PASS | after A-01, A-15 |
| F-12 | Bulk verification and bulk issuance | PASS | after A-05, A-11 |
| F-13 | Evidence reports (PDF and JSON) | PASS | |
| F-14 | Trusted issuer directory and trust registry | PASS | after A-04 |
| F-15 | Developer documentation | PASS | |
| F-16 | Guided demo | PASS | |
| F-17 | Security & Data Center | PASS | after A-03, A-04 |
| F-18 | Offline / no egress | PASS | |
| F-19 | Accessibility AA | Automated PASS; manual **BLOCKED** | A-19 |
| F-20 | CSP, headers, hard 404s | PASS with a documented residual | `'unsafe-inline'` (A-18) |
| F-21 | Organisations | PASS | View filter, not a security boundary |
| F-22 | Issuer directory import and export | PASS | |
| F-23 | Persistence hardening | PASS | |
| F-UI-01 … F-UI-16 | Brand, public pages, app shell, dialogs, states, tables, labelling, no egress, design system v2, landing, credentials, policy UI, sweeps | PASS | F-UI-13: real verification is F-02; "Teaching scenarios" are labelled simulated, and their report says "SIMULATED DEMO" |
| — | Static Vercel-compatible build | PASS (Chromium) | Static E2E ran in desktop-chromium only |

## 7. Conditions and remaining limitations

These hold for the release; the full list is in docs/KNOWN_LIMITATIONS.md.

1. **Not deployed.** Nothing was published, pushed or deployed. The owner deploys by following docs/DEPLOYMENT.md, sets `NEXT_PUBLIC_APP_ORIGIN`, and checks the response headers on the live URL.
2. **Device-local.** Every record, key, trust decision, revocation and replay register lives in one browser profile. There is **no central or cross-device revocation and no sync**. Only package and presentation files travel.
3. **No independent audit or certification**, and no standards conformance claims.
4. **CSP `'unsafe-inline'`** (A-18). The `@context` domain (A-09) should be decided before wide promotion.
5. **The manual accessibility audit** (A-19) and **physical-camera testing** are not done.
6. **No CI.** The checks were run locally on one Windows machine. Firefox and WebKit E2E have known timing flakiness under parallel load (docs/TEST_EVIDENCE.md).
