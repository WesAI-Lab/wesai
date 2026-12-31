import { Session, Role, MessageType } from '../types';
import { ArtifactItem, ArtifactKind } from '../contexts/ArtifactContext';
import { hashArtifactContent } from './artifactVersionUtils';
import { isArtifactManifest } from './artifactManifestUtils';
import { isReactRunnableCode } from './reactSandboxUtils';

export type LibraryItemKind = ArtifactKind | 'image';

export interface LibraryArtifactItem {
  id: string;
  title: string;
  language: string;
  kind: LibraryItemKind;
  content: string;
  fileName?: string | null;
  sessionId: string;
  sessionTitle: string;
  messageId: string;
  timestamp: number;
}

const FENCE_REGEX = /```([a-zA-Z0-9_+\-.:/]*)\n([\s\S]*?)```/g;

// Shell commands, logs, and plain-text blocks shouldn't clutter the Artifacts Library
const EXCLUDED_LIBRARY_LANGS = new Set([
  'bash',
  'sh',
  'shell',
  'zsh',
  'fish',
  'console',
  'terminal',
  'cmd',
  'powershell',
  'ps1',
  'bat',
  'text',
  'txt',
  'plaintext',
  'plain',
  'env',
  'diff',
  'log',
  'output',
  'ascii',
]);

function isSubstantialCodeArtifact(
  kind: ArtifactKind,
  language: string,
  fileName: string | null,
  body: string
): boolean {
  const trimmed = body.trim();
  if (!trimmed) return false;

  // Always keep previewable outputs (HTML, SVG, CSV, named Docs, and meaningful Markdown docs)
  if (kind === 'html' || kind === 'svg' || kind === 'csv') return true;
  if (kind === 'markdown') return Boolean(fileName) || trimmed.length >= 40;

  const lowerLang = language.toLowerCase();
  if (EXCLUDED_LIBRARY_LANGS.has(lowerLang)) return false;

  const nonEmptyLines = trimmed.split(/\r?\n/).filter((line) => line.trim().length > 0).length;

  // Named code files are always kept; unnamed snippets need 8 lines or 300 chars
  if (fileName && nonEmptyLines >= 1) return true;
  return nonEmptyLines >= 8 || trimmed.length >= 300;
}

function resolveCodeKind(language: string, fileName: string | null): ArtifactKind {
  const lang = language.toLowerCase();
  const lowerName = (fileName || '').toLowerCase();

  if (lang === 'svg' || lowerName.endsWith('.svg')) return 'svg';
  if (lang === 'html' || lowerName.endsWith('.html')) return 'html';
  if (lang === 'csv' || lowerName.endsWith('.csv')) return 'csv';
  if (lang === 'md' || lang === 'markdown' || lowerName.endsWith('.md')) return 'markdown';
  return 'code';
}

function defaultTitleForKind(kind: LibraryItemKind, language: string): string {
  switch (kind) {
    case 'html':
      return 'HTML Preview';
    case 'svg':
      return 'SVG Graphic';
    case 'csv':
      return 'CSV Data Table';
    case 'markdown':
      return 'Markdown Document';
    case 'pdf':
      return 'PDF Document';
    case 'image':
      return 'Generated Image';
    default:
      return `${(language || 'Code').toUpperCase()} Snippet`;
  }
}

export function extractArtifactsFromSessions(sessions: Session[]): LibraryArtifactItem[] {
  const items: LibraryArtifactItem[] = [];
  const seenIds = new Set<string>();

  for (const session of sessions) {
    const sessionTitle = session.title || 'Untitled Thread';

    for (const msg of session.messages) {
      if (msg.role !== Role.MODEL) continue;

      // 1. Generated Images
      if (
        msg.type === MessageType.IMAGE &&
        msg.content &&
        (msg.content.startsWith('data:image/') || msg.content.startsWith('http'))
      ) {
        const id = `image:${msg.id}`;
        if (!seenIds.has(id)) {
          seenIds.add(id);
          items.push({
            id,
            title: `${sessionTitle} — Visual`,
            language: 'image',
            kind: 'image',
            content: msg.content,
            sessionId: session.id,
            sessionTitle,
            messageId: msg.id,
            timestamp: msg.timestamp || session.updatedAt,
          });
        }
        continue;
      }

      if (!msg.content || msg.type === MessageType.ERROR) continue;

      // 2. Fenced code / HTML / SVG / CSV / Markdown blocks
      FENCE_REGEX.lastIndex = 0;
      let match: RegExpExecArray | null;
      let foundLibraryFence = false;
      let blockIdx = 0;

      while ((match = FENCE_REGEX.exec(msg.content)) !== null) {
        const rawMeta = (match[1] || '').trim();
        const rawBody = (match[2] || '').replace(/\n$/, '');
        if (!rawBody.trim()) continue;

        let language = rawMeta;
        let fileName: string | null = null;
        if (rawMeta.includes(':')) {
          const [langPart, ...nameParts] = rawMeta.split(':');
          language = langPart.trim();
          fileName = nameParts.join(':').trim() || null;
        }

        const kind = resolveCodeKind(language, fileName);
        if (!isSubstantialCodeArtifact(kind, language, fileName, rawBody)) {
          blockIdx++;
          continue;
        }

        foundLibraryFence = true;
        const normalizedLang = language || (kind === 'code' ? 'text' : kind);
        const id = `${kind}:${fileName || normalizedLang}:${msg.id}:${blockIdx}:${rawBody.length}:${hashArtifactContent(rawBody)}`;

        if (!seenIds.has(id)) {
          seenIds.add(id);
          items.push({
            id,
            title: fileName || defaultTitleForKind(kind, normalizedLang),
            language: normalizedLang,
            kind,
            content: rawBody,
            fileName,
            sessionId: session.id,
            sessionTitle,
            messageId: msg.id,
            timestamp: (msg.timestamp || session.updatedAt) + blockIdx,
          });
        }
        blockIdx++;
      }

      const foundFence = foundLibraryFence;

      // 3. Long structured Markdown responses (headings or substantial docs)
      if (!foundFence && msg.content.length >= 350 && /^#{1,3}\s+/m.test(msg.content)) {
        const headingMatch = msg.content.match(/^#{1,3}\s+(.+)$/m);
        const headingTitle = headingMatch
          ? headingMatch[1].replace(/[*_`]/g, '').trim().slice(0, 64)
          : `${sessionTitle} — Doc`;
        const id = `md-msg:${msg.id}`;
        if (!seenIds.has(id)) {
          seenIds.add(id);
          items.push({
            id,
            title: headingTitle || 'Markdown Document',
            language: 'markdown',
            kind: 'markdown',
            content: msg.content,
            fileName: null,
            sessionId: session.id,
            sessionTitle,
            messageId: msg.id,
            timestamp: msg.timestamp || session.updatedAt,
          });
        }
      }
    }
  }

  return items.sort((a, b) => b.timestamp - a.timestamp);
}

/**
 * Extracts the primary previewable/runnable artifact (React manifest, HTML, runnable React TSX/JSX, or SVG)
 * from a single assistant response for auto-opening the live preview side panel when streaming completes.
 */
export function extractPrimaryPreviewableArtifact(
  markdownContent: string,
  meta?: { sessionId?: string; sessionTitle?: string; messageId?: string; timestamp?: number }
): ArtifactItem | null {
  if (!markdownContent) return null;

  FENCE_REGEX.lastIndex = 0;
  let match: RegExpExecArray | null;
  let lastManifest: ArtifactItem | null = null;
  let lastHtml: ArtifactItem | null = null;
  let lastReact: ArtifactItem | null = null;
  let lastSvg: ArtifactItem | null = null;
  let blockIdx = 0;

  while ((match = FENCE_REGEX.exec(markdownContent)) !== null) {
    const rawMeta = (match[1] || '').trim();
    const rawBody = (match[2] || '').replace(/\n$/, '');
    const trimmed = rawBody.trim();
    if (trimmed.length < 30) {
      blockIdx++;
      continue;
    }

    let language = rawMeta;
    let fileName: string | null = null;
    if (rawMeta.includes(':')) {
      const [langPart, ...nameParts] = rawMeta.split(':');
      language = langPart.trim();
      fileName = nameParts.join(':').trim() || null;
    }

    const kind = resolveCodeKind(language, fileName);
    const msgKey = meta?.messageId || 'msg';
    const fingerprint = hashArtifactContent(rawBody);

    if (kind === 'html' || kind === 'svg') {
      const item: ArtifactItem = {
        id: `auto:${kind}:${fileName || language}:${msgKey}:${rawBody.length}:${blockIdx}:${fingerprint}`,
        title: fileName || defaultTitleForKind(kind, language || kind),
        language: language || kind,
        kind,
        content: rawBody,
        fileName,
        initialView: 'preview',
        sessionId: meta?.sessionId,
        sessionTitle: meta?.sessionTitle,
        messageId: meta?.messageId,
        timestamp: meta?.timestamp,
      };
      if (kind === 'html') {
        lastHtml = item;
      } else {
        lastSvg = item;
      }
    } else if (kind === 'code') {
      const resolvedFileName = fileName || (isArtifactManifest(rawBody, language, fileName) ? 'app.manifest.json' : null);
      if (isArtifactManifest(rawBody, language, fileName)) {
        lastManifest = {
          id: `auto:manifest:${resolvedFileName || 'app.manifest.json'}:${msgKey}:${rawBody.length}:${blockIdx}:${fingerprint}`,
          title: resolvedFileName || 'React App',
          language: language || 'json',
          kind: 'code',
          content: rawBody,
          fileName: resolvedFileName,
          initialView: 'preview',
          sessionId: meta?.sessionId,
          sessionTitle: meta?.sessionTitle,
          messageId: meta?.messageId,
          timestamp: meta?.timestamp,
        };
      } else if (isReactRunnableCode(rawBody, language, fileName)) {
        const resolvedLang = language || (fileName?.toLowerCase().endsWith('.jsx') ? 'jsx' : 'tsx');
        lastReact = {
          id: `auto:react:${fileName || resolvedLang}:${msgKey}:${rawBody.length}:${blockIdx}:${fingerprint}`,
          title: fileName || 'React App Preview',
          language: resolvedLang,
          kind: 'code',
          content: rawBody,
          fileName,
          initialView: 'preview',
          sessionId: meta?.sessionId,
          sessionTitle: meta?.sessionTitle,
          messageId: meta?.messageId,
          timestamp: meta?.timestamp,
        };
      }
    }
    blockIdx++;
  }

  return lastManifest || lastHtml || lastReact || lastSvg;
}

/**
 * Updates an artifact's content inside a message while preserving surrounding
 * prose, code fence tags, or markdown structure in place.
 */
export function updateArtifactInMessage(
  messageContent: string,
  originalArtifactContent: string,
  newArtifactContent: string,
  language?: string,
  fileName?: string | null,
  newFileName?: string | null,
  newLanguage?: string
): string {
  if (!messageContent) return newArtifactContent;
  const cleanOriginal = (originalArtifactContent || '').trim();
  const cleanNew = (newArtifactContent || '').replace(/\r\n/g, '\n');
  const nextFileName = (newFileName ?? fileName ?? '').trim();
  const nextLanguage = (newLanguage || language || 'text').trim();

  // Case 1: The message is predominantly the artifact itself (e.g. Markdown Doc or standalone snippet)
  if (messageContent.trim() === cleanOriginal) {
    if (newFileName && newFileName.trim() && newFileName.trim() !== (fileName || '').trim() && nextLanguage !== 'markdown') {
      return `\`\`\`${nextLanguage}:${newFileName.trim()}\n${cleanNew}\n\`\`\``;
    }
    return cleanNew;
  }

  // Case 2: Scan for matching code fence blocks
  FENCE_REGEX.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = FENCE_REGEX.exec(messageContent)) !== null) {
    const rawMeta = (match[1] || '').trim();
    const rawBody = (match[2] || '').replace(/\n$/, '');
    const trimmedBody = rawBody.trim();

    const matchesBody = trimmedBody === cleanOriginal || rawBody === originalArtifactContent;
    const matchesFile = Boolean(fileName && rawMeta.includes(fileName));

    if (matchesBody || (matchesFile && Math.abs(trimmedBody.length - cleanOriginal.length) < 50)) {
      const fenceStart = match.index;
      const fenceEnd = match.index + match[0].length;
      const shouldRenameFence = Boolean(
        (newFileName && newFileName.trim() !== (fileName || '').trim()) ||
          (newLanguage && newLanguage.trim() !== (language || '').trim())
      );
      const nextMeta = shouldRenameFence
        ? (nextFileName ? `${nextLanguage}:${nextFileName}` : nextLanguage)
        : rawMeta;
      const replacementFence = `\`\`\`${nextMeta}\n${cleanNew}\n\`\`\``;
      return messageContent.slice(0, fenceStart) + replacementFence + messageContent.slice(fenceEnd);
    }
  }

  // Case 3: Direct substring replacement if the original content appears verbatim in the message
  if (originalArtifactContent && messageContent.includes(originalArtifactContent)) {
    return messageContent.replace(originalArtifactContent, cleanNew);
  }

  if (cleanOriginal && messageContent.includes(cleanOriginal)) {
    return messageContent.replace(cleanOriginal, cleanNew);
  }

  // Case 4: Fallback to enclosing with language/filename fence if couldn't find exact location
  const tag = nextFileName ? `${nextLanguage}:${nextFileName}` : nextLanguage;
  return `${messageContent}\n\n\`\`\`${tag}\n${cleanNew}\n\`\`\``;
}

/**
 * Safely opens a clean print dialog (Save as PDF) via a hidden sandboxed iframe
 * instead of window.open so it works reliably inside embedded preview iframes.
 */
export function printHtmlAsPdf(title: string, bodyHtml: string, isFullDocument = false): void {
  if (typeof document === 'undefined') return;

  const escapedTitle = title
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

  const html = isFullDocument
    ? bodyHtml
    : `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${escapedTitle}</title>
  <style>
    @page { margin: 18mm; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, Helvetica, Arial, sans-serif;
      color: #111827;
      line-height: 1.65;
      font-size: 13px;
      max-width: 820px;
      margin: 0 auto;
    }
    h1, h2, h3, h4 { color: #020202; line-height: 1.3; margin-top: 1.4em; margin-bottom: 0.5em; }
    h1 { font-size: 24px; border-bottom: 2px solid #e5e7eb; padding-bottom: 8px; }
    h2 { font-size: 18px; border-bottom: 1px solid #f3f4f6; padding-bottom: 4px; }
    h3 { font-size: 15px; }
    p { margin: 0.6em 0; }
    ul, ol { padding-left: 22px; margin: 0.6em 0; }
    li { margin: 0.25em 0; }
    blockquote {
      border-left: 3px solid #34d399;
      margin: 1em 0;
      padding: 0.25em 1em;
      color: #4b5563;
      background: #f9fafb;
    }
    pre {
      background: #f3f4f6;
      border: 1px solid #e5e7eb;
      border-radius: 6px;
      padding: 12px;
      overflow-x: auto;
      font-family: "Fira Code", ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 11.5px;
      white-space: pre-wrap;
      word-break: break-word;
    }
    code {
      font-family: "Fira Code", ui-monospace, SFMono-Regular, Menlo, monospace;
      background: #f3f4f6;
      padding: 1px 4px;
      border-radius: 4px;
      font-size: 0.92em;
    }
    pre code { background: transparent; padding: 0; }
    table {
      width: 100%;
      border-collapse: collapse;
      margin: 1em 0;
      font-size: 12px;
    }
    th, td {
      border: 1px solid #d1d5db;
      padding: 6px 10px;
      text-align: left;
      vertical-align: top;
    }
    th { background: #f3f4f6; font-weight: 600; }
    img { max-width: 100%; height: auto; }
    hr { border: 0; border-top: 1px solid #e5e7eb; margin: 1.5em 0; }
  </style>
</head>
<body>${bodyHtml}</body>
</html>`;

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.setAttribute('aria-hidden', 'true');

  const cleanup = () => {
    setTimeout(() => {
      if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
    }, 1000);
  };

  iframe.onload = () => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } catch (err) {
      console.error('Failed to open PDF print dialog:', err);
    } finally {
      cleanup();
    }
  };

  iframe.srcdoc = html;
  document.body.appendChild(iframe);
}
