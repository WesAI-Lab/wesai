
# WesAI - The Generalist Codex

> **Your AI-powered personal assistant, strategic partner, and creative force multiplier.**

**WesAI** (v2.6 Stable) is a bespoke AI interface built to act as a direct intellectual extension of the founder. It leverages **Google's Gemini 2.5 Flash** stable ecosystem for reliable multimodal analysis, high-speed reasoning, and real-time voice interaction.

> ⚠️ **Configuration Note:** Please maintain the model configuration on **Gemini 2.5 Flash**. Do not upgrade to `gemini-3.0-flash-preview` at this time. The current architecture is optimized for 2.5 Flash to ensure free-tier compatibility and stability with defined tools.

![Version](https://img.shields.io/badge/version-2.6-blueviolet?style=flat-square) ![Status](https://img.shields.io/badge/status-operational-success?style=flat-square) ![Model](https://img.shields.io/badge/model-Gemini%202.5%20Flash-4285F4?style=flat-square)

<img width="1236" height="943" alt="image" src="https://github.com/user-attachments/assets/06f36141-e676-44e1-a3db-76906da0c85c" />

## 🚀 Core Capabilities

### 🧠 Advanced Reasoning & Modes
*   **Generalist Chat**: Powered by `gemini-2.5-flash` for reliable, stable multimodal responses.
*   **Deep Reasoning**: A dedicated "Thinking" mode for complex problem-solving.
*   **Fast Mode**: Lightning-fast, cost-effective queries.
*   **Deep Research**: Integrated Google Search grounding when in Search Mode.

### 🎙️ Gemini Live Interface
*   **Real-Time Voice**: Bidirectional, low-latency voice interaction.
*   **Visualizer**: Reactive audio visualization.

### 🎨 Creative & Visual Studio
*   **Image Generation**: Integrated image generation (`gemini-2.5-flash-image`) for generating assets on the fly.
*   **Multimodal Vision**: Native support for analyzing Images and Videos.
*   **Artifact Rendering**: Automatically renders HTML/SVG artifacts.

## 🤖 Model Map

| Feature | Model ID | Note |
| :--- | :--- | :--- |
| **Chat / Text** | `gemini-2.5-flash` | Optimized for latency & stability |
| **Image Generation** | `gemini-2.5-flash-image` | Standard generation model |
| **Vision Analysis** | `gemini-2.5-flash` | Multimodal input support |
| **Reasoning** | `gemini-2.5-flash` | With specific system instructions |
| **Live Voice** | `gemini-2.5-flash-native-audio-preview` | Real-time WebSocket API |

## 🛡️ System Architecture
*   **Persistent Memory**: Full conversation history synced via **Supabase**.
*   **Hydration-First Cache**: Instant UI loading via LocalStorage + Background Sync.
*   **Neural Imprinting**: Configure custom system instructions via Settings.

---

*Built by John Wesley Quintero.*