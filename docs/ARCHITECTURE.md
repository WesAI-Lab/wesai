# WesAI Architecture

## System overview

WesAI is a React 19 single-page application paired with an Express server and a companion VS Code extension. Clients communicate with the Express backend for Gemini streaming, Decision evaluations, Groq text fallback, background jobs, MCP tools, and admin telemetry, while Firebase handles authentication and durable Firestore user data.

```text
Browser (React + Vite) / VS Code Extension
  |-- HTTP/SSE ----> Express server (server.ts) --> Gemini Pool, Decision 2, Groq Fallback & MCP
  |-- WebSocket ---> Express Live bridge        --> Gemini Live API
  |-- Firebase SDK / Bearer REST -----------------> Firebase Auth + Firestore (Zero IAM)
```

## Frontend & Workspace Views

- [index.tsx](../index.tsx) bootstraps the React application.
- [App.tsx](../App.tsx) handles public and authenticated routing (`LoginPage` eager; `Workspace`, `SharedArtifactView`, `VSCodeExtensionPage`, and `LegalPage` lazy-loaded behind `Suspense` boundaries so public visitors avoid downloading the authenticated bundle).
- [components/VSCodeExtensionPage.tsx](../components/VSCodeExtensionPage.tsx) serves both the VS Code extension download/setup guide (`/vscode-extension`) and the browser Google sign-in authorization bridge (`?vscodeAuth=1`) for loopback OAuth handoff.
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
- **Auto-Opening Interactive Artifacts & Collapsible Pasted Chats**: Code responses containing interactive HTML, single-file React (`.tsx`/`.jsx`), or multi-file React manifest (`app.manifest.json`) blocks auto-open in the lazy-loaded side `ArtifactPanel` with sandboxed `iframe` execution (`utils/reactSandboxUtils.ts`) and code/preview switching; long pasted snippets collapse cleanly inside both the composer and chat bubbles.
- Vite builds the frontend into `dist/`.
- **Future AI Transport Option (Firebase AI Logic / Genkit)**: Frontend AI service callers stay decoupled from React UI views so WesAI can cleanly adopt **Firebase AI Logic** (with Firebase App Check) or **Genkit** flows if direct mobile-first SDK execution is needed alongside `server.ts`.

## Server (`server.ts`)

[server.ts](../server.ts) owns the server boundary, keeps provider and API key secrets off the client, manages multi-key Gemini rotation ([utils/geminiKeyPool.ts](../utils/geminiKeyPool.ts)) and optional Groq fallback ([utils/groqClient.ts](../utils/groqClient.ts)), and tracks in-process telemetry via [utils/adminTelemetry.ts](../utils/adminTelemetry.ts).

### HTTP routes

| Route | Purpose |
| :--- | :--- |
| `GET /healthz` | Non-Gemini platform health check. Reports server status and whether a Gemini key is configured. |
| `POST /api/gemini/chat/stream` | Streams multimodal chat responses over SSE (`gemini-helium`, search grounding, thinking budget, fallback models, optional Groq backup, and verified VS Code Firebase context injection). |
| `POST /api/gemini/image` | Generates an image (`gemini-2.5-flash-image`) and returns a data URL. |
| `POST /api/gemini/memory/summary` | Summarizes saved Personal Intelligence memory notes. |
| `POST /api/gemini/memory/extract` | Extracts suggested memorable facts/preferences after a chat turn. |
| `POST /api/gemini/memory/cleanup` | Deduplicates and merges overlapping Personal Intelligence memory records. |
| `POST /api/gemini/title` | Generates a concise conversation title. |
| `POST /api/gemini/artifact/repair` | Repairs broken generated HTML/React artifact code before previewing. |
| `POST /api/gemini/skills/route` | Suggests or routes the best matching skill preset for an incoming user prompt. |
| `POST /api/gemini/decide` | Evaluates a single rubric decision (`yes_no`, `choice`, `score`) via `gemini-decision-2`. |
| `POST /api/gemini/decide/batch` | Scores, ranks, and sorts multiple items in parallel against a rubric via `gemini-decision-2`. |
| `POST /api/jobs`, `GET /api/jobs/:id`, `POST /api/jobs/:id/cancel` | Starts, polls, and cancels background generation tasks. |
| `GET /api/vscode-extension/bundle`, `/download` | Serves the live starter manifest JSON or builds a pre-configured `wesai-vscode-extension.zip` archive. |
| `POST /api/vscode-extension/auth/handoff`, `/exchange`, `/refresh` | Issues single-use loopback auth handoff codes, exchanges them for Firebase sessions, and rotates expired ID tokens cleanly. |
| `GET /api/vscode-extension/context` | Reads the signed-in user's Firestore projects, memories, and profile instruction using their `Bearer` Firebase token (zero IAM). |
| `POST /api/mcp` | Executes Model Context Protocol requests authenticated via scoped `wesai_sk_...` Admin API keys ([utils/mcpProtocolUtils.ts](../utils/mcpProtocolUtils.ts)). |
| `GET /api/admin/access`, `/overview`, `PUT /api/admin/gemini-model` | Verifies admin allowlist access, returns runtime telemetry/rollups, and updates active model override (admin only). |
| `POST /api/admin/probe-quotas`, `/probe-groq` | Runs lightweight availability/quota probes across configured Gemini models and Groq fallback (admin only). |
| `GET/POST /api/admin/api-keys*` | Lists status, creates SHA-256 hashed `wesai_sk_...` keys, syncs revocations, and revokes Admin API keys (admin only). |

The server uses lazy, shared `GoogleGenAI` SDK clients keyed by active slot (`sharedAi`, `sharedLiveAi`, `sharedDecisionsAi`).

### Live audio (`WS /api/live`)

`WS /api/live` accepts same-origin browser connections and bridges audio/video input to the Gemini Live API (`gemini-2.5-flash-native-audio-preview-09-2025`, `v1beta`). The bridge validates the origin, limits frame size, forwards audio/video input, and relays audio/status events back to the browser.

## Persistence and trust boundaries

- **Firebase Authentication**: Identifies users in the browser and VS Code extension; ID tokens are verified server-side using [utils/firebaseTokenVerifier.ts](../utils/firebaseTokenVerifier.ts).
- **Cloud Firestore**: Stores profiles (`users/{userId}`), Personal Intelligence notes (`memories`), `projects`, `skills`, `artifactVersions`, `templates`, `sessions` + `messages`, public `sharedArtifacts` / `publicTemplates`, and admin collections (`adminConfig/allowlist`, `adminMetrics/{dateKey}`, `adminApiKeys/{keyId}`).
- **VS Code Firestore Context Loader**: [utils/userFirestoreContext.ts](../utils/userFirestoreContext.ts) queries `projects`, `memories`, and profile settings via Firestore REST strictly with the signed-in user's `Bearer` ID token and `userId == uid` filters, requiring zero server IAM credentials.
- **Firestore Rules**: [firestore.rules](../firestore.rules) enforces verified-owner access on private user trees, strict admin checks on admin documents, and primary-owner preservation on `adminConfig/allowlist`.
- **Server-Only Secrets**: `GEMINI_API_KEY*`, `GROQ_API_KEY`, `ADMIN_EMAILS`, `WESAI_API_KEY_SECRET`, and `WESAI_ADMIN_API_KEYS` remain strictly on the server via `.env` locally or host environment variables in production.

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
