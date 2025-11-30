# WesAI - The Generalist Codex

> **Your AI-powered personal assistant, strategic partner, and creative force multiplier.**

**WesAI** (v2.4 Velocity) is a bespoke AI interface built to act as a direct intellectual extension of the founder. It leverages **Google's Gemini 2.5 Flash** ecosystem for high-speed, low-latency reasoning, multimodal capabilities, and real-time voice interaction, wrapped in a sleek, dark-mode-first interface designed for deep work.

![Version](https://img.shields.io/badge/version-2.4-blueviolet?style=flat-square) ![Status](https://img.shields.io/badge/status-operational-success?style=flat-square) ![Model](https://img.shields.io/badge/model-Gemini%202.5%20Flash-4285F4?style=flat-square)

<div align="center">
  <!-- 
    NOTE: These are placeholder images. 
    To display actual screenshots:
    1. Take screenshots of your app.
    2. Save them as 'landing-login.png' and 'dashboard.png' in the root directory.
    3. Update the src attributes below to src="landing-login.png" and src="dashboard.png".
  -->
  <img src="https://placehold.co/1200x800/121212/ececec?text=WesAI+v2.4+Interface" alt="Dashboard Interface" width="100%" />
</div>

## 🚀 Core Capabilities

### 🧠 Advanced Reasoning & Modes
*   **Generalist Chat**: Powered by `gemini-2.5-flash` for instant, context-aware responses.
*   **Deep Reasoning**: A dedicated "Thinking" mode for complex problem-solving and architectural planning.
*   **Fast Mode**: Leverages `gemini-2.5-flash-lite` for lightning-fast, cost-effective queries.
*   **Deep Research**: Integrated Google Search grounding for up-to-the-minute information gathering.

### 🎙️ Gemini Live Interface
*   **Real-Time Voice**: Bidirectional, low-latency voice interaction powered by `gemini-2.5-flash-native-audio-preview`.
*   **Visualizer**: Reactive audio visualization for immersive sessions.
*   **Secure Handshake**: WebSockets-based connection for stable audio streaming.

### 🎨 Creative & Visual Studio
*   **Image Generation**: Integrated `gemini-2.5-flash-image` for generating assets on the fly.
*   **Multimodal Vision**: Drag-and-drop support for Images and Videos.
*   **Artifact Rendering**: Automatically renders HTML, SVG, and React components directly in the chat stream.
*   **Data Preview**: Native parsing and rendering of CSV files and Markdown tables with export options.

### 🛡️ System Architecture
*   **Persistent Memory**: Full conversation history synced via **Supabase**, ensuring context is never lost.
*   **Neural Imprinting**: Configure custom system instructions ("The Neural Imprint") to permanently mold the AI's persona to your specific needs.
*   **Dual-Mode Persona**: Detects "Founder Mode" vs "Public Mode" based on auth context and phrasing.
*   **Local API Key**: Option to bring your own API key (stored locally) for privacy and higher rate limits.

## 🛠️ The Stack

Built with a focus on performance, aesthetics, and code resilience.

*   **Frontend**: React 19, TypeScript, Tailwind CSS
*   **AI Engine**: Google GenAI SDK (`@google/genai`) v1.30+
*   **Database**: Supabase (PostgreSQL + Realtime)
*   **Audio**: Web Audio API + PCM Encoding/Decoding
*   **Icons**: Lucide React + Custom SVG Brand System
*   **Performance**: RequestAnimationFrame scrolling, Memoized rendering, Batched state updates

## ⚡ Configuration & Setup

1.  **Environment Variables**:
    The application requires a Google AI Studio API key.
    ```env
    VITE_API_KEY=your_gemini_api_key_here
    ```

2.  **Supabase Connection**:
    The app connects to a dedicated Supabase instance for session storage. Configuration is handled in `services/supabaseClient.ts` and `constants.ts`.

3.  **Local Development**:
    ```bash
    npm install
    npm run dev
    ```

## 🧬 Persona Architecture

WesAI isn't just a chatbot; it is a configured **Persona**. The system instruction defines a specific psychological profile:

*   **Role**: Strategic Partner & Executive Assistant.
*   **Tone**: Collaborative ("Brother"), Insightful, Pragmatic.
*   **Directives**: "Build the System", "Think Like the Founder", "Fail Fast".

## 📜 Principles

This project adheres to the **Generalist's Code**:
1.  **Optimization**: Incremental improvements over massive rewrites.
2.  **Aesthetics**: Tools should look as good as they function.
3.  **Sovereignty**: Own your data, own your platform.

---

*Built by John Wesley Quintero.*