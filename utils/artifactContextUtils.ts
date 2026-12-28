import type { ArtifactItem, ArtifactKind } from '../contexts/ArtifactContext';

export interface ArtifactConsoleEntry {
  level: 'log' | 'warn' | 'error';
  message: string;
  timestamp: number;
}

export const MAX_ARTIFACT_CONTEXT_CHARS = 40000;
const MAX_CONSOLE_CONTEXT_CHARS = 4500;
const MAX_CONSOLE_ENTRIES = 40;

const LANG_ALIASES: Record<string, string[]> = {
  html: ['html', 'htm', 'xhtml'],
  htm: ['html', 'htm', 'xhtml'],
  svg: ['svg', 'xml'],
  js: ['js', 'javascript', 'mjs', 'cjs', 'jsx'],
  javascript: ['js', 'javascript', 'mjs', 'cjs', 'jsx'],
  mjs: ['js', 'javascript', 'mjs'],
  jsx: ['jsx', 'js', 'javascript'],
  ts: ['ts', 'typescript', 'mts', 'cts', 'tsx'],
  typescript: ['ts', 'typescript', 'mts', 'cts', 'tsx'],
  tsx: ['tsx', 'ts', 'typescript'],
  css: ['css'],
  csv: ['csv'],
  md: ['md', 'markdown'],
  markdown: ['md', 'markdown'],
  json: ['json'],
};

function getFileExtension(fileName?: string | null): string {
  if (!fileName) return '';
  const trimmed = fileName.trim().toLowerCase();
  const dot = trimmed.lastIndexOf('.');
  return dot >= 0 && dot < trimmed.length - 1 ? trimmed.slice(dot + 1) : '';
}

function getAcceptedFences(artifact: Pick<ArtifactItem, 'kind' | 'language' | 'fileName'>): Set<string> {
  const accepted = new Set<string>();
  const lang = (artifact.language || '').trim().toLowerCase();
  const ext = getFileExtension(artifact.fileName);

  for (const token of [lang, ext]) {
    if (!token || token === 'text' || token === 'txt' || token === 'code') continue;
    accepted.add(token);
    for (const alias of LANG_ALIASES[token] || []) accepted.add(alias);
  }

  if (artifact.kind === 'html') {
    for (const alias of LANG_ALIASES.html) accepted.add(alias);
  } else if (artifact.kind === 'svg') {
    for (const alias of LANG_ALIASES.svg) accepted.add(alias);
  } else if (artifact.kind === 'csv') {
    accepted.add('csv');
  } else if (artifact.kind === 'markdown') {
    for (const alias of LANG_ALIASES.markdown) accepted.add(alias);
  }
  return accepted;
}

function formatConsoleSection(consoleLogs: ArtifactConsoleEntry[]): string {
  if (!consoleLogs.length) return '';
  // Scan all entries for errors so earlier runtime errors are never dropped by noisy logs
  const allErrors = consoleLogs.filter((entry) => entry.level === 'error');
  const recentErrors = allErrors.slice(-MAX_CONSOLE_ENTRIES);
  const recentOthers = consoleLogs.filter((entry) => entry.level !== 'error').slice(-15);
  const ordered = recentErrors.length > 0 ? [...recentErrors, ...recentOthers] : consoleLogs.slice(-MAX_CONSOLE_ENTRIES);

  const lines: string[] = [];
  let used = 0;
  for (const entry of ordered) {
    const tag = entry.level.toUpperCase();
    const message = String(entry.message || '').replace(/\r?\n/g, ' ').trim();
    const line = `[${tag}] ${message}`;
    if (used + line.length + 1 > MAX_CONSOLE_CONTEXT_CHARS) break;
    lines.push(line);
    used += line.length + 1;
  }

  if (lines.length === 0) return '';
  return `Runtime Console Output (${allErrors.length} ${allErrors.length === 1 ? 'error' : 'errors'}, ${consoleLogs.length} total entries):\n${lines.join('\n')}`;
}

/**
 * Formats the currently open artifact source code and Runtime Console logs into
 * a bounded system-context block for chat turns without polluting visible bubbles.
 */
export function buildArtifactPromptContext(params: {
  artifact: Pick<ArtifactItem, 'title' | 'fileName' | 'kind' | 'language' | 'content'> | null;
  consoleLogs?: ArtifactConsoleEntry[];
  maxChars?: number;
}): string | undefined {
  const { artifact, consoleLogs = [], maxChars = MAX_ARTIFACT_CONTEXT_CHARS } = params;
  if (!artifact || artifact.kind === 'pdf' || !artifact.content.trim()) {
    return undefined;
  }

  const label = artifact.fileName || artifact.title || 'artifact';
  const lang = (artifact.language || getFileExtension(artifact.fileName) || artifact.kind || 'text').trim();
  const fenceLang = artifact.kind === 'markdown' ? 'markdown' : lang;
  const consoleSection = formatConsoleSection(consoleLogs);

  const header = [
    `Active Open Artifact: ${label} (${artifact.kind}${lang && lang !== artifact.kind ? ` / ${lang}` : ''})`,
    `If the user asks you to edit, improve, or fix this artifact, return the COMPLETE updated file inside a single \`\`\`${fenceLang} fenced code block so the live Artifact Panel can apply and diff it automatically.`,
  ].join('\n');

  const overhead = header.length + (consoleSection ? consoleSection.length + 2 : 0) + 48;
  const minBudget = maxChars < 1200 ? Math.max(0, maxChars - overhead) : 1000;
  const codeBudget = Math.max(minBudget, maxChars - overhead);
  const rawCode = artifact.content;
  const codeBlock =
    codeBudget > 0 && rawCode.length > codeBudget
      ? `${rawCode.slice(0, codeBudget)}\n/* ...truncated (${rawCode.length - codeBudget} chars omitted)... */`
      : rawCode.slice(0, Math.max(0, codeBudget || rawCode.length));

  const sections = [
    header,
    `Current Source Code:\n\`\`\`${fenceLang}\n${codeBlock}\n\`\`\``,
    consoleSection,
  ].filter(Boolean);

  const joined = sections.join('\n\n');
  if (joined.length <= maxChars) return joined;
  if (consoleSection && maxChars > header.length + consoleSection.length + 8) {
    return `${header}\n\n${consoleSection}`.slice(0, maxChars);
  }
  return joined.slice(0, maxChars);
}

/**
 * Extracts the latest matching fenced code block from an assistant reply so the
 * open Artifact Panel can auto-update safely without overwriting on unrelated snippets.
 * Supports 3+ backtick outer fences so nested ``` blocks inside markdown stay intact.
 */
export function extractUpdatedArtifactCode(
  replyText: string,
  artifact: Pick<ArtifactItem, 'kind' | 'language' | 'fileName'>
): string | null {
  if (!replyText || artifact.kind === 'pdf') return null;

  const accepted = getAcceptedFences(artifact);
  const blocks: Array<{ lang: string; content: string; index: number }> = [];
  const fenceRegex = /(`{3,})([a-zA-Z0-9_+\-.:/]*)\r?\n([\s\S]*?)\r?\n?\1(?=\s|$)/g;
  let match: RegExpExecArray | null;

  while ((match = fenceRegex.exec(replyText)) !== null) {
    const info = (match[2] || '').trim().toLowerCase();
    const langToken = info.split(/[:\s]/)[0] || '';
    const content = (match[3] || '').replace(/\r?\n$/, '');
    if (!content.trim()) continue;
    blocks.push({ lang: langToken, content, index: match.index });
  }

  if (blocks.length === 0) return null;

  // Prefer the last block explicitly matching the artifact's language/kind
  const matching = blocks.filter((b) => b.lang && accepted.has(b.lang));
  if (matching.length > 0) {
    const chosen = matching[matching.length - 1];
    // Extra safety for HTML: ensure it actually looks like HTML markup
    if (artifact.kind === 'html' && !chosen.content.includes('<')) {
      return null;
    }
    if (artifact.kind === 'svg' && !chosen.content.toLowerCase().includes('<svg')) {
      return null;
    }
    return chosen.content;
  }

  // Allow an untagged block only if it unambiguously starts with <!doctype, <html, or <svg
  if (artifact.kind === 'html') {
    const untagged = blocks.filter((b) => !b.lang && /^\s*(<!doctype|<html)/i.test(b.content));
    if (untagged.length > 0) return untagged[untagged.length - 1].content;
  }
  if (artifact.kind === 'svg') {
    const untagged = blocks.filter((b) => !b.lang && /^\s*<svg[\s>]/i.test(b.content));
    if (untagged.length > 0) return untagged[untagged.length - 1].content;
  }

  return null;
}

export function buildFixErrorChatPrompt(
  artifactTitle: string,
  consoleLogs: ArtifactConsoleEntry[]
): string {
  const errors = consoleLogs.filter((l) => l.level === 'error').map((l) => l.message.trim()).filter(Boolean);
  const uniqueErrors = Array.from(new Set(errors)).slice(0, 5);
  if (uniqueErrors.length === 0) {
    return `Please check ${artifactTitle} for runtime issues and return the fixed file.`;
  }
  const summary = uniqueErrors.length === 1
    ? uniqueErrors[0]
    : uniqueErrors.map((e, i) => `${i + 1}. ${e}`).join('\n');
  return `Fix the runtime ${uniqueErrors.length === 1 ? 'error' : 'errors'} in ${artifactTitle}:\n${summary}`;
}

export function isArtifactKindAutoSyncable(kind: ArtifactKind): boolean {
  return kind !== 'pdf';
}
