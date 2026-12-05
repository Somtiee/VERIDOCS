# UI Components

All components use semantic tokens and support light and dark themes. Add new components here; reuse before creating.

## Primitives (`src/components/ui/`)

| Component | File | Notes |
|-----------|------|-------|
| `Button`, `ButtonLink`, `buttonClass` | `button.tsx` | primary · secondary · ghost · danger · inverse; sm/md/lg. Don't put responsive `hidden` on it; wrap it instead |
| `Dialog` | `dialog.tsx` | Native `<dialog>.showModal()`. Variants: `center`, `top`, `drawer-left`, `drawer-right`, `sheet` (bottom on phones, right drawer from md), `fullscreen`. Optional sticky `footer`. Escape, backdrop click, focus return; closes when a route is hidden by `<Activity>` |
| `Menu` | `menu.tsx` | APG menu button: arrows, Home/End, Escape/Tab; `selectable` (menuitemradio); `nameFromContent` when the trigger has visible text. **06B:** rendered in the top layer with the native Popover API (`popover="manual"`): `position: fixed` from the trigger rect, clamped to the viewport, flips above when there is no room below, follows scroll/resize. Never clipped by `overflow` ancestors; **no z-index** |
| `Tabs`, `Segmented` | `tabs.tsx` | APG tabs (automatic activation, scrollable list, underline or pill); segmented radio group |
| `BarChart`, `ProportionBar` | `chart.tsx` | SVG with `role=img` summaries and a **Show data table** toggle |
| `ToastProvider`, `useToast` | `toast.tsx` | Polite live region; mounted in the root layout |
| `ResponsiveTable` | `responsive-table.tsx` | Table ≥ md, cards below |
| `EmptyState`, `ErrorState`, `SuccessState`, `LoadingState`, `Skeleton` | `states.tsx` | `role=status` / `role=alert` |
| `PreviewNotice`, `PreviewBadge`, `LiveBadge` | `preview.tsx` | Mandatory mock labelling |
| `Container`, `SectionHeading`, `AppPageHeader`, `Card`, `Stat`, `formatDate` | `layout.tsx` | |
| `Icon.*` | `icons.tsx` | 1.7px stroke on a 24px grid; decorative unless `label` |

## Brand (`src/components/brand/`, `public/brand/`, `src/app/`)

`BrandMark`, `Logo` (theme-aware CSS vars) · `veridocs-mark.svg`, `veridocs-logo.svg`, `veridocs-logo-dark.svg`, `veridocs-symbol-mono.svg`, `veridocs-wordmark.svg` · favicon `app/icon.svg` · social image `app/opengraph-image.png`, rendered reproducibly by `scripts/render-social-image.mjs`.

## Verification (`src/components/verification/`)

| Component | Purpose |
|-----------|---------|
| `Certificate` | Synthetic certificate rendering; highlights changed fields |
| `EvidencePanel` | Outcome + expandable layer rows (Live/Simulated) + issuer meta + live fingerprints + report download |
| `VerificationWorkspace` | Package chips, split document/evidence layout (evidence first on mobile), zoom, JSON view, full screen, tamper input, sticky Run |
| `useScenarioVerification`, `buildDemoReport`, `downloadJson` | Real structure + integrity; merges labelled simulated layers |
| `FileFingerprint` | Local SHA-256 of a file with comparison |
| `LayerList` | Static layer list |
| `VerificationStateBadge`, `StateGlyph` | Seven states |

## App (`src/components/app/`, `src/components/app-shell/`)

`AppShell` (sidebar, breadcrumbs, search, theme, bottom nav, More sheet) · `OrgSwitcher` (selectable `Menu`; view filter) · `NotificationBell` (`Dialog` sheet with real history) · `CommandPalette` (combobox + listbox) · `IssueForm` (landing showcase; drafts only, links to `/app/issue`) · `JsonVerifier` (structure check only, labelled) · `VerifyTabs` · `IssuerDirectory` · `SettingsPanel` · `analytics.tsx` (landing illustration, synthetic series, labelled) · `CanonicalJson`.

## Local data (`src/components/local/`, 06B additions)

| Component | File | Notes |
|-----------|------|-------|
| `QrScanner` | `qr-scanner.tsx` | “Scan with camera” (`Dialog` sheet: device select, front/rear, 200 ms decode loop, stream stopped on close/hidden/unmount) and “Scan an image”; non-reference payloads shown as inert text |
| `OrganizationsAdmin` | `organizations-admin.tsx` | Create/edit (`Dialog`), switch, generate key, export, delete with impact summary; loading/empty/error/corrupted states |
| `DataCenter` | `data-center.tsx` | Key inventory, storage estimate, backup export, validated restore (merge/replace `Dialog`), guided-demo reset, security/limitations |
| `NotificationSettings` | `notification-settings.tsx` | Enable, window (7–90 days), kinds; states clearly that checks run only while the app is open |
| `HolderBindingPanel`, `ChallengePanel`, `BindingSummary` | `holder-binding-panel.tsx`, `challenge-panel.tsx` | Holder key + issuer binding; verifier challenge; binding result with the local-replay and not-identity caveats |

## Docs portal (`src/components/docs/`, 06B)

`DocsNav` (sticky sidebar ≥ lg; “Browse docs” `Dialog` sheet below) · `DocsSearch` (client-side over the static index) · `DocArticleView` (TOC inline < xl, sticky ≥ xl; prev/next) · `CodeBlock` (dependency-free tokenizer using design tokens; copy button with fallback message) · `Playground` (`jcs`, `qr`, `states`).

## PolicyEngine (`src/components/policy/`, Phase 07)

| Component | File | Notes |
|-----------|------|-------|
| `PolicyWorkbench` | `policy-workbench.tsx` | Palette (drag **or** press to add), canvas / structured tabs (structured is the default on phones), inspector, live what-if simulation, analysis tabs (step-by-step, truth table, expression, JSON), import/export/save/delete (confirmation via `Dialog`), full-screen canvas |
| `PolicyCanvas` | `policy-canvas.tsx` | Editable React Flow (MIT), **lazy-loaded** via `next/dynamic`; refuses invalid and circular connections with a spoken reason; Delete/Backspace removes |
| `DND_MIME`, `PaletteItem` | `palette.ts` | Kept apart so the palette never imports React Flow |
| `NodeEditor`, `nodeLabel` | `node-editor.tsx` | Keyboard alternative for every canvas edit: condition parameters, gate operator, connect/disconnect (only valid candidates offered), set output |
| `NandGraph` | `nand-graph.tsx` | Read-only netlist diagram (≤ 400 gates drawn); the gate list gives the same information as text |
| `CircuitExplorer` | `circuit-explorer.tsx` | Policy + evidence source (what-if or a local credential), result, downloads, step/run, diagram, gate list, truth table, explanation |
| `PolicyCheckPanel` | `policy-check-panel.tsx` | Policy evaluation beneath a verification result; never changes the state; reports + explorer hand-off |
| `PolicyLibrary`, `PolicyDemo`, `PolicyEditorLoader` | `policy-library.tsx`, `policy-demo.tsx`, `policy-editor-loader.tsx` | Templates + saved policies (loading/empty/error); six-step revocation demo; `?id=` / `?new=1` / `?import=1` |
| `PolicyOutcomeBadge`, `TriBadge`, `TriPicker`, `EvidenceTable`, `ExplanationList`, `CircuitFacts`, `IssueList`, `TruthTable`, `ExpressionBlock`, `CircuitHonestyNote` | `policy-shared.tsx` | Outcomes use icon + text + colour and words distinct from the seven verification states; truth table is paged with a caption |

## Marketing (`src/components/marketing/`)

`SiteHeader` (Solutions menu, theme menu, drawer) · `SiteFooter` · `HeroPreview` (06B: real ephemeral-key signing and verification in memory) · `ModuleShowcase` · `FlowIllustration` · `PrivacyPassDemo` · `PolicyPipeline` · `PolicyCircuit` (labelled illustration) · `Solutions` · `GuidedDemo` (06B: 11 real steps, progress bar, focus moves to each step heading) · `AudiencePage` · `PageIntro`, `FeatureGrid`, `Prose` · `PublicVerify` · `Lifecycle`.

## Theme

`ThemeSelect` (Light / Dark / System menu) and `ThemeToggle` · store in `src/client/theme.ts` · pre-paint bootstrap in `app/layout.tsx`.
