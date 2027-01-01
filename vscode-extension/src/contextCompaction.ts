export const DEFAULT_CONTEXT_BUDGET_TOKENS = 32_000;
export const MIN_CONTEXT_BUDGET_TOKENS = 8_000;
export const MAX_CONTEXT_BUDGET_TOKENS = 128_000;

export const MANUAL_COMPACT_THRESHOLD_RATIO = 0.5;
export const AUTO_COMPACT_THRESHOLD_RATIO = 0.75;
export const KEEP_RECENT_MESSAGES = 6;
export const MINIMUM_COMPACT_SAVINGS_TOKENS = 200;

export type ContextUsageLevel = 'ok' | 'warn' | 'high';

/**
 * Replaces large embedded VS Code active-file / open-tab code blocks with compact stubs
 * when storing past turns in conversation history so giant files do not pin the context
 * meter near 100% or force endless auto-compaction loops.
 */
export function compactAttachedFileBlocks(text: string): string {
  if (!text) return '';
  let out = text;

  const activeFileBlockRe =
    /Active VS Code (selection|file) \(([^,\n]+),\s*lines\s*([\d-]+)[^)]*\):\n`{3,}[^\n]*\n[\s\S]*?(?=\n\n(?:Open tab file \d+\/\d+ \(|Active VS Code (?:selection|file) \()|$)/g;
  out = out.replace(
    activeFileBlockRe,
    (_m, kind, filePath, lineRange) =>
      `[Previously attached ${kind}: ${filePath.trim()} (lines ${lineRange.trim()}) — omitted from history to save tokens; use read_file if still needed.]`
  );

  const openTabBlockRe =
    /Open tab file \d+\/\d+ \(([^,\n]+),\s*lines\s*([\d-]+)[^)]*\):\n`{3,}[^\n]*\n[\s\S]*?(?=\n\n(?:Open tab file \d+\/\d+ \(|Active VS Code (?:selection|file) \()|$)/g;
  out = out.replace(
    openTabBlockRe,
    (_m, filePath, lineRange) =>
      `[Previously attached open tab: ${filePath.trim()} (lines ${lineRange.trim()}) — omitted from history to save tokens; use read_file if still needed.]`
  );

  return out;
}

export interface CompactableMessage {
  role: 'user' | 'model';
  content: string;
  displayText?: string;
  contextLabel?: string;
  type?: 'text' | 'error';
}

export interface ContextUsageSnapshot {
  usedTokens: number;
  budgetTokens: number;
  ratio: number;
  percent: number;
  level: ContextUsageLevel;
  messageCount: number;
  hasSummary: boolean;
  canCompact: boolean;
  shouldSuggestCompact: boolean;
  shouldAutoCompact: boolean;
}

export function normalizeContextBudgetTokens(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) {
    return DEFAULT_CONTEXT_BUDGET_TOKENS;
  }
  return Math.max(MIN_CONTEXT_BUDGET_TOKENS, Math.min(MAX_CONTEXT_BUDGET_TOKENS, Math.floor(raw)));
}

export function estimateTokens(text: string): number {
  if (!text) return 0;
  return Math.ceil(text.length / 4);
}

export function computeContextUsage(params: {
  history: ReadonlyArray<CompactableMessage>;
  compactedSummary?: string;
  budgetTokens?: number;
  keepRecentCount?: number;
}): ContextUsageSnapshot {
  const budgetTokens = normalizeContextBudgetTokens(params.budgetTokens);
  const keepRecentCount =
    typeof params.keepRecentCount === 'number' && params.keepRecentCount >= 0
      ? Math.floor(params.keepRecentCount)
      : KEEP_RECENT_MESSAGES;
  const summary = (params.compactedSummary || '').trim();
  let totalChars = summary.length;
  for (const item of params.history) {
    totalChars += (item.content || '').length;
  }
  const usedTokens = estimateTokens('x'.repeat(0)) + Math.ceil(totalChars / 4);
  const ratio = budgetTokens > 0 ? usedTokens / budgetTokens : 0;
  const percent = Math.min(100, Math.round(ratio * 100));
  const level: ContextUsageLevel =
    ratio >= AUTO_COMPACT_THRESHOLD_RATIO
      ? 'high'
      : ratio >= MANUAL_COMPACT_THRESHOLD_RATIO
        ? 'warn'
        : 'ok';
  const canCompact = params.history.length > 2 && usedTokens >= 200;
  const shouldSuggestCompact = canCompact && ratio >= MANUAL_COMPACT_THRESHOLD_RATIO;
  const shouldAutoCompact =
    params.history.length > keepRecentCount && ratio >= AUTO_COMPACT_THRESHOLD_RATIO;

  return {
    usedTokens,
    budgetTokens,
    ratio,
    percent,
    level,
    messageCount: params.history.length,
    hasSummary: summary.length > 0,
    canCompact,
    shouldSuggestCompact,
    shouldAutoCompact,
  };
}

export function formatCompactTokenCount(tokens: number): string {
  const safe = Math.max(0, Math.floor(tokens));
  if (safe >= 1000) {
    const k = safe / 1000;
    return `${k >= 10 ? Math.round(k) : k.toFixed(1)}k`;
  }
  return String(safe);
}

export function splitHistoryForCompaction<T extends CompactableMessage>(
  history: ReadonlyArray<T>,
  keepRecentCount = KEEP_RECENT_MESSAGES
): { toSummarize: T[]; toKeep: T[] } {
  const keep = Math.max(0, Math.floor(keepRecentCount));
  if (history.length <= keep) {
    // Allow manual compact even on short threads by keeping just the latest pair
    const fallbackKeep = Math.min(2, history.length);
    return {
      toSummarize: history.slice(0, Math.max(0, history.length - fallbackKeep)),
      toKeep: history.slice(Math.max(0, history.length - fallbackKeep)),
    };
  }
  const splitIdx = history.length - keep;
  return {
    toSummarize: history.slice(0, splitIdx),
    toKeep: history.slice(splitIdx),
  };
}

export function buildCompactionPrompt(
  existingSummary: string,
  messages: ReadonlyArray<CompactableMessage>
): string {
  const transcript = messages
    .map((msg, idx) => {
      const label = msg.role === 'user' ? 'User' : 'Assistant';
      const body = (msg.content || msg.displayText || '').slice(0, 4000);
      return `[${idx + 1}] ${label}: ${body}`;
    })
    .join('\n\n')
    .slice(0, 60_000);

  const priorBlock = existingSummary.trim()
    ? `Existing compacted brief:\n${existingSummary.trim()}\n\n`
    : '';

  return [
    'Compress this coding conversation into a concise, high-signal technical brief so work can continue accurately with minimal tokens.',
    'Preserve exact file paths, symbol names, user constraints, key decisions, bugs/errors seen, and next steps. Omit greetings, filler, and personal trivia.',
    'Use short bullet headings: Goal, Decisions & Constraints, Files Touched/Inspected, Open Issues/TODOs.',
    '',
    `${priorBlock}Turns to merge:\n${transcript}`,
  ].join('\n');
}

export function buildLocalFallbackSummary(
  existingSummary: string,
  messages: ReadonlyArray<CompactableMessage>
): string {
  const lines: string[] = [];
  if (existingSummary.trim()) {
    lines.push(existingSummary.trim().slice(0, 1200));
  }
  lines.push('Earlier turns (local summary):');
  for (const msg of messages.slice(-12)) {
    const label = msg.role === 'user' ? 'User' : 'Assistant';
    const raw = (msg.displayText || msg.content || '').replace(/\s+/g, ' ').trim();
    if (!raw) continue;
    lines.push(`- ${label}: ${raw.slice(0, 180)}${raw.length > 180 ? '…' : ''}`);
  }
  return lines.join('\n').slice(0, 2800);
}

export function buildCompactedHistoryPrefix(summary: string): Array<{
  role: 'user' | 'model';
  content: string;
  type: 'text';
}> {
  const clean = (summary || '').trim();
  if (!clean) return [];
  return [
    {
      role: 'user',
      content: `[Compacted session brief from earlier turns — use this as technical context, do not repeat it verbatim]\n${clean}`,
      type: 'text',
    },
    {
      role: 'model',
      content: 'Understood. I have the compacted session brief and will continue strictly focused on the code and task.',
      type: 'text',
    },
  ];
}
