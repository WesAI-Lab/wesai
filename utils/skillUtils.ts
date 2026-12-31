import { SKILL_TEMPLATES } from '../data/skills';
import type { Skill, SkillCategory, SkillModeHint, SkillDraftInput } from '../types';

export type { SkillDraftInput };

export const AUTO_SKILL_ID = 'auto';

export const MAX_CUSTOM_SKILLS = 50;
export const MAX_SKILL_NAME_LEN = 80;
export const MAX_SKILL_DESC_LEN = 240;
export const MAX_SKILL_INSTRUCTIONS_LEN = 4000;
export const MAX_SKILL_STARTER_LEN = 1000;
export const MAX_SKILL_ID_LEN = 128;
export const MAX_COMBINED_INSTRUCTION_LEN = 8000;

export const SKILL_ID_REGEX = /^[a-zA-Z0-9_\-]+$/;

export const ALLOWED_SKILL_CATEGORIES: ReadonlySet<SkillCategory> = new Set([
  'coding',
  'writing',
  'research',
  'analysis',
  'productivity',
  'custom',
]);

export const ALLOWED_SKILL_MODES: ReadonlySet<SkillModeHint> = new Set([
  'chat',
  'thinking',
  'search',
  'fast',
  'image',
  'video',
]);

export interface SanitizedSkillDraft {
  name: string;
  description: string;
  category: SkillCategory;
  instructions: string;
  starterPrompt?: string;
  recommendedMode?: SkillModeHint;
  sourceTemplateId?: string;
}

export function sanitizeSkillId(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > MAX_SKILL_ID_LEN) return '';
  return SKILL_ID_REGEX.test(trimmed) ? trimmed : '';
}

export function isAutoSkillMode(skillId: unknown): boolean {
  return sanitizeSkillId(skillId) === AUTO_SKILL_ID;
}

export function sanitizeSkillDraft(input: SkillDraftInput): SanitizedSkillDraft {
  const name = (input.name ?? '').trim().slice(0, MAX_SKILL_NAME_LEN);
  if (!name) {
    throw new Error('Skill name is required.');
  }

  const instructions = (input.instructions ?? '').trim().slice(0, MAX_SKILL_INSTRUCTIONS_LEN);
  if (!instructions) {
    throw new Error('Skill instructions are required.');
  }

  const description = (input.description ?? '').trim().slice(0, MAX_SKILL_DESC_LEN);

  const category: SkillCategory =
    input.category && ALLOWED_SKILL_CATEGORIES.has(input.category)
      ? input.category
      : 'custom';

  const starterPrompt = (input.starterPrompt ?? '').trim().slice(0, MAX_SKILL_STARTER_LEN);

  const recommendedMode =
    input.recommendedMode && ALLOWED_SKILL_MODES.has(input.recommendedMode)
      ? input.recommendedMode
      : undefined;

  const sourceTemplateId = sanitizeSkillId(input.sourceTemplateId);

  return {
    name,
    description,
    category,
    instructions,
    ...(starterPrompt ? { starterPrompt } : {}),
    ...(recommendedMode ? { recommendedMode } : {}),
    ...(sourceTemplateId ? { sourceTemplateId } : {}),
  };
}

export const LEGACY_SKILL_ID_ALIASES: Readonly<Record<string, string>> = {
  'html-tool-architect': 'frontend-ui-builder',
};

export function resolveSkillIdAlias(skillId: string | null | undefined): string {
  const cleanId = sanitizeSkillId(skillId);
  if (!cleanId) return '';
  return LEGACY_SKILL_ID_ALIASES[cleanId] ?? cleanId;
}

export function resolveSkillById(
  skillId: string | null | undefined,
  customSkills: readonly Skill[],
  builtInSkills: readonly Skill[] = SKILL_TEMPLATES
): Skill | null {
  const cleanId = sanitizeSkillId(skillId);
  if (!cleanId || cleanId === AUTO_SKILL_ID) return null;
  const directCustom = customSkills.find((s) => s.id === cleanId);
  if (directCustom) return directCustom;

  const directBuiltIn = builtInSkills.find((s) => s.id === cleanId);
  if (directBuiltIn) return directBuiltIn;

  const aliasedId = LEGACY_SKILL_ID_ALIASES[cleanId];
  if (aliasedId) {
    return builtInSkills.find((s) => s.id === aliasedId) || null;
  }
  return null;
}

export function filterSkills(
  skills: readonly Skill[],
  options: { category?: 'all' | SkillCategory; query?: string } = {}
): Skill[] {
  const category = options.category ?? 'all';
  const q = (options.query ?? '').trim().toLowerCase();

  return skills.filter((skill) => {
    if (category !== 'all' && skill.category !== category) return false;
    if (!q) return true;
    return (
      skill.name.toLowerCase().includes(q) ||
      skill.description.toLowerCase().includes(q) ||
      skill.instructions.toLowerCase().includes(q) ||
      skill.category.toLowerCase().includes(q)
    );
  });
}

export function cloneTemplateToSkillDraft(template: Skill): SkillDraftInput {
  const copyName = `${template.name} (Custom)`.slice(0, MAX_SKILL_NAME_LEN);
  return {
    name: copyName,
    description: template.description.slice(0, MAX_SKILL_DESC_LEN),
    category: template.category,
    instructions: template.instructions.slice(0, MAX_SKILL_INSTRUCTIONS_LEN),
    starterPrompt: template.starterPrompt?.slice(0, MAX_SKILL_STARTER_LEN) || '',
    recommendedMode: template.recommendedMode || 'chat',
    sourceTemplateId: template.id,
  };
}

export function composeSkillInstructionBlock(skill: Pick<Skill, 'name' | 'instructions'> | null | undefined): string {
  if (!skill) return '';
  const name = skill.name.trim().slice(0, MAX_SKILL_NAME_LEN);
  const instructions = skill.instructions.trim().slice(0, MAX_SKILL_INSTRUCTIONS_LEN);
  if (!name || !instructions) return '';
  return `Active Skill (${name}):\n${instructions}`;
}

/**
 * Combines a thread's active skill with the user's global custom instructions
 * inside a bounded budget so local or cloud models stay within instruction caps.
 */
export function composeCombinedInstructions(
  customInstruction: string | null | undefined,
  skill: Pick<Skill, 'name' | 'instructions'> | null | undefined,
  maxChars: number = MAX_COMBINED_INSTRUCTION_LEN
): string | undefined {
  const skillBlock = composeSkillInstructionBlock(skill);
  const globalText = (customInstruction ?? '').trim();

  if (!skillBlock && !globalText) return undefined;
  if (!skillBlock) return globalText.slice(0, maxChars);
  if (!globalText) return skillBlock.slice(0, maxChars);

  const separator = '\n\n';
  const remainingForGlobal = Math.max(0, maxChars - skillBlock.length - separator.length);
  if (remainingForGlobal < 40) {
    return skillBlock.slice(0, maxChars);
  }
  return `${skillBlock}${separator}${globalText.slice(0, remainingForGlobal)}`;
}
