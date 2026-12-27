# WesAI Roadmap

This roadmap tracks outcomes across product, reliability, and deployment milestones.

## Completed recent milestones

### Workspace & Interactive Tools
- Auto-opening side panel for single-file interactive HTML tools & dashboards generated in chat.
- Built-in **Template Library** workspace view (`components/TemplateLibraryView.tsx`) with live preview and 1-click chat loading.
- Unified **WorkspaceViewShell** across all five sidebar destinations (**Library**, **Templates**, **Sort & Decide**, **Memory**, and **Admin & Quotas**).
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

---

## Current milestone: production deployment & verification

Status: in progress

- Keep the `main` branch protected by CI for lint, typecheck, unit/smoke tests, and production build.
- Deploy the full-stack service to Render with a server-only `GEMINI_API_KEY` (and optional `ADMIN_EMAILS`).
- Verify `/healthz`, chat streaming, Sort & Decide, HTML artifacts, Firebase sign-in, Admin & Quotas, and Live audio in production.

Definition of done:

- CI is green on the merge commit.
- Render reports a healthy service.
- Core Gemini and Firebase flows work in the deployed environment.

## Later: collaboration & scale

- Add shareable, permission-aware interactive HTML artifacts.
- Add background generation jobs for long-running media tasks.
- Add per-user quota budgets and usage alerts.
- Evaluate independent frontend/backend scaling if WebSocket concurrency outgrows single-instance Render limits.

## Roadmap rules

- Every item should name a user or operational outcome.
- Every item should include a definition of done before implementation begins.
- Security, privacy, accessibility, and rollback impact should be considered for cross-cutting changes.
