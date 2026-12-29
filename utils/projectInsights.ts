import type { Project } from '../types';
import type { MemoryEntry } from '../services/memoryService';
import { normalizeProjectPresetTags } from './projectUtils';
import { normalizeSessionTags, normalizeTag } from './sessionUtils';

export function filterProjectsForList(
  projects: readonly Project[],
  rawQuery: string
): Project[] {
  const q = (rawQuery ?? '').trim().toLowerCase();
  if (!q) return [...projects];
  return projects.filter((project) => {
    if (project.name.toLowerCase().includes(q)) return true;
    if ((project.description || '').toLowerCase().includes(q)) return true;
    const tags = normalizeProjectPresetTags(project.presetTags);
    return tags.some((t) => t.includes(q.replace(/^#/, '')));
  });
}

export function findProjectMemories(
  project: Pick<Project, 'name' | 'presetTags'> | null | undefined,
  memories: readonly MemoryEntry[],
  limit = 12
): MemoryEntry[] {
  if (!project || memories.length === 0) return [];

  const presetTags = new Set(normalizeProjectPresetTags(project.presetTags));
  const projectSlug = normalizeTag(project.name);
  const projectWords = project.name
    .toLowerCase()
    .split(/\s+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 3);

  const scored: Array<{ memory: MemoryEntry; score: number }> = [];

  for (const memory of memories) {
    const contextTags = normalizeSessionTags(memory.contextTags);
    const contentLower = (memory.content || '').toLowerCase();

    let score = 0;
    for (const tag of contextTags) {
      if (presetTags.has(tag)) {
        score += 100;
      } else if (projectSlug && tag === projectSlug) {
        score += 80;
      }
    }

    if (projectWords.length > 0 && projectWords.every((w) => contentLower.includes(w))) {
      score += 40;
    }

    if (score > 0) {
      scored.push({ memory, score });
    }
  }

  scored.sort(
    (a, b) => b.score - a.score || (b.memory.updatedAt || 0) - (a.memory.updatedAt || 0)
  );

  return scored.slice(0, Math.max(1, limit)).map((entry) => entry.memory);
}
