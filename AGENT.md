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

## 4. UI, Brand Kit & Workspace Conventions

- **Follow the Brand Kit (`docs/BRAND-KIT.md`)**:
  - Read and adhere to [`docs/BRAND-KIT.md`](./docs/BRAND-KIT.md) for all UI changes, new workspace components, generated HTML artifact templates, copy, and visual assets (`public/logo.svg`, `components/WesAILogo.tsx`).
- **Full In-Workspace Views**:
  - All five primary sidebar views—**Library** (`components/ArtifactsLibrary.tsx`), **Templates** (`components/TemplateLibraryView.tsx`), **Sort & Decide** (`components/DecisionEvaluatorView.tsx`), **Memory** (`components/MemoryView.tsx`), and **Admin & Quotas** (`components/AdminDashboardView.tsx`)—render as full workspace pages wrapped in `components/WorkspaceViewShell.tsx`.
  - Pass `isSidebarCollapsed={!ui.desktopSidebarOpen}` into every view so headers stay clear of the floating desktop sidebar toggle (`top-3 left-3`).
  - Keep modals limited to focused overlays such as `SettingsModal` and `ConfirmationModal`.
- **Styling Tokens**:
  - Backdrop: `#f3f4f7` (light) / `#020202` (dark).
  - Card Surfaces: flat single-elevation `rounded-xl bg-white dark:bg-[#111114] border border-zinc-200 dark:border-white/10`.
  - Accents: `#34d399` (emerald/turquoise) and `#22d3ee` (vivid azure), with uniform active nav state (`bg-emerald-500/10 text-emerald-700 dark:text-[#34d399]`).
  - Use `tabular-nums` on numerical metrics/counters and `whitespace-nowrap` on filter tabs and action buttons.
- **Sidebar Memoization**:
  - `components/Sidebar.tsx` exports `React.memo(Sidebar, areSidebarPropsEqual)`. Whenever adding a view state or header prop to `Sidebar`, update `areSidebarPropsEqual` as well.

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
