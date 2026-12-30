# Backend Modularization & Firestore-Persisted User Quotas

This milestone decomposes the monolithic Express server into clean, testable backend modules and upgrades per-user daily usage quotas to persist in Firestore across Render restarts using zero-IAM user Bearer tokens.

## User Review & Critical Decisions

> [!IMPORTANT] All key scope and persistence decisions were confirmed during planning. Review the architecture below and approve when ready to implement.

- **Confirmed Focus**: Modularize the Express backend into focused domain routers and services while persisting daily user quotas across server restarts.
- **Confirmed Quota Persistence**: Store and hydrate daily counters (`chatRequests`, `imageRequests`, `tokens`) in Firestore strictly under each signed-in user's account using verified Firebase Bearer tokens (zero-IAM, matching existing `firestore.rules`).
- **Deferred VS Code Terminal Runner (Confirmed Safe UX Pattern)**: Held for the follow-up milestone after backend cleanup, with an explicit user click-to-run confirmation model.

---

## 1. Overview & Core Concept

- **What It Does**:
  - Splits the 4,100-line backend entry file into a lean composition root paired with independent modules for AI routing/streaming, user quotas, OpenAI/MCP compatibility, background jobs, admin telemetry/API keys, VS Code sync, Live audio WebSockets, and SPA static serving.
  - Hydrates and persists per-user daily quota consumption in Firestore (`users/{userId}/dailyQuotas/{dateKey}`) so deploying new code or restarting Render instances never silently wipes daily request or token counters.
- **Target Audience / Persona**:
  - Developers and external users signing into WesAI on Web or VS Code who expect fair, consistent daily usage tracking and reliable backend updates without regressions.
- **Key Value**:
  - Faster, safer feature velocity (including upcoming VS Code terminal workflows) thanks to isolated backend modules, paired with restart-proof daily quota enforcement and transparent usage sync across Web and VS Code.

---

## 2. User Experience & Visual Design

- **Key User Flows**:
  - **Seamless Quota Continuity**: When a signed-in user makes chat or image requests on Web or VS Code, the server checks their daily bucket. If the backend restarted since their last turn, it hydrates their existing usage from Firestore automatically on the first request, keeping their Settings usage meter and VS Code quota bar accurate.
  - **Clear Limit Enforcement**: When a user hits a daily chat, image, or token threshold, the server returns HTTP `429` with `X-Quota-*` headers and `secondsUntilReset` until `00:00 UTC`, displaying the existing non-blocking inline limit notice without crashing active views.
  - **Anonymous / Unauthenticated Callers**: Anonymous requests continue using fast IP-keyed in-memory daily buckets without unnecessary Firestore overhead.
- **Visual Identity & Theme**:
  - Preserves the established WesAI design system (`#f3f4f7` light / `#020202` dark backdrop, flat `rounded-xl` cards, turquoise `#34d399` / `#22d3ee` accents, and tabular numeric counters) across the quota bars in Web Settings and the VS Code Account drawer.
- **Interactive Feedback & States**:
  - Adds a clean "Persisted across sessions" / daily reset timestamp cue alongside the existing progress bar states (`0–79%` accent, `80–99%` amber warning, `100%` exhausted) and gracefully falls back to in-memory tracking if a temporary Firestore network hiccup occurs so chat never stalls.

---

## 3. Key Product Decisions & Trade-Offs

- **Decision 1: Modular Dependency-Injected Routers vs. Single Entry File**
  - *Chosen Approach*: Extract domain Express `Router` factories and shared AI core helpers parameterized by a typed runtime context object.
  - *Why*: Eliminates merge conflicts and cognitive overload across 4,100 lines while making individual route groups easy to unit-test in isolation without booting Vite or opening ports.
  - *Alternatives Considered*: Keeping everything in one file with region comments (rejected because it slows down safe iteration) or splitting into separate microservices (rejected to preserve the single-port Render deployment model).
- **Decision 2: Zero-IAM User Bearer Token Quota Sync vs. Admin SDK**
  - *Chosen Approach*: Read and commit daily quota documents via Firestore REST using each caller's verified Firebase ID token, gated by strict `firestore.rules`.
  - *Why*: Works out of the box on Google Starter Tier and Render with zero service-account IAM secrets, preserving strict per-user isolation.
  - *Alternatives Considered*: Firebase Admin SDK server writes (blocked on Starter Tier without custom IAM credentials) or pure in-memory buckets (wipes counters on every deploy).
- **Decision 3: Cold-Start Hydration + Debounced/Turn-End Commit vs. Blocking Per-Request DB Roundtrips**
  - *Chosen Approach*: Perform one Firestore read per `uid` + UTC `dateKey` when missing from the in-memory store, then coalesce request and token updates into a single non-blocking Firestore commit after each turn completes.
  - *Why*: Keeps SSE time-to-first-token instant and avoids blowing through Firestore daily read/write free-tier quotas while guaranteeing durable persistence across restarts.
  - *Alternatives Considered*: Synchronous read-modify-write before every SSE stream starts (adds 100–300ms latency on every prompt and doubles write volume).

---

## 4. Technical Architecture & Data Strategy *(Technical Reference)*

- **Architecture & Component Diagram**:

```
┌─────────────────────────────────────────────────────────────────────────┐
│                   Single-Port Express Server Root                       │
│  (Middleware: Request Logger · Rate Limits · JSON · Redirects · Health) │
└───────┬─────────────┬─────────────┬─────────────┬──────────────┬────────┘
        │             │             │             │              │
        ▼             ▼             ▼             ▼              ▼
┌──────────────┐ ┌─────────┐ ┌─────────────┐ ┌─────────┐ ┌──────────────┐
│ Gemini Core  │ │  Quota  │ │ VS Code &   │ │  Admin  │ │  Jobs, MCP,  │
│ & AI Routes  │ │ Service │ │ Compat APIs │ │ Routes  │ │ Live WS, SPA │
└──────┬───────┘ └────┬────┘ └──────┬──────┘ └────┬────┘ └──────┬───────┘
       │              │             │             │              │
       ▼              ▼             ▼             │              ▼
┌──────────────┐ ┌─────────────────────────┐      │       ┌──────────────┐
│ Gemini /     │ │ Zero-IAM Firestore REST │◄─────┘       │ WebSocket &  │
│ Groq Clients │ │ (User Bearer Token Auth)│              │ Vite / dist/ │
└──────────────┘ └────────────┬────────────┘              └──────────────┘
                              │
                              ▼
             ┌──────────────────────────────────┐
             │ Hardened Firestore Security Rules│
             │ users/{uid}/dailyQuotas/{dateKey}│
             └──────────────────────────────────┘
```

- **Data Model & State (`UserDailyQuota`)**:
  - **Firestore Path**: `/users/{userId}/dailyQuotas/{dateKey}` (`dateKey` strictly formatted `YYYY-MM-DD`).
  - **Fields**: `dateKey`, `userId`, `chatRequests` (non-negative bounded int), `imageRequests` (non-negative bounded int), `tokens` (non-negative bounded int), `createdAt` (server timestamp), and `updatedAt` (server timestamp).
  - **Blueprint & Security Rules Compliance**: Registered in the schema blueprint and enforced by a dedicated `isValidUserDailyQuota` rules helper with `isValidDateKey(dateKey)` path validation, `isVerifiedOwner(userId)` ownership enforcement, immutable `createdAt`/`userId`/`dateKey` fields, `affectedKeys()` update allowlists, zero PII leakage, and ESLint security-rules validation before deploying updated rules.
  - **Security Boundaries**:
    - Private AI keys, signing secrets, and admin allowlists remain strictly server-only; user Firestore requests use only the caller's verified short-lived Bearer token.
    - Quota mutations and reads validate `dateKey`, `userId === request.auth.uid`, and numeric ceilings both on the server and inside Firestore rules to block tampering or unbounded writes.
    - Error handling degrades safely to in-memory quota enforcement if Firestore REST returns transient errors, while surfacing `401` expiry cues cleanly when tokens expire.
- **Interactive Component & State Mapping**:
  - **Request Entry & Identity**: Every rate-limited AI and `/api/user/quota` request resolves `uid`, `isAdmin`, and Bearer token once via a shared request identity helper.
  - **Hydration & Consumption**: When a signed-in user's `(uid, dateKey)` bucket is absent from memory, the quota service fetches their Firestore daily doc once and seeds the store (`hydrateUsage`) before evaluating `checkAndConsume`.
  - **Turn Completion & Token Accounting**: After streaming chat, image generation, repair, decision, or compat completions finish, `recordTokens` updates memory and triggers an async Firestore upsert (`create` with `REQUEST_TIME` or `patch` updating counters + `updatedAt`) so counters survive restarts.
  - **Web & VS Code Sync**: Both `/api/user/quota` and `/api/vscode-extension/context` read from the hydrated store, ensuring Web Settings and the VS Code sidebar immediately reflect cross-surface usage totals.
  - **Verification Strategy**: Unit tests covering Firestore quota hydration, upsert payload generation, boundary clamping, mocked HTTP route groups after modularization, ESLint rules audit + rule deployment check, `tsc --noEmit`, `npm test`, and `npm run build`.
