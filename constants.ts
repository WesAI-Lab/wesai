// ---------------------------------------------
// Models
// ---------------------------------------------
export const TEXT_MODEL = 'gemini-2.5-flash';
export const REASONING_MODEL = 'gemini-3-pro-preview';
export const IMAGE_MODEL = 'gemini-2.5-flash-image';
export const VIDEO_MODEL = 'gemini-3-pro-preview';
export const THINKING_MODEL = 'gemini-3-pro-preview';
export const SEARCH_MODEL = 'gemini-2.5-flash';
export const FAST_MODEL = 'gemini-2.5-flash-lite';
export const LIVE_MODEL = 'gemini-2.5-flash-native-audio-preview';

// ---------------------------------------------
// Configuration
// ---------------------------------------------
export const STREAMING_UPDATE_INTERVAL_MS = 30; 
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
  { id: 'brainstorm', label: "Brainstorm", prompt: "Brainstorm strategy for...", color: "text-amber-500", bg: "bg-amber-500/10" },
  { id: 'code_review', label: "Code Review", prompt: "Review this code for bugs...", color: "text-blue-500", bg: "bg-blue-500/10" },
  { id: 'drafting', label: "Drafting", prompt: "Draft a professional email...", color: "text-emerald-500", bg: "bg-emerald-500/10" },
  { id: 'image_gen', label: "Generate Image", prompt: "Generate an image of...", color: "text-purple-500", bg: "bg-purple-500/10" }
];

// ---------------------------------------------
// Password / Founder Portal
// ---------------------------------------------
export const FOUNDER_PASSWORD = "Wesley Quintero Codex Login.";