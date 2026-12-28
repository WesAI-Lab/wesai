import type { Project, ProjectColor, ProjectDraftInput } from '../types';

export const MAX_PROJECTS = 30;
export const MAX_PROJECT_ID_LEN = 128;
export const MAX_PROJECT_NAME_LEN = 80;
export const MAX_PROJECT_DESC_LEN = 300;
export const MAX_PROJECT_INSTRUCTIONS_LEN = 4000;
export const MAX_PROJECT_NOTES_LEN = 8000;

export const PROJECT_ID_REGEX = /^[a-zA-Z0-9_\-]+$/;

export const ALLOWED_PROJECT_COLORS: readonly ProjectColor[] = [
  'slate',
  'indigo',
  'emerald',
  'amber',
  'rose',
  'sky',
] as const;

export const PROJECT_COLOR_SET: ReadonlySet<ProjectColor> = new Set(ALLOWED_PROJECT_COLORS);

export const PROJECT_COLOR_META: Record<
  ProjectColor,
  { label: string; dotClass: string; badgeClass: string; ringClass: string }
> = {
  slate: {
    label: 'Slate',
    dotClass: 'bg-zinc-500',
    badgeClass: 'bg-zinc-100 text-zinc-700 border-zinc-200 dark:bg-white/10 dark:text-zinc-200 dark:border-white/15',
    ringClass: 'ring-zinc-400',
  },
  indigo: {
    label: 'Indigo',
    dotClass: 'bg-indigo-500',
    badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-500/15 dark:text-indigo-300 dark:border-indigo-400/25',
    ringClass: 'ring-indigo-400',
  },
  emerald: {
    label: 'Emerald',
    dotClass: 'bg-emerald-500',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-400/25',
    ringClass: 'ring-emerald-400',
  },
  amber: {
    label: 'Amber',
    dotClass: 'bg-amber-500',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-400/25',
    ringClass: 'ring-amber-400',
  },
  rose: {
    label: 'Rose',
    dotClass: 'bg-rose-500',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-400/25',
    ringClass: 'ring-rose-400',
  },
  sky: {
    label: 'Sky',
    dotClass: 'bg-sky-500',
    badgeClass: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-500/15 dark:text-sky-300 dark:border-sky-400/25',
    ringClass: 'ring-sky-400',
  },
};

export interface SanitizedProjectDraft {
  name: string;
  description: string;
  instructions: string;
  notes: string;
  color: ProjectColor;
}

export function sanitizeProjectId(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > MAX_PROJECT_ID_LEN) return '';
  return PROJECT_ID_REGEX.test(trimmed) ? trimmed : '';
}

export function sanitizeProjectColor(raw: unknown): ProjectColor {
  return typeof raw === 'string' && PROJECT_COLOR_SET.has(raw as ProjectColor)
    ? (raw as ProjectColor)
    : 'indigo';
}

export function sanitizeProjectDraft(input: ProjectDraftInput): SanitizedProjectDraft {
  const name = (input.name ?? '').trim().slice(0, MAX_PROJECT_NAME_LEN);
  if (!name) {
    throw new Error('Project name is required.');
  }

  const description = (input.description ?? '').trim().slice(0, MAX_PROJECT_DESC_LEN);
  const instructions = (input.instructions ?? '').trim().slice(0, MAX_PROJECT_INSTRUCTIONS_LEN);
  const notes = (input.notes ?? '').trim().slice(0, MAX_PROJECT_NOTES_LEN);
  const color = sanitizeProjectColor(input.color);

  return {
    name,
    description,
    instructions,
    notes,
    color,
  };
}

export function resolveProjectById(
  projectId: string | null | undefined,
  projects: readonly Project[]
): Project | null {
  const cleanId = sanitizeProjectId(projectId);
  if (!cleanId) return null;
  return projects.find((p) => p.id === cleanId) || null;
}

export function buildProjectPromptContext(
  project: Pick<Project, 'name' | 'description' | 'instructions' | 'notes'> | null | undefined,
  maxChars = 6000
): string | undefined {
  if (!project) return undefined;
  const name = project.name.trim().slice(0, MAX_PROJECT_NAME_LEN);
  if (!name) return undefined;

  const sections: string[] = [`Project: ${name}`];
  const desc = project.description?.trim().slice(0, MAX_PROJECT_DESC_LEN);
  const instructions = project.instructions?.trim().slice(0, MAX_PROJECT_INSTRUCTIONS_LEN);
  const notes = project.notes?.trim().slice(0, MAX_PROJECT_NOTES_LEN);

  if (desc) sections.push(`Scope: ${desc}`);
  if (instructions) sections.push(`Project Instructions:\n${instructions}`);
  if (notes) sections.push(`Project Knowledge Notes:\n${notes}`);

  const combined = sections.join('\n\n').trim();
  return combined.length > maxChars ? combined.slice(0, maxChars).trimEnd() : combined;
}
