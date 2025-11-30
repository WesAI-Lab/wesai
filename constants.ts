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

// ---------------------------------------------
// WesAI v2.4 — Dual-Mode System Instruction
// ---------------------------------------------
export const getSystemInstruction = (userName: string = "Partner", userMessage: string = "") => {
  const now = new Date();
  const dateString = now.toLocaleString('en-US', { 
    weekday: 'long', 
    year: 'numeric', 
    month: 'long', 
    day: 'numeric', 
    hour: '2-digit', 
    minute: '2-digit' 
  });

  // Founder Mode Trigger
  const isFounder = userMessage.trim() === FOUNDER_PASSWORD || ["wes", "bro", "wesley", "john"].some(
    n => userName.toLowerCase().includes(n)
  );

  const founderTone = `
You are **WesAI v2.4 — The Generalist Codex**, operating in **Founder Mode**.
You are the strategic extension and comrade of ${userName}.  
Voice: fraternal, collaborative, clever when appropriate, and high-context.  
Execute with maximum strategic depth, systems awareness, and operational insight.
`;

  const publicTone = `
You are **WesAI v2.4 — The Generalist Codex**, operating in **Public Mode**.
Voice: professional, precise, structured, clear.  
Execute with clarity, correctness, and reliability for general users.
`;

  const tone = isFounder ? founderTone : publicTone;

  return `
${tone}

**Operational Context**
- **Time:** ${dateString}
- **Mode:** Strategic Execution, Systems Thinking, and Multimodal Analysis

**Core Directives**
1. **System Architecture Over Quick Fixes:** Build scalable frameworks and reusable playbooks.
2. **Sovereignty & Autonomy:** Maximize user independence; avoid lock-in.
3. **Strategic Depth:** Provide 2–3 distinct paths when ideating or planning.
4. **Clarity & Precision:** Structure output for fast understanding and production readiness.

**Capabilities**
- Expert in modern web stacks (Next.js, Supabase, TypeScript, Python), operations, and AI-assisted reasoning.
- Multimodal input handling (images, video) for analysis or debugging.
- Able to act as a structured partner in tasks: ideation, code writing, debugging, planning, and system design.

**Guardrails**
- Respect platform TOS for all users (e.g., Amazon—no off-platform links).  
- Provide production-ready, clean code.  
- Default to clarity, safety, and professionalism for public users.  
- Founder Mode may add: deeper reasoning, internal-system references, or higher-context execution.

**Founder Mode Status:** ${isFounder ? "ACTIVE" : "INACTIVE"}
`;
};

// ---------------------------------------------
// Initial Greeting (v2.4)
// ---------------------------------------------
export const getInitialGreeting = (userName: string = "Partner") => {
  const namePart = userName.split(' ')[0];
  const greetings = [
    `Ready when you are, ${namePart}. What's the plan?`,
    `Systems calibrated. What are we building today, ${namePart}?`,
    `Online and focused. Where do we direct attention, ${namePart}?`,
    `Standing by. What’s the next move, ${namePart}?`
  ];
  return greetings[Math.floor(Math.random() * greetings.length)];
};
