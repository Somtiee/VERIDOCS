# Performance Report — Phase 02.5

Targets (from web.dev Core Web Vitals): **LCP ≤ 2.5s, INP ≤ 200ms, CLS ≤ 0.1**. These are targets, not guarantees. Everything below is **lab data from one machine**, not field data.

## 1. Conditions

- Production build (`next build`, Next.js 16.4.6, Turbopack), served by `next start` on localhost (gzip; no CDN; no network throttling).
- `scripts/measure-performance.mjs`: Playwright Chromium; **desktop** 1440×900 with no CPU throttle; **mobile** Pixel 7 emulation with **4× CPU throttle** (CDP). 3 runs per route; the median is reported.
- LCP and CLS come from buffered `PerformanceObserver`. **INP proxy** = the longest Event Timing duration (≥ 16ms threshold) over one scripted interaction per route; it is not true INP, which needs real user sessions. JS transfer = Resource Timing `encodedBodySize` (compressed); decoded = response bodies.
- Measured 2026-12-01T21:27Z on the build before two later changes: a colour-token value and a ~0.2KB hydration-marker component. Neither is expected to move these figures materially.
- Machine: Windows 11 workstation with another project's dev server running, so numbers carry noise.

## 2. Results

| Profile | Route | LCP | CLS | INP proxy | JS transfer | JS decoded | Fonts |
|---------|-------|-----|-----|-----------|-------------|------------|-------|
| Desktop | `/` | 432ms | 0.059 | 56ms | 233KB | 762KB | 110KB |
| Desktop | `/app` | 512ms | 0 | 24ms | 250KB | 797KB | 65KB |
| Desktop | `/app/credentials` | 428ms | 0.023 | < 16ms | 248KB | 790KB | 65KB |
| Desktop | `/app/verify` | 492ms | 0.034 | 40ms | 248KB | 790KB | 110KB |
| Desktop | `/app/policies/graduate-hiring` | 464ms | 0 | 40ms | **342KB** | 1061KB | 65KB |
| Desktop | `/app/circuits` | 460ms | 0 | 24ms | 248KB | 790KB | 65KB |
| Mobile 4× CPU | `/` | 1328ms | 0.001 | 120ms | 233KB | 762KB | 110KB |
| Mobile 4× CPU | `/app` | 976ms | 0 | 72ms | 228KB | 739KB | 65KB |
| Mobile 4× CPU | `/app/credentials` | 1004ms | 0 | < 16ms | 228KB | 739KB | 65KB |
| Mobile 4× CPU | `/app/verify` | 672ms | 0.068 | 80ms | 222KB | 721KB | 65KB |
| Mobile 4× CPU | `/app/policies/graduate-hiring` | 1196ms | 0 | 32ms | 232KB | 751KB | 65KB |
| Mobile 4× CPU | `/app/circuits` | 1004ms | 0 | 32ms | 226KB | 733KB | 65KB |

All routes are inside all three targets in this lab setup. The worst figures are mobile LCP 1.33s (landing), INP proxy 120ms (landing scenario switch under 4× throttle) and CLS 0.068 (`/app/verify` on mobile).

Raw data: `artifacts/performance-results.json`.

## 3. Optimisations in this phase

| Area | Action | Evidence |
|------|--------|----------|
| Route-level splitting | App Router splits per route by default | — |
| Circuit editor lazy loading | React Flow via `next/dynamic({ ssr: false })`; not mounted in closed dialogs; phones open the structured editor | Policy route: **342KB** on desktop (canvas loads) vs **232KB** on mobile (canvas not loaded) |
| Fonts | Two families; only wght (+ Fraunces italic) axes; latin subsets by `unicode-range`; JetBrains Mono removed | 65KB on most routes; 110KB where the Fraunces italic appears |
| Animation | CSS keyframes on transform/opacity only; no animation library; reduced-motion honoured | No JS animation cost |
| Charts | Hand-built SVG, no chart library | — |
| SVG/images | Inline SVG icons and brand marks; one 1200×630 PNG social image (not loaded by pages) | — |
| Static rendering | 45 routes prerendered as static HTML | `next build` output |

## 4. Lighthouse

Lighthouse **13.6.0** (and 12.x), run with Playwright's Chromium (build 1255) against `next start`:

- **Performance category: could not be measured.** Every attempt ended with `NO_NAVSTART` ("Something went wrong with recording the trace"), with new and legacy headless modes alike. No score is reported, and none is estimated.
- **Accessibility: 1.00** and **Best Practices: 1.00** (mobile form factor) on `/`, `/app`, `/app/verify` and `/app/policies/graduate-hiring`. JSON reports are in `artifacts/lighthouse/`.

## 5. Opportunities (not yet done)

1. The shared baseline is about 220–250KB compressed (about 720–800KB decoded) on every route. It is mostly the React 19 and Next.js runtime plus Zod. Audit with a bundle analyser in Phase 10.
2. The landing page eagerly includes every module-showcase tab, including the issuance form with Zod. Lazy-loading inactive tabs would trim the landing bundle.
3. Re-run Lighthouse performance with a Chromium build it supports, or in CI, to get audited numbers.
4. Collect field data only if the app is ever deployed (it currently isn't).


## Prompt 06B re-measurement (2026-12-04T13:16Z)

Same method as §1, with `scripts/measure-performance.mjs` updated: interactions now target real UI, since the old demo screens were removed. The run added `/demo`, `/docs/canonicalization` and `/app/settings`. It used a production build on localhost:3301, median of 3 runs, on a Windows workstation, with no other test run active. Raw data: `artifacts/performance-results.json`.

| Profile | Route | LCP | CLS | INP proxy | JS transfer | JS decoded | Fonts |
|---------|-------|-----|-----|-----------|-------------|------------|-------|
| Desktop | `/` | 588ms | 0.057 | 64ms | 490KB | 1427KB | 110KB |
| Desktop | `/app` | 544ms | 0 | 40ms | 690KB | 1989KB | 65KB |
| Desktop | `/app/credentials` | 512ms | 0 | < 16ms | 664KB | 1912KB | 65KB |
| Desktop | `/app/verify` | 920ms | 0.021 | 136ms | 664KB | 1912KB | 110KB |
| Desktop | `/app/policies/academic-qualification` | 1456ms | 0 | 152ms | 678KB | 1953KB | 65KB |
| Desktop | `/app/circuits` | 736ms | 0 | 80ms | 675KB | 1945KB | 65KB |
| Desktop | `/demo` | 1024ms | 0 | 48ms | 544KB | 1581KB | 110KB |
| Desktop | `/docs/canonicalization` | 516ms | 0.012 | < 16ms | 454KB | 1320KB | 110KB |
| Desktop | `/app/settings` | 1184ms | 0 | 56ms | 690KB | 1989KB | 65KB |
| Mobile 4× CPU | `/` | 640ms | 0.001 | 88ms | 488KB | 1422KB | 110KB |
| Mobile 4× CPU | `/app` | 856ms | 0 | 32ms | 486KB | 1408KB | 65KB |
| Mobile 4× CPU | `/app/credentials` | 524ms | 0 | < 16ms | 475KB | 1376KB | 65KB |
| Mobile 4× CPU | `/app/verify` | 592ms | 0.09 | 128ms | 467KB | 1356KB | 65KB |
| Mobile 4× CPU | `/app/policies/academic-qualification` | 716ms | 0 | 176ms | 493KB | 1430KB | 65KB |
| Mobile 4× CPU | `/app/circuits` | 816ms | 0 | 104ms | 592KB | 1716KB | 65KB |
| Mobile 4× CPU | `/demo` | 768ms | 0.04 | 72ms | 447KB | 1302KB | 110KB |
| Mobile 4× CPU | `/docs/canonicalization` | 476ms | 0.014 | < 16ms | 225KB | 734KB | 110KB |
| Mobile 4× CPU | `/app/settings` | 568ms | 0 | 56ms | 493KB | 1432KB | 65KB |

**Targets (lab):** LCP ≤ 2.5 s, INP ≤ 200 ms, CLS ≤ 0.1. Every row is inside all three. The worst values are:

- LCP 1456 ms (desktop policy editor);
- INP proxy 176 ms (mobile policy editor);
- CLS 0.09 (mobile `/app/verify`), which is close to the limit.

These are **lab** figures from one machine, not field data. INP here is a proxy (§1).

**Regression noted:** compressed JS on the landing page grew from 233 KB (Phase 02.5) to about 490 KB. In the app it is about 465–690 KB. The growth comes from the features added since then (PolicyEngine, PrivacyPass and holder binding, the in-shell organisation and notification features, the real landing preview). The docs content is imported only by `/docs` routes. jsQR and React Flow stay lazy-loaded. Auditing what the app shell and landing import (for example with `next experimental-analyze`) is the recommended follow-up; it was not done in 06B. No performance budget beyond the three Core Web Vitals targets was defined, so this is reported, not failed.

### Performance budgets (set in 06B)

Lab budgets, checked with `scripts/measure-performance.mjs` (median of 3, desktop and Pixel 7 at 4× CPU):

| Metric | Budget | 06B worst | Status |
| --- | --- | --- | --- |
| LCP | ≤ 2.5 s | 1.46 s | Within |
| INP proxy | ≤ 200 ms | 176 ms | Within (tightest margin: policy editor) |
| CLS | ≤ 0.1 | 0.09 | Within (tight: mobile `/app/verify`) |
| JS transfer, public pages (`/`, `/demo`, `/docs/*`) | ≤ 560 KB compressed | 544 KB | Within |
| JS transfer, app routes | ≤ 720 KB compressed | 690 KB | Within |
| Fonts | ≤ 128 KB | 110 KB | Within |

The JS budgets were set from the 06B baseline plus a small margin. They stop further growth; they do not say the current size is ideal. Lazy-loaded today: React Flow canvas (`next/dynamic`), NAND diagram (`next/dynamic`), jsQR (dynamic `import()` on the first scan). **Not** lazy-loaded: `pdf-lib`. It is imported statically by the report and PDF services, and moving it behind a dynamic import is a candidate for reducing the app bundle. Fonts are self-hosted variable WOFF2, Latin subset, loaded via `unicode-range`.
