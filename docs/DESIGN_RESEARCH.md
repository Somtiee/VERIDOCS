# Design Research — Phase 03 (design elevation)

Inspected **2026-12-01** in the Claude desktop app's built-in Chromium browser. For each live site I took screenshots at an emulated 1440×900 viewport (and 375×812 for two sites) and ran a computed-style probe (`getComputedStyle` on `h1`/`h2`/`body`, nav links, section headings, page height). Values below are what the probe returned, not guesses. No source code, images, logos or fonts were copied.

## 1. Framer templates (live previews)

| Template | Live preview inspected | Measured typography | Observed composition |
|----------|------------------------|---------------------|----------------------|
| **Cleanproof** (primary) — marketplace `/templates/73534/` | `tyg5-enterprise-clean.framer.website` (demo brand "Anchor"), desktop + mobile | h1 "IBM Plex Sans Variable", 36px (at the small default viewport) wt 400, −0.9px; mono labels in IBM Plex Mono | White canvas, centred sticky nav (Benefits/Proof/Pricing/FAQ), **two-tone headlines** (light weight + bold gold word: "Access, proven. Not just promised."), mono micro-labels, monospace stat tiles, scroll-linked "live evidence" panel with progress bar, numbered steps. 8 sections, 10,461px tall. **Mobile:** above-the-fold content was blank until entrance animations ran: content gated by animation. |
| **Verrity** — `/templates/verrity/` | `verrity.framer.website`, desktop + mobile | h1 **Newsreader 80px wt 300, −2.8px**; h2/body **Geist**; bg `rgb(244,238,230)` | Light serif hero over a photographic sky, full product UI framed directly below the hero, a floating pill nav after scrolling, a logo wall plus a "400+ companies" claim (demo content). Mobile: centred serif headline, stacked CTA, product shot follows. |
| **Convert** — `/templates/convert/` | `convertai.framer.website`, desktop | h1 **Geist Variable 52px wt 400, −2.08px (−4%)**; h2 44px wt 400; bg `rgb(247,247,247)` | **Hairline vertical frame rules** running down the page, small pill section tags ("Features"), product UI inside textured panels, restrained green accent, long editorial section sequence ending in docs/blog/changelog. |
| **Verity** — `/templates/verity/` | `verity-template.framer.website`, desktop | h1 **Onest 60px wt 400, −2.4px**; bg `rgb(13,13,15)` | Near-black, a single teal light-bar motif, an announcement pill above the h1, two short CTAs. Dark mode relies on one accent and atmosphere. |
| **Ironveil** — `/templates/ironveil/` | `ironveill.framer.website`, desktop | h1 **Switzer 80px wt 500, −3.6px**; bg `rgb(5,7,15)` | **Bracketed mono eyebrow** "[ AI WORKSPACE SECURITY ]", particle-shield illustration, logo strip. **The second viewport rendered empty until scroll animations fired**: same anti-pattern as Cleanproof mobile. |
| SaaS / free category page | `/marketplace/templates/categories/saas/explore/free/` | — | Category navigation only; the grid is client-rendered. Used to locate the templates above. |

## 2. Product sites

| Site | Status | Measured | Observed |
|------|--------|----------|----------|
| linear.app | Inspected (desktop) | h1 **Inter Variable 64px wt 510, −1.408px**; body bg `rgb(8,9,10)` | Product UI as the hero visual; dense yet calm dark UI; precise weights (510). |
| raycast.com | Inspected (desktop) | h1 **Inter 64px wt 600, −1.28px**; bg `rgb(7,8,10)` | One centred statement, a single bold red light streak, crisp nav. |
| notion.com | Inspected (desktop) | h1 **Die Grotesk 80px wt 500**; body NotionInter; white | Product window framed on a textured colour field; pill CTA pair. |
| vercel.com | Inspected (desktop) | h1 **GeistSans 64px wt 400, −3.84px (−6%)**; bg `rgb(250,250,250)` | Asymmetric hero: statement left, symbol centre, three short claims right; logo strip. |
| framer.com | Inspected (desktop) | h1 **GT Walsheim Medium 54px wt 500, −2.16px** | Dark hero with the product (an AI prompt box) as the visual. |
| **stripe.com** | **Not inspected**: the user declined opening it in the browser pane | — | — |

## 3. Synthesis → VERIDOCS decisions

| Observation | Decision |
|-------------|----------|
| Every strong hero uses **large display type with negative tracking** (−2% to −6%) and **light or regular weights** (Newsreader 300, Geist 400, Onest 400) | Fraunces display at weight 420, tracking −0.035em, two-tone emphasis (navy + teal italic), the Cleanproof idea in our own palette |
| Product UI is the hero visual (Linear, Verrity, Convert, Notion, Framer) | Hero = a synthetic certificate plus a live verification panel, built from real app components, not an illustration |
| Hairline frame rules (Convert), mono/bracket eyebrows (Cleanproof, Ironveil) | "Ledger rails": hairline edge rules on landing sections, numbered eyebrows "01 — Verify" in small caps |
| Dark templates use **one accent** (Verity teal, Raycast red) on near-black | Dark theme: navy-black `#121820`, teal is the only saturated hue, gold reserved for the seal |
| Two templates **hid content until scroll animations ran** (blank mobile hero, blank second viewport) | **Rule:** content is never gated by animation. Motion is used only for interaction feedback and state changes, and it is disabled under reduced motion |
| Logo walls and "400+ companies" claims (Verrity, Vercel, Ironveil) | Not used: VERIDOCS has no customers. The trust section explains mechanisms instead |
| Inter/Geist are ubiquitous in AI-era sites | A distinct pairing: **Fraunces** (display) + **Instrument Sans** (UI). JetBrains Mono dropped; digests use the platform monospace stack to save a font download |
| Floating pill nav (Verrity) | Sticky translucent bar that gains a hairline border on scroll; no glass blur stacks |

## 4. Limitations

- Previews are third-party demo sites; their content (logos, numbers) is demo material, and VERIDOCS reproduces none of it.
- Mobile was inspected for Cleanproof and Verrity only; the others at desktop.
- Screenshots were for analysis and are not stored in the repo (third-party content).
- The probe sampled the first `h1`/`h2`; some sites' responsive sizes differ at other widths.
