<div align="center">
  <img src="./public/logo.svg" alt="WesAI Logo" width="72" height="72" />
  <h1>WesAI — AI Workspace</h1>
  <p><strong>Your AI workspace for research, documents, code, interactive artifacts, and voice.</strong></p>

  <p>
    <img src="https://img.shields.io/badge/version-2.7-34d399?style=flat-square" alt="Version" />
    <img src="https://img.shields.io/badge/model-Gemini%20Helium%20%2B%20Decision%202-22d3ee?style=flat-square" alt="Model" />
    <img src="https://img.shields.io/badge/runtime-Node.js%20%2B%20Express%20%2B%20Vite-020202?style=flat-square" alt="Runtime" />
    <img src="https://img.shields.io/badge/storage-Firebase%20Firestore-34d399?style=flat-square" alt="Storage" />
  </p>

  <p>
    <a href="https://wesai.onrender.com">Live App</a> ·
    <a href="https://wesai.onrender.com/privacy">Privacy Policy</a> ·
    <a href="https://wesai.onrender.com/terms">Terms of Service</a> ·
    <a href="https://wesai.onrender.com/healthz">Health Check</a>
  </p>
</div>

**WesAI** (v2.7) is a full-stack AI workspace built with **React 19**, **Vite**, **Express**, and **WebSockets**, routing all Gemini chat streaming, structured scoring, memory extraction, image generation, admin telemetry, and real-time Live audio requests through the server.

---

## Core Capabilities

### Reasoning & Chat Modes
- **Generalist Chat (`gemini-helium`)**: Streaming responses with multimodal image, video, and document attachments (PDF, DOCX, XLSX, PPTX, CSV, JSON, code).
- **Deep Reasoning (`Think`)**: Extended `ThinkingLevel.HIGH` reasoning for complex architecture, analysis, and debugging.
- **Web Search & Image Tools**: Exposed cleanly from the composer `+` menu and mode controls, including Google Search grounding with cited sources.
- **Fast Mode & Resilience**: `gemini-3.5-flash-lite` and `gemini-4-hydrogen` automatic fallback chain for transient errors.

### Projects, Background Tasks & Cross-Chat Recall
- **Projects Workspace**: Group related chats with shared project instructions and quick-launch chat creation (`components/ProjectsView.tsx`).
- **Cross-Chat Workspace Recall**: Optional toggle that pulls concise context from related local threads without extra Firestore read spikes.
- **Background Tasks**: Schedule long-running generation jobs and jump results straight back into chat or the Artifact Panel (`components/BackgroundTasksView.tsx`).

### Interactive HTML Artifacts, Sharing & Templates
- **Live HTML Tool Runner**: Generates single-file interactive HTML tools, JSON/CSV utilities, and dashboards directly in chat with an on-demand, resizable side preview panel (`Preview` / `Code`, reload, expand, copy, download, version history).
- **Public Read-Only Share Links**: Publish snapshots to `/share/:id` with UUID-prefixed IDs, length caps, and isolated read-only viewing (`components/SharedArtifactView.tsx`).
- **Template Library View**: Full-page built-in gallery (`components/TemplateLibraryView.tsx`) to preview and load interactive dashboard and utility templates straight into chat.
- **Artifacts Library View**: Browsable, filterable workspace gallery of all HTML, SVG, CSV, Markdown, image, and code artifacts across sessions.

### Sort, Score & Decide (`gemini-decision-2`)
- **Single & Batch Rubric Evaluation**: Modular full-page decision workspace (`components/DecisionEvaluatorView.tsx` + `components/decisions/*`) powered by Google's `gemini-decision-2` Decisions API.
- **Sentiment & Competitor Benchmark Presets**: Supports calibrated binary, multi-choice, and score rubrics plus **Batch Rank & Sort** with bulk paste, file attachments, CSV export, and one-click chat insertion.

### Personal Intelligence Memory & Skills Studio
- **Automatic Fact Extraction & Cleanup**: Suggests 1-click memory chips after chats reveal durable user preferences (`/api/gemini/memory/extract`) and supports merging overlapping facts.
- **Memory Management View**: Full workspace page (`components/MemoryView.tsx`) for toggling memory, editing/searching saved facts, generating personal summaries, importing `.json` chat histories, and setting custom instructions.
- **Skills Studio**: Create and manage reusable custom prompt skills alongside built-in templates (`components/SkillsView.tsx`).

### VS Code Extension & MCP Integrations
- **WesAI for VS Code (`vscode-extension/`)**: Download a pre-configured starter bundle directly from `/vscode-extension`, sign in with Google via loopback OAuth (`SecretStorage` auto-refresh), scope chats to your saved Firestore **Projects** & **Memories**, block sensitive `.env` / key files from auto-attaching, and manage custom instructions from the sidebar drawer.
- **Admin API Keys & MCP**: Generate SHA-256 hashed `wesai_sk_...` service tokens in **Admin & Quotas** for headless/scripted chat, OpenAI-compatible endpoints, or the Model Context Protocol (`POST /api/mcp`).

### Responsive UX, Security & Admin Controls
- **Desktop, Tablet & Mobile Polish**: Collapsible portrait-tablet drawer, slim mobile/tablet chat toolbar, 44px touch targets, and collapsible long pasted text snippets in both composer and chat bubbles.
- **Faster Load & Smooth Streaming**: Route- and overlay-level lazy loading (`Workspace`, `SharedArtifactView`, `VSCodeExtensionPage`, `LegalPage`, `ArtifactPanel`, `GlobalSearchModal`, `ImagePreview`) plus memoized streaming callbacks so inactive chat bubbles and the composer skip token-by-token re-renders.
- **Unified Workspace Routing & Resilient Fallbacks**: Consistent system prompts for all authenticated users, optional server-side Groq text fallback when Gemini quotas exhaust, **Local llama.cpp (localhost only)** controls (`http://localhost:9931`, disabled on hosted origins), and subtle toast + per-message attribution whenever a chat turn uses a fallback route.
- **Customizable Sidebar**: Toggle visible sections (`Library`, `Projects`, `Tasks`, `Templates`, `Sort & Decide`, `Skills`, `Memory`, `Admin & Quotas`, `Search bar`, `Chat history`), group threads by `Date`, `Mode`, or `A–Z`, auto-collapse long lists, or reset to defaults.
- **Admin & Quotas Panel**: Modular allowlist-protected workspace dashboard (`components/AdminDashboardView.tsx` + `components/admin/*`) displaying runtime telemetry, persisted 14-day rollups, live model quota probes (Gemini & Groq), API key management, workspace insights, and admin allowlist management.

### Gemini Live Voice
- **Real-Time Audio & Video**: Low-latency bidirectional streaming over a server-side WebSocket bridge (`WS /api/live`) with live frequency visualizer and barge-in interruption handling.

---

## Model Map

| Feature | Model ID | Notes |
| :--- | :--- | :--- |
| **Chat / Search / Thinking / Video / Memory** | `gemini-helium` | Verified free-tier primary multimodal model |
| **Fallback Chain** | `gemini-3.5-flash-lite`, `gemini-4-hydrogen` | Automatic fallback for transient errors |
| **Sort, Score & Decide** | `gemini-decision-2` | Calibrated decision, sentiment & batch ranking |
| **Image Generation** | `gemini-2.5-flash-image` | Server-side generation *(free-tier developer keys may return quota 0)* |
| **Live Voice** | `gemini-2.5-flash-native-audio-preview-09-2025` | Server-side WebSocket bridge (`v1beta`) |

---

## Architecture

Detailed engineering documentation lives in [`AGENT.md`](./AGENT.md), [`docs/`](./docs/), and [`vscode-extension/README.md`](./vscode-extension/README.md):

- [Agent Guide](./AGENT.md) — Environment conventions (including preserving `bun.lock`), workspace shell rules, and verification commands
- [Brand Kit](./docs/BRAND-KIT.md) — Official logo assets, color tokens, typography, and component consistency rules
- [Architecture](./docs/ARCHITECTURE.md) — System boundaries, server endpoints, workspace views, and trust boundaries
- [Operations Guide](./docs/OPERATIONS.md) — Local setup, CI, Render deployment, admin setup, and quota probes
- [Firebase Auth Template](./docs/FIREBASE-AUTH-TEMPLATE.md) — Google sign-in branding checklist, custom `authDomain` migration steps, and email templates
- [VS Code Extension Guide](./vscode-extension/README.md) — Setup, Google sign-in sync, secret-file exclusions, and keyboard shortcuts
- [Roadmap](./docs/ROADMAP.md) — Completed milestones and upcoming outcomes

---

## Brand Kit

Full visual guidelines, typography, surface tokens, and HTML artifact rules live in [`docs/BRAND-KIT.md`](./docs/BRAND-KIT.md). All official brand assets are stored in `public/`:
- `logo.svg` — Primary geometric W mark (Turquoise -> Vivid Azure gradient)
- `LOGO.png`, `Org Profile.png`, `WESAI BRAND KIT.png`, `WESAI CARD.png`, `WESAI NO COUNTER.png`, `Tagline _ Merch _ Etc.png`

| Role | Name | Hex |
| :--- | :--- | :--- |
| Light Background / Dark Text | Cool Off-White | `#f3f4f7` |
| Dark Background / Light Text | Obsidian Black | `#020202` |
| Elevated Dark Card Surface | Charcoal Hairline | `#111114` |
| Primary Brand / Buttons / Links | Turquoise | `#34d399` |
| Secondary Accent / Highlights | Vivid Azure | `#22d3ee` |

---

## Local Development

> **Note**: Keep `bun.lock` in the repository root for Google AI Studio environments. CI and Render continue using `npm`.

```bash
npm install
cp .env.example .env
# Set GEMINI_API_KEY in .env (server-only)
# Optionally set ADMIN_EMAILS=admin@example.com
npm run dev
```

For production builds:

```bash
npm run build
npm start
```

### Local llama.cpp (localhost only)

- WesAI includes an optional client-side **Local llama.cpp (localhost only)** path targeting `http://localhost:9931` (`LOCAL_LLAMA_URL` in `constants.ts`), designed strictly for local development when running `npm run dev` on a loopback host (`localhost`, `127.0.0.1`, `[::1]`).
- On hosted production origins (such as `https://wesai.onrender.com`), the admin toggle is disabled (`Localhost only`) and browsers never attempt requests to `localhost`; text chats route directly through the server-side Gemini/Groq proxy.
- When running locally with a `llama.cpp` server active, enabling the preference keeps text prompts and workspace context on-device and automatically falls back to Gemini if the local server is unavailable and you are online.

### Environment Variables

| Variable | Scope | Description |
| :--- | :--- | :--- |
| `GEMINI_API_KEY` | Server only | Primary Gemini API key for chat, decisions, memory extraction, images, and Live audio |
| `GEMINI_API_KEY_2`, `GEMINI_API_KEY_3`, `GEMINI_API_KEYS` | Server only | *(Optional)* Additional Gemini keys for automatic quota-cooldown key rotation |
| `GROQ_API_KEY`, `GROQ_MODEL` | Server only | *(Optional)* Server-side Groq text fallback (`openai/gpt-oss-20b` default) when Gemini quotas exhaust |
| `ADMIN_EMAILS` | Server only | *(Optional)* Comma-separated list of additional verified admin emails |
| `WESAI_API_KEY_SECRET`, `WESAI_ADMIN_API_KEYS` | Server only | *(Optional)* Key hashing pepper & static fallback Admin API keys (`wesai_sk_...`) |
| `APP_URL`, `GOOGLE_SITE_VERIFICATION` | Server only | *(Optional)* Canonical public deployment URL and search verification meta token |

---

## Deploy Free on Render (No Credit Card Required)

WesAI runs a persistent Express backend (`server.ts`) with SSE streaming and a Gemini Live WebSocket bridge (`/api/live`), so **Render** is the recommended $0 host (750 free hours/month; sleeps after 15 minutes of inactivity).

1. **Push to GitHub** — Keep `firebase-applet-config.json` and `bun.lock` committed. `.env` files are ignored by `.gitignore` so secrets never get pushed.
2. **Create a Render Web Service (or Blueprint)** — Connect the repository on [Render](https://render.com). Render automatically detects `render.yaml`, or configure manually:
   - **Runtime**: Node (`24`)
   - **Plan**: Free
   - **Build Command**: `npm install --include=dev && npm run build`
   - **Start Command**: `npx tsx server.ts`
3. **Add Environment Variables**:
   - `GEMINI_API_KEY` — Your primary Gemini API key (keep secret on the server; optionally add `GEMINI_API_KEY_2/3` or `GROQ_API_KEY`)
   - `ADMIN_EMAILS` — *(Optional)* Extra verified emails allowed to access `/api/admin/*`
   - `NODE_ENV` — `production`
4. **Authorize the Domain for Google Sign-In**:
   - Live production URL: `https://wesai.onrender.com` (`/privacy`, `/terms`, `/healthz`, `/vscode-extension`).
   - Add `wesai.onrender.com` under **Firebase Console -> Authentication -> Settings -> Authorized domains**.
   - Support / legal contact: `nocapjustcarry@gmail.com`.

---

## Auth & Storage

WesAI uses **Firebase Authentication** (Google Sign-In) and **Cloud Firestore** (configured via `firebase-applet-config.json` and secured by `firestore.rules`):

- **User Profiles & Custom Instructions** — Stored at `users/{userId}` with verified owner-only access rules.
- **Projects, Memories, Skills, Templates & Artifact Versions** — Stored under `users/{userId}/{collection}/{id}`, and automatically readable under the user's own Firebase token from the VS Code companion.
- **Sessions & Messages** — Stored at `users/{userId}/sessions/{sessionId}` and `users/{userId}/sessions/{sessionId}/messages/{messageId}`, backed by per-user `localStorage` caching.
- **Shared Artifacts & Public Templates** — Stored in `sharedArtifacts/{shareId}` and `publicTemplates/{templateId}` with verified-owner writes and length/schema bounds.
- **Admin Allowlist, Telemetry & API Keys** — Stored under `adminConfig/allowlist`, `adminMetrics/{dateKey}`, and `adminApiKeys/{keyId}`, restricted to verified admin emails and env-configured allowlists.

---

*Built by John Wesley Quintero.*
