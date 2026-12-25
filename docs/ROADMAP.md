# WesAI Roadmap

This roadmap is outcome-focused. Dates are intentionally omitted until product priorities and release capacity are confirmed.

## Current milestone: deployment readiness

Status: in progress

- Keep the main branch protected by CI for lint, typecheck, smoke tests, and production build.
- Merge the deployment-readiness pull request after checks pass.
- Deploy the full-stack service to Render with a server-only Gemini API key.
- Verify `/healthz`, chat streaming, image generation, Firebase sign-in, and Live audio after deployment.

Definition of done:

- CI is green on the merge commit.
- Render reports a healthy service.
- Core Gemini and Firebase flows work in the deployed environment.
- The rollback path and required environment variables are documented in the operations guide.

## Next: reliability and observability

- Add structured request logging with request IDs and sensitive-field redaction.
- Add latency, error-rate, quota, and WebSocket connection metrics.
- Add explicit readiness behavior for missing or invalid Gemini configuration.
- Expand integration coverage for SSE cancellation, retries, fallback models, and Live session cleanup.

## Next: product foundation

- Define stable domain types for chat messages, artifacts, attachments, and generated media.
- Separate server route handlers from model configuration and utility code.
- Add a documented API contract for frontend-server boundaries.
- Improve artifact rendering coverage for HTML, SVG, CSV, Markdown, PDF, and code.

## Later: collaboration and scale

- Add shareable, permission-aware artifacts.
- Add background generation jobs for long-running media tasks.
- Add usage limits and per-user quota visibility.
- Evaluate a deployment strategy that supports independent frontend and backend scaling.

## Roadmap rules

- Every item should name a user or operational outcome.
- Every item should include a definition of done before implementation begins.
- Security, privacy, accessibility, and rollback impact should be considered for cross-cutting changes.
