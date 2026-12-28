export interface PastedSnippet {
  id: string;
  content: string;
  lineCount: number;
  charCount: number;
  preview: string;
}

export const PASTE_COLLAPSE_CHAR_THRESHOLD = 600;
export const PASTE_COLLAPSE_LINE_THRESHOLD = 10;

export const MESSAGE_COLLAPSE_CHAR_THRESHOLD = 520;
export const MESSAGE_COLLAPSE_LINE_THRESHOLD = 9;

export function countLines(text: string): number {
  if (!text) return 0;
  return text.replace(/\r\n/g, '\n').split('\n').length;
}

export function formatCharCount(charCount: number): string {
  if (charCount >= 1000) {
    const k = (charCount / 1000).toFixed(charCount >= 10000 ? 0 : 1);
    return `${k.replace(/\.0$/, '')}k chars`;
  }
  return `${charCount} chars`;
}

export function formatTextStats(text: string): string {
  const lines = countLines(text);
  const chars = text.length;
  const lineLabel = lines === 1 ? '1 line' : `${lines} lines`;
  return `${lineLabel} · ${formatCharCount(chars)}`;
}

export function extractPreviewLine(text: string, maxLength: number = 96): string {
  const firstNonEmpty =
    text
      .replace(/\r\n/g, '\n')
      .split('\n')
      .map((line) => line.trim())
      .find((line) => line.length > 0) || '';

  if (firstNonEmpty.length <= maxLength) {
    return firstNonEmpty;
  }
  return `${firstNonEmpty.slice(0, maxLength - 1).trimEnd()}…`;
}

export function shouldCollapsePastedText(text: string): boolean {
  const normalized = text.replace(/\r\n/g, '\n');
  if (normalized.trim().length === 0) return false;
  return (
    normalized.length >= PASTE_COLLAPSE_CHAR_THRESHOLD ||
    countLines(normalized) >= PASTE_COLLAPSE_LINE_THRESHOLD
  );
}

export function shouldCollapseUserMessage(content: string): boolean {
  if (!content || content.trim().length === 0) return false;
  return (
    content.length >= MESSAGE_COLLAPSE_CHAR_THRESHOLD ||
    countLines(content) >= MESSAGE_COLLAPSE_LINE_THRESHOLD
  );
}

export function createPastedSnippet(content: string, id?: string): PastedSnippet {
  const normalized = content.replace(/\r\n/g, '\n');
  return {
    id: id || `paste_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    content: normalized,
    lineCount: countLines(normalized),
    charCount: normalized.length,
    preview: extractPreviewLine(normalized),
  };
}

export function composeMessageWithPastedSnippets(
  promptText: string,
  snippets: ReadonlyArray<Pick<PastedSnippet, 'content'>>
): string {
  const trimmedPrompt = promptText.trim();
  const snippetTexts = snippets
    .map((snippet) => snippet.content.trim())
    .filter((content) => content.length > 0);

  if (snippetTexts.length === 0) {
    return promptText;
  }

  const combinedSnippets = snippetTexts.join('\n\n');
  if (!trimmedPrompt) {
    return combinedSnippets;
  }

  return `${combinedSnippets}\n\n${promptText}`;
}
