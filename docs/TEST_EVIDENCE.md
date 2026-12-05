# Test evidence — Prompt 06B

Commands were run on 2026-12-04 on a Windows 11 workstation (Node 25.3.0, Next.js 16.4.6). Results are copied from the command output; nothing is estimated.

## Static checks and unit tests

| Command | Result |
| --- | --- |
| `npm run validate` (tsc, eslint, vitest, next build) | Exit 0. tsc and eslint clean; vitest 24 files / 234 tests passed; `next build` compiled successfully. Last run after the final source edit. |
| `npm audit` / `npm audit --omit=dev` | 0 vulnerabilities / 0 vulnerabilities |

## End-to-end (Playwright, production build on :3217)

| Run | Result |
| --- | --- |
| Full suite, 4 projects (desktop-chromium incl. the 12-width sweep and axe light/dark; mobile-chromium, desktop-firefox and mobile-webkit functional suites) | See the run log below: the final state is all tests passing, with 1 known WebKit flake fixed and stress-tested. No single four-project run was fully green on this machine. |

### E2E run log (in order, nothing omitted)

All runs used 2 workers (Playwright default on this 4-core machine), production build on :3217.

| # | Scope | Result | What happened |
| --- | --- | --- | --- |
| 1 | All 4 projects | 294 passed, 1 failed, 143 skipped | Firefox command palette: a race between the shortcut and the listener. The test now retries the shortcut (`toPass`); it then passed in all 4 projects. |
| 2 | All 4 projects, after the palette fix | 284 passed, 11 failed, 143 skipped | 8 WebKit: demo seeding waits ran out (see the root cause below). 1 Firefox: the browser crashed inside Playwright while closing a context. 1 Firefox: a 60 s timeout while tearing down a context. 1 Firefox: the timeline heading did not load within 10 s. |
| 3 | All 4 projects, after the timing fix below | 289 passed, 6 failed, 143 skipped | Both Chromium projects had 0 failures. The 6 failures were in Firefox (2 context-teardown timeouts) and WebKit (4 timeouts). All 6 then passed when re-run in isolation. |
| 4 | desktop-firefox + mobile-webkit, `--retries=1` | 96 passed, 1 flaky, 0 failed, exit 0 | The flaky test is WebKit "live Kleene simulation" (radio not yet checked). |
| 5 | That test, WebKit, `--repeat-each=5` after widening its wait | 5 passed | |

**Root cause of the WebKit failures (measured, not assumed).** Playwright's Windows WebKit build is far slower than Chromium on the primitives the app relies on. Medians measured in the page on 2026-12-04:

| Operation | WebKit | Chromium |
| --- | --- | --- |
| 50 IndexedDB write transactions | 4230 ms | 39 ms |
| 10 ECDSA P-256 verifies | 872 ms | 4 ms |
| 50 SHA-256 digests (2 KB) | 1273 ms | 1 ms |

Demo seeding therefore takes 45–65 s in WebKit against 1–3 s in Chromium. The data was written correctly (raw IndexedDB count 6); the tests' 30 s wait was simply shorter than the work.

**Changes to the tests.** No assertion was removed or weakened; only waiting budgets changed.

- One shared `seedDemo` helper in `tests/e2e/helpers.ts` waits up to 150 s and extends the test's timeout by the same amount.
- Default expect timeouts are now 20 s for Firefox and 30 s for WebKit (`playwright.config.ts`, with the measurement in a comment).
- The policy what-if radio wait is now 5 s per attempt and 45 s overall.

The Firefox context-teardown timeouts are inside Playwright's Firefox driver, not the app. They are not fixed; they only show up under parallel load.

**Not done.** After the last two changes (the radio wait and a comment-only edit in `src/repositories/db.ts`), the complete four-project suite was not run again as a single run. The evidence is runs 3–5 plus `npm run validate`, which passed afterwards (tsc, eslint, 234 unit tests, build).

New in 06B: `journey.spec.ts` (PART 13 browser journey), `guided-demo.spec.ts`, `qr-scan.spec.ts`, `qr-camera.spec.ts` (Chromium fake device), and header and 404 assertions in `smoke.spec.ts`. Four tests that exercised removed demo screens were rewritten against the real features, with equivalent assertions: credentials search and drawer, breadcrumbs, command palette, and notifications.

## CSP measurement (`scripts/csp-check.mjs`, Chromium, production build)

| Policy | Inline-script violations per route | React hydrated |
| --- | --- | --- |
| `script-src 'self'` + `experimental.sri` (`VERIDOCS_CSP_STRICT=1`) | 16–26 on all 8 routes | No (0/8) |
| Shipped: `script-src 'self' 'unsafe-inline'` | 0 on all 8 routes | Yes (8/8) |

## HTTP status checks (production server)

`/nope` 404 and `/app/nope` 404 natively. `/docs/nope` and `/app/policies/nope` returned 200 (soft 404) before `src/proxy.ts`. The result after the proxy is in the smoke test: `/docs/nope` and `/app/policies/nope` now return 404 (asserted in `smoke.spec.ts`, passing).

## Secret scan

A regex scan of 446 tracked and untracked files found:

- no AWS, GitHub, Stripe, Slack or Google keys;
- no PEM private keys and no JWTs;
- no private JWK `d` members outside `tests/fixtures`;
- no e-mail addresses other than `.example` ones and the commit-attribution address.

## Performance (lab, `scripts/measure-performance.mjs`)

All rows are within LCP ≤ 2.5 s, INP proxy ≤ 200 ms and CLS ≤ 0.1. The worst values were LCP 1456 ms (desktop policy editor), INP proxy 176 ms (mobile policy editor) and CLS 0.09 (mobile `/app/verify`). JS transfer is about 450–690 KB compressed, a regression from Phase 02.5 that is reported rather than hidden. Full table and budgets: docs/PERFORMANCE_REPORT.md, "Prompt 06B re-measurement". Raw data: `artifacts/performance-results.json`.

## Not performed

- A manual screen-reader, forced-colors or zoom audit: **pending**.
- Testing with a physical camera. The camera path was exercised only with Chromium's fake media device.
- Field performance data (RUM).
- Deployment. Nothing was deployed, published or pushed.

# Pre-release audit (2026-12-05)

Same machine and toolchain as above. Results are copied from the command output; findings are in docs/AUDIT_REPORT.md.

| Command | Result |
| --- | --- |
| `npm run validate` (after the last source edit) | Exit 0. tsc and eslint clean; vitest **25 files / 237 tests passed**; `next build` compiled successfully |
| `npm audit` | 0 vulnerabilities |
| `npm run test:e2e`, all 4 projects (server build, includes `audit.spec.ts`), single run after the last source edit | Exit 0. **307 passed, 0 failed, 0 flaky**, 143 skipped (screenshot captures), 13.3 min |
| `node scripts/link-check.mjs` (seeded production server) | 54 pages crawled; 31 literal and 54 rendered internal links; **0 broken** (after fixing A-01) |
| `node scripts/ui-audit.mjs`, re-run on the final build | 396 captures (every route × 320/375/390/768/1024/1440 × light/dark) in `artifacts/ui-audit/`: **0 overflow, 0 errors**, no clipped text, no unnamed controls. 6 findings, all the same inline landing link "Sign and issue in the app" (137×15) at ≥ 768 px, which is exempt under WCAG 2.5.8 (inline target in a sentence) |
| `npm run build:static` | Exit 0; proxy restored; 76 nested segment files flattened (Windows, A-17) |
| Static run 1: `E2E_STATIC=1 E2E_PORT=3218 npx playwright test --project=desktop-chromium` before the flattening fix | 119 passed, **34 failed** (segment-prefetch 404s; no-upload test tripped by bodiless HEAD prefetches) |
| Static run 2: same command, after the fix | **153 passed, 0 failed**, 141 skipped (screenshot captures, which run only with `SCREENSHOTS=1`) |
| Secret scan (741 files in `src`, `public`, `out`, `scripts`, `docs`, `tests`, root config) | No PEM keys, JWTs, AWS/GitHub/Stripe/Slack/Google tokens, private JWK `d` members outside `tests/fixtures`, TEST-ONLY keys in `src`/`out`, or e-mail addresses other than `.example` and the commit-attribution address |

**Test change, with justification.** The no-upload assertion in `features.spec.ts` used to flag every non-GET request. The static export's router sends bodiless HEAD prefetches, which cannot upload anything. The assertion now flags any request that has a body, plus any method other than GET or HEAD. This is stricter for GET requests with a body and still fails on any POST or PUT.

New tests: `tests/e2e/audit.spec.ts` (AUD-01…03, run in Chromium and WebKit), `src/lib/deploy-config.test.ts` (3), new assertions in `persistence.test.ts`, `payload.test.ts` and `credentials.test.ts`.
