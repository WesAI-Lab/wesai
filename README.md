<div align="center">
  <img src="./public/logo.svg" alt="WesAI Logo" width="72" height="72" />
  <h1>WesAI — The Generalist Codex</h1>
  <p><strong>Your AI-powered personal assistant, strategic partner, and creative force multiplier.</strong></p>

  <p>
    <img src="https://img.shields.io/badge/version-2.6-34d399?style=flat-square" alt="Version" />
    <img src="https://img.shields.io/badge/model-Gemini%202.5%20Flash-22d3ee?style=flat-square" alt="Model" />
    <img src="https://img.shields.io/badge/runtime-Node.js%20%2B%20Express%20%2B%20Vite-020202?style=flat-square" alt="Runtime" />
    <img src="https://img.shields.io/badge/storage-Firebase%20Firestore-34d399?style=flat-square" alt="Storage" />
  </p>
</div>

**WesAI** (v2.6) is a full-stack AI workspace built with **React**, **Vite**, **Express**, and **WebSockets**, routing all Gemini chat streaming, image generation, and real-time Live audio requests through the server.

---

## Core Capabilities

### Reasoning & Chat Modes
- **Generalist Chat**: Streaming responses via `gemini-2.5-flash` with multimodal image, video, and document attachments.
- **Deep Reasoning (`Think`)**: Inline toggle in the prompt bar enabling extended thinking budgets for complex problems.
- **Web Search**: Google Search grounding with cited sources when Search mode is active.
- **Fast Mode**: Low-latency responses with automatic fallback resilience.

### Gemini Live Voice
- **Real-Time Audio**: Low-latency bidirectional voice streaming over a server-side WebSocket bridge (`/api/live`).
- **Reactive Visualizer**: Live output frequency visualization and instant barge-in interruption handling.

### Creative & Workspace Experience
- **Image Generation**: Server-side tool calling and generation powered by `gemini-2.5-flash-image`.
- **Artifact Rendering**: Resizable side preview panel (plus inline view) for generated HTML, SVG, CSV, and code blocks with Preview/Code toggle, reload, expand, copy, and download.
- **Modern Empty State**: Clean centered `"Ready when you are."` composer with quick-start actions for image generation, writing/editing, and web search.
- **Neural Imprinting**: Custom system instructions saved locally and synced to Firestore via Settings.

---

## Model Map

| Feature | Model ID | Notes |
| :--- | :--- | :--- |
| **Chat / Text** | `gemini-2.5-flash` | Primary streaming & multimodal model |
| **Fallback** | `gemini-3.5-flash-lite` | Fast fallback for transient errors |
| **Image Generation** | `gemini-2.5-flash-image` | Generates 1:1 assets server-side |
| **Vision / Video Analysis** | `gemini-2.5-flash` | Supports images, PDFs, code, and video |
| **Reasoning (`Think`)** | `gemini-2.5-flash` | Extended thinking budget |
| **Live Voice** | `gemini-2.5-flash-native-audio-preview-09-2025` | Server-side WebSocket bridge (`v1beta`) |

---

## Architecture

Detailed documentation lives in the [`docs/`](./docs/) directory:

- [Architecture](./docs/ARCHITECTURE.md)
- [Roadmap](./docs/ROADMAP.md)
- [Operations guide](./docs/OPERATIONS.md)

- **Frontend**: React 19 + TypeScript + Vite SPA with Tailwind CSS.
- **Backend (`server.ts`)**: Express server hosting:
  - `POST /api/gemini/chat/stream` — SSE streaming chat endpoint with abort handling, retries, and fallback models.
  - `POST /api/gemini/image` — Image generation endpoint.
  - `WS /api/live` — Same-origin WebSocket proxy to the Gemini Live API (`v1beta`).
  - Serves Vite middleware in development and `dist/` in production.
- **Auth & Persistence**: Firebase Auth with Google Sign-In (`services/authService.ts`) and Cloud Firestore (`services/storageService.ts`) backed by `firebase-applet-config.json` and `firestore.rules`, with a write-through `localStorage` cache for instant loads.

---

## Brand Kit

All official brand assets are stored in `public/`:
- `logo.svg` — Primary geometric W mark (Turquoise → Vivid Azure gradient)
- `LOGO.png`, `Org Profile.png`, `WESAI BRAND KIT.png`, `WESAI CARD.png`, `WESAI NO COUNTER.png`, `Tagline _ Merch _ Etc.png`

| Role | Name | Hex |
| :--- | :--- | :--- |
| Light Background / Dark Text | Cool Off-White | `#f3f4f7` |
| Dark Background / Light Text | Obsidian Black | `#020202` |
| Primary Brand / Buttons / Links | Turquoise | `#34d399` |
| Secondary Accent / Highlights | Vivid Azure | `#22d3ee` |
| Hero Gradient / Logo | Linear Gradient | `#34d399` → `#22d3ee` |

---

## Local Development

```bash
npm install
cp .env.example .env
# Set GEMINI_API_KEY in .env (server-only)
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
| `GEMINI_API_KEY` | Server only | Required for chat, image generation, and Live audio |

---

## Deploy Free on Render (No Credit Card Required)

WesAI runs a persistent Express backend (`server.ts`) with SSE streaming and a Gemini Live WebSocket bridge (`/api/live`), so **Render** is the recommended $0 host (750 free hours/month; sleeps after 15 minutes of inactivity).

1. **Push to GitHub** — Keep `firebase-applet-config.json` committed (it contains public Firebase web app identifiers needed at build time, protected by `firestore.rules`). `.env` files are ignored by `.gitignore` so secrets never get pushed.
2. **Create a Render Web Service (or Blueprint)** — Connect the repository on [Render](https://render.com). Render automatically detects `render.yaml`, or configure manually:
   - **Runtime**: Node (`24`)
   - **Plan**: Free
   - **Build Command**: `npm install --include=dev && npm run build`
   - **Start Command**: `npx tsx server.ts`
3. **Add Environment Variables**:
   - `GEMINI_API_KEY` — Your Gemini API key (keep secret on the server)
   - `NODE_ENV` — `production`
4. **Authorize the Domain for Google Sign-In**:
   - Copy your live `https://<your-app>.onrender.com` URL.
   - Add `<your-app>.onrender.com` under **Firebase Console → Authentication → Settings → Authorized domains**.

---

## Auth & Storage

WesAI uses **Firebase Authentication** (Google Sign-In) and **Cloud Firestore** (configured via `firebase-applet-config.json` and secured by `firestore.rules`):

- **User Profiles & Custom Instructions** — Stored at `users/{userId}` with owner-only access rules.
- **Sessions & Messages** — Stored in subcollections at `users/{userId}/sessions/{sessionId}` and `users/{userId}/sessions/{sessionId}/messages/{messageId}`, bounded and cached locally per user in `localStorage` for fast startup and lower daily quota usage.

---

*Built by John Wesley Quintero.*
