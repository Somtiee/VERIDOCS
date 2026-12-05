# Visual QA Report — Phase 02.5 (design elevation)

Date: 2026-12-01 · Build: Next.js 16.4.6 production (`next start`, port 3217) · Machine: Windows 11 developer workstation (a separate `next dev` for another project was running concurrently).

## 1. Method

1. **Automated capture.** `tests/e2e/screenshots.spec.ts` (Playwright Chromium) wrote **89 screenshots** to `artifacts/ui/`:
   - `desktop/` (1440×900), `tablet/` (820×1180), `mobile/` (390×844): 16 screens each, light theme.
   - `dark-mode/{desktop,mobile}/` and `light-mode/{desktop,mobile}/`: 8 matched pairs for theme comparison.
   - Extras: marketing drawer, More sheet, credential bottom sheet, full-screen policy circuit, 320px landing, command palette, notifications menu, Solutions dropdown, loading state.
2. **Visual inspection.** I opened and reviewed the full-page and viewport-slice captures (landing 1440 and 390 slices; dashboard dark desktop and light mobile; policy editor desktop and mobile structured view; verify Modified desktop; verify Modified dark mobile; credentials tablet; More sheet; command palette; mobile drawer; social image). Slices were taken with a scratch script so details were legible rather than judged from shrunken full-page images.
3. **Automated layout and accessibility checks.** 26 routes × 12 widths (320–1920) for overflow, `h1` presence and runtime errors; axe light + dark; Lighthouse accessibility and best practices on 4 routes.

## 2. Defects found by inspection and fixed

| # | Defect | Where | Fix |
|---|--------|-------|-----|
| 1 | Policy canvas nodes rendered at ~50% scale and were unreadable | `/app/policies/*` desktop | Palette moved into a toolbar above the canvas (wider canvas), tighter graph spacing, `maxZoom` 1.1, 13px node text |
| 2 | Sidebar clipped its last item (Settings) at 900px height | App, desktop | Denser group spacing; nav scrolls if still short |
| 3 | Live/Simulated tags hidden on phones, so mobile users couldn't tell simulated layers apart | Evidence panel | Tags always shown ("Sim" / "Simulated") |
| 4 | Hero "Verified" badge didn't indicate that 4 layers were simulated | Landing hero | `simulated` marker ("· demo") |
| 5 | Unexplained empty area in the Boolean-expression panel | Landing §05 | Added a symbol legend |
| 6 | Mobile header title wrapped instead of truncating | App top bar | Breadcrumb nav `flex-1 overflow-hidden` |
| 7 | Phones opened the policy editor on a cramped canvas | `/app/policies/*` mobile | Defaults to the structured editor on < 768px |
| 8 | Page-level horizontal overflow of 64–158px at 320px | `/`, `/app` | Root cause: CSS grids without explicit columns use `auto` (min-content). All grids now declare `grid-cols-1` |
| 9 | A duplicate hidden React Flow canvas was mounted inside the closed full-screen dialog | Policy editor | Mounted only when the dialog is open |
| 10 | Duplicate breadcrumb on the credential detail page | `/app/credentials/[id]` | Removed the page-level copy; the global breadcrumb remains |

## 3. Automated results (final run, after the fixes above)

| Suite | Engines / scope | Result |
|-------|-----------------|--------|
| Width sweep | 26 routes × 12 widths, Chromium | **26/26 pass**: no page-level overflow, no runtime errors |
| axe (wcag2a/aa, 21a/aa, 22aa) | 26 routes × light + dark | **52/52 pass**: 0 serious/critical |
| Mock labelling | 17 preview routes | **17/17 pass** |
| Functional (smoke, navigation, features) | Chromium desktop, Chromium Pixel 7, Firefox desktop, WebKit iPhone 14 | **102 passed, 0 failed, 2 skipped** (Ctrl+K keyboard test is skipped on touch devices by design; the palette is covered there through the Search button) |
| Lighthouse 13.6.0 (mobile form factor) | `/`, `/app`, `/app/verify`, `/app/policies/graduate-hiring` | Accessibility **1.00** and Best Practices **1.00** on all four (landing was 0.97 before fixing a 4.4:1 label) |
| Unit | Vitest | 43/43 |

Accessibility defects fixed in this phase: organisation-switcher label/name mismatch (2.5.3), non-focusable scrollable gate lists (2.1.1), `fg-subtle` contrast on muted surfaces (1.4.3; token darkened to `#56626E`, ≥ 5.2:1).

## 4. Test-stability work (not product defects)

Firefox and WebKit runs under 6-worker parallel load showed **timing flakes**: clicks or typing before React hydration, and `page.goto` over 30s. Each one passed in isolation (for example, the Firefox Solutions test 4/4 with `--repeat-each=4`; WebKit search 3/3). Remedies: a `HydrationMarker` (`html[data-hydrated]`) awaited by a shared `gotoReady` helper, realistic budgets (60s per test, 10s per assertion) and 3–4 workers. The final runs above passed **without retries**.

One genuine product finding from this work: text typed **before hydration** is ignored by React's value tracking (the field shows text but the list doesn't filter until the next edit). The window is short on real devices; it's recorded as a limitation below.

## 5. Checklist

| Check | Status |
|-------|--------|
| Horizontal page overflow | None at any of 12 widths (automated) |
| Overlapping components | None observed. Fixed elements (bottom bar, sticky Run button) appear mid-page only in **full-page** captures; in real viewports the main area reserves space (asserted in E2E) |
| Clipped text | Sidebar clipping fixed; long titles truncate with an ellipsis by design |
| Unreadable labels | Policy node text fixed; contrast now passes axe and Lighthouse |
| Broken menus and modals | Menus, dialogs, sheets and the palette are tested for open/close/focus in 3 engines |
| Sticky elements obscuring content | Bottom-nav coverage test passes; the sticky Run button stops at the end of the workspace |
| Mobile keyboard behaviour | 16px inputs (no iOS zoom); dialog footers sit above the safe area. *Not verified on a physical device* |
| Layout shift | CLS ≤ 0.068 in lab runs (see PERFORMANCE_REPORT) |
| Touch interactions | 44px+ primary targets; WebKit iPhone emulation suites pass |

## 6. Remaining defects and limitations

1. **Cosmetic:** "NOT CHECKED" wraps onto two lines in evidence rows on narrow widths.
2. Typing before hydration is ignored (React value tracking); consider an uncontrolled-input fallback in Phase 10.
3. No physical-device testing (iOS Safari or Android Chrome); WebKit and Chromium device emulation only.
4. No manual screen-reader pass (NVDA or VoiceOver).
5. Screenshots are JPEG (quality 60–70); fine detail is slightly softened.
6. Lighthouse **performance** could not be recorded (see PERFORMANCE_REPORT).
