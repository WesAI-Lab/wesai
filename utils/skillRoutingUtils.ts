import type { Skill } from '../types';
import { AUTO_SKILL_ID, MAX_SKILL_DESC_LEN, MAX_SKILL_NAME_LEN, sanitizeSkillId } from './skillUtils';

export const MAX_ROUTE_CANDIDATES = 60;
export const MAX_ROUTE_PROMPT_LEN = 2500;
export const MAX_ROUTE_CONTEXT_MESSAGES = 3;
export const MAX_ROUTE_CONTEXT_MSG_LEN = 400;
export const MAX_ROUTE_REASON_LEN = 120;

export interface SkillRouteCandidate {
  id: string;
  name: string;
  description: string;
  category: string;
  isCustom?: boolean;
}

export interface NormalizedSkillRouteRequest {
  prompt: string;
  candidates: SkillRouteCandidate[];
  recentUserMessages: string[];
  mode: string;
  preferredModel?: string;
}

export interface SkillRouteDecision {
  skillId: string | null;
  reason: string;
}

export function buildSkillCandidateCatalog(skills: readonly Skill[]): SkillRouteCandidate[] {
  const seen = new Set<string>();
  const catalog: SkillRouteCandidate[] = [];

  for (const skill of skills) {
    const id = sanitizeSkillId(skill?.id);
    if (!id || id === AUTO_SKILL_ID || seen.has(id)) continue;
    const name = (skill?.name ?? '').trim().slice(0, MAX_SKILL_NAME_LEN);
    if (!name) continue;
    seen.add(id);
    catalog.push({
      id,
      name,
      description: (skill?.description ?? '').trim().slice(0, MAX_SKILL_DESC_LEN),
      category: typeof skill?.category === 'string' && skill.category.trim() ? skill.category.trim().slice(0, 32) : 'custom',
      isCustom: !skill.isBuiltIn,
    });
    if (catalog.length >= MAX_ROUTE_CANDIDATES) break;
  }

  return catalog;
}

export function normalizeSkillRouteRequest(
  rawBody: unknown
): { ok: true; data: NormalizedSkillRouteRequest } | { ok: false; error: string } {
  const body = (rawBody && typeof rawBody === 'object' ? rawBody : {}) as Record<string, unknown>;
  const prompt = typeof body.prompt === 'string' ? body.prompt.trim().slice(0, MAX_ROUTE_PROMPT_LEN) : '';
  if (!prompt) {
    return { ok: false, error: 'Prompt text is required for skill routing.' };
  }

  if (!Array.isArray(body.candidates) || body.candidates.length === 0) {
    return { ok: false, error: 'At least one skill candidate is required.' };
  }

  const seen = new Set<string>();
  const candidates: SkillRouteCandidate[] = [];

  for (const raw of body.candidates) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Record<string, unknown>;
    const id = sanitizeSkillId(item.id);
    const name = typeof item.name === 'string' ? item.name.trim().slice(0, MAX_SKILL_NAME_LEN) : '';
    if (!id || id === AUTO_SKILL_ID || !name || seen.has(id)) continue;
    seen.add(id);
    candidates.push({
      id,
      name,
      description: typeof item.description === 'string' ? item.description.trim().slice(0, 180) : '',
      category: typeof item.category === 'string' ? item.category.trim().slice(0, 32) : 'custom',
      isCustom: Boolean(item.isCustom),
    });
    if (candidates.length >= MAX_ROUTE_CANDIDATES) break;
  }

  if (candidates.length === 0) {
    return { ok: false, error: 'No valid skill candidates provided.' };
  }

  const recentUserMessages = Array.isArray(body.recentUserMessages)
    ? body.recentUserMessages
        .filter((m): m is string => typeof m === 'string' && m.trim().length > 0)
        .slice(-MAX_ROUTE_CONTEXT_MESSAGES)
        .map((m) => m.trim().slice(0, MAX_ROUTE_CONTEXT_MSG_LEN))
    : [];

  const mode = typeof body.mode === 'string' && body.mode.trim() ? body.mode.trim().slice(0, 24) : 'chat';
  const preferredModel = typeof body.preferredModel === 'string' && body.preferredModel.trim()
    ? body.preferredModel.trim().slice(0, 80)
    : undefined;

  return {
    ok: true,
    data: {
      prompt,
      candidates,
      recentUserMessages,
      mode,
      preferredModel,
    },
  };
}

export function buildSkillRouterPrompt(input: {
  prompt: string;
  candidates: readonly SkillRouteCandidate[];
  recentUserMessages?: readonly string[];
  mode?: string;
}): string {
  const catalogLines = input.candidates.map((c) => {
    const tag = c.isCustom ? 'custom' : c.category;
    return `- id: "${c.id}" | name: "${c.name}" (${tag})${c.description ? ` — ${c.description}` : ''}`;
  });

  const contextSection =
    input.recentUserMessages && input.recentUserMessages.length > 0
      ? `Recent conversation turns (oldest to newest):\n${input.recentUserMessages.map((m, idx) => `${idx + 1}. ${m}`).join('\n')}\n\n`
      : '';

  return `You are WesAI's automatic skill router. Select the single best skill from the catalog below ONLY if it meaningfully improves handling of the user's current message.

Rules:
- Return JSON matching exact schema: {"skillId": string | null, "reason": string}
- If the message is general conversation, simple Q&A, brainstorming without a specialized workflow, or no skill clearly fits, return "skillId": null.
- Prefer a user's custom skill when its domain closely matches the prompt.
- "skillId" MUST be either null or one of the exact "id" values listed below. Never invent an id.
- Keep "reason" concise (under 12 words).
- Active chat mode: ${input.mode || 'chat'}

Available Skills:
${catalogLines.join('\n')}

${contextSection}Current User Message:
${input.prompt}`;
}

export function parseSkillRouterResponse(
  rawText: string,
  allowedIds: ReadonlySet<string>
): SkillRouteDecision {
  const cleaned = (rawText || '')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  if (!cleaned) {
    return { skillId: null, reason: 'General chat' };
  }

  let parsed: any = null;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    const match = cleaned.match(/\{[\s\S]*\}/);
    if (match) {
      try {
        parsed = JSON.parse(match[0]);
      } catch {
        parsed = null;
      }
    }
  }

  if (!parsed || typeof parsed !== 'object') {
    return { skillId: null, reason: 'General chat' };
  }

  const rawId = parsed.skillId;
  const cleanId = typeof rawId === 'string' ? sanitizeSkillId(rawId) : '';
  const validId = cleanId && cleanId !== AUTO_SKILL_ID && allowedIds.has(cleanId) ? cleanId : null;
  const reason =
    typeof parsed.reason === 'string' && parsed.reason.trim()
      ? parsed.reason.trim().slice(0, MAX_ROUTE_REASON_LEN)
      : validId
        ? 'Matched task intent'
        : 'General chat';

  return { skillId: validId, reason };
}
