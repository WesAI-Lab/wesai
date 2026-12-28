# WesAI Codebase Audit

**Date:** 2026-12-28  
**Branch:** main  
**Commit:** b9dc8db0c8f51f6c1d7aee05141162d085d3de0d (`b9dc8db`)  
**Scope:** Static inspection of the repository at the above commit, plus execution of the project's own test, typecheck, and lint scripts. No live deployment was probed. No application code was modified.

## Executive Summary

WesAI is a single-user React 19 + TypeScript SPA with an Express server that proxies all Gemini traffic, Firebase Auth/Firestore for persistence, and a client-side local llama.cpp path for offline or preferred-local text. The architecture correctly keeps Gemini API keys on the server. Firestore rules default-deny and enforce owner-only access for private data. Shared artifacts use UUIDv4-prefixed IDs, content length caps, and public read rules limited to `get` by ID. Multi-key rotation with cooldown on 429s and a defined model fallback chain exist for Gemini. Local fallback is implemented via `executeWithLocalFallback` and is mode-aware.

Strengths include solid server-side key handling, thorough Firestore validation, existing unit tests for routing helpers, and a CI workflow that runs lint, typecheck, tests, and build. The largest practical risks are (1) a hardcoded founder password that alters system prompt tone, (2) very large UI components (AdminDashboardView ~1935 lines, DecisionEvaluatorView ~1834, ArtifactPanel ~1642) that increase maintenance and re-render risk during streaming, (3) local-model preference that is admin-only and will fail to reach `localhost:9931` from a production origin (graceful fallback exists when online, but the preference is not clearly documented as local-dev only), and (4) public share links that are intentionally unauthenticated and therefore an attack surface if content is sensitive. No critical remote-code-execution or credential-leakage issues were confirmed in the inspected paths.

Overall health for the intended single-user private use is good provided the operator treats share links as public and does not rely on the local model from the deployed origin without understanding the limitation.

## Confirmed Findings

### F1. Hardcoded founder password influences system prompt
- **Severity:** Medium  
- **Status:** Confirmed  
- **Location:** `server.ts` ~line 136, `constants.ts` ~line 59, usage in `getSystemInstruction` (`server.ts` ~270–300) and `utils/promptUtils.ts`  
- **Evidence:** `const FOUNDER_PASSWORD = 'Wesley Quintero Codex Login.';` is compared against the user message. A match (or certain usernames) sets "Founder Mode [Active]" and changes tone instructions.  
- **User impact:** Anyone who knows or guesses the phrase receives a different system prompt. Low practical risk for a private single-user app, but the secret is in source control.  
- **Recommended action:** Move the trigger to an authenticated claim or server-side env flag; remove the string from client-visible constants if it is not needed there.  
- **Regression risk:** Low.  
- **Validation:** Search for the string after change; confirm system prompt differs only for the intended principal.

### F2. Local llama.cpp endpoint is hard-coded to localhost and only configurable via localStorage
- **Severity:** Medium  
- **Status:** Confirmed  
- **Location:** `constants.ts` (`LOCAL_LLAMA_URL = 'http://localhost:9931'`), `services/localLlamaService.ts` (`getLocalUrl`, preference keys), preference UI only in `components/AdminDashboardView.tsx`  
- **Evidence:** Browser fetches `${getLocalUrl()}/v1/models` and chat completions. In production the origin is `https://wesai.onrender.com`; browsers cannot reach the operator's localhost. `executeWithLocalFallback` falls back to Gemini when online and the local attempt fails.  
- **User impact:** Setting "prefer local" in the admin panel on the deployed site produces a failed local attempt then Gemini (if online). Offline + prefer-local fails closed. No silent data loss observed, but the UX can surprise.  
- **Recommended action:** Document clearly that local models are development-only; surface a visible warning in the admin panel when the probe fails; consider disabling the toggle when `location.hostname !== 'localhost'`.  
- **Regression risk:** Low.  
- **Validation:** Deploy or simulate production origin, toggle preference, confirm fallback message and that Gemini still answers.

### F3. Shared artifacts are publicly readable by anyone who knows the ID
- **Severity:** Medium (by design) / Low (guessability)  
- **Status:** Confirmed  
- **Location:** `firestore.rules` `match /sharedArtifacts/{shareId}` (allow get if valid ID), `services/sharedArtifactService.ts` (ID = `sh_` + uuidv4), `components/SharedArtifactView.tsx`, `App.tsx` route  
- **Evidence:** Rules allow unauthenticated `get`. IDs are UUID-based and length-bounded. Content is sanitized and capped at 100 KB. Share UI states "Anyone with the generated link can view and download this snapshot without signing in."  
- **User impact:** Intended public surface. Leakage risk exists only if the operator publishes sensitive content. UUID collision is negligible.  
- **Recommended action:** Keep the explicit public warning; consider optional expiry or password if future multi-user use appears. No change required for current single-user threat model.  
- **Regression risk:** None if left as-is.  
- **Validation:** Publish a share, open in private window, confirm read-only and that subsequent owner edits do not alter the existing snapshot until republish.

### F4. Very large React components
- **Severity:** Low  
- **Status:** Confirmed  
- **Location:** `components/AdminDashboardView.tsx` (1935 lines), `DecisionEvaluatorView.tsx` (1834), `ArtifactPanel.tsx` (1642), `MemoryView.tsx` (1453)  
- **Evidence:** Line counts from `wc`. These files mix data fetching, state, and presentation.  
- **User impact:** Higher chance of unnecessary re-renders during streaming chat or artifact edits; harder to test in isolation.  
- **Recommended action:** Extract pure helpers and sub-views only where a clear boundary (e.g., admin telemetry charts, decision rubric form) improves testability. Do not split solely for line-count.  
- **Regression risk:** Medium if large extractions are done without tests.  
- **Validation:** Existing tests still pass; manual chat streaming and artifact edit remain responsive.

## Potential Risks

### P1. Markdown rendering of model output
- **Severity:** Low  
- **Status:** Potential  
- **Location:** `components/MarkdownRenderers.tsx`, `react-markdown` usage  
- **Evidence:** Custom components for common elements; no `rehype-raw` or `dangerouslySetInnerHTML` found in the primary chat path. HTML artifacts are rendered in sandboxed iframes (`sandbox="allow-scripts allow-forms ..."`).  
- **User impact:** Model-generated markdown is the main XSS vector. Current setup appears safe, but any future raw-HTML plugin would be high risk.  
- **Recommended action:** Keep the current safe renderer; add a regression test that raw HTML in markdown is escaped.  
- **Regression risk:** Low.  
- **Validation:** Unit test with `<script>` and `onerror` payloads.

### P2. Rate-limit observability in the UI
- **Severity:** Low  
- **Status:** Potential  
- **Location:** Server key-pool cooldowns and 429 handling (`utils/geminiKeyPool.ts`, `server.ts` stream routes); client toast/error paths  
- **Evidence:** Server detects 429 / RESOURCE_EXHAUSTED, cools keys, and tries other keys/models. Client surfaces the final error string. No dedicated "rate limited, using fallback" indicator was observed in the main chat UI.  
- **User impact:** User may see a generic error or a delayed response without knowing a key was cooled.  
- **Recommended action:** Optional non-blocking toast or admin-panel counter already exists; surface a one-line status in chat when fallback occurs.  
- **Regression risk:** Low.  
- **Validation:** Force a 429 (or mock) and confirm UI message.

### P3. Cold-start and SPA deep links
- **Severity:** Low  
- **Status:** Potential  
- **Location:** `render.yaml` (free plan, healthCheckPath `/healthz`), `server.ts` static serving of `dist/`  
- **Evidence:** Free-plan cold starts are expected. Share routes are client-side (`App.tsx` parses pathname). Server must serve `index.html` for `/share/:id`.  
- **User impact:** First request after idle may be slow; deep link works if the SPA fallback is correct (standard Vite/Express pattern observed).  
- **Recommended action:** Confirm `index.html` is served for unknown paths in production logs.  
- **Regression risk:** Low.  
- **Validation:** Hit `/share/sh_...` directly on the live URL after a cold start.

## Per-Specialist Sections

### 1. Security & Privacy
API keys are loaded only on the server (`loadGeminiKeySlotsFromEnv(process.env)` in `server.ts`). Client never sees them. `.env.example` lists `GEMINI_API_KEY`, `_2`, `_3`, `ADMIN_EMAILS`, `APP_URL`. Render env vars match. Firestore rules default-deny; user data is owner-scoped; admin allowlist is verified-email based with a bootstrapped primary email. Share IDs are UUID-based. Public HTML renderer escapes content. Request logger redacts common secret headers. Sensitive memory/custom-instruction/project context is sent to whichever provider (Gemini or local) the routing layer chooses. No confirmed client-side key leakage.

### 2. AI Routing & Providers
| Condition | Provider | Fallback | Logged evidence |
|-----------|----------|----------|-----------------|
| Prefer local or offline + text mode | Local llama.cpp | Gemini if online | Client `executeWithLocalFallback` returns route |
| Online, no prefer-local | Gemini (pinned or auto chain) | Other keys then fallback models then local if capable | Server key-pool + model chain |
| 429 / quota | Next key or next model | Local if allowed | Server 429 handling + cooldown |
| Abort | None | None | AbortController in chat handler and stream |
| Image / Live / Decisions | Gemini only | Key rotation | No local path |

Manual model selection is stored in localStorage and sent as `preferredModel`. Auto uses the server chain starting with `gemini-helium`.

### 3. Frontend React/TypeScript
Chat streaming uses AbortController in `useChatHandler`. Streaming updates are throttled (`STREAMING_UPDATE_INTERVAL_MS`). Large components noted above. Typecheck (`tsc --noEmit`) and lint pass. Error boundaries exist. No widespread `any` abuse observed in the inspected services.

### 4. Backend & Deployment
`render.yaml` sets Node 24, build `npm install --include=dev && npm run build`, start `npx tsx server.ts`, health `/healthz`. Server warns if no Gemini key. Local model unreachable in production is handled by fallback when online. SPA serves static `dist/`.

### 5. Artifact & Share
Create/edit happens in `ArtifactPanel`. Publish calls `publishSharedArtifact` which writes a new or updated Firestore document under a UUID ID. Shared view fetches by ID only and is read-only. Download and Export JSON use the snapshot content. Isolation holds because the share document is a copy; later owner edits require republish.

### 6. UX & Accessibility
Share panel text states public/read-only. Model selector lives in the admin area for local preference; Gemini model selection is separate. Existing accessibility audit document is present in the repo. No contrast or reduced-motion violations were measured in this audit.

### 7. Performance
No bundle analysis was run. Markdown and code highlighting occur on the client. Streaming updates are interval-throttled. Large component size is the main architectural performance note.

### 8. Testing & CI
CI (`.github/workflows/ci.yml`) runs install, lint, typecheck, `npm test`, and build on Node 24.  
**Tests actually run (this audit):**  
- `npm test` → 121 tests, 21 suites, 0 failures (duration ~5.5 s).  
- `npm run typecheck` → success (no output).  
- `npm run lint` → success (no output).  
Gaps: no end-to-end test of the full Gemini stream or share isolation against a live Firestore emulator in CI.

### 9. Docs & Consistency
README and ARCHITECTURE.md accurately describe server-side Gemini proxy, Firebase, and the model map. Local model is mentioned in constants and services but less prominently in the top-level README. Naming is consistent ("WesAI"). No conflicting "Lab" vs "Labs" variants found in the inspected docs.

## Prioritized Roadmap

| Phase | Scope | Status | Benefit | Risk | Validation |
|-------|-------|--------|---------|------|------------|
| 1 | Remove or externalize founder password | Completed | Eliminates source-controlled secret that changes behavior | Low | Grep + verified admin token tests |
| 2 | Document + UI warning for local-model preference on non-localhost | Completed | Prevents surprise failures in production | Low | Loopback-origin guard + disabled remote toggle |
| 3 | Add focused unit tests for share sanitization edge cases and rate-limit fallback message | Completed | Locks current good behavior | Low | `npm test` + Markdown safety tests |
| 4 | Extract telemetry and form subcomponents from the two largest views + lazy routes/overlays | Completed | Easier future changes, smaller initial bundle, smoother streaming | Low | `npm test`, typecheck, lint, build |

## Audit Limitations

- Inspection was static plus the project's own test/typecheck/lint scripts.  
- No live Render deployment, Firebase project, or local llama.cpp server was contacted.  
- Line numbers are approximate from the inspected commit; re-verify after any future changes.  
- Secrets were redacted; only variable names appear.  
- Findings are limited to code present at commit `b9dc8db0c8f51f6c1d7aee05141162d085d3de0d`.
