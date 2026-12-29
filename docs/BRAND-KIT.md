# WesAI Brand Kit & Design Constitution

This document is the canonical visual and verbal identity guide for **WesAI — The Generalist Codex**. All UI work, generated interactive HTML tools, marketing surfaces, and documentation updates must follow these tokens and standards so every view stays cohesive.

---

## 1. Brand Identity & Voice

- **Product Name**: `WesAI` (`Wes` + `AI`)
- **Tagline**: `The Generalist Codex`
- **Mission Copy**: *Your AI-powered personal assistant, strategic partner, and creative force multiplier.*
- **Voice & Tone**:
  - Strategic, precise, systems-minded, and direct.
  - Confident without hype, generic AI clichés, or verbose filler.
  - Clean, scannable microcopy (`tabular-nums` on counts/metrics; concise labels on buttons and tabs).

---

## 2. Official Brand Assets

All official SVG and raster brand files live in [`public/`](../public/) and the reusable React logo components:

| Asset | Path | Usage |
| :--- | :--- | :--- |
| **Primary Vector Logo** | [`public/logo.svg`](../public/logo.svg) | Primary geometric `W` mark & favicon (`Turquoise -> Vivid Azure` gradient) |
| **React Logo Component** | [`components/WesAILogo.tsx`](../components/WesAILogo.tsx) | Use `variant="icon"` or `variant="full"` (`small` / `medium` / `large` / `xl`) in UI |
| **Chat Avatar Component** | [`components/WesAIIcon.tsx`](../components/WesAIIcon.tsx) | Model turn avatar in chat streams |
| **Favicon** | [`public/logo.svg`](../public/logo.svg) | Active browser icon and primary geometric `W` mark |
| **Brand Kit & Collateral** | [`public/WESAI BRAND KIT.png`](../public/WESAI%20BRAND%20KIT.png), [`public/WESAI CARD.png`](../public/WESAI%20CARD.png), [`public/WESAI NO COUNTER.png`](../public/WESAI%20NO%20COUNTER.png), [`public/LOGO.png`](../public/LOGO.png), [`public/Org Profile.png`](../public/Org%20Profile.png), [`public/Tagline _ Merch _ Etc.png`](../public/Tagline%20_%20Merch%20_%20Etc.png) | Visual reference sheets, org profile & collateral assets |

### Logo Usage Rules
- Always render the SVG wordmark (`Wes` in `#020202` light / `#f3f4f7` dark + `AI` in the `Turquoise -> Vivid Azure` linear gradient).
- Preserve clear space around the `W` mark; do not distort aspect ratios, apply heavy drop shadows, or recolor the mark outside light/dark monochrome fallback or the official gradient.

---

## 3. Color Palette & Surface Tokens

### Core Brand Colors

| Role | Name | Hex | CSS / Tailwind Token |
| :--- | :--- | :--- | :--- |
| **Light Canvas / Dark Text** | Cool Off-White | `#f3f4f7` | `--background` (light), `--text-main` (dark) |
| **Dark Canvas / Light Text** | Obsidian Black | `#020202` | `--background` (dark), `--text-main` (light) |
| **Primary Brand Accent** | Turquoise | `#34d399` | `primary` / focus rings / active indicators |
| **Secondary Brand Accent** | Vivid Azure | `#22d3ee` | `accent` / dark selection / gradient endpoint |
| **Brand Gradient** | Turquoise -> Vivid Azure | `#34d399` -> `#22d3ee` | `linear-gradient(135deg, #34d399, #22d3ee)` |

### Surface Hierarchy (Light & Dark)

| Surface | Light Mode | Dark Mode | Rules |
| :--- | :--- | :--- | :--- |
| **Workspace Canvas** | `#f3f4f7` | `#020202` | Main app & view background |
| **Sticky View Header** | `bg-white/85` | `bg-[#0a0a0a]/90` | `backdrop-blur-sm` + `1px` bottom hairline |
| **Sidebar Rail** | `#fcfcfc` | `#121212` | `1px` right hairline border (`border-zinc-200 dark:border-white/5`) |
| **Elevated Card / Panel** | `#ffffff` | `#111114` | Single-elevation flat card (`rounded-xl border border-zinc-200 dark:border-white/10`), **no drop-shadow stacking** |
| **Muted / Input Surface** | `bg-zinc-100` | `bg-white/5` | Focus transitions to `#ffffff` (light) or `#121215` (dark) with `focus:border-[#34d399]` |
| **Hairline Dividers** | `border-zinc-200` | `border-white/10` | `1px` subtle borders instead of heavy shadows |
| **Selection Highlight** | `rgba(52, 211, 153, 0.3)` | `rgba(34, 211, 238, 0.35)` | Defined in [`index.html`](../index.html) |

### Semantic Status & Contrast Rules
- **Active Navigation State**: `bg-emerald-500/10 text-emerald-700 dark:text-[#34d399]` (always use high-contrast `emerald-700` on light surfaces and `#34d399` on obsidian dark surfaces).
- **Selected Filter Tab / Primary CTA**: `bg-zinc-900 dark:bg-white text-white dark:text-[#020202]` or `dark:bg-[#34d399] text-[#020202]` for high-emphasis workspace actions.
- **Avoid Decorative Noise**: Do not add decorative pulsing status dots, thick left accent borders (`border-l-4`), or scatter pill badges over static metadata.

---

## 4. Typography

- **UI Font (`font-sans`)**: `Inter`, `system-ui`, `sans-serif` (weights `300`, `400`, `500`, `600`; `700` for display logo wordmark).
- **Monospace Font (`font-mono`)**: `Fira Code`, `monospace` (weights `400`, `500`) for code blocks, prompt artifacts, JSON/CSV previews, and telemetry figures.
- **Type Scale & Behavior**:
  - Workspace View `<h1>`: `text-xl sm:text-2xl font-semibold tracking-tight`
  - Workspace Subtitle: `text-xs sm:text-sm text-zinc-500 dark:text-zinc-400 leading-relaxed`
  - Section Headers: `text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400`
  - Numerical Values / Quotas / Latency: always apply `tabular-nums` so columns align cleanly.

---

## 5. Mobile-First Layout, Popover Navigation & Component Rules

- **Phone-First Ergonomics (`<768px` Priority)**:
  - Design and verify every view on compact mobile screens (`360px–430px`) first, then scale smoothly upward to medium split panes (`640px–899px`) and full desktop layouts (`>=900px`).
  - Enforce `>=44px` minimum touch hitboxes on all mobile buttons, icon tiles, and triggers, and keep sticky chrome minimal so content owns the viewport.
- **2-Button Mobile Header & Popover Disclosure**:
  - Mobile top bars across Chat, Live, and all workspace views use a single clean row: `[☰ Sidebar]` on the left, truncated page title centered, and `[••• Actions]` popover (`components/MobileActionMenu.tsx`) on the right.
  - Move secondary actions, view switches, and overflow navigation destinations into anchored popovers (`MobileActionMenu` and the Sidebar `More` popover) instead of multi-button or multi-row headers.
- **Unified Stacked Icon Tiles (`components/IconTabBar.tsx`)**:
  - Render compact tabs and category filter strips using `COMPACT_ICON_TILE_TOKENS` (`16px` Lucide icon stacked above an `11px` caption inside a `min-h-[52px]` rounded-xl tile with `tabular-nums` top-right badge).
  - `2–5` items use even single-row grids (`grid-cols-2` through `grid-cols-5`); `6+` items wrap into a **4-column icon-tile grid** (`grid-cols-4 gap-1`) with no horizontal clipping or pill chips.
  - Place Search, Sort, and Favorites in a full-width bounded row (`min-w-0 w-full`) directly below the icon tiles on compact screens.
- **Shared View Container**: Wrap every full-page sidebar view in [`components/WorkspaceViewShell.tsx`](../components/WorkspaceViewShell.tsx):
  - Container width: `max-w-6xl mx-auto`
  - Scrollable mobile sub-bars: filter/tab sub-bars scroll naturally with page content on `<768px` so sticky headers stay lightweight.
  - Collapsed sidebar clearance: pass `isSidebarCollapsed={!ui.desktopSidebarOpen}` so desktop titles stay clear of the floating sidebar toggle (`top-3 left-3`).
- **Button & Tab Discipline**:
  - Use `rounded-lg` / `rounded-xl` on action buttons and tiles; keep `whitespace-nowrap` on button labels and `truncate` on icon-tile labels so text never collides.
  - Use `rounded-xl` (`12px`) on cards, panels, and search inputs.
- **Motion & Polish**:
  - Keep transitions subtle (`transition-colors`, `transition-opacity`, `duration-150`) and preserve dark code scrollbars via `.dark-code-surface`.

---

## 6. Interactive HTML Artifact Standards

When generating single-file HTML artifact tools inside chat or updating [`data/artifactTemplates.ts`](../data/artifactTemplates.ts):
- Default to clean, responsive styling aligned with WesAI's `#f3f4f7` / `#020202` neutral contrast, `#111114` dark cards, `#34d399` / `#22d3ee` interactive accents, `Inter` + `Fira Code` stacks, and hairline `1px` borders.
- Support both light and dark readability cleanly without external CSS framework assumptions failing offline.
