# WesAI Architecture

## System overview

WesAI is a React 19 single-page application backed by an Express server. The browser communicates with the server for all Gemini interactions and admin telemetry, while Firebase provides authentication and durable user data.

```text
Browser (React + Vite)
  |-- HTTP/SSE --> Express server (server.ts) --> Gemini API & Decisions API
  |-- WebSocket -> Express Live bridge      --> Gemini Live API
  |-- Firebase SDK -------------------------> Firebase Auth + Firestore
```

## Frontend & Workspace Views

- [index.tsx](../index.tsx) bootstraps the React application.
- [App.tsx](../App.tsx) handles public and authenticated routing (`LoginPage` eager; `Workspace`, `SharedArtifactView`, and `LegalPage` lazy-loaded behind `Suspense` boundaries so public visitors avoid downloading the authenticated bundle).
- [components/Workspace.tsx](../components/Workspace.tsx) coordinates the active workspace surface (`chat`, `library`, `projects`, `tasks`, `templates`, `decisions`, `skills`, `memory`, `admin`), live audio mode, memoized streaming callbacks for `ChatInterface`, and on-demand lazy overlays (`ArtifactPanel`, `GlobalSearchModal`, `ImagePreview`).
- [components/WorkspaceViewShell.tsx](../components/WorkspaceViewShell.tsx) and [contexts/WorkspaceLayoutContext.tsx](../contexts/WorkspaceLayoutContext.tsx) provide a **phone-first** responsive layout system (`<768px` compact floor via `resolveWorkspaceLayoutTier` + `ResizeObserver` on `<main>`):
  - **2-Button Mobile Header & Popover Menus**: Mobile top bars show `[☰ Sidebar]`, centered title, and `[•••]` anchored action popover ([components/MobileActionMenu.tsx](../components/MobileActionMenu.tsx)), hiding secondary controls cleanly while scrolling filter sub-bars with body content.
  - **Unified Icon-Tile Navigation ([components/IconTabBar.tsx](../components/IconTabBar.tsx))**: Standardizes stacked `16px` icon-above-label tiles across all views (`2–5` items in even rows, `6+` in 4-column wrapping grids) with Search/Sort/Favorites stacked in a dedicated full-width row beneath.
  - **Library** ([components/ArtifactsLibrary.tsx](../components/ArtifactsLibrary.tsx)) — Searchable gallery of HTML, SVG, CSV, Markdown, image, and code artifacts extracted from sessions, plus published share links.
  - **Projects** ([components/ProjectsView.tsx](../components/ProjectsView.tsx)) — Shared project context spaces with cross-chat workspace recall controls.
  - **Background Tasks** ([components/BackgroundTasksView.tsx](../components/BackgroundTasksView.tsx)) — Scheduled generation jobs that feed results back into chat or artifacts.
  - **Templates** ([components/TemplateLibraryView.tsx](../components/TemplateLibraryView.tsx)) — Built-in, personal, and community HTML tool & dashboard templates ([data/artifactTemplates.ts](../data/artifactTemplates.ts)) with live preview and one-click loading into chat.
  - **Sort & Decide** ([components/DecisionEvaluatorView.tsx](../components/DecisionEvaluatorView.tsx)) — Modular orchestrator delegating to `components/decisions/*` (`DecisionInputPanel`, `DecisionRulesBuilder`, `DecisionResultsPanel`, `ProbabilityOutcome`) and pure helpers ([utils/decisionEvaluatorUtils.ts](../utils/decisionEvaluatorUtils.ts)), backed by `gemini-decision-2`.
  - **Skills** ([components/SkillsView.tsx](../components/SkillsView.tsx)) — Custom prompt skill studio alongside built-in templates and Auto Skill Picking.
  - **Memory** ([components/MemoryView.tsx](../components/MemoryView.tsx)) — Personal Intelligence management, smart memory cleanup/merging, summary generation, `.json` chat import, and custom instructions.
  - **Admin & Quotas** ([components/AdminDashboardView.tsx](../components/AdminDashboardView.tsx)) — Modular allowlist-gated orchestrator delegating to `components/admin/*` (`AdminQuotasTab`, `AdminInsightsTab`, `AdminAccessTab`) and pure helpers ([utils/adminDashboardUtils.ts](../utils/adminDashboardUtils.ts)), including localhost-only guards for local llama.cpp controls.
- **Public Shares**: [components/SharedArtifactView.tsx](../components/SharedArtifactView.tsx) renders unauthenticated read-only snapshots at `/share/:id` using sanitized, length-bounded Firestore documents (`sharedArtifacts/{shareId}`).
- **Sidebar & Popover Overflow**: [components/Sidebar.tsx](../components/Sidebar.tsx), [components/SidebarHeader.tsx](../components/SidebarHeader.tsx), and [components/SessionList.tsx](../components/SessionList.tsx) pair a 5-tile mobile quick dock + `More` popover (mirroring modern nested popup disclosure to eliminate sidebar clutter) with [hooks/useSidebarPreferences.ts](../hooks/useSidebarPreferences.ts) and [utils/sessionUtils.ts](../utils/sessionUtils.ts).
- **Auto-Opening HTML Artifacts & Collapsible Pasted Chats**: Code responses containing ```html blocks auto-open in the lazy-loaded side `ArtifactPanel` with live sandboxed `iframe` execution and code/preview switching; long pasted snippets collapse cleanly inside both the composer and chat bubbles.
- Vite builds the frontend into `dist/`.
- **Future AI Transport Option (Firebase AI Logic / Genkit)**: Frontend AI service callers stay decoupled from React UI views so WesAI can cleanly adopt **Firebase AI Logic** (with Firebase App Check) or **Genkit** flows if direct mobile-first SDK execution is needed alongside `server.ts`.

## Server (`server.ts`)

[server.ts](../server.ts) owns the server boundary, keeps `GEMINI_API_KEY` off the client, and tracks in-process telemetry via [utils/adminTelemetry.ts](../utils/adminTelemetry.ts).

### HTTP routes

| Route | Purpose |
| :--- | :--- |
| `GET /healthz` | Non-Gemini platform health check. Reports server status and whether a Gemini key is configured. |
| `POST /api/gemini/chat/stream` | Streams multimodal chat responses over SSE (`gemini-helium`, search grounding, thinking budget, and fallback models). |
| `POST /api/gemini/image` | Generates an image (`gemini-2.5-flash-image`) and returns a data URL. |
| `POST /api/gemini/memory/summary` | Summarizes saved Personal Intelligence memory notes. |
| `POST /api/gemini/memory/extract` | Extracts suggested memorable facts/preferences after a chat turn. |
| `POST /api/gemini/title` | Generates a concise conversation title. |
| `POST /api/gemini/decide` | Evaluates a single rubric decision (`yes_no`, `choice`, `score`) via `gemini-decision-2`. |
| `POST /api/gemini/decide/batch` | Scores, ranks, and sorts multiple items in parallel against a rubric via `gemini-decision-2`. |
| `GET /api/admin/access` | Verifies the caller's Firebase ID token and reports whether the user's verified email is admin-allowlisted. |
| `GET /api/admin/overview` | Returns server telemetry, recent route activity, model distribution, and cached quota probe results (admin only). |
| `POST /api/admin/probe-quotas` | Runs lightweight availability/quota probes across configured Gemini models (admin only). |

The server uses lazy, shared `GoogleGenAI` SDK clients (`sharedAi`, `sharedLiveAi`, `sharedDecisionsAi`). The cache refreshes automatically if `GEMINI_API_KEY` changes during a long-running process.

### Live audio (`WS /api/live`)

`WS /api/live` accepts same-origin browser connections and bridges audio/video input to the Gemini Live API (`gemini-2.5-flash-native-audio-preview-09-2025`, `v1beta`). The bridge validates the origin, limits frame size, forwards audio/video input, and relays audio/status events back to the browser.

## Persistence and trust boundaries

- **Firebase Authentication**: Identifies users in the browser; ID tokens are verified server-side for admin routes using [utils/firebaseTokenVerifier.ts](../utils/firebaseTokenVerifier.ts).
- **Cloud Firestore**: Stores profiles (`users/{userId}`), Personal Intelligence notes (`users/{userId}/memories/{memoryId}`), sessions (`users/{userId}/sessions/{sessionId}`), messages (`.../messages/{messageId}`), and the admin email allowlist (`adminConfig/allowlist`).
- **Firestore Rules**: [firestore.rules](../firestore.rules) enforces verified-owner access on user trees and verified allowlist access on `adminConfig/allowlist` (preserving the primary owner `tsumikageno@gmail.com`).
- **Server-Only Secrets**: `GEMINI_API_KEY` and `ADMIN_EMAILS` remain on the server via `.env` locally or host environment variables in production.

## Deployment topology

### Render (canonical full-stack deployment)

Live at `https://wesai.onrender.com` (`/privacy`, `/terms`, `/healthz`).

[render.yaml](../render.yaml) defines the supported full-stack service:

1. Install dependencies (`npm install --include=dev`) and build the Vite frontend (`npm run build`).
2. Start the TypeScript Express server with `npx tsx server.ts`.
3. Serve the built frontend and API/WebSocket routes from port `3000` (or Render's injected `PORT`).
4. Provide `NODE_ENV=production`, `GEMINI_API_KEY`, and optionally `ADMIN_EMAILS` through Render environment variables.

### Vercel (SPA fallback only)

[vercel.json](../vercel.json) provides SPA rewrites and security headers only. It does not host the Express API or Gemini Live WebSocket bridge. Treat Render as the canonical deployment target.

### Google AI Studio Environment

Keep `bun.lock` in the repository root so Google AI Studio's Bun-backed environment stays fast and reproducible alongside Node.js/npm workflows.
