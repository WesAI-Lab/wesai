export interface CleanupMemoryInput {
  id: string;
  content: string;
  source?: string;
  updatedAt?: number;
}

export interface MemoryMergeProposal {
  id: string;
  mergedContent: string;
  reason: string;
  sourceIds: string[];
}

export interface MemoryMergeBatchPlan {
  updates: Array<{ id: string; content: string; deletedIds: string[] }>;
  deleteIds: string[];
}

export const MAX_CLEANUP_MEMORIES = 100;
export const MAX_MERGED_CONTENT_LEN = 2000;
export const MAX_MERGE_REASON_LEN = 160;
export const MAX_MERGE_GROUPS = 12;

export function normalizeCleanupCandidates(raw: unknown): CleanupMemoryInput[] {
  if (!Array.isArray(raw)) return [];

  const seenIds = new Set<string>();
  const normalized: CleanupMemoryInput[] = [];

  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const candidate = item as Record<string, unknown>;
    const id = typeof candidate.id === 'string' ? candidate.id.trim().slice(0, 128) : '';
    const content =
      typeof candidate.content === 'string'
        ? candidate.content.replace(/\s+/g, ' ').trim().slice(0, MAX_MERGED_CONTENT_LEN)
        : '';
    if (!id || !content || seenIds.has(id)) continue;
    seenIds.add(id);

    const updatedAt =
      typeof candidate.updatedAt === 'number' && Number.isFinite(candidate.updatedAt)
        ? candidate.updatedAt
        : 0;
    const source = typeof candidate.source === 'string' ? candidate.source.trim().slice(0, 24) : undefined;

    normalized.push({ id, content, source, updatedAt });
  }

  return normalized
    .sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0))
    .slice(0, MAX_CLEANUP_MEMORIES);
}

export function buildMemoryCleanupPrompts(memories: CleanupMemoryInput[]): {
  systemInstruction: string;
  prompt: string;
} {
  const systemInstruction =
    'You are a careful Personal Memory curator. Consolidate duplicate, overlapping, or superseded user facts without inventing details or deleting unrelated information. Always return strict JSON.';

  const lines = memories.map(
    (m, idx) => `${idx + 1}. [id=${m.id}] ${m.content}`
  );

  const prompt = `Review the user's saved memories below and identify ONLY groups of 2 or more entries that are duplicates, say the same thing in different words, are subsets of one another, or where a newer/more specific fact clearly supersedes an older overlapping one.

Rules:
- Return ONLY JSON matching: {"groups": [{"mergedContent": "...", "reason": "...", "sourceIds": ["id1", "id2"]}]}
- Each group MUST include at least 2 exact IDs from the list below in "sourceIds".
- Never include an ID in more than one group.
- Do NOT merge distinct topics (keep distinct tools, people, goals, or preferences separate unless they directly overlap).
- Write "mergedContent" as one crisp, factual statement (under 240 characters when possible) preserving all useful specifics from the merged entries.
- Write "reason" briefly (under 80 characters, e.g., "Duplicate React stack notes").
- If all memories are distinct and clean, return {"groups": []}.

Saved memories (newest first):
${lines.join('\n')}`;

  return { systemInstruction, prompt };
}

function stripJsonCodeFences(raw: string): string {
  return raw
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
}

export function parseAndValidateCleanupProposals(
  raw: unknown,
  validMemories: CleanupMemoryInput[]
): MemoryMergeProposal[] {
  let parsed: any = raw;

  if (typeof raw === 'string') {
    const cleaned = stripJsonCodeFences(raw);
    if (!cleaned) return [];
    try {
      parsed = JSON.parse(cleaned);
    } catch {
      const start = cleaned.indexOf('{');
      const end = cleaned.lastIndexOf('}');
      if (start !== -1 && end > start) {
        try {
          parsed = JSON.parse(cleaned.slice(start, end + 1));
        } catch {
          return [];
        }
      } else {
        return [];
      }
    }
  }

  const rawGroups: unknown[] = Array.isArray(parsed?.groups)
    ? parsed.groups
    : Array.isArray(parsed)
      ? parsed
      : [];

  const validById = new Map(validMemories.map((m) => [m.id, m]));
  const claimedIds = new Set<string>();
  const proposals: MemoryMergeProposal[] = [];

  for (const rawGroup of rawGroups) {
    if (!rawGroup || typeof rawGroup !== 'object') continue;
    const g = rawGroup as Record<string, unknown>;

    const rawSourceIds = Array.isArray(g.sourceIds) ? g.sourceIds : [];
    const uniqueGroupIds: string[] = [];

    for (const rawId of rawSourceIds) {
      if (typeof rawId !== 'string') continue;
      const cleanId = rawId.trim();
      if (!validById.has(cleanId) || claimedIds.has(cleanId)) continue;
      if (!uniqueGroupIds.includes(cleanId)) {
        uniqueGroupIds.push(cleanId);
      }
    }

    if (uniqueGroupIds.length < 2) continue;

    const mergedContent =
      typeof g.mergedContent === 'string'
        ? g.mergedContent.replace(/\s+/g, ' ').trim().slice(0, MAX_MERGED_CONTENT_LEN)
        : '';
    if (!mergedContent) continue;

    const reason =
      typeof g.reason === 'string' && g.reason.trim()
        ? g.reason.replace(/\s+/g, ' ').trim().slice(0, MAX_MERGE_REASON_LEN)
        : `Merged ${uniqueGroupIds.length} overlapping memories`;

    for (const id of uniqueGroupIds) {
      claimedIds.add(id);
    }

    proposals.push({
      id: `merge_${proposals.length + 1}`,
      mergedContent,
      reason,
      sourceIds: uniqueGroupIds,
    });

    if (proposals.length >= MAX_MERGE_GROUPS) break;
  }

  return proposals;
}

export function planMemoryMergeBatchOperations(
  acceptedGroups: MemoryMergeProposal[],
  existingMemories: CleanupMemoryInput[]
): MemoryMergeBatchPlan {
  const byId = new Map(existingMemories.map((m) => [m.id, m]));
  const updates: Array<{ id: string; content: string; deletedIds: string[] }> = [];
  const deleteIds: string[] = [];
  const seenIds = new Set<string>();

  for (const group of acceptedGroups) {
    const cleanedContent = group.mergedContent.trim().slice(0, MAX_MERGED_CONTENT_LEN);
    if (!cleanedContent) continue;

    const validIds = group.sourceIds.filter((id) => byId.has(id) && !seenIds.has(id));
    if (validIds.length < 2) continue;

    // Keep the most recently updated entry as the surviving document ID
    const sortedIds = [...validIds].sort(
      (a, b) => (byId.get(b)?.updatedAt ?? 0) - (byId.get(a)?.updatedAt ?? 0)
    );
    const keepId = sortedIds[0];
    const removeIds = sortedIds.slice(1);

    for (const id of sortedIds) seenIds.add(id);
    updates.push({ id: keepId, content: cleanedContent, deletedIds: removeIds });
    deleteIds.push(...removeIds);
  }

  return { updates, deleteIds };
}
