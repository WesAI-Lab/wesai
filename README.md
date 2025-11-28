# WesAI - The Generalist Codex

> **Your AI-powered personal assistant, strategic partner, and creative force multiplier.**

**WesAI** is a bespoke AI interface built to act as a direct intellectual extension of the founder. It leverages **Google's Gemini 2.5 Flash** models for high-speed, low-latency reasoning and multimodal capabilities, wrapped in a sleek, dark-mode-first interface designed for deep work.

![Version](https://img.shields.io/badge/version-2.2-blueviolet?style=flat-square) ![Status](https://img.shields.io/badge/status-operational-success?style=flat-square) ![Model](https://img.shields.io/badge/model-Gemini%202.5%20Flash-4285F4?style=flat-square)

<div align="center">
  <!-- 
    NOTE: These are placeholder images. 
    To display actual screenshots:
    1. Take screenshots of your app.
    2. Save them as 'landing-login.png' and 'dashboard.png' in the root directory.
    3. Update the src attributes below to src="landing-login.png" and src="dashboard.png".
  -->
  <img src="https://placehold.co/1200x800/121212/ececec?text=Login+Screen+Preview" alt="Login Screen" width="45%" />
  <img src="https://placehold.co/1200x800/121212/ececec?text=Dashboard+Interface+Preview" alt="Dashboard Interface" width="45%" />
</div>

## Core Capabilities

*   **High-Velocity Reasoning**: Powered by `gemini-2.5-flash` for instant, context-aware responses and strategic brainstorming.
*   **Creative Studio**: Integrated Image Generation capabilities using `gemini-2.5-flash-image`.
*   **Multimodal Vision**: Drag-and-drop image analysis for debugging, design review, or data extraction.
*   **Persistent Memory**: Full conversation history synced via **Supabase**, ensuring context is never lost across devices.
*   **Fluid Streaming**: Real-time token streaming with performance-optimized rendering to reduce visual jitter.
*   **Adaptive UI**: Fully responsive layout optimized for both desktop war rooms and mobile quick-fire sessions.

## The Stack

Built with a focus on performance, aesthetics, and code resilience.

*   **Frontend**: React 19, TypeScript, Tailwind CSS
*   **AI Engine**: Google GenAI SDK (`@google/genai`)
*   **Database**: Supabase (PostgreSQL + Realtime)
*   **Icons**: Lucide React + Custom SVG Brand System
*   **Performance**: RequestAnimationFrame scrolling, Memoized rendering, Batched state updates

## Persona Architecture

WesAI isn't just a chatbot; it is a configured **Persona**. The system instruction defines a specific psychological profile:

*   **Role**: Strategic Partner & Executive Assistant.
*   **Tone**: Collaborative ("Brother"), Insightful, Pragmatic.
*   **Directives**: "Build the System", "Think Like the Founder", "Fail Fast".

## Configuration & Setup

1.  **Environment Variables**:
    The application requires a Google AI Studio API key.
    ```env
    API_KEY=your_gemini_api_key_here
    ```

2.  **Supabase Connection**:
    The app connects to a dedicated Supabase instance for session storage. Configuration is handled in `services/supabaseClient.ts` and `constants.ts`.

## Principles

This project adheres to the **Generalist's Code**:
1.  **Optimization**: Incremental improvements over massive rewrites.
2.  **Aesthetics**: Tools should look as good as they function.
3.  **Sovereignty**: Own your data, own your platform.

---

*Built by John Wesley Quintero.*