
// ---------------------------------------------
// Models
// ---------------------------------------------
// Gemini 3 Flash is the best balance of speed, vision capability, and high free-tier limits.
export const TEXT_MODEL = 'gemini-3-flash-preview';
export const FAST_MODEL = 'gemini-3-flash-preview';
export const SEARCH_MODEL = 'gemini-3-flash-preview';

// Keep Pro for the specialized Thinking mode, but we use Flash for everything else.
export const THINKING_MODEL = 'gemini-3-pro-preview';
export const REASONING_MODEL = 'gemini-3-pro-preview';

export const IMAGE_MODEL = 'gemini-2.5-flash-image';
export const VIDEO_MODEL = 'veo-3.1-fast-generate-preview';
export const LIVE_MODEL = 'gemini-2.5-flash-native-audio-preview-09-2025';

// ---------------------------------------------
// Configuration
// ---------------------------------------------
export const STREAMING_UPDATE_INTERVAL_MS = 25; // Faster UI updates for Flash speed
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
  { id: 'research', label: "Deep Research", prompt: "Research the current market landscape for...", color: "text-orange-500", bg: "bg-orange-500/10" },
  { id: 'architecture', label: "System Design", prompt: "Architect a scalable tech stack for...", color: "text-blue-500", bg: "bg-blue-500/10" },
  { id: 'prototype', label: "UI Prototype", prompt: "Create a modern landing page for...", color: "text-pink-500", bg: "bg-pink-500/10" },
  { id: 'refactor', label: "Refactor Code", prompt: "Analyze this code for performance...", color: "text-emerald-500", bg: "bg-emerald-500/10" },
  { id: 'strategy', label: "Strategic Plan", prompt: "Draft a quarterly execution plan for...", color: "text-amber-500", bg: "bg-amber-500/10" },
  { id: 'image_gen', label: "Visual Studio", prompt: "Generate a cinematic image of...", color: "text-purple-500", bg: "bg-purple-500/10" }
];

// ---------------------------------------------
// Password / Founder Portal
// ---------------------------------------------
export const FOUNDER_PASSWORD = "Wesley Quintero Codex Login.";
