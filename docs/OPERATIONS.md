# WesAI Operations Guide

## Environment & Package Managers

- **Preserve `bun.lock`**: Keep `bun.lock` committed in the repository root for the Google AI Studio runtime environment, which uses Bun for package installation.
- **CI & Render use npm**: GitHub Actions (`.github/workflows/ci.yml`) and Render (`render.yaml`) run `npm install --include=dev` on Node.js `>=24.12.0`.

## Local development

```bash
npm install
cp .env.example .env
# Set GEMINI_API_KEY in .env (and optionally GEMINI_API_KEY_2/3, GROQ_API_KEY, WESAI_API_KEY_SECRET). Keep this file uncommitted.
# Optional: ADMIN_EMAILS=extra-admin@example.com
npm run dev
```

The development server loads `.env` and serves the Vite middleware through the Express server on port `3000`.

- **Local llama.cpp (localhost only)**: Primary local inference (`http://localhost:9931`) is honored only on loopback hostnames (`localhost`, `127.0.0.1`, `[::1]`). On hosted deployments, the **Admin & Quotas** toggle stays disabled (`Localhost only`) and requests route through Gemini/Groq normally.

## Verification commands

Run these commands before opening or merging a deployment-related change:

```bash
npm run lint
npm run typecheck
npm test
npm run build
```

The test suite runs unit tests, mocked-upstream reliability integration tests (SSE cancellation, batch decision concurrency/retries, Live WebSocket cleanup, and 429 alert thresholds), and production server smoke tests using a test key. It never makes paid Gemini requests.

## CI

[.github/workflows/ci.yml](../.github/workflows/ci.yml) runs on pushes to `main` and on pull requests. It installs dependencies, runs lint and typecheck, executes unit and server integration tests, and builds the production bundle.

## Admin & Quota Verification

- **Who can access Admin & Quotas**:
  1. Bootstrapped primary owner configured in [utils/firebaseTokenVerifier.ts](../utils/firebaseTokenVerifier.ts) and [firestore.rules](../firestore.rules).
  2. Additional verified Google emails listed in the Firestore `adminConfig/allowlist` document (editable inside the Admin & Quotas view) or in the server-side `ADMIN_EMAILS` environment variable.
  3. Scoped `wesai_sk_...` API keys created in Admin & Quotas ([utils/adminApiKeyServer.ts](../utils/adminApiKeyServer.ts)) or `WESAI_ADMIN_API_KEYS` for programmatic chat, OpenAI-compatible, or MCP calls.
- **Live Quota Probes (`POST /api/admin/probe-quotas`, `POST /api/admin/probe-groq`)**:
  - Manually triggered from the Admin & Quotas view to test real API reachability across `gemini-helium`, `gemini-decision-2`, `gemini-3.5-flash-lite`, `gemini-4-hydrogen`, `gemini-2.5-flash-image`, and optional Groq fallback (`GROQ_MODEL`).
  - On free-tier developer keys, `gemini-helium`, `gemini-decision-2`, `gemini-3.5-flash-lite`, and `gemini-4-hydrogen` operate within free-tier quotas, whereas `gemini-2.5-flash-image` may return quota `0` unless billing is enabled on the API key's Google Cloud project.

## Structured Logging, Log Shipping & Retention

The server emits single-line JSON logs to `stdout`/`stderr` via [utils/requestLogger.ts](../utils/requestLogger.ts) and startup/Live error handlers:

| Field | Example | Notes |
| --- | --- | --- |
| `ts` | `2026-12-27T14:00:00.000Z` | ISO-8601 UTC timestamp |
| `level` | `info` / `warn` / `error` | `warn` for 4xx or aborted streams, `error` for 5xx/failures |
| `event` | `http_request` | Also `server_started`, `server_start_failed`, `gemini_live_upstream_error` |
| `requestId` | `62931f9b-...` | Echoed in `x-request-id` response header; incoming IDs validated against `/^[a-zA-Z0-9._\-]{1,64}$/` |
| `method` / `path` | `POST` / `/api/gemini/chat/stream` | Query strings and hashes are stripped automatically |
| `status` / `durationMs` | `200` / `142` | Response status code and total handling duration |
| `aborted` | `true` | Present only when the client disconnected before completion |

- **Secret redaction**: Authorization headers, cookies, API keys, `Bearer ...` values, and `AIza...` tokens are automatically redacted before output.
- **Shipping on Render**: Configure a Render Log Stream (Syslog/HTTPS drain) to forward JSON lines to your preferred sink (e.g., Axiom, Better Stack, Grafana Loki, or Datadog) and filter by `event="http_request"` or `requestId`.
- **Recommended retention**:
  - **7–14 days** for `info` HTTP request logs.
  - **30–90 days** for `warn`/`error` events, `server_started` events, and Firestore `/adminMetrics/{dateKey}` daily rollups.
  - **Never** log full prompt bodies, user memories, or raw attachment payloads.

## 429 Quota Spike Playbook

The **Admin & Quotas** console automatically evaluates both the current server session and today's persisted UTC rollup ([utils/quotaAlerts.ts](../utils/quotaAlerts.ts)):

- **Warning banner**: 429 error rate `>= 5%` (minimum 5 calls) **or** `>= 2` rate-limit hits.
- **Critical banner**: 429 error rate `>= 20%` (minimum 5 calls) **or** `>= 10` rate-limit hits. Dismissing a warning automatically re-arms the banner if severity escalates to critical.

When an alert banner appears:

1. Click **Probe Live Quotas** to identify which specific model(s) are rate-limited vs. billing-restricted.
2. Check Render JSON logs for elevated `status=429` or `aborted=true` bursts using `requestId` to correlate client retries.
3. For batch evaluations (`/api/gemini/decide/batch`), the server already caps concurrency at 4 workers and retries transient `429`/`503` responses up to 2 times with exponential backoff (`250ms` → `500ms` + jitter). If errors persist, pause large batch runs for a few minutes.
4. Check the **Persisted 14-Day Usage Rollup** chart to confirm whether spikes correlate with daily quota exhaustion or short burst RPM limits.
5. Escalate to paid tier / quota increase in Google AI Studio if critical 429s recur across multiple days.

## Render deployment

The supported deployment is defined by [render.yaml](../render.yaml) and is live at:

- **App**: `https://wesai.onrender.com`
- **VS Code Extension Portal**: `https://wesai.onrender.com/vscode-extension`
- **Privacy Policy**: `https://wesai.onrender.com/privacy`
- **Terms of Service**: `https://wesai.onrender.com/terms`
- **Health Check**: `https://wesai.onrender.com/healthz` (verified `{"status":"ok","geminiConfigured":true}`)
- **Contact / Support Email**: `nocapjustcarry@gmail.com`

Service configuration:

- Runtime: Node 24
- Build: `npm install --include=dev && npm run build`
- Start: `npx tsx server.ts`
- Required secrets: `GEMINI_API_KEY`
- Optional secrets: `GEMINI_API_KEY_2`, `GEMINI_API_KEY_3`, `GEMINI_API_KEYS`, `GROQ_API_KEY`, `GROQ_MODEL`, `ADMIN_EMAILS`, `WESAI_API_KEY_SECRET`, `WESAI_ADMIN_API_KEYS`, `WESAI_REVOKED_KEYS_FILE`, `WESAI_FIRESTORE_SYNC_TOKEN`
- Required environment: `NODE_ENV=production` (`APP_URL=https://wesai.onrender.com`)

### Follow-Up: Automated API-Key Revocation Boot Sync (Deferred)

- By default, revoked API key IDs are persisted to an atomic local ledger (`.data/revoked-api-keys.json`, mode `0600`) and automatically synced from Firestore REST when an admin loads or mutates **Admin & Quotas → API Keys**.
- When `WESAI_API_KEY_SECRET` is configured and a fresh container starts with no synced ledger yet, API-key verification fails closed with `503` until synced.
- To enable automatic sync on cold boot without waiting for an admin page visit (to configure later):
  - `WESAI_REVOKED_KEYS_FILE`: Optional persistent disk path for the revoked-key ledger (e.g., on a mounted Render disk).
  - `WESAI_FIRESTORE_SYNC_TOKEN`: Optional short-lived/service bearer token authorized to read `adminApiKeys` via Firestore REST at server startup.

After deployment:

1. Request `https://wesai.onrender.com/healthz` and confirm `status` is `ok`, `geminiConfigured` is `true`, and `x-request-id` is present.
2. Sign in with Google and confirm the deployed domain is an authorized Firebase domain.
3. Test a streamed chat response and an HTML/React artifact preview.
4. Test Sort & Decide (`gemini-decision-2`) and, if signed in as an admin, open **Admin & Quotas** to run Gemini/Groq quota probes and confirm daily rollup sync.
5. Verify `/vscode-extension` downloads cleanly and Google sign-in loopback handoff loads projects and memories via `/api/vscode-extension/context`.
6. Test image generation and Live audio separately.
7. Check browser and Render logs for errors or leaked secrets.

## Firestore Rules Deployment

When modifying [firestore.rules](../firestore.rules), validate syntax/security lints with `npm run lint` and deploy rules to the Firebase project (`ai-studio-wesai-83ea679a-1261-4c03-9bbf-91c98c1126e6`) before shipping dependent client changes.

## Rollback

If a deployment is unhealthy, stop user testing and roll back to the last known-good Render deploy. Preserve logs (with `requestId`s) and the failing commit SHA, then open an issue with reproduction steps before retrying.

## Secret handling

- Never commit `.env` or paste API keys (`GEMINI_API_KEY`, `GROQ_API_KEY`, `WESAI_API_KEY_SECRET`, or `wesai_sk_...` tokens) into source, logs, issues, or pull requests.
- Keep secrets in Render's environment configuration for production.
- Rotate any compromised key immediately if it appears in repository history or public logs.
