export type BackgroundJobPreset =
  | 'deep_brief'
  | 'html_app'
  | 'code_architecture'
  | 'custom_prompt';

export type BackgroundJobStatus =
  | 'scheduled'
  | 'queued'
  | 'running'
  | 'completed'
  | 'failed'
  | 'cancelled';

export interface BackgroundJobPresetMeta {
  id: BackgroundJobPreset;
  label: string;
  description: string;
  artifactKind: 'html' | 'markdown';
}

export const BACKGROUND_JOB_PRESETS: readonly BackgroundJobPresetMeta[] = [
  {
    id: 'deep_brief',
    label: 'Deep Research Brief',
    description: 'Executive synthesis, edge cases, trade-off matrix, and action checklist.',
    artifactKind: 'markdown',
  },
  {
    id: 'html_app',
    label: 'Interactive HTML Tool',
    description: 'Self-contained single-file responsive web app ready for Artifact Preview.',
    artifactKind: 'html',
  },
  {
    id: 'code_architecture',
    label: 'Architecture Blueprint',
    description: 'Data schema, API contracts, failure modes, and staged rollout plan.',
    artifactKind: 'markdown',
  },
  {
    id: 'custom_prompt',
    label: 'Custom Long-Form Task',
    description: 'Run any multi-step specification or synthesis prompt in the background.',
    artifactKind: 'markdown',
  },
] as const;

export const MAX_BACKGROUND_JOB_TITLE_LEN = 120;
export const MAX_BACKGROUND_JOB_PROMPT_LEN = 6000;
export const MAX_BACKGROUND_JOB_CONTEXT_LEN = 6000;
export const MAX_SCHEDULE_DELAY_MS = 24 * 60 * 60 * 1000; // 24 hours
export const MAX_STORED_JOBS = 25;
export const BACKGROUND_JOB_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours

const PRESET_SET = new Set<BackgroundJobPreset>([
  'deep_brief',
  'html_app',
  'code_architecture',
  'custom_prompt',
]);

export interface SanitizedBackgroundJobInput {
  title: string;
  prompt: string;
  preset: BackgroundJobPreset;
  delayMs: number;
  projectId?: string;
  projectName?: string;
  projectContext?: string;
  preferredModel?: string;
}

export function clampScheduleDelayMs(raw: unknown): number {
  const num = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.min(Math.round(num), MAX_SCHEDULE_DELAY_MS);
}

export function validateBackgroundJobRequest(
  rawBody: unknown
): { ok: true; data: SanitizedBackgroundJobInput } | { ok: false; error: string } {
  if (!rawBody || typeof rawBody !== 'object') {
    return { ok: false, error: 'Invalid request body.' };
  }
  const body = rawBody as Record<string, unknown>;
  const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
  if (!prompt) {
    return { ok: false, error: 'Task prompt is required.' };
  }
  if (prompt.length > MAX_BACKGROUND_JOB_PROMPT_LEN) {
    return {
      ok: false,
      error: `Task prompt exceeds ${MAX_BACKGROUND_JOB_PROMPT_LEN} characters.`,
    };
  }

  const preset: BackgroundJobPreset =
    typeof body.preset === 'string' && PRESET_SET.has(body.preset as BackgroundJobPreset)
      ? (body.preset as BackgroundJobPreset)
      : 'deep_brief';

  const rawTitle = typeof body.title === 'string' ? body.title.trim() : '';
  const fallbackTitle = prompt.replace(/\s+/g, ' ').slice(0, 64);
  const title = (rawTitle || fallbackTitle || 'Background Task').slice(
    0,
    MAX_BACKGROUND_JOB_TITLE_LEN
  );

  const projectId =
    typeof body.projectId === 'string' && /^[a-zA-Z0-9_\-]+$/.test(body.projectId.trim())
      ? body.projectId.trim().slice(0, 128)
      : undefined;

  const projectName =
    typeof body.projectName === 'string' && body.projectName.trim()
      ? body.projectName.trim().slice(0, 80)
      : undefined;

  const projectContext =
    typeof body.projectContext === 'string' && body.projectContext.trim()
      ? body.projectContext.trim().slice(0, MAX_BACKGROUND_JOB_CONTEXT_LEN)
      : undefined;

  const preferredModel =
    typeof body.preferredModel === 'string' && body.preferredModel.trim()
      ? body.preferredModel.trim().slice(0, 80)
      : undefined;

  return {
    ok: true,
    data: {
      title,
      prompt,
      preset,
      delayMs: clampScheduleDelayMs(body.delayMs),
      projectId,
      projectName,
      projectContext,
      preferredModel,
    },
  };
}

function slugifyFileName(title: string, ext: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return `${base || 'wesai-task'}.${ext}`;
}

export function buildBackgroundJobPrompts(input: SanitizedBackgroundJobInput): {
  systemInstruction: string;
  prompt: string;
  artifactKind: 'html' | 'markdown';
  suggestedFileName: string;
} {
  const meta =
    BACKGROUND_JOB_PRESETS.find((p) => p.id === input.preset) || BACKGROUND_JOB_PRESETS[0];
  const projectBlock = input.projectContext
    ? `\n\nActive Workspace Project Context:\n${input.projectContext}`
    : '';

  if (input.preset === 'html_app') {
    return {
      artifactKind: 'html',
      suggestedFileName: slugifyFileName(input.title, 'html'),
      systemInstruction:
        'You are WesAI Background Builder. Produce ONLY a complete, self-contained, single-file HTML5 document starting with <!DOCTYPE html> and ending with </html>. Include clean responsive CSS (supporting light & dark preference cleanly) and vanilla JavaScript with zero external CDN dependencies or broken placeholders. Do not include markdown fences or commentary outside the HTML.',
      prompt: `Build target: ${input.title}\n\nRequirements:\n${input.prompt}${projectBlock}`,
    };
  }

  const presetGuidance =
    input.preset === 'code_architecture'
      ? 'Structure output with: 1) System Overview, 2) Data Schema & Interfaces, 3) API & State Flows, 4) Failure Modes & Guardrails, 5) Phased Rollout Checklist.'
      : input.preset === 'deep_brief'
      ? 'Structure output with: 1) Executive Summary, 2) Key Analysis & Trade-offs Table, 3) Risks & Mitigations, 4) Concrete Next Steps.'
      : 'Deliver a thorough, well-structured Markdown artifact with clear headings, actionable recommendations, and crisp formatting.';

  return {
    artifactKind: 'markdown',
    suggestedFileName: slugifyFileName(input.title, 'md'),
    systemInstruction: `You are WesAI Background Analyst (${meta.label}). Produce a crisp, comprehensive, production-grade Markdown document. ${presetGuidance}`,
    prompt: `Task Title: ${input.title}\n\nInstructions:\n${input.prompt}${projectBlock}`,
  };
}

export function cleanBackgroundJobOutput(
  rawText: string,
  artifactKind: 'html' | 'markdown'
): string {
  const trimmed = (rawText || '').trim();
  if (!trimmed) return '';

  if (artifactKind === 'html') {
    const fenced = trimmed.match(/^```(?:html)?\s*\n([\s\S]*?)\n```$/i);
    if (fenced && fenced[1]) {
      return fenced[1].trim();
    }
  }

  return trimmed;
}
