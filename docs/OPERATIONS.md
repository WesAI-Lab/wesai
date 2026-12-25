# WesAI Operations Guide

## Local development

```bash
npm install
cp .env.example .env
# Set GEMINI_API_KEY in .env. Keep this file uncommitted.
npm run dev
```

The development server loads `.env` and serves the Vite middleware through the Express server.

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

## Render deployment

The supported deployment is defined by [render.yaml](../render.yaml):

- Runtime: Node 24
- Build: `npm install --include=dev && npm run build`
- Start: `npx tsx server.ts`
- Required secrets: `GEMINI_API_KEY`
- Required environment: `NODE_ENV=production`

After deployment:

1. Request `/healthz` and confirm `status` is `ok` and `geminiConfigured` is `true`.
2. Sign in with Google and confirm the deployed domain is an authorized Firebase domain.
3. Test a streamed chat response.
4. Test image generation and Live audio separately.
5. Check browser and Render logs for errors or leaked secrets.

## Rollback

If a deployment is unhealthy, stop user testing and roll back to the last known-good Render deploy. Preserve logs and the failing commit SHA, then open an issue with reproduction steps before retrying.

## Secret handling

- Never commit `.env` or paste `GEMINI_API_KEY` into source, logs, issues, or pull requests.
- Keep the key in Render's environment configuration for production.
- Rotate the key immediately if it appears in repository history or public logs.
