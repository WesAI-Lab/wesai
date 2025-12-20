
// ---------------------------------------------
// Models
// ---------------------------------------------
// Gemini 2.5 Flash is the stable workhorse for multimodal and fast chat.
export const TEXT_MODEL = 'gemini-2.5-flash';
export const FAST_MODEL = 'gemini-2.5-flash';
export const SEARCH_MODEL = 'gemini-2.5-flash';

// Downgrade Thinking/Reasoning to Flash (supported with lower budget)
export const THINKING_MODEL = 'gemini-2.5-flash';
export const REASONING_MODEL = 'gemini-2.5-flash';

// Standard Image Generation Model (Free Tier Compatible)
export const IMAGE_MODEL = 'gemini-2.5-flash-image';

// Downgrade Video to Flash for analysis only (Veo generation removed)
export const VIDEO_MODEL = 'gemini-2.5-flash';
export const LIVE_MODEL = 'gemini-2.5-flash-native-audio-preview-09-2025';

// Fallback models for high availability (Free Tier Friendly)
export const FALLBACK_MODELS = [
  'gemini-flash-lite-latest', // Very fast, low latency
  'gemini-2.0-flash-exp'      // Experimental Flash
];

// ---------------------------------------------
// Configuration
// ---------------------------------------------
export const STREAMING_UPDATE_INTERVAL_MS = 25; 
export const MAX_VIDEO_SIZE_BYTES = 20 * 1024 * 1024; 

// ---------------------------------------------
// Supabase Configuration
// ---------------------------------------------
export const SUPABASE_URL = 'https://dbjqscweltfqippnolqt.supabase.co';
export const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImRianFzY3dlbHRmcWlwcG5vbHF0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjQxODQzOTgsImV4cCI6MjA3OTc2MDM5OH0.eUtgcqJIJL6LMeCRPSh7zhcoor9A6WV3rrLXoxfAfHs';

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