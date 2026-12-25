# WesAI Architecture

## System overview

WesAI is a React single-page application backed by an Express server. The browser communicates with the server for Gemini requests, while Firebase provides authentication and durable user data.

```text
Browser (React + Vite)
  |-- HTTP/SSE --> Express server (server.ts) --> Gemini API
  |-- WebSocket -> Express Live bridge      --> Gemini Live API
  |-- Firebase SDK -------------------------> Firebase Auth + Firestore
```

The diagram is also described by the sections below so the architecture remains understandable in text-only environments.

## Frontend

- [index.tsx](../index.tsx) bootstraps the React application.
- [App.tsx](../App.tsx) establishes the top-level application flow.
- [components/Workspace.tsx](../components/Workspace.tsx) coordinates the main workspace, chat, library, memory, settings, and artifact surfaces.
- `components/`, `hooks/`, `contexts/`, `services/`, and `utils/` contain UI components, stateful behavior, shared state, API clients, and pure helpers.
- Vite builds the frontend into `dist/`.

## Server

[server.ts](../server.ts) owns the server boundary and keeps the Gemini API key off the client.

### HTTP routes

| Route | Purpose |
| --- | --- |
| `GET /healthz` | Non-Gemini platform health check. Reports server status and whether a key is configured. |
| `POST /api/gemini/chat/stream` | Streams multimodal chat responses over Server-Sent Events. |
| `POST /api/gemini/image` | Generates an image and returns a data URL. |
| `POST /api/gemini/memory/summary` | Summarizes saved memory notes. |
| `POST /api/gemini/title` | Generates a concise conversation title. |

The server uses lazy, shared Gemini clients. The client cache refreshes if the environment key changes during a long-running process.

### Live audio

`WS /api/live` accepts same-origin browser connections and bridges audio/video input to the Gemini Live API. The bridge validates the origin, limits frame size, forwards audio/video input, and relays audio/status events back to the browser.

## Persistence and trust boundaries

- Firebase Authentication identifies the user in the browser.
- Firestore stores profiles, sessions, messages, and user settings under owner-scoped paths.
- [firestore.rules](../firestore.rules) is the authorization boundary for Firestore data.
- The Gemini API key is server-only and is loaded from `.env` locally or the host environment in production.
- The browser sends user content to the server; the server decides which Gemini models and tools are available.

## Deployment topology

### Render: full-stack deployment

[render.yaml](../render.yaml) defines the supported full-stack service:

1. Install dependencies and build the Vite frontend.
2. Start the TypeScript Express server with `tsx`.
3. Serve the built frontend and API/WebSocket routes from the same service.
4. Provide `NODE_ENV=production` and `GEMINI_API_KEY` through host environment variables.

### Vercel: SPA fallback configuration

[vercel.json](../vercel.json) provides SPA rewrites and security headers. It does not define the Express API or Gemini Live WebSocket bridge. Treat Render as the canonical deployment target unless a future Vercel backend configuration is added.
