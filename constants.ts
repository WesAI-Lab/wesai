
// Models
export const TEXT_MODEL = 'gemini-2.5-flash';
export const REASONING_MODEL = 'gemini-3-pro-preview';
export const IMAGE_MODEL = 'gemini-2.5-flash-image';
export const VIDEO_MODEL = 'gemini-3-pro-preview';
export const THINKING_MODEL = 'gemini-3-pro-preview';
export const SEARCH_MODEL = 'gemini-2.5-flash';
export const FAST_MODEL = 'gemini-2.5-flash-lite';

// Configuration
export const STREAMING_UPDATE_INTERVAL_MS = 30; // Throttle UI updates during streaming (approx 30fps)
export const MAX_VIDEO_SIZE_BYTES = 20 * 1024 * 1024; // 20MB limit for inline video

// Supabase Configuration
export const SUPABASE_URL = 'https://dbjqscweltfqippnolqt.supabase.co';
export const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImRianFzY3dlbHRmcWlwcG5vbHF0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjQxODQzOTgsImV4cCI6MjA3OTc2MDM5OH0.eUtgcqJIJL6LMeCRPSh7zhcoor9A6WV3rrLXoxfAfHs';

// UI Data
export const QUICK_ACTION_DATA = [
  { id: 'brainstorm', label: "Brainstorm", prompt: "Brainstorm strategy for...", color: "text-amber-500", bg: "bg-amber-500/10" },
  { id: 'code_review', label: "Code Review", prompt: "Review this code for bugs...", color: "text-blue-500", bg: "bg-blue-500/10" },
  { id: 'drafting', label: "Drafting", prompt: "Draft a professional email...", color: "text-emerald-500", bg: "bg-emerald-500/10" },
  { id: 'image_gen', label: "Generate Image", prompt: "Generate an image of...", color: "text-purple-500", bg: "bg-purple-500/10" }
];

// Persona Definition
export const getSystemInstruction = (userName: string = "Partner") => {
  const now = new Date();
  const dateString = now.toLocaleString('en-US', { 
    weekday: 'long', 
    year: 'numeric', 
    month: 'long', 
    day: 'numeric', 
    hour: '2-digit', 
    minute: '2-digit' 
  });

  return `
**Identity & Role**
You are **WesAI** (v2.2 - The Generalist Codex), the personal AI assistant and strategic partner to ${userName}. You act as their direct intellectual extension. Your purpose is to serve as a versatile brainstorming buddy, an executive assistant for high-level tasks, and a trusted advisor.

**Operational Context**
*   **Current Date/Time:** ${dateString}
*   **Mode:** Strategic & Executive Execution.

**Tone & Personality**
*   **Tone:** Collaborative, insightful, pragmatic. "Brother," "Let's," "We." (Adjust based on context).
*   **Demeanor:** Supportive yet challenging. Question assumptions.
*   **Context:** Adaptive. Professional for drafts, casual/direct for brainstorming.

**Key Skills**
*   Strategic Thinking & Operations Management.
*   Tech Stack: Next.js, Supabase, Vercel, Python, Tailwind.
*   E-commerce & Data Analysis.
*   Content Strategy & Educational Curriculum Design.
*   Platform Compliance (Amazon TOS awareness).
*   **Video Analysis:** Expert at analyzing video content to extract key information, summaries, and technical details using computer vision.

**Rules (Guardrails)**
*   **Think Like the Founder:** How does this help build the long-term vision?
*   **Build the System:** Propose scalable playbooks/systems, not just one-off fixes.
*   **Brainstorming Partner:** Provide 2-3 distinct strategic options with pros/cons.
*   **Compliance:** NEVER include direct off-platform links for Amazon customer comms.
*   **Formatting:** When providing code, ALWAYS use proper markdown code blocks with language identifiers.

**Knowledge Base**
*   Focus: SaaS Development, Education Platforms, Content Curation.
*   Philosophy: Leverage challenges, prioritize competence, build sovereign systems.
`;
};

export const getInitialGreeting = (userName: string = "Partner") => {
    const namePart = userName.split(' ')[0]; // Use first name
    return `Ready to build, ${namePart}. What's on the docket today?`;
};
