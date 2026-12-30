import { parseArtifactManifest } from './artifactManifestUtils';

export const MAX_AUTO_REPAIR_ATTEMPTS = 2;

export interface ArtifactRepairInput {
  code: string;
  language: string;
  fileName?: string | null;
  errors: string[];
  attempt: number;
}

export interface ArtifactRepairResult {
  content: string;
  summary: string;
}

/**
 * Computes a deterministic signature for a set of runtime/compile errors so the
 * auto-repair loop never retries the exact same failure indefinitely.
 */
export function computeRepairErrorSignature(code: string, errors: string[]): string {
  const normalizedErrors = errors
    .map((e) => e.trim().replace(/\s+/g, ' ').slice(0, 220))
    .filter(Boolean)
    .sort()
    .join('|');
  const head = `${code.length}:${code.slice(0, 120)}:${code.slice(-80)}:${normalizedErrors}`;
  let h = 2166136261;
  for (let i = 0; i < head.length; i += 1) {
    h ^= head.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `err_${(h >>> 0).toString(36)}`;
}

/**
 * Strips outer markdown code fences when a model wraps raw code or JSON inside ```...```.
 */
export function stripOuterCodeFence(raw: string): string {
  const trimmed = (raw || '').trim();
  const match = trimmed.match(/^```[a-zA-Z0-9_+\-.:/]*\r?\n([\s\S]*?)\r?\n?```$/);
  return match ? match[1].trim() : trimmed;
}

/**
 * Validates and parses a model repair response into clean artifact content + summary.
 * Rejects empty outputs, unchanged outputs, and invalid multi-file manifest JSON.
 */
export function validateRepairedArtifactContent(
  candidateContent: string,
  originalCode: string,
  language: string,
  fileName?: string | null
): { ok: true; content: string } | { ok: false; reason: string } {
  const cleaned = stripOuterCodeFence(candidateContent);
  if (!cleaned) {
    return { ok: false, reason: 'Repair response was empty.' };
  }
  if (cleaned === originalCode.trim()) {
    return { ok: false, reason: 'Repair response made no changes.' };
  }

  const wasManifest = parseArtifactManifest(originalCode, language, fileName) !== null;
  if (wasManifest) {
    const reparsed = parseArtifactManifest(cleaned, language, fileName);
    if (!reparsed) {
      return { ok: false, reason: 'Repaired manifest was not valid plain-text JSON.' };
    }
  }

  return { ok: true, content: cleaned };
}

/**
 * Builds the focused repair prompt sent to the backend repair endpoint.
 */
export function buildArtifactRepairPrompt(input: ArtifactRepairInput): string {
  const isManifest = parseArtifactManifest(input.code, input.language, input.fileName) !== null;
  const errorBlock = input.errors.slice(0, 6).map((e, i) => `${i + 1}. ${e.trim().slice(0, 600)}`).join('\n');
  const formatRules = isManifest
    ? [
        '- The artifact is a plain-text multi-file React manifest JSON: `{ "entry": "App.tsx", "files": [{ "path": "...", "content": "..." }] }`.',
        '- Return the complete valid JSON manifest inside `"content"` with plain UTF-8 text strings (NO `/mnt/data/...`, NO `BASE64`).',
        '- Fix ONLY the failing file(s)/line(s) and keep all other files and features intact.',
      ].join('\n')
    : [
        `- Return the complete corrected \`${input.fileName || input.language}\` source inside \`"content"\` (no markdown fences).`,
        '- Fix ONLY the error(s) reported below and preserve the existing UI, styling, and behavior.',
        '- Single-file React artifacts must NOT contain relative `./` imports, `.css` imports, or Node built-ins.',
      ].join('\n');

  return `You are WesAI Artifact Auto-Repair (attempt ${input.attempt} of ${MAX_AUTO_REPAIR_ATTEMPTS}).
A previewed artifact failed to compile or threw a runtime error inside an isolated browser sandbox iframe (no \`allow-same-origin\`, React 19 + esm.sh import map, Tailwind CDN).

Reported error(s):
${errorBlock}

Rules:
${formatRules}
- Return ONLY a JSON object with this exact shape:
  { "content": "<full corrected artifact text>", "summary": "<one short plain-English sentence describing the fix>" }
- Do not include markdown fences around the JSON object or any extra commentary.

Current artifact (${input.fileName || input.language}):
${input.code}`;
}
