# Mobile UX

Mobile is designed deliberately rather than shrunk. Supported and tested widths: **320, 360, 375, 390, 414, 430, 768, 820, 1024, 1280, 1440, 1920** (every route, no page-level horizontal overflow; `tests/e2e/routes.spec.ts`).

## Navigation

| Surface | Mobile behaviour |
|---------|------------------|
| Marketing | Logo, theme menu and a menu button; the menu opens a **right drawer** (`Dialog variant="drawer-right"`) with nav, solutions and sticky Verify / Explore demo actions |
| App | **Bottom navigation** (`nav[aria-label=Primary]`): Home · Credentials · Verify · PrivacyPass · More. "More" opens a **bottom sheet** with the secondary modules (Activity, Issue, Wallet, Bulk verify, Reports, Policies, Circuits, Issuers, Settings), the organisation context and a link to the website |
| Top bar | Compact logo + current page title (truncates), Search, Notifications, Theme. Breadcrumbs appear from `md` |

Safe areas: `viewport-fit=cover`; the bottom bar, sheets and dialog footers pad with `env(safe-area-inset-bottom)`; `<main>` reserves `6rem + inset` so the bar never covers content (asserted in E2E).

## Interaction rules

- Touch targets ≥ 44×44px for primary controls (buttons `h-11`, nav items `min-h-14`, list rows `min-h-12`); 36px only for dense desktop-only toolbars.
- Inputs are **16px on screens < 640px** (global rule) to prevent iOS focus zoom.
- Forms are single-column below `sm`; errors are inline, linked by `aria-describedby`, and focus moves to the first invalid field.
- Dialogs: bottom sheets on phones (`variant="sheet"`, grab handle, `max-height: 88dvh`, scroll inside, sticky footer actions); side drawers from `md`.
- Tabs scroll horizontally (`scrollbar-none`, arrow keys) instead of wrapping.
- Tables become cards below `md` (credentials, issuers, bulk results). The credentials table also has a Cards view at every size.

## Key flows on a phone

**Document verification** (`/app/verify`):
1. Pick a synthetic package (horizontal chip row).
2. Tap **Run verification**, a sticky button above the bottom bar.
3. The **outcome comes first**: state badge, plain-language summary, "N of 6 layers simulated".
4. Expand any evidence row (Live/Simulated tag, question, note, code).
5. **Download demo report (JSON)**.
The document preview is a collapsible section with zoom, JSON view and a full-screen viewer.

**PolicyEngine** (`/app/policies/[id]`):
- Phones open in the **structured editor**: a vertical builder of "All of / Any of" groups with large rows, inline add-select, OR/AND toggle, remove buttons and live true/false dots.
- The **properties inspector** and **simulation** stack below; the component toolbar wraps.
- **Full-screen circuit** opens the React Flow canvas in a full-screen dialog with pinch zoom, +/− and fit controls.
- All editing and simulation tasks work without the canvas.

**Credentials**: search, state filter and a view toggle stack; selection checkboxes on cards; tap a title for a bottom-sheet preview with a certificate and actions.

## Known mobile limitations

- The React Flow canvas is usable but not ideal for editing on narrow screens; the structured editor is the recommended mobile path.
- Full-page screenshots show the fixed bottom bar mid-page; this is a capture artifact of fixed elements, not a layout defect.
