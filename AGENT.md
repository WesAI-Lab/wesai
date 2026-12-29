# AGENT.md — WesAI Engineering & Environment Guide

Instructions for AI coding assistants and human contributors working in this repository.

---

## 1. Google Environment & Package Management (CRITICAL)

- **Keep `bun.lock` (the Bun package/lockfile) in the repository root.**
  - Google AI Studio's cloud workspace relies on `bun` / `bun.lock` for fast package installation and environment hydration.
  - **Never delete, ignore, or replace `bun.lock`** when refactoring dependencies, migrating to npm, or cleaning up lockfiles.
  - Keep `package.json` cleanly aligned with `bun.lock`. If you add or upgrade packages outside AI Studio, regenerate `bun.lock` rather than removing it.
- **CI & Render Compatibility**: `.github/workflows/ci.yml` and `render.yaml` install dependencies using `npm install --include=dev` on Node.js 24, so all scripts in `package.json` must remain standard Node/npm compatible.

---

## 2. Architecture & Runtime Boundaries

- **Single-Port Full-Stack Entry (`server.ts`)**:
  - Development (`npm run dev`) runs Express via `tsx server.ts` on port `3000` with Vite middleware mounted inside Express (never inside `vite.config.ts`).
  - Production (`npm run build && npm start`) builds the React SPA into `dist/` and serves both static assets and `/api/*` + `WS /api/live` from `server.ts`.
- **Secrets Stay Server-Only**:
  - `GEMINI_API_KEY` and `ADMIN_EMAILS` are read exclusively on the server (`server.ts`, `utils/firebaseTokenVerifier.ts`).
  - Never expose Gemini API keys to the browser or store secrets in `.env.example` or `firebase-applet-config.json`.

---

## 3. Models & Endpoints

Keep frontend service callers synchronized with `constants.ts` and `server.ts`:

| Capability | Model ID | Route / Transport |
| :--- | :--- | :--- |
| General Chat, Search, Thinking, Video, Memory | `gemini-helium` | `POST /api/gemini/chat/stream`, `/api/gemini/memory/*`, `/api/gemini/title` |
| Fallback Text Models | `gemini-3.5-flash-lite`, `gemini-4-hydrogen` | Automatic server fallback chain |
| Image Generation | `gemini-2.5-flash-image` | `POST /api/gemini/image` *(free-tier developer keys may have quota 0)* |
| Sort, Score & Decide (Rubric / Batch Rank) | `gemini-decision-2` | `POST /api/gemini/decide`, `POST /api/gemini/decide/batch` |
| Live Audio/Video Voice | `gemini-2.5-flash-native-audio-preview-09-2025` | `WS /api/live` |
| Admin Telemetry & Quota Probes | Verified Firebase Token + Allowlist | `GET /api/admin/access`, `GET /api/admin/overview`, `POST /api/admin/probe-quotas` |

---

## 4. UI, Brand Kit & Mobile-First UX Conventions

- **Phone-First Priority (MANDATORY)**:
  - Always prioritize **mobile UX (`<768px`)** and narrow split-pane ergonomics first before expanding into multi-column desktop layouts.
  - Keep `useWorkspaceLayout()` (`contexts/WorkspaceLayoutContext.tsx`) locked to `compact` whenever `useIsMobile()` (`<768px`) is true or the workspace `<main>` width is `<640px` (`resolveWorkspaceLayoutTier` in `utils/responsiveLayout.ts`). Never let `0px` or unmeasured frames fall back to desktop `wide` rows on mobile.
- **Decluttered Popover & Progressive Disclosure Navigation**:
  - Never crowd mobile top headers or sidebar rails with extra icon buttons, inline action rows, or pill strips.
  - Keep mobile view headers strictly to **two buttons**: `[☰ Sidebar]` on the left, centered truncated title, and `[••• Actions]` popover (`components/MobileActionMenu.tsx`) on the right.
  - Hide secondary navigation destinations, filters, and overflow tools inside clean, anchored popovers (`MobileActionMenu`, Sidebar `More` popover in `components/SidebarHeader.tsx`, and the composer `+` menu) rather than cluttering persistent bars.
- **Unified Compact Icon-Tile Standard (`components/IconTabBar.tsx`)**:
  - Use `IconTabBar` and `COMPACT_ICON_TILE_TOKENS` consistently across all tabs and category filter strips (avoid pill chips).
  - Compact/mobile layout rules: `2–5` items render in an even single-row grid (`grid-cols-2` to `grid-cols-5`), `6+` items wrap cleanly into a **4-column icon-tile grid** (`grid-cols-4`), and Search / Sort / Favorites controls sit in a full-width bounded row (`min-w-0 w-full`) directly below the icon tiles.
- **Follow the Brand Kit (`docs/BRAND-KIT.md`)**:
  - Read and adhere to [`docs/BRAND-KIT.md`](./docs/BRAND-KIT.md) for all UI changes, new workspace components, generated HTML artifact templates, copy, and visual assets (`public/logo.svg`, `components/WesAILogo.tsx`).
- **Full In-Workspace Views**:
  - All primary sidebar views—**Library** (`components/ArtifactsLibrary.tsx`), **Projects** (`components/ProjectsView.tsx`), **Tasks** (`components/BackgroundTasksView.tsx`), **Templates** (`components/TemplateLibraryView.tsx`), **Sort & Decide** (`components/DecisionEvaluatorView.tsx`), **Skills** (`components/SkillsView.tsx`), **Memory** (`components/MemoryView.tsx`), and **Admin & Quotas** (`components/AdminDashboardView.tsx`)—render inside `components/WorkspaceViewShell.tsx`.
  - Pass `isSidebarCollapsed={!ui.desktopSidebarOpen}` into every view so desktop headers stay clear of the floating sidebar toggle (`top-3 left-3`).
  - Keep modals limited to focused overlays such as `SettingsModal` and `ConfirmationModal`.
- **Styling Tokens**:
  - Backdrop: `#f3f4f7` (light) / `#020202` (dark).
  - Card Surfaces: flat single-elevation `rounded-xl bg-white dark:bg-[#111114] border border-zinc-200 dark:border-white/10`.
  - Dynamic Brand Accents: `turquoise` default (`#34d399` / `#22d3ee`) plus user-selectable accent palettes, with `text-accent-ink` and `bg-primary/12` for accessible contrast.
  - Use `tabular-nums` on numerical metrics/counters and `whitespace-nowrap` on filter tabs and action buttons.
- **Sidebar Memoization**:
  - `components/Sidebar.tsx` exports `React.memo(Sidebar, areSidebarPropsEqual)`. Whenever adding a view state or header prop to `Sidebar`, update `areSidebarPropsEqual` as well.
- **Future AI Architecture Note (Firebase AI Logic / Genkit)**:
  - Keep clean separation between UI shells and AI transport callers (`services/*`) so WesAI can optionally adopt **Firebase AI Logic** (or **Genkit** flows) for mobile-first direct client/App Check-protected or hybrid AI routing in future phases.

---

## 5. Auth, Memory & Firestore Security

- **Firestore Rules (`firestore.rules`)**:
  - All user documents (`users/{userId}`, `memories`, `sessions`, `messages`) require verified owner authentication (`isVerifiedOwner(userId)`).
  - `adminConfig/allowlist` preserves the bootstrapped owner email (`tsumikageno@gmail.com`) and blocks collection listing and deletion.
  - Admin backend endpoints verify Firebase ID tokens via `utils/firebaseTokenVerifier.ts` and check `PRIMARY_ADMIN_EMAIL`, `ADMIN_EMAILS`, and Firestore `adminConfig/allowlist`.

---

## 6. Verification Checklist Before Finishing Changes

Run these checks after modifying code:

```bash
npm run lint
npm run typecheck
npm test
npm run build
```
