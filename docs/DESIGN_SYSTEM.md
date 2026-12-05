# Design System (v2 — Phase 02.5)

Values: `src/design/tokens.ts`. CSS variables and utilities: `src/app/globals.css`. Components: see `docs/UI_COMPONENTS.md`. Research basis: `docs/DESIGN_RESEARCH.md`.

## 1. Personality → principles

| Trait | Expressed as |
|-------|--------------|
| Trustworthy, institutional | Serif display type, ivory "paper", navy ink, gold seal used sparingly, hairline "ledger rails" |
| Technically advanced | Real working components on the marketing site; live hashes; NAND circuits you can step through |
| Minimalist, professional | One accent (teal) per surface; restrained radius (6–12px); no gradients, orbs, glass stacks or glow |
| Human-centred | Plain-language results, "what it proves / does not prove" everywhere, 44px touch targets |
| Honest | Simulated vs live labelled per layer; no logos, customers, statistics or certifications |

## 2. Colour

| Brand | Hex | Role | Accessibility refinement |
|-------|-----|------|--------------------------|
| Midnight Navy | `#10263A` | Ink, bands, logo | — |
| Trust Teal | `#087F73` | Primary actions, live states | `--brand-text #066B61` for small text on ivory (5.8:1); dark theme uses `#2BB3A3` fills / `#52CBBB` text |
| Ivory | `#F6F4EE` | Light canvas | Cards `#FDFCF9`, raised `#FFFFFF` |
| Muted Gold | `#B89A5E` | Seal, eyebrows, numerals | Decorative only in light mode; `--gold-text #75602F` for text |
| Dark Surface | `#121820` | Dark canvas | Surfaces `#171F29` / `#1C2531`, hairlines `#2B3644` |

The dark theme is designed, not inverted: navy-black canvas, warmer ivory text (`#ECE8DE`), teal is the only saturated hue, state colours re-tuned for ≥ 4.5:1 on dark surfaces, shadows deepened, and the logo document flips to ivory.

Semantic tokens: `bg, surface, surface-raised, surface-muted, surface-sunken, border, border-strong, fg, fg-muted, fg-subtle, brand(-hover/-fg/-text/-soft), gold(-text/-soft), band(-fg/-muted), focus, overlay, state-*, chart-*`.

## 3. Typography

Two families, self-hosted (OFL-1.1), latin subsets fetched on demand via `unicode-range`:

- **Fraunces Variable** (weight axis + italic): display only.
- **Instrument Sans Variable** (weight axis): everything else.
- Digests and code use the platform monospace (`ui-monospace`, SF Mono, Cascadia Mono, Consolas). There is no mono webfont.

| Utility | Size (fluid clamp) | Weight / tracking | Use |
|---------|--------------------|-------------------|-----|
| `display-xl` | 2.6 → 5.25rem | 420 / −0.035em | Landing and page heroes |
| `display-lg` | 2.1 → 3.5rem | 450 / −0.03em | Section headings |
| `display-md` | 1.6 → 2.25rem | 500 / −0.022em | App page titles |
| `text-xl … text-xs` | Tailwind | 400–600 | Body and UI |
| `eyebrow` | 0.75rem | 600 / 0.12em caps, gold | Numbered section labels "01 — Verify" |
| `label-caps` | 0.6875rem | 600 / 0.1em caps, muted | Table headers, field groups |
| `digest` | 0.75rem mono | wraps anywhere | Hashes, IDs, code |

Emphasis is a teal italic phrase inside a display heading (e.g. "Credentials with *proof you can check.*").

## 4. Space, radius, elevation

- Spacing: 4px base (Tailwind scale). Section rhythm: `py-20 sm:py-24`; card padding 16–24px.
- Radius: `xs 4 · sm 6 · md 8 (controls) · lg 12 (cards, panels) · xl 16 (feature frames, sheets) · 2xl 20`. Pills only for state badges.
- Shadows: `xs` hairline, `sm` controls, `md` cards, `lg` overlays and floating panels. Dark-theme shadows are deeper and lower-opacity.

## 5. Motion

| Token | Duration | Used for |
|-------|----------|----------|
| `animate-fade` | 220ms | Tab panels, toasts, list items appearing |
| `animate-pop` | 260ms | Menus, dialogs, **verification state changes** |
| `animate-rise` | 420ms | Route transitions (`app/app/template.tsx`) |
| `animate-sheet` / `drawer-*` | 300–320ms | Bottom sheets and side drawers |
| `flow-dash` | 1.6s loop | The issuer → evidence connector (communicates direction) |
| `skeleton` shimmer | 1.4s loop | Loading placeholders |

Rules: motion only communicates state or responds to input; **content is never gated by animation** (an anti-pattern observed in two references); no scroll-triggered reveals; everything is disabled under `prefers-reduced-motion`. CSS only: no animation library (see `docs/PERFORMANCE_REPORT.md`).

## 6. Verification states

Seven states, each with glyph + label + colour (`VerificationStateBadge`). `simulated` appends "· demo". Evidence rows show **Live** (computed in the browser) or **Simulated** per layer on every viewport.

## 7. Layout

- Marketing: `Container` max-width 80rem; `rails` utility adds hairline guides on lg+; numbered section heads in a two-column (title | summary) grid.
- App: 16rem collapsible sidebar (lg+), sticky top bar with breadcrumbs / search / notifications / theme, content max-width 72rem; mobile bottom navigation.
- Every CSS grid declares `grid-cols-1` as its base (`minmax(0,1fr)`), so long content can never widen a phone layout.
- **Layering (06B).** Floating UI never relies on z-index stacking. Menus use the native Popover API and modals use native `<dialog>`; both render in the browser top layer, so `overflow` ancestors (cards, tables, scroll regions) cannot clip them. Do not add `z-index` to fix clipping. Move the element to the top layer instead.
- **Docs layout (06B).** A sticky sidebar at `lg+`, an article capped at `max-w-3xl` for readable line length, and a sticky "On this page" column at `xl+` (inline below that). Code blocks scroll horizontally inside their own frame and never widen the page.
- **Horizontal scrollers are `relative` (06B).** An `overflow-x-auto` strip must be the containing block of its `sr-only` (absolute) descendants, or those escape the clip and widen the page; on phones that makes the browser zoom out. This was found on `/demo` and applied to every scroller.
- **Controls with long labels.** `Button` is `whitespace-nowrap`, so keep labels short. A label that would exceed about 280 px at 320 px wide is rewritten, not wrapped (06B fix on `/demo`).

## 8. Copy rules

"Fingerprint matches", never "authentic document". "Trusted in your directory", never "accredited". Mark every person and institution as fictional or synthetic. Never claim certification, customers or usage. Show "what it proves / what it does not" for every mechanism. Holder binding: "control of a key, not legal identity". Replay detection: "in this browser only". Organisations: "a view filter, not a security boundary". Notifications: "checked while the app is open".
