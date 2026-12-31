# WesAI Codebase Audit

**Date:** 2026-12-31  
**Branch:** main  
**Commit:** `044802d1f57a448452e4138d36b688afb559a45a` (`044802d` — feat(skills): add 14 built-in skills and update welcome tour and showcase)  
**Scope:** Static inspection of the repository at the above commit, plus execution of the project's own test, typecheck, and lint scripts. No live deployment was probed.

## Executive Summary

WesAI is a single-user React 19 + TypeScript SPA with an Express server that proxies all Gemini (and optional Groq) traffic, Firebase Auth/Firestore for persistence, and a client-side local llama.cpp path for offline or preferred-local text. Gemini API keys remain server-only. Firestore rules default-deny and enforce owner-only access for private data. Shared artifacts use UUIDv4-prefixed IDs (`sh_…`), content length caps, and public `get` by ID only. Multi-key rotation with cooldown on 429s, a defined model fallback chain, and local fallback via `executeWithLocalFallback` are implemented and mode-aware.

Strengths include solid server-side key handling, thorough Firestore validation, extensive unit tests, a CI workflow that runs lint/typecheck/tests/build, and existing accessibility work that reports 100% of prior findings fixed. The largest practical risks are (1) large UI components (`ArtifactPanel`, `ArtifactsLibrary`, `ProjectsView`) that increase maintenance and re-render risk during streaming, (2) local-model preference that is admin-only and disabled on non-loopback origins (`Local llama.cpp (localhost only)`), and (3) public share links that are intentionally unauthenticated and therefore an attack surface if content is sensitive. No critical remote-code-execution or credential-leakage issues were confirmed in the inspected paths.

Overall health for the intended single-user private use is good provided the operator treats share links as public and does not rely on the local model from the deployed origin without understanding the limitation.

## Confirmed Findings

### F1. Large UI components increase maintenance and re-render surface
- **Severity:** Medium  
- **Status:** Confirmed (partially mitigated via subcomponent extraction)  
- **Location:** `components/ArtifactPanel.tsx`, `components/ArtifactsLibrary.tsx`, `components/ProjectsView.tsx`, `components/InputArea.tsx`, `components/Workspace.tsx`, `components/ChatInterface.tsx`  
- **Evidence:** Streaming updates flow through these trees.  
- **User impact:** Higher chance of unnecessary re-renders during token streaming; harder to reason about state and bugs.  
- **Recommended action:** Extract focused subcomponents or hooks only where clear boundaries exist (e.g., artifact save/version bars, composer context chips). Do not split solely for line-count.  
- **Regression risk:** Medium if extraction is rushed.  
- **Validation:** Profile streaming with React DevTools; add focused unit tests for extracted pieces.

### F2. Local llama.cpp preference is localhost-only and not clearly documented as such
- **Severity:** Medium  
- **Status:** Mitigated (documented in README & OPERATIONS; UI guard active)  
- **Location:** `services/localLlamaService.ts` (`getLocalLlamaPreference`, `isLocalInferenceOriginAllowed`), `utils/localFallbackRouting.ts`, `components/admin/AdminQuotasTab.tsx`  
- **Evidence:** Preference is stored in `localStorage` and only honored when `window.location.hostname` is loopback. On a production origin the toggle is disabled (`"Localhost only"`). Fallback to Gemini still occurs when online.  
- **User impact:** An operator who expects "All Local" behavior on the deployed site will see Gemini traffic instead, with a toast and message attribution on fallback.  
- **Recommended action:** Document in `README.md` / `docs/OPERATIONS.md` that local primary routing is development-only (`Local llama.cpp (localhost only)`).  
- **Regression risk:** Low.  
- **Validation:** Load the production origin and confirm the local toggle is disabled and no requests are sent to localhost.

### F3. Public share links are an intentional attack surface
- **Severity:** Medium  
- **Status:** Confirmed (by design)  
- **Location:** `services/sharedArtifactService.ts`, `firestore.rules` (`sharedArtifacts/{shareId}`), `utils/sharedArtifactUtils.ts`, `App.tsx` (`/share/:id` route)  
- **Evidence:** `allow get: if isValidId(shareId);` with no auth. IDs are `sh_${uuidv4()}`. Content length capped.  
- **User impact:** Anyone with the link can view the snapshot. Edits to the original do not bleed because the share is a snapshot.  
- **Recommended action:** Keep the UI clear that shares are public/read-only. Revoke/republish controls are surfaced in `ArtifactShareDrawer`.  
- **Regression risk:** Low.  
- **Validation:** Create a share, open in an incognito window, confirm content and that subsequent private edits do not appear.

## Potential Risks

### P1. Rate-limit / fallback visibility in main chat UI
- **Severity:** Low  
- **Status:** Mitigated (toasts + per-message fallback attribution footer)  
- **Location:** `hooks/useChatHandler.ts` (toasts + `fallbackNoticesByMsgId`), `components/ChatMessage.tsx`, `services/geminiService.ts` (`onFallback`), server key-pool in `utils/geminiKeyPool.ts`  
- **Evidence:** Server handles 429s with cooldown and model/key rotation. Client shows both a subtle toast and a persistent one-line fallback attribution beneath the assistant message when a backup model, Groq, or local fallback answered.  
- **User impact:** User can verify at a glance whenever a turn fell back from the primary route.  
- **Regression risk:** Low.  
- **Validation:** Force a 429 or disable Gemini and observe toast + message attribution.

### P2. Cold-start and SPA deep links
- **Severity:** Low  
- **Status:** Potential  
- **Location:** `render.yaml` (free plan, `healthCheckPath: /healthz`), `server.ts` SPA fallback via `mountSeoAndSpaRoutes`  
- **Evidence:** Free-plan cold starts are expected. Share routes are client-side. Server serves `index.html` for unknown paths in production.  
- **User impact:** First request after idle may be slow; deep link works if SPA fallback is correct.  
- **Recommended action:** Confirm `index.html` is served for `/share/sh_…` in production logs.  
- **Regression risk:** Low.  
- **Validation:** Hit a share URL directly on the live site after idle.

### P3. Sensitive context sent to whichever provider is chosen
- **Severity:** Low  
- **Status:** Potential  
- **Location:** `services/geminiService.ts`, `server/geminiCore.ts` (`customInstruction`, project/memory/recall context)  
- **Evidence:** Custom instructions, memories, project context, and workspace recall are injected into the prompt sent to Gemini, Groq, or the local model depending on routing.  
- **User impact:** Data leaves the browser when Gemini/Groq is used. Local path keeps it on-device.  
- **Recommended action:** Document in privacy/legal copy (already present) and in admin that `Local llama.cpp (localhost only)` keeps context local.  
- **Regression risk:** Low.  
- **Validation:** Inspect network tab on a chat turn with memories enabled.

## Per-Specialist Sections

### 1. Security & Privacy
API keys are loaded only on the server (`loadGeminiKeySlotsFromEnv(process.env)` in `server.ts`). Client never sees them. `.env.example` and `render.yaml` list `GEMINI_API_KEY`, `_2`, `_3`, `GROQ_API_KEY`, `ADMIN_EMAILS`, `APP_URL`. Firestore rules default-deny; user data is owner-scoped; admin allowlist is verified-email based with a bootstrapped primary email. Browser `localStorage` caches for custom instructions, memories, projects, skills, custom avatars, and workspace recall are strictly `uid`-scoped without shared fallbacks. Share IDs are UUID-based and not guessable. Public HTML renderer escapes content. Request logger redacts common secret headers. No confirmed client-side key leakage. Artifact HTML previews use a sandboxed iframe (`sandbox="allow-scripts allow-forms allow-popups allow-modals allow-downloads"`).

### 2. AI Routing & Providers
| Condition | Provider | Fallback | Logged evidence |
|-----------|----------|----------|-----------------|
| Prefer local or offline + text mode (loopback only) | Local llama.cpp (localhost only) | Gemini if online | Client `executeWithLocalFallback` + toast + attribution |
| Online, no prefer-local | Gemini (pinned or auto chain: helium → flash-lite → hydrogen) | Other keys then fallback models then local if capable | Server key-pool + model chain + telemetry |
| 429 / quota | Next key or next model | Local if allowed | Server 429 handling + cooldown + client toast + attribution |
| Groq configured + text mode | Groq | Gemini | `utils/groqClient.ts` + fallback event |

Model selection (Auto / specific Gemini) is stored in `localStorage` (`wesai_gemini_model`) and primarily exposed in the Admin Dashboard. `Local llama.cpp (localhost only)` is the local preference toggle (admin, loopback origins only).

### 3. Frontend React/TypeScript
Component boundaries are functional, with focused subcomponents extracted for `ArtifactPanel` and `InputArea`. Streaming uses `AbortController` and interval-based updates (`STREAMING_UPDATE_INTERVAL_MS`). Cleanup of listeners and abort is present in hooks. Type safety passes cleanly (`tsc --noEmit`). Error boundaries exist.

### 4. Backend & Deployment
`render.yaml` defines a free Node 24 web service with `npm install --include=dev && npm run build` and `npx tsx server.ts`. Health check at `/healthz`. SPA deep links are handled by the Express SPA routes, and `/vscode-extention` issues a `301` redirect to canonical `/vscode-extension`. Local model is unreachable from production by design; fallback is graceful when online. Cold starts are inherent to the free plan.

### 5. Artifact & Share
Create → edit → share → unauthenticated open path is implemented. Share is a snapshot (Firestore document). Edits to the private artifact do not automatically update an existing share. Preview/Code toggle, download, and Export JSON exist. Share UI makes public/read-only status explicit.

### 6. UX & Accessibility
Prior accessibility audit (`accessibility-audit.md`) reports 168/168 findings fixed. Keyboard, focus, contrast, and reduced-motion work has been done. Model selector and rate-limit clarity are surfaced in the Admin Dashboard alongside fallback attribution in chat. Visual identity (obsidian/teal) is preserved in the codebase.

### 7. Performance
Large components and Markdown rendering (`react-markdown` + `remark-gfm`) are the main costs. Code splitting is used for `Workspace`, `Sidebar`, `ArtifactPanel`, `SharedArtifactView`, `VSCodeExtensionPage`, `LegalPage`, `GlobalSearchModal`, and `ImagePreview`. Streaming updates are throttled and memoized.

### 8. Testing & CI
CI workflow (`.github/workflows/ci.yml`) runs install, lint, typecheck, test, and build on push/PR to `main`. Regression tests cover 429 key/model/SSE fallback, share snapshot isolation, admin route auth guards, strict `uid`-scoped `localStorage` isolation, and canonical `/vscode-extension` SEO/redirects.

### 9. Docs & Consistency
| Term | Variants | Files | Canonical |
|------|----------|-------|-----------|
| WesAI Lab | WesAI Lab | `README.md`, `AGENT.md`, `PublicFooter.tsx` | `WesAI Lab` |
| Local model | Local llama.cpp (localhost only) | `AdminQuotasTab.tsx`, `README.md`, `docs/OPERATIONS.md` | `Local llama.cpp (localhost only)` |
| Model selection | Auto / specific model ID | `AdminQuotasTab.tsx`, `geminiModelRouting.ts` | `Auto` / specific model ID |

## Prioritized Roadmap

| Phase | Scope | Status | Benefit | Risk | Validation |
|-------|-------|--------|---------|------|------------|
| 1 | Document `Local llama.cpp (localhost only)`, align naming, and add per-message fallback attribution | Completed | Operator clearly sees local-dev limits and fallback routing | Low | Manual/automated fallback tests + docs review |
| 2 | Extract clean subcomponents from `ArtifactPanel` and `InputArea` | Completed | Cleaner state boundaries and reduced JSX complexity | Medium | `npm run lint`, `npm run typecheck`, `npm run build` |
| 3 | Add focused regression tests for 429 fallback path, share snapshot isolation, and admin route auth | Completed | Prevents silent regressions in critical security & routing paths | Low | `npm test` |

## Audit Limitations
- Static inspection + local script and mocked-HTTP execution only.  
- No live Render deployment, live Firebase project, or live local `llama.cpp` server was contacted.  
- Previous audit (`2026-12-28`) referenced a hardcoded founder password that is no longer present in the codebase.  
