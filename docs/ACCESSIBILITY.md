# Accessibility

Target: **WCAG 2.2 AA**. References: https://www.w3.org/WAI/standards-guidelines/wcag/ and the WAI-ARIA Authoring Practices patterns named below.

## Implemented

| Area | Implementation |
|------|----------------|
| Structure | Landmarks: banner, `nav` (Main / Mobile / Breadcrumb / Primary / Application sections), `main#main`, contentinfo; skip link; one `h1` per page; ordered section headings |
| Focus | 3px `--focus` outline (base layer) with offset; never removed without a replacement (`focus-within` rings on composite inputs); focus returns to the trigger when dialogs and menus close |
| Dialogs | Native `<dialog>.showModal()`: top layer, inert background, Escape, labelled by the title, described by the description; bottom sheets and drawers use the same component |
| Menus | APG menu button: `aria-haspopup`, `aria-expanded`, arrows/Home/End/Escape/Tab; `menuitemradio` + `aria-checked` for the theme selector; triggers with visible text take their name from content (WCAG 2.5.3) |
| Tabs | APG tabs: roving `tabindex`, arrows/Home/End, `aria-selected`, `aria-controls`; the panel is focusable |
| Combobox | Command palette: `role=combobox`, `aria-activedescendant`, listbox/options, empty state |
| Forms | Visible labels; required markers; `aria-invalid` + `aria-describedby` error text; focus to the first error; 16px inputs on phones |
| Status | Verification outcomes in `aria-live` regions; toasts in a polite region; loading uses `role=status`; errors use `role=alert` |
| State meaning | Seven states use glyph + text + colour; evidence rows say Pass/Fail/Not checked plus Live/Simulated in text |
| Charts | SVG `role=img` with a full textual summary, plus a **Show data table** toggle with a real `<table>` |
| Drag/canvas alternatives | The policy canvas (React Flow) never requires drag: nodes are selected by click, edited in the Properties inspector, and the **Structured editor** gives full keyboard editing (add/remove/negate/reorder/switch operator) |
| Scroll regions | Every scrollable code/netlist region is focusable (`tabIndex=0`) and named |
| Motion | `prefers-reduced-motion` disables animations and transitions; nothing essential is animated in |
| Touch | ≥ 44px primary targets; 36px minimum on dense desktop toolbars (above the WCAG 2.2 24px minimum) |
| Contrast | Tokens chosen for ≥ 4.5:1 text; raw gold is decorative only in light mode; dark state colours re-tuned |

## Automated results (axe-core 4.14.1 via @axe-core/playwright 4.14.1)

Tags: `wcag2a, wcag2aa, wcag21a, wcag21aa, wcag22aa`. Gate: zero **serious** or **critical** violations.

| Scope | Result |
|-------|--------|
| 26 routes × light + dark (52 scans), desktop Chromium 1280×900 | See docs/VISUAL_QA_REPORT.md §3 for the final run |

Defects found and fixed during this phase: label/name mismatch on the organisation switcher (2.5.3); non-focusable scrollable NAND lists (2.1.1); duplicate React Flow canvas mounted in a closed dialog; earlier phases fixed gold-text contrast and nested-interactive roles.

## Not yet verified (manual)

- Screen-reader walkthroughs (NVDA, VoiceOver) are not performed; automated checks cannot cover reading order nuance or announcement verbosity.
- React Flow's internal node focus management is the library's; the structured editor is the supported keyboard path.
- 200% zoom and text-spacing overrides spot-checked only through the 320px sweep (equivalent reflow width), not with every component.
- Windows High Contrast / forced-colors mode is not yet tuned.

**Status after Prompt 06B: still pending.** No manual screen-reader, forced-colors or zoom audit was performed in 06B, and none is claimed. A human auditor must complete these before any accessibility statement is published.

## Prompt 06B additions (automated / implemented)

- New routes (`/app/organizations`, `/docs` and three articles) were added to the 12-width sweep and the axe light/dark scans.
- The QR scanner: buttons have text labels; the camera dialog is a native modal `<dialog>` with a description saying that frames are not stored; camera errors are announced in a `role="status"` region; non-reference QR content is shown as text, never as a link.
- The guided demo: a labelled `progressbar`; focus moves to each step heading (E2E asserts this); results sit in an `aria-live="polite"` region; nothing is gated behind animation.
- The docs portal: a `role="search"` box with a visible-on-focus label; the sidebar `nav` is labelled, with `aria-current="page"`; code blocks are focusable (`tabIndex=0`) for keyboard scrolling; the copy result is announced.
- Menus render in the top layer (Popover API), so they are no longer clipped inside cards.
- Credentials filter inputs are now 44 px high and 16 px on phones.
