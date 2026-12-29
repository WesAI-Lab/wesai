import type { ArtifactKind } from '../contexts/ArtifactContext';

export type EditableArtifactKind = Exclude<ArtifactKind, 'pdf'>;

export const EDITABLE_ARTIFACT_KINDS: ReadonlySet<ArtifactKind> = new Set<ArtifactKind>([
  'html',
  'svg',
  'csv',
  'markdown',
  'code',
]);

export const MAX_ARTIFACT_EDIT_INSTRUCTION_LEN = 2000;
export const MAX_ARTIFACT_EDIT_CONTENT_LEN = 120000;
export const MAX_ARTIFACT_EDIT_TITLE_LEN = 160;
export const MAX_ARTIFACT_EDIT_LANGUAGE_LEN = 48;

export function isAiEditableArtifactKind(kind: unknown): kind is EditableArtifactKind {
  return typeof kind === 'string' && EDITABLE_ARTIFACT_KINDS.has(kind as ArtifactKind);
}

export interface ValidatedArtifactEditRequest {
  instruction: string;
  content: string;
  kind: EditableArtifactKind;
  language: string;
  title: string;
}

export type ValidateArtifactEditResult =
  | { ok: true; data: ValidatedArtifactEditRequest }
  | { ok: false; error: string };

export function validateArtifactEditRequest(raw: unknown): ValidateArtifactEditResult {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'Request payload is required.' };
  }

  const body = raw as Record<string, unknown>;
  const rawInstruction = typeof body.instruction === 'string' ? body.instruction.trim() : '';
  if (!rawInstruction) {
    return { ok: false, error: 'Describe what you want WesAI to change in this artifact.' };
  }

  const rawContent = typeof body.content === 'string' ? body.content : '';
  if (!rawContent.trim()) {
    return { ok: false, error: 'Artifact content is empty and cannot be edited.' };
  }

  if (!isAiEditableArtifactKind(body.kind)) {
    return {
      ok: false,
      error: 'AI editing is supported for HTML, SVG, CSV, Markdown, and code artifacts.',
    };
  }

  const language =
    typeof body.language === 'string' && body.language.trim()
      ? body.language.trim().slice(0, MAX_ARTIFACT_EDIT_LANGUAGE_LEN)
      : body.kind === 'code'
        ? 'text'
        : body.kind;

  const title =
    typeof body.title === 'string' && body.title.trim()
      ? body.title.trim().slice(0, MAX_ARTIFACT_EDIT_TITLE_LEN)
      : 'Artifact';

  return {
    ok: true,
    data: {
      instruction: rawInstruction.slice(0, MAX_ARTIFACT_EDIT_INSTRUCTION_LEN),
      content: rawContent.slice(0, MAX_ARTIFACT_EDIT_CONTENT_LEN),
      kind: body.kind,
      language,
      title,
    },
  };
}

export function buildArtifactEditPrompts(params: ValidatedArtifactEditRequest): {
  systemInstruction: string;
  prompt: string;
} {
  const kindLabel =
    params.kind === 'html'
      ? 'self-contained HTML document'
      : params.kind === 'svg'
        ? 'valid SVG graphic'
        : params.kind === 'csv'
          ? 'CSV dataset'
          : params.kind === 'markdown'
            ? 'Markdown document'
            : `${params.language || 'source'} code file`;

  const systemInstruction = [
    `You are WesAI's surgical artifact editor.`,
    `Your task is to apply the user's requested edit to the provided ${kindLabel}.`,
    `Strict output rules:`,
    `- Return ONLY the complete, updated artifact content so it can replace the existing artifact directly.`,
    `- Do NOT include explanations, commentary, changelogs, or surrounding text.`,
    `- Do NOT wrap the output in outer markdown code fences (like \`\`\`html or \`\`\`).`,
    `- Preserve all existing layout, functionality, data, and structure that the user did not ask to change.`,
    params.kind === 'html'
      ? `- Keep the HTML self-contained with clean embedded CSS/JS so it renders reliably in a sandboxed iframe.`
      : params.kind === 'svg'
        ? `- Return valid, complete <svg> markup preserving crisp scaling and viewBox.`
        : params.kind === 'csv'
          ? `- Preserve valid RFC-4180 CSV formatting and consistent column counts.`
          : '',
  ]
    .filter(Boolean)
    .join('\n');

  const prompt = [
    `Artifact Title: ${params.title}`,
    `Artifact Kind: ${params.kind} (${params.language})`,
    '',
    `Edit Instruction:`,
    params.instruction,
    '',
    `Current Artifact Content:`,
    `<<<WESAI_ARTIFACT_START>>>`,
    params.content,
    `<<<WESAI_ARTIFACT_END>>>`,
  ].join('\n');

  return { systemInstruction, prompt };
}

/**
 * Unwraps accidental outer markdown code fences or marker tags from an AI-edited artifact
 * without corrupting inner fenced blocks inside Markdown documents.
 */
export function stripCodeFenceFromArtifactEdit(
  rawText: string,
  language?: string,
  kind?: ArtifactKind
): string {
  let text = String(rawText || '').trim();
  if (!text) return '';

  // Remove leaked prompt sentinel tags if a small/local model echoes them
  text = text
    .replace(/^<<<WESAI_ARTIFACT_START>>>\s*/i, '')
    .replace(/\s*<<<WESAI_ARTIFACT_END>>>$/i, '')
    .trim();

  // Case 0: For Markdown artifacts explicitly wrapped in an outer ```md / ```markdown fence
  // (including 4+ backtick wrappers), strip only the outermost wrapper so inner fenced
  // code blocks (bash, csv, json, etc.) remain completely intact.
  if (kind === 'markdown') {
    const outerMdMatch = text.match(/^(?:[\s\S]{0,200}?\n)?(`{3,})(?:markdown|md)(?:[ \t]+[^\r\n]*)?\r?\n([\s\S]+)\r?\n\1(?:\s*[\s\S]{0,160})?$/i);
    if (outerMdMatch) {
      return outerMdMatch[2].trim();
    }
  }

  // Case 1: The entire output is a single fenced block (possibly preceded/followed by brief chatter)
  const fencedMatch = text.match(/^(?:[\s\S]{0,200}?\n)?```([a-zA-Z0-9_+\-.:/]*)\r?\n([\s\S]*?)\r?\n?```(?:\s*[\s\S]{0,160})?$/);
  if (fencedMatch) {
    const fenceLang = (fencedMatch[1] || '').trim().toLowerCase();
    const inner = (fencedMatch[2] || '').trim();

    if (kind === 'markdown') {
      // Only unwrap markdown if the fence explicitly declares markdown/md
      if (fenceLang === 'md' || fenceLang === 'markdown') {
        return inner;
      }
      return text;
    }

    // For non-markdown kinds, unwrap unless there are clearly multiple separate code blocks
    const fenceCount = (text.match(/```/g) || []).length;
    if (fenceCount === 2 && inner) {
      return inner;
    }
  }

  // Case 2: Explicit leading fence line without cleanly matched closing (truncated output edge case)
  const expectedLang = (language || '').trim().toLowerCase();
  if (kind !== 'markdown' && text.startsWith('```')) {
    const firstNewline = text.indexOf('\n');
    if (firstNewline !== -1) {
      const openingInfo = text.slice(3, firstNewline).trim().toLowerCase();
      if (!expectedLang || !openingInfo || openingInfo.startsWith(expectedLang) || openingInfo === kind) {
        const body = text.slice(firstNewline + 1);
        return body.replace(/\r?\n?```\s*$/, '').trim();
      }
    }
  }

  return text;
}

export function formatAiEditVersionLabel(instruction: string): string {
  const cleaned = String(instruction || '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return 'AI edit';
  const maxBody = 64;
  if (cleaned.length <= maxBody) return `AI: ${cleaned}`;
  return `AI: ${cleaned.slice(0, maxBody - 1).trimEnd()}…`;
}
