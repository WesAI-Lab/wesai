<div align="center">
  <img src="./public/logo.svg" alt="WesAI Logo" width="72" height="72" />
  <h1>WesAI — The Generalist Codex</h1>
  <p><strong>Your AI-powered personal assistant, strategic partner, and creative force multiplier.</strong></p>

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

### Interactive HTML Artifacts & Templates
- **Live HTML Tool Runner**: Generates single-file interactive HTML tools, JSON/CSV utilities, and dashboards directly in chat with an auto-opening, resizable side preview panel (`Preview` / `Code`, reload, expand, copy, download).
- **Template Library View**: Full-page built-in gallery (`components/TemplateLibraryView.tsx`) to preview and load interactive dashboard and utility templates straight into chat.
- **Artifacts Library View**: Browsable, filterable workspace gallery of all HTML, SVG, CSV, Markdown, image, and code artifacts across sessions.

### Sort, Score & Decide (`gemini-decision-2`)
- **Single & Batch Rubric Evaluation**: Dedicated full-page decision workspace (`components/DecisionEvaluatorView.tsx`) powered by Google's `gemini-decision-2` Decisions API.
- **Sentiment & Competitor Benchmark Presets**: Supports calibrated binary, multi-choice, and score rubrics plus **Batch Rank & Sort** with bulk paste, file attachments, CSV export, and one-click chat insertion.

### Personal Intelligence Memory
- **Automatic Fact Extraction**: Suggests 1-click memory chips after chats reveal durable user preferences or project details (`/api/gemini/memory/extract`).
- **Memory Management View**: Full workspace page (`components/MemoryView.tsx`) for toggling memory, editing/searching saved facts, generating personal summaries, importing `.json` chat histories, and setting custom instructions.

### Sidebar Customization & Admin Quotas
- **Customizable Sidebar**: Toggle visible sections (`Library`, `Templates`, `Sort & Decide`, `Memory`, `Admin & Quotas`, `Search bar`, `Chat history`), group threads by `Date`, `Mode`, or `A–Z`, auto-collapse long lists, or reset to defaults.
- **Admin & Quotas Panel**: Allowlist-protected workspace dashboard (`components/AdminDashboardView.tsx`) displaying runtime telemetry, active Gemini call volume, live model quota probes, workspace stats, and admin email allowlist management.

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

Detailed engineering documentation lives in [`AGENT.md`](./AGENT.md) and [`docs/`](./docs/):

- [Agent Guide](./AGENT.md) — Environment conventions (including preserving `bun.lock`), workspace shell rules, and verification commands
- [Brand Kit](./docs/BRAND-KIT.md) — Official logo assets, color tokens, typography, and component consistency rules
- [Architecture](./docs/ARCHITECTURE.md) — System boundaries, server endpoints, workspace views, and trust boundaries
- [Operations Guide](./docs/OPERATIONS.md) — Local setup, CI, Render deployment, admin setup, and quota probes
- [Firebase Auth Template](./docs/FIREBASE-AUTH-TEMPLATE.md) — Google sign-in branding checklist, custom `authDomain` migration steps, and email templates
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

### Environment Variables

| Variable | Scope | Description |
| :--- | :--- | :--- |
| `GEMINI_API_KEY` | Server only | Required for chat, decisions, memory extraction, images, and Live audio |
| `ADMIN_EMAILS` | Server only | Optional comma-separated list of additional verified admin emails |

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
   - `GEMINI_API_KEY` — Your Gemini API key (keep secret on the server)
   - `ADMIN_EMAILS` — *(Optional)* Extra verified emails allowed to access `/api/admin/*`
   - `NODE_ENV` — `production`
4. **Authorize the Domain for Google Sign-In**:
   - Live production URL: `https://wesai.onrender.com` (`/privacy`, `/terms`, `/healthz`).
   - Add `wesai.onrender.com` under **Firebase Console -> Authentication -> Settings -> Authorized domains**.
   - Support / legal contact: `nocapjustcarry@gmail.com`.

---

## Auth & Storage

WesAI uses **Firebase Authentication** (Google Sign-In) and **Cloud Firestore** (configured via `firebase-applet-config.json` and secured by `firestore.rules`):

- **User Profiles & Custom Instructions** — Stored at `users/{userId}` with verified owner-only access rules.
- **Personal Intelligence Memories** — Stored at `users/{userId}/memories/{memoryId}` (`manual`, `import`, `chat`).
- **Sessions & Messages** — Stored at `users/{userId}/sessions/{sessionId}` and `users/{userId}/sessions/{sessionId}/messages/{messageId}`, backed by per-user `localStorage` caching.
- **Admin Allowlist** — Stored at `adminConfig/allowlist`, enforcing primary owner preservation and verified email checks.

---

*Built by John Wesley Quintero.*
