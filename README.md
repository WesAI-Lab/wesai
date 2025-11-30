# WesAI - The Generalist Codex

> **Your AI-powered personal assistant, strategic partner, and creative force multiplier.**

**WesAI** (v2.4 Velocity) is a bespoke AI interface built to act as a direct intellectual extension of the founder. It leverages **Google's Gemini 2.5 Flash** ecosystem for high-speed, low-latency reasoning, multimodal capabilities, and real-time voice interaction, wrapped in a sleek, dark-mode-first interface designed for deep work.

![Version](https://img.shields.io/badge/version-2.4-blueviolet?style=flat-square) ![Status](https://img.shields.io/badge/status-operational-success?style=flat-square) ![Model](https://img.shields.io/badge/model-Gemini%202.5%20Flash-4285F4?style=flat-square)

<div align="center">
  <img src="https://placehold.co/1200x800/121212/ececec?text=WesAI+v2.4+Velocity+Interface" alt="Dashboard Interface" width="100%" />
</div>

## 🚀 Core Capabilities

### 🧠 Advanced Reasoning & Modes
*   **Generalist Chat**: Powered by `gemini-2.5-flash` for instant, context-aware responses.
*   **Deep Reasoning**: A dedicated "Thinking" mode for complex problem-solving and architectural planning.
*   **Fast Mode**: Leverages `gemini-2.5-flash-lite` for lightning-fast, cost-effective queries.
*   **Deep Research**: Integrated Google Search grounding for up-to-the-minute information gathering.

### 🎙️ Gemini Live Interface
*   **Real-Time Voice**: Bidirectional, low-latency voice interaction powered by `gemini-2.5-flash-native-audio-preview`.
*   **Visualizer**: Reactive audio visualization (Canvas API) for immersive sessions.
*   **Secure Handshake**: WebSockets-based connection for stable audio streaming (`useLiveSession` hook).

### 🎨 Creative & Visual Studio
*   **Image Generation**: Integrated `gemini-2.5-flash-image` for generating assets on the fly.
*   **Multimodal Vision**: Drag-and-drop support for Images and Videos.
*   **Artifact Rendering**: Automatically renders HTML, SVG, and React components directly in the chat stream via `ArtifactPreview`.
*   **Data Preview**: Native parsing and rendering of CSV files and Markdown tables with export options.

### 🛡️ System Architecture
*   **Persistent Memory**: Full conversation history synced via **Supabase** (PostgreSQL + Realtime).
*   **Neural Imprinting**: Configure custom system instructions ("The Neural Imprint") to permanently mold the AI's persona.
*   **Dual-Mode Persona**: Detects "Founder Mode" vs "Public Mode" based on auth context and phrasing.
*   **Local API Key**: Option to bring your own API key (stored locally) for privacy.

## 📂 Project Structure

The codebase is structured for modularity and performance:

```
/
├── components/          # React UI components
│   ├── ArtifactPreview  # Renders HTML/SVG artifacts
│   ├── LiveInterface    # Real-time voice UI
│   ├── Visualizer       # Audio visualization canvas
│   └── ...
├── hooks/               # Custom React hooks
│   ├── useLiveSession   # Gemini Live API logic
│   ├── useChatHandler   # Chat orchestration & streaming
│   └── ...
├── services/            # External API integrations
│   ├── geminiService    # Google GenAI SDK wrapper
│   └── supabaseService  # Database & Auth interactions
├── utils/               # Helper functions
│   ├── audioUtils       # PCM encoding/decoding & resampling
│   └── geminiUtils      # Stream processing & error parsing
└── types.ts             # TypeScript definitions
```

## ⚡ Configuration & Setup

1.  **Environment Variables**:
    The application requires a Google AI Studio API key.
    ```env
    VITE_API_KEY=your_gemini_api_key_here
    ```

2.  **Supabase Connection**:
    The app connects to a dedicated Supabase instance for session storage. Configuration is handled in `services/supabaseClient.ts`.

3.  **Local Development**:
    ```bash
    npm install
    npm run dev
    ```

## 🗺️ Roadmap & Trajectory

**v3.0 (The Architect)**
- [ ] **Long-term Memory**: Vector embeddings (Supabase pgvector) for semantic recall across sessions.
- [ ] **Code Execution Sandbox**: Secure environment to run and test generated Python/JS code.
- [ ] **Integration Hub**: Connectors for GitHub, Linear, and Notion.
- [ ] **Voice Personalization**: Custom voice cloning and deeper interruption handling.

## 🧬 Persona Architecture

WesAI isn't just a chatbot; it is a configured **Persona**. The system instruction defines a specific psychological profile:

*   **Role**: Strategic Partner & Executive Assistant.
*   **Tone**: Collaborative ("Brother"), Insightful, Pragmatic.
*   **Directives**: "Build the System", "Think Like the Founder", "Fail Fast".

---

*Built by John Wesley Quintero.*