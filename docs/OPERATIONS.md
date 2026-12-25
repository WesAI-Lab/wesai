# WesAI Operations Guide

## Environment & Package Managers

- **Preserve `bun.lock`**: Keep `bun.lock` committed in the repository root for the Google AI Studio runtime environment, which uses Bun for package installation.
- **CI & Render use npm**: GitHub Actions (`.github/workflows/ci.yml`) and Render (`render.yaml`) run `npm install --include=dev` on Node.js `>=24.12.0`.

## Local development

```bash
npm install
cp .env.example .env
# Set GEMINI_API_KEY in .env. Keep this file uncommitted.
# Optional: ADMIN_EMAILS=extra-admin@example.com
npm run dev
```

The development server loads `.env` and serves the Vite middleware through the Express server on port `3000`.

## Verification commands

Run these commands before opening or merging a deployment-related change:

```bash
npm run lint
npm run typecheck
npm test
npm run build
```

The smoke test starts the production server with a test key and verifies `GET /healthz`. It does not make a paid Gemini request.

## CI

[.github/workflows/ci.yml](../.github/workflows/ci.yml) runs on pushes to `main` and on pull requests. It installs dependencies, runs lint and typecheck, executes the server smoke test, and builds the production bundle.

## Admin & Quota Verification

- **Who can access Admin & Quotas**:
  1. Primary owner (`tsumikageno@gmail.com`) configured in [utils/firebaseTokenVerifier.ts](../utils/firebaseTokenVerifier.ts) and [firestore.rules](../firestore.rules).
  2. Additional verified Google emails listed in the Firestore `adminConfig/allowlist` document (editable inside the Admin & Quotas view) or in the server-side `ADMIN_EMAILS` environment variable.
- **Live Quota Probes (`POST /api/admin/probe-quotas`)**:
  - Manually triggered from the Admin & Quotas view to test real API reachability across `gemini-helium`, `gemini-decision-2`, `gemini-3.5-flash-lite`, `gemini-4-hydrogen`, and `gemini-2.5-flash-image`.
  - On free-tier developer keys, `gemini-helium`, `gemini-decision-2`, `gemini-3.5-flash-lite`, and `gemini-4-hydrogen` operate within free-tier quotas, whereas `gemini-2.5-flash-image` may return quota `0` unless billing is enabled on the API key's Google Cloud project.

## Render deployment

The supported deployment is defined by [render.yaml](../render.yaml):

- Runtime: Node 24
- Build: `npm install --include=dev && npm run build`
- Start: `npx tsx server.ts`
- Required secrets: `GEMINI_API_KEY`
- Optional secrets: `ADMIN_EMAILS`
- Required environment: `NODE_ENV=production`

After deployment:

1. Request `/healthz` and confirm `status` is `ok` and `geminiConfigured` is `true`.
2. Sign in with Google and confirm the deployed domain is an authorized Firebase domain.
3. Test a streamed chat response and an HTML artifact preview.
4. Test Sort & Decide (`gemini-decision-2`) and, if signed in as an admin, open **Admin & Quotas** to run a quota probe.
5. Test image generation and Live audio separately.
6. Check browser and Render logs for errors or leaked secrets.

## Firestore Rules Deployment

When modifying [firestore.rules](../firestore.rules), validate syntax/security lints with `npm run lint` and deploy rules to the Firebase project (`ai-studio-wesai-83ea679a-1261-4c03-9bbf-91c98c1126e6`) before shipping dependent client changes.

## Rollback

If a deployment is unhealthy, stop user testing and roll back to the last known-good Render deploy. Preserve logs and the failing commit SHA, then open an issue with reproduction steps before retrying.

## Secret handling

- Never commit `.env` or paste `GEMINI_API_KEY` into source, logs, issues, or pull requests.
- Keep secrets in Render's environment configuration for production.
- Rotate `GEMINI_API_KEY` immediately if it appears in repository history or public logs.
