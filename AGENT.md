# AGENT.md — WesAI Engineering & Environment Guide

Instructions for AI coding assistants and human contributors working in this repository.

---

## 1. Google Environment & Package Management (CRITICAL)

- **Keep `bun.lock` (the Bun package/lockfile) in the repository root.**
  - Google AI Studio's cloud workspace relies on `bun` / `bun.lock` for fast package installation and environment hydration.
  - **Never delete, ignore, or replace `bun.lock`** when refactoring dependencies, migrating to npm, or cleaning up lockfiles.
  - Keep `package.json` cleanly aligned with `bun.lock`. If you add or upgrade packages outside AI Studio, regenerate `bun.lock` rather than removing it.
- **Node & CI/Render Compatibility**: `package.json` declares `"engines": { "node": ">=22.0.0" }` and `"start": "tsx server.ts"`. `.github/workflows/ci.yml` and `render.yaml` install dependencies using `npm install --include=dev` on Node.js 24, so all scripts in `package.json` must remain standard Node/npm compatible.

---

## 2. Architecture & Runtime Boundaries

- **Single-Port Full-Stack Entry (`server.ts`)**:
  - Development (`npm run dev`) runs Express via `tsx server.ts` on port `3000` with Vite middleware mounted inside Express (never inside `vite.config.ts`).
  - Production (`npm run build && npm start`) builds the React SPA into `dist/` and serves both static assets and `/api/*` + `WS /api/live` from `server.ts`.
- **Secrets Stay Server-Only**:
  - `GEMINI_API_KEY` (plus optional `GEMINI_API_KEY_2`, `GEMINI_API_KEY_3`, `GEMINI_API_KEYS`), `GROQ_API_KEY`, `WESAI_API_KEY_SECRET` / `WESAI_ADMIN_API_KEYS`, and `ADMIN_EMAILS` are read exclusively on the server (`server.ts`, `utils/firebaseTokenVerifier.ts`, `utils/groqClient.ts`).
  - Never expose API keys or server secrets to the browser, `.env.example`, or `firebase-applet-config.json`.
- **VS Code Companion (`vscode-extension/`)**:
  - Lightweight TypeScript sidebar client connecting to `server.ts` streaming chat. Supports browser loopback Google/Firebase sign-in (`/vscode-extension` → `/api/vscode-extension/auth/*`) with `SecretStorage` auto-refresh, user-scoped Firestore context loading (`utils/userFirestoreContext.ts`), sensitive-file context filtering (`vscode-extension/src/contextFilter.ts`), and optional `wesai_sk_...` Admin API key fallback.

---

## 3. Models & Endpoints

Keep frontend service callers synchronized with `constants.ts` and `server.ts`:

| Capability | Model / Auth | Route / Transport |
| :--- | :--- | :--- |
| General Chat, Search, Thinking, Video, Memory, Repair, Skill Routing | `gemini-helium` | `POST /api/gemini/chat/stream`, `/api/gemini/memory/*`, `/api/gemini/title`, `/api/gemini/artifact/repair`, `/api/gemini/skills/route` |
| Fallback Text & Local Models | `gemini-3.5-flash-lite`, `gemini-4-hydrogen`, optional `GROQ_MODEL`, localhost-only `LOCAL_LLAMA_URL` | Automatic server fallback chain (`groq_fallback`, `model_fallback`, `local_fallback`) |
| Image Generation | `gemini-2.5-flash-image` | `POST /api/gemini/image` *(free-tier developer keys may have quota 0)* |
| Sort, Score & Decide (Rubric / Batch Rank) | `gemini-decision-2` | `POST /api/gemini/decide`, `POST /api/gemini/decide/batch` |
| Background Jobs | Server job runner | `POST /api/jobs`, `GET /api/jobs/:id`, `POST /api/jobs/:id/cancel` |
| Live Audio/Video Voice | `gemini-2.5-flash-native-audio-preview-09-2025` | `WS /api/live` |
| VS Code Extension Bundle, Google Sign-In & Context | Verified Firebase Token + Loopback Handoff | `GET /api/vscode-extension/bundle`, `/download`, `POST /api/vscode-extension/auth/handoff`, `/exchange`, `/refresh`, `GET /api/vscode-extension/context` |
| Admin Telemetry, Keys, Quota Probes & MCP | Verified Firebase Token + Allowlist / `wesai_sk_...` | `GET /api/admin/access`, `/overview`, `PUT /api/admin/gemini-model`, `POST /api/admin/probe-quotas`, `/probe-groq`, `/api/admin/api-keys*`, `POST /api/mcp` |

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
  - All private user subcollections under `users/{userId}` (`memories`, `projects`, `skills`, `artifactVersions`, `templates`, `sessions`, and nested `messages`) require verified owner authentication (`isVerifiedOwner(userId)` for writes, `isOwner(userId)` + `userId == request.auth.uid` for reads/lists).
  - Top-level `sharedArtifacts/{shareId}` and `publicTemplates/{templateId}` allow public `get` reads (plus public template listing) with strict length/schema validation and verified-owner mutations; `adminMetrics/{dateKey}` and `adminApiKeys/{keyId}` are strictly admin-only.
  - `adminConfig/allowlist` preserves the configured primary owner and blocks collection listing and deletion.
  - Backend admin endpoints verify Firebase ID tokens via `utils/firebaseTokenVerifier.ts` and check the bootstrapped primary owner configuration, `ADMIN_EMAILS`, and Firestore `adminConfig/allowlist`.
  - **Zero-IAM VS Code Context Sync**: `utils/userFirestoreContext.ts` reads a signed-in user's Firestore `projects`, `memories`, and profile settings via Firestore REST using only the caller's verified `Bearer` Firebase ID token (no service-account IAM required), always passing `userId == uid` filters to match `firestore.rules`.

---

## 6. Verification Checklist Before Finishing Changes

Run these checks after modifying code:

```bash
npm run lint
npm run typecheck
npm test
npm run build
```
