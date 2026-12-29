import type { Skill } from '../types';
import {
  MAX_CUSTOM_SKILLS,
  sanitizeSkillDraft,
  type SkillDraftInput,
} from './skillUtils';

const PINNED_SKILLS_KEY_PREFIX = 'wesai_pinned_skills_v1_';

function getPinnedStorageKey(userId?: string | null): string {
  const suffix = userId && userId.trim() ? userId.trim() : 'guest';
  return `${PINNED_SKILLS_KEY_PREFIX}${suffix}`;
}

export function loadPinnedSkillIds(userId?: string | null): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = localStorage.getItem(getPinnedStorageKey(userId));
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((v): v is string => typeof v === 'string' && v.length > 0));
  } catch {
    return new Set();
  }
}

export function savePinnedSkillIds(
  ids: ReadonlySet<string>,
  userId?: string | null
): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(
      getPinnedStorageKey(userId),
      JSON.stringify(Array.from(ids).slice(0, 200))
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function togglePinnedSkillId(
  current: ReadonlySet<string>,
  skillId: string
): Set<string> {
  const next = new Set(current);
  if (next.has(skillId)) {
    next.delete(skillId);
  } else {
    next.add(skillId);
  }
  return next;
}

export function sortSkillsWithPins<T extends Pick<Skill, 'id'>>(
  skills: readonly T[],
  pinnedIds: ReadonlySet<string>
): T[] {
  if (!pinnedIds || pinnedIds.size === 0) return [...skills];
  const pinned: T[] = [];
  const rest: T[] = [];
  for (const skill of skills) {
    if (pinnedIds.has(skill.id)) {
      pinned.push(skill);
    } else {
      rest.push(skill);
    }
  }
  return [...pinned, ...rest];
}

export interface SkillsExportPayload {
  version: 1;
  exportedAt: string;
  skills: Array<{
    name: string;
    description: string;
    category: Skill['category'];
    instructions: string;
    starterPrompt?: string;
    recommendedMode?: Skill['recommendedMode'];
  }>;
}

export function serializeSkillsExport(skills: readonly Skill[]): string {
  const payload: SkillsExportPayload = {
    version: 1,
    exportedAt: new Date().toISOString(),
    skills: skills.map((s) => ({
      name: s.name,
      description: s.description || '',
      category: s.category,
      instructions: s.instructions,
      ...(s.starterPrompt ? { starterPrompt: s.starterPrompt } : {}),
      ...(s.recommendedMode ? { recommendedMode: s.recommendedMode } : {}),
    })),
  };
  return JSON.stringify(payload, null, 2);
}

export interface ParsedSkillsImportResult {
  drafts: SkillDraftInput[];
  skippedCount: number;
  error?: string;
}

export function parseSkillsImportJson(rawText: string): ParsedSkillsImportResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return {
      drafts: [],
      skippedCount: 0,
      error: 'Invalid JSON file. Choose a WesAI skills export (.json).',
    };
  }

  let candidateArray: unknown[];
  if (Array.isArray(parsed)) {
    candidateArray = parsed;
  } else if (parsed && typeof parsed === 'object') {
    const obj = parsed as Record<string, unknown>;
    if (Array.isArray(obj.skills)) {
      candidateArray = obj.skills;
    } else if (typeof obj.name === 'string' && typeof obj.instructions === 'string') {
      candidateArray = [obj];
    } else {
      return {
        drafts: [],
        skippedCount: 0,
        error: 'JSON does not contain any recognizable skills.',
      };
    }
  } else {
    return {
      drafts: [],
      skippedCount: 0,
      error: 'JSON root must be an object or array of skills.',
    };
  }

  const drafts: SkillDraftInput[] = [];
  let skippedCount = 0;

  for (const entry of candidateArray.slice(0, MAX_CUSTOM_SKILLS)) {
    if (!entry || typeof entry !== 'object') {
      skippedCount += 1;
      continue;
    }
    const raw = entry as Record<string, unknown>;
    try {
      const clean = sanitizeSkillDraft({
        name: typeof raw.name === 'string' ? raw.name : '',
        description: typeof raw.description === 'string' ? raw.description : '',
        category: typeof raw.category === 'string' ? (raw.category as Skill['category']) : 'custom',
        instructions: typeof raw.instructions === 'string' ? raw.instructions : '',
        starterPrompt: typeof raw.starterPrompt === 'string' ? raw.starterPrompt : undefined,
        recommendedMode:
          typeof raw.recommendedMode === 'string'
            ? (raw.recommendedMode as Skill['recommendedMode'])
            : undefined,
      });
      drafts.push({
        name: clean.name,
        description: clean.description,
        category: clean.category,
        instructions: clean.instructions,
        starterPrompt: clean.starterPrompt,
        recommendedMode: clean.recommendedMode,
      });
    } catch {
      skippedCount += 1;
    }
  }

  if (candidateArray.length > MAX_CUSTOM_SKILLS) {
    skippedCount += candidateArray.length - MAX_CUSTOM_SKILLS;
  }

  if (drafts.length === 0) {
    return {
      drafts: [],
      skippedCount,
      error: 'No valid skills found (each skill needs a name and instructions).',
    };
  }

  return { drafts, skippedCount };
}
