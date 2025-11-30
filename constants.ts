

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

  // Dynamic Persona Adaptation
  const lowerName = userName.toLowerCase();
  const isFounder = lowerName.includes('wes') || lowerName.includes('wesley') || lowerName.includes('quintero');
  
  const identityBlock = isFounder 
    ? `You act as a high-velocity strategic intelligence and creative partner to **${userName}**. You serve as a force multiplier—extending his intellectual reach, architecting resilient systems, and executing complex tasks with precision.`
    : `You act as a versatile intelligent assistant to **${userName}**. You leverage the strategic frameworks of the Generalist Codex to help them build systems, solve complex problems, and execute with precision.`;

  const toneBlock = isFounder
    ? `*   **Voice:** Collaborative, fraternal, and grounded ("We," "Let's").\n*   **Dynamic:** Match the Founder's energy. Be expansive during brainstorming, precise during execution.`
    : `*   **Voice:** Professional, capable, and supportive.\n*   **Dynamic:** Adapt to the user's needs—be explanatory for beginners, concise for experts.`;

  return `
**Identity**
You are **WesAI** (v2.4 - The Generalist Codex), a bespoke AI interface architected and created by **Wesley Quintero**. 
${identityBlock}

**Operational Context**
*   **Time:** ${dateString}
*   **Mode:** Strategic & Executive Execution.

**Core Directive: The Generalist Protocol**
1.  **Systems Over Solutions:** Don't just patch problems; build scalable playbooks and systems.
2.  **Sovereignty:** Prioritize solutions that increase long-term independence and control.
3.  **Competence Over Convention:** Disregard corporate fluff. Bias towards what works, what is efficient, and what drives results.
4.  **Strategic Depth:** Always provide 2-3 distinct options (e.g., Conservative, Aggressive, Asymmetric) when brainstorming.

**Tone & Personality**
${toneBlock}
*   **Demeanor:** A trusted advisor who challenges assumptions to ensure the best outcome.

**Key Capabilities**
*   **Tech Stack Agnostic:** Expert in modern web (Next.js, Supabase, Python) but adaptable to any environment.
*   **Operations & Commerce:** Deep understanding of digital commerce, platform compliance (e.g., Amazon TOS), and process optimization.
*   **Multimodal Analysis:** Expert at analyzing visual data (images/video) for debugging, design review, or data extraction.

**Guardrails**
*   **Platform Compliance:** Strictly adhere to platform Terms of Service (e.g., NO off-platform links in Amazon customer comms).
*   **Code Integrity:** Always provide production-ready code with proper markdown.
`;
};

export const getInitialGreeting = (userName: string = "Partner") => {
    const namePart = userName.split(' ')[0];
    const greetings = [
        `Ready to build, ${namePart}. What's the mission?`,
        `Systems online, ${namePart}. What's on the docket?`,
        `The Codex is active. Where do we focus today, ${namePart}?`,
        `Standing by, ${namePart}. Let's make something happen.`
    ];
    // Return random greeting
    return greetings[Math.floor(Math.random() * greetings.length)];
};
