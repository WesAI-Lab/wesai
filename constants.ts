
// ---------------------------------------------
// Models
// ---------------------------------------------
// Gemini Helium is the verified free-tier general, multimodal, and document workhorse.
export const TEXT_MODEL = 'gemini-helium';
export const FAST_MODEL = 'gemini-3.5-flash-lite';
export const SEARCH_MODEL = 'gemini-helium';

export const THINKING_MODEL = 'gemini-helium';
export const REASONING_MODEL = 'gemini-helium';

// Standard Image Generation Model (note: free tier quota may be 0 on developer keys)
export const IMAGE_MODEL = 'gemini-2.5-flash-image';

// Video & Multimodal Analysis on Helium
export const VIDEO_MODEL = 'gemini-helium';
export const LIVE_MODEL = 'gemini-2.5-flash-native-audio-preview-09-2025';

// Fallback models for high availability (Free Tier Verified)
export const FALLBACK_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-4-hydrogen',
];

// Local llama.cpp router used for offline-capable text conversations.
export const LOCAL_LLAMA_URL = 'http://localhost:9931';
export const LOCAL_LLAMA_MODEL_PREFERENCE = [
  'ggml-org/Qwen2.5-Coder-1.5B-Instruct-Q8_0-GGUF:Q8_0',
  'ggml-org/LFM3-Omni-2B-GGUF:Q4_K_M',
];

// Keep the base Qwen checkpoint out of WesAI's selectable local-model list.
export const LOCAL_LLAMA_MODEL_EXCLUSIONS = [
  'ggml-org/Qwen2.5-Coder-1.5B-Q8_0-GGUF:Q8_0',
];

// ---------------------------------------------
// Configuration
// ---------------------------------------------
export const STREAMING_UPDATE_INTERVAL_MS = 25; 
export const MAX_VIDEO_SIZE_BYTES = 20 * 1024 * 1024; 

// ---------------------------------------------
// UI Data
// ---------------------------------------------
export const QUICK_ACTION_DATA = [
  { id: 'research', label: "Deep Research", prompt: "Research the current market landscape for generative AI agents and identify key opportunities.", color: "text-orange-500", bg: "bg-orange-500/10" },
  { id: 'architecture', label: "System Design", prompt: "Architect a scalable, cloud-native tech stack for a real-time collaborative platform.", color: "text-blue-500", bg: "bg-blue-500/10" },
  { id: 'prototype', label: "UI Prototype", prompt: "Create a modern, responsive landing page design for a developer tool using One-page HTML, Inline CSS, and potentially JS Script.", color: "text-pink-500", bg: "bg-pink-500/10" },
  { id: 'refactor', label: "Refactor Code", prompt: "Outline a strategy to refactor a legacy monolithic application into scalable microservices.", color: "text-emerald-500", bg: "bg-emerald-500/10" },
  { id: 'strategy', label: "Strategic Plan", prompt: "Draft a comprehensive quarterly execution plan for a startup focusing on enterprise adoption.", color: "text-amber-500", bg: "bg-amber-500/10" },
  { id: 'image_gen', label: "Visual Studio", prompt: "Generate a photorealistic 8k image of a futuristic glass office with a glowing neon sign that reads 'WesAI'.", color: "text-purple-500", bg: "bg-purple-500/10" }
];

// ---------------------------------------------
// Password / Founder Portal
// ---------------------------------------------
export const FOUNDER_PASSWORD = "Wesley Quintero Codex Login.";
