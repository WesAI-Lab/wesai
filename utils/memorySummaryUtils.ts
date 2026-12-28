export const MAX_MEMORY_SUMMARY_CHARS = 4000;
export const MAX_SUMMARY_INPUT_ITEMS = 80;
export const MAX_SUMMARY_ITEM_CHARS = 500;

export interface MemorySummaryInputItem {
  content: string;
  source?: string;
  updatedAt?: number;
}

/**
 * Normalizes incoming memory entries (plain strings or MemoryEntry-like objects),
 * sorts newest-first when timestamps exist, deduplicates case-insensitively,
 * and enforces strict length and item count bounds.
 */
export function normalizeSummaryMemories(rawMemories: unknown): MemorySummaryInputItem[] {
  if (!Array.isArray(rawMemories)) return [];

  const normalized: MemorySummaryInputItem[] = [];
  for (const raw of rawMemories) {
    if (typeof raw === 'string') {
      const content = raw.trim().slice(0, MAX_SUMMARY_ITEM_CHARS);
      if (content) normalized.push({ content });
      continue;
    }

    if (raw && typeof raw === 'object') {
      const candidate = raw as Record<string, unknown>;
      const content =
        typeof candidate.content === 'string'
          ? candidate.content.trim().slice(0, MAX_SUMMARY_ITEM_CHARS)
          : '';
      if (!content) continue;
      const source =
        typeof candidate.source === 'string' && candidate.source.trim()
          ? candidate.source.trim().slice(0, 24)
          : undefined;
      const updatedAt =
        typeof candidate.updatedAt === 'number' && Number.isFinite(candidate.updatedAt)
          ? candidate.updatedAt
          : undefined;
      normalized.push({ content, source, updatedAt });
    }
  }

  // Prefer newest memories first so conflicting preferences resolve in favor of recent updates
  const withOrder = normalized.map((item, idx) => ({ item, idx }));
  withOrder.sort((a, b) => {
    const aTime = a.item.updatedAt ?? -1;
    const bTime = b.item.updatedAt ?? -1;
    if (aTime !== bTime) return bTime - aTime;
    return a.idx - b.idx;
  });

  const seen = new Set<string>();
  const deduped: MemorySummaryInputItem[] = [];
  for (const { item } of withOrder) {
    const key = item.content.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(item);
    if (deduped.length >= MAX_SUMMARY_INPUT_ITEMS) break;
  }

  return deduped;
}

export function buildMemorySummaryPrompts(params: {
  memories: MemorySummaryInputItem[];
  userName?: string;
  customInstruction?: string;
  previousSummary?: string;
}): {
  systemInstruction: string;
  prompt: string;
} {
  const cleanName =
    typeof params.userName === 'string' ? params.userName.trim().slice(0, 80) : '';
  const cleanCustom =
    typeof params.customInstruction === 'string'
      ? params.customInstruction.trim().slice(0, 1200)
      : '';
  const cleanPrevious =
    typeof params.previousSummary === 'string'
      ? params.previousSummary.trim().slice(0, 1800)
      : '';

  const systemInstruction = [
    `You synthesize a clear, accurate "About You" personal profile from a user's saved AI memories (similar to ChatGPT's memory profile).`,
    `Voice & tone:`,
    `- Write directly to the user in warm, natural second-person phrasing ("You..."). Avoid first-person pronouns (I, my, me).`,
    `- Keep phrasing crisp, grounded, and useful — zero sycophancy, zero meta-commentary ("Here is your summary:"), and zero filler.`,
    `Structure rules:`,
    `- Start with a short 2–3 sentence overview paragraph summarizing who the user is, their primary focus, and how they work.`,
    `- Follow with compact Markdown subsections ONLY for themes actually supported by the saved memories (omit any section without evidence):`,
    `  - \`### Current Focus & Projects\``,
    `  - \`### Stack, Tools & Workflow\``,
    `  - \`### Style & Preferences\``,
    `  - \`### Background & Goals\``,
    `- Under each included heading, use 1 to 5 concise bullet points (\`- ...\`) combining related details cleanly.`,
    `- If there are very few saved notes (e.g. 1–4 notes), keep the response compact (short snapshot + at most 1–2 brief sections).`,
    `Accuracy & synthesis rules:`,
    `- Deduplicate overlapping facts and prefer newer entries (listed first) whenever two notes conflict or reflect an update.`,
    `- State ONLY facts grounded in the saved memories or style preferences below. Never invent job titles, locations, tools, or projects.`,
    `- Target roughly 500–1,600 characters (strictly under 3,500 characters) and do not wrap the response in code fences.`,
  ].join('\n');

  const formattedNotes = params.memories
    .map((m) => {
      const tag = m.source ? `[${m.source}] ` : '';
      return `- ${tag}${m.content}`;
    })
    .join('\n');

  const promptParts = [
    cleanName ? `User Name: ${cleanName}` : '',
    cleanCustom ? `Saved Style / Custom Instructions:\n${cleanCustom}` : '',
    cleanPrevious
      ? `Previous Summary (refresh and refine with latest facts; discard anything removed):\n${cleanPrevious}`
      : '',
    `Saved Memories (newest first):\n${formattedNotes}`,
  ].filter(Boolean);

  return {
    systemInstruction,
    prompt: promptParts.join('\n\n'),
  };
}

/**
 * Strips accidental markdown fences or conversational lead-ins and clamps to Firestore's 4000-char limit.
 */
export function cleanGeneratedMemorySummary(rawText: string): string {
  let text = String(rawText || '').trim();
  if (!text) return '';

  // Strip common conversational preamble lines if a model emits one
  text = text
    .replace(
      /^(?:(?:sure|certainly|of course)[,!.]?\s+)?here(?:'s| is)\s+(?:a|an|your|the)\s+(?:updated\s+)?(?:memory\s+)?summary[^:\n]*:\s*\r?\n+/i,
      ''
    )
    .trim();

  // Unwrap accidental ```markdown ... ``` or ``` ... ``` wrapper
  const fenced = text.match(/^```(?:markdown|md|text)?\r?\n([\s\S]*?)\r?\n?```$/i);
  if (fenced?.[1]) {
    text = fenced[1].trim();
  }

  if (text.length > MAX_MEMORY_SUMMARY_CHARS) {
    text = text.slice(0, MAX_MEMORY_SUMMARY_CHARS).trimEnd();
  }

  return text;
}
