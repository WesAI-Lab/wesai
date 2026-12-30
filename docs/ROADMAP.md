# WesAI Roadmap

This roadmap tracks outcomes across product, reliability, and deployment milestones.

## Completed recent milestones

### Workspace & Interactive Tools
- Auto-opening side panel for interactive single-file HTML, single-file React, and multi-file React manifest tools & dashboards generated in chat.
- Built-in **Template Library** workspace view (`components/TemplateLibraryView.tsx`) with live preview and 1-click chat loading.
- Unified **WorkspaceViewShell** across all sidebar destinations (**Library**, **Projects**, **Tasks**, **Templates**, **Sort & Decide**, **Skills**, **Memory**, and **Admin & Quotas**).
- Customizable sidebar (`hooks/useSidebarPreferences.ts`) with section visibility toggles, `Date` / `Mode` / `A–Z` grouping, and auto-collapse for long lists.

### AI & Decision Capabilities
- Structured **Sort, Score & Decide** workspace (`components/DecisionEvaluatorView.tsx`) powered by `gemini-decision-2`, including single rubric scoring and parallel **Batch Rank & Sort** with Sentiment and Competitor Benchmark presets.
- **Personal Intelligence** post-chat memory extraction (`POST /api/gemini/memory/extract`), summary generation, and `.json` chat import.
- Exposed Search and Image mode tools directly inside the composer `+` menu.

### Observability & Admin Controls
- Server-side telemetry ring buffer (`utils/adminTelemetry.ts`), live model quota probing (`POST /api/admin/probe-quotas`), and allowlisted **Admin & Quotas** dashboard (`components/AdminDashboardView.tsx`) backed by Firebase ID token verification and `firestore.rules`.
- Persisted 14-day admin daily usage rollups under Firestore `/adminMetrics/{dateKey}` with idempotent restart-safe delta merging (`utils/adminRollup.ts`) and local caching.
- Structured JSON request logging middleware (`utils/requestLogger.ts`) with validated `x-request-id` correlation IDs and automatic sensitive-field redaction.
- Shared reliability helpers (`utils/runtimeReliability.ts`) for SSE abort/fallback, bounded batch decision retries (`429`/`503` backoff, max 4 workers), and idempotent Live WebSocket teardown, covered by mocked-upstream integration tests.
- Threshold-driven elevated 429 alert banner (`utils/quotaAlerts.ts`) in **Admin & Quotas** plus log shipping, retention, and incident-response playbooks in `docs/OPERATIONS.md`.

### Workspace Polish & Safety
- Thread pinning, tagging (up to 5 tags), and archiving synced to Firestore with local caching (`utils/sessionUtils.ts`).
- In-panel HTML artifact editor with version history, restore, and delete controls (`services/artifactVersionService.ts`).
- Replaced browser `confirm`/`alert` dialogs with styled in-app confirmation modals and inline status feedback.
- **Phone-First UX & Decluttered Popover Navigation**: Prioritized mobile (`<768px`) usability with a 2-button mobile top bar (`[☰ Sidebar]` + `[••• Actions]` popover), Sidebar `More` overflow popover, compact stacked icon-tile tabs/filters (`2–5` row / `6+` 4-column wrapping grid), scrollable filter sub-bars, collapsible long pasted text snippets, and `>=44px` touch targets.

### IDE Companion, Fallbacks & Developer Integrations
- **WesAI for VS Code (`vscode-extension/`)**: Pre-configured bundle exporter (`GET /api/vscode-extension/download`), browser Google/Firebase loopback sign-in with auto-refreshing `SecretStorage`, zero-IAM Firestore project & memory sync (`utils/userFirestoreContext.ts`), sensitive-file auto-exclusion filters (`.env`, `*.pem`, `*.key`, `credentials*`, `secrets*`), accessible theme-aware mode/project pickers, and Settings custom instructions.
- **Optional Groq Text Backup & Multi-Key Rotation**: Automatic Gemini key-pool rotation (`utils/geminiKeyPool.ts`) paired with server-only Groq text fallback (`utils/groqClient.ts`) when Gemini quotas exhaust.
- **Admin API Keys & MCP**: Scoped SHA-256 hashed `wesai_sk_...` service keys (`utils/adminApiKeyServer.ts`) and Model Context Protocol endpoint (`POST /api/mcp`).

### Security, Modularity & Performance (Audit Phases 1–4)
- Unified system prompt directives across all authenticated web and VS Code sessions; admin verification governs telemetry, probes, and API keys only.
- Guarded local llama.cpp probing and preference toggles to loopback origins only, showing a clear inline note on hosted domains and failed-probe warnings locally.
- Emitted SSE `fallback` notices during Gemini key rotation, quota cooldowns, Groq backup, or model/local fallback with at most one subtle toast per chat turn.
- Modularized `AdminDashboardView` (`components/admin/*`, `utils/adminDashboardUtils.ts`) and `DecisionEvaluatorView` (`components/decisions/*`, `utils/decisionEvaluatorUtils.ts`) with unit tests covering extracted helpers, admin gating, fallback notices, share bounds, and Markdown HTML/URL escaping.
- Added route- and overlay-level lazy loading (`Workspace`, `SharedArtifactView`, `VSCodeExtensionPage`, `LegalPage`, `ArtifactPanel`, `GlobalSearchModal`, `ImagePreview`) and memoized workspace-to-chat callbacks to isolate token streaming renders.

---

## Current milestone: production deployment & verification

Status: in progress

- Keep **Mobile-First UX** as the top design priority: avoid inline clutter by hiding secondary destinations and controls inside clean anchored popovers (`MobileActionMenu`, Sidebar `More` menu).
- Keep the `main` branch protected by CI for lint, typecheck, unit/smoke tests, and production build.
- Deploy the full-stack service to Render with a server-only `GEMINI_API_KEY` (plus optional backup keys, `GROQ_API_KEY`, and `ADMIN_EMAILS`).
- Verify `/healthz`, chat streaming, Sort & Decide, HTML/React artifacts, Firebase sign-in, VS Code extension loopback sync, Admin & Quotas, and Live audio in production.

Definition of done:

- CI is green on the merge commit.
- Render reports a healthy service.
- Core Gemini and Firebase flows work smoothly on mobile and desktop in the deployed environment.

## Later: Mobile-First AI Logic, collaboration & scale

- Evaluate **Firebase AI Logic** (and **Genkit** orchestration) with App Check if mobile-first or client-direct AI execution is needed alongside our Express proxy.
- Surface faster tag and project-folder onboarding cues so mobile users can organize threads effortlessly.
- Add shareable, permission-aware interactive HTML artifacts.
- Add per-user quota budgets and usage alerts.
- Evaluate independent frontend/backend scaling if WebSocket concurrency outgrows single-instance Render limits.

## Roadmap rules

- **Mobile UX comes first**: Keep navigation, headers, and filter strips clean on smartphones using progressive disclosure (popovers and drawers) rather than squeezing dense desktop toolbars.
- Every item should name a user or operational outcome.
- Every item should include a definition of done before implementation begins.
- Security, privacy, accessibility, and rollback impact should be considered for cross-cutting changes.
