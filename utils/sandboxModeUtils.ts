import type { ArtifactItem, ArtifactKind } from '../contexts/ArtifactContext';
import { isArtifactManifest, isManifestLanguageOrName } from './artifactManifestUtils';

const LS_AI_ENABLED_PREFIX = 'wesai_ai_enabled';

function storageKeyForUser(userId?: string): string {
  return userId ? `${LS_AI_ENABLED_PREFIX}:${userId}` : LS_AI_ENABLED_PREFIX;
}

export function getAiEnabledPreference(userId?: string): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const raw = window.localStorage.getItem(storageKeyForUser(userId));
    if (raw === null) return true;
    return raw === 'true';
  } catch {
    return true;
  }
}

export function setAiEnabledPreference(enabled: boolean, userId?: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(storageKeyForUser(userId), String(enabled));
  } catch {
    // Ignore storage quota errors
  }
}

function resolveKindFromFence(lang: string, fileName: string | null): ArtifactKind {
  const l = lang.toLowerCase();
  const n = (fileName || '').toLowerCase();
  if (l === 'html' || l === 'htm' || n.endsWith('.html')) return 'html';
  if (l === 'svg' || n.endsWith('.svg')) return 'svg';
  if (l === 'csv' || n.endsWith('.csv')) return 'csv';
  if (l === 'md' || l === 'markdown' || n.endsWith('.md')) return 'markdown';
  return 'code';
}

function defaultTitle(kind: ArtifactKind, lang: string): string {
  switch (kind) {
    case 'html':
      return 'Sandbox HTML';
    case 'svg':
      return 'Sandbox SVG';
    case 'csv':
      return 'Sandbox CSV';
    case 'markdown':
      return 'Sandbox Document';
    default:
      return lang ? `Sandbox (${lang.toUpperCase()})` : 'Sandbox Scratchpad';
  }
}

/**
 * Extracts a sandbox-editable artifact from user-entered or pasted text when working
 * with AI turned off (supports fenced blocks, HTML/SVG markup, CSV rows, or Markdown notes).
 */
export function extractSandboxArtifactFromText(
  rawText: string,
  meta?: { sessionId?: string; sessionTitle?: string; messageId?: string; timestamp?: number }
): ArtifactItem | null {
  const text = (rawText || '').trim();
  if (!text) return null;

  // 1. Explicit fenced code / CSV / HTML / SVG / Markdown block
  const fenceRegex = /```([a-zA-Z0-9_+\-.:/]*)\r?\n([\s\S]*?)```/g;
  let match: RegExpExecArray | null;
  let lastFence: { lang: string; fileName: string | null; body: string } | null = null;
  while ((match = fenceRegex.exec(text)) !== null) {
    const rawMeta = (match[1] || '').trim();
    const body = (match[2] || '').replace(/\r?\n$/, '');
    if (!body.trim()) continue;
    let lang = rawMeta;
    let fileName: string | null = null;
    if (rawMeta.includes(':')) {
      const [langPart, ...rest] = rawMeta.split(':');
      lang = langPart.trim();
      fileName = rest.join(':').trim() || null;
    }
    lastFence = { lang, fileName, body };
  }

  if (lastFence) {
    const kind = resolveKindFromFence(lastFence.lang, lastFence.fileName);
    const language = lastFence.lang || (kind === 'code' ? 'text' : kind);
    const lowerLang = language.toLowerCase();
    const lowerName = (lastFence.fileName || '').toLowerCase();
    const isReactFile =
      lowerLang === 'jsx' ||
      lowerLang === 'tsx' ||
      lowerName.endsWith('.jsx') ||
      lowerName.endsWith('.tsx');
    const isManifest =
      isManifestLanguageOrName(language, lastFence.fileName) ||
      isArtifactManifest(lastFence.body, language, lastFence.fileName);
    return {
      id: `sandbox:${kind}:${lastFence.body.length}:${Date.now()}`,
      title: lastFence.fileName || (isManifest ? 'app.manifest.json' : defaultTitle(kind, language)),
      language: isManifest && !lastFence.lang ? 'json' : language,
      kind,
      content: lastFence.body,
      fileName: lastFence.fileName || (isManifest ? 'app.manifest.json' : null),
      initialView: kind === 'code' && !isReactFile && !isManifest ? 'code' : 'preview',
      sessionId: meta?.sessionId,
      sessionTitle: meta?.sessionTitle,
      messageId: meta?.messageId,
      timestamp: meta?.timestamp ?? Date.now(),
    };
  }

  // 1b. Raw plain-text multi-file React manifest JSON
  if (isArtifactManifest(text, 'json', 'app.manifest.json')) {
    return {
      id: `sandbox:code:${text.length}:${Date.now()}`,
      title: 'app.manifest.json',
      language: 'json',
      kind: 'code',
      content: text,
      fileName: 'app.manifest.json',
      initialView: 'preview',
      sessionId: meta?.sessionId,
      sessionTitle: meta?.sessionTitle,
      messageId: meta?.messageId,
      timestamp: meta?.timestamp ?? Date.now(),
    };
  }

  // 2. Raw HTML or SVG markup
  if (/^\s*(<!doctype\s+html|<html\b|<div\b|<section\b|<main\b)/i.test(text) && text.includes('>')) {
    return {
      id: `sandbox:html:${text.length}:${Date.now()}`,
      title: 'sandbox.html',
      language: 'html',
      kind: 'html',
      content: text,
      fileName: 'sandbox.html',
      initialView: 'preview',
      sessionId: meta?.sessionId,
      sessionTitle: meta?.sessionTitle,
      messageId: meta?.messageId,
      timestamp: meta?.timestamp ?? Date.now(),
    };
  }

  if (/^\s*<svg[\s>]/i.test(text) && text.includes('</svg>')) {
    return {
      id: `sandbox:svg:${text.length}:${Date.now()}`,
      title: 'sandbox.svg',
      language: 'svg',
      kind: 'svg',
      content: text,
      fileName: 'sandbox.svg',
      initialView: 'preview',
      sessionId: meta?.sessionId,
      sessionTitle: meta?.sessionTitle,
      messageId: meta?.messageId,
      timestamp: meta?.timestamp ?? Date.now(),
    };
  }

  // 3. Raw CSV (>= 2 non-empty lines containing commas)
  const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length >= 2 && lines.every((l) => l.includes(','))) {
    return {
      id: `sandbox:csv:${text.length}:${Date.now()}`,
      title: 'sandbox.csv',
      language: 'csv',
      kind: 'csv',
      content: text,
      fileName: 'sandbox.csv',
      initialView: 'preview',
      sessionId: meta?.sessionId,
      sessionTitle: meta?.sessionTitle,
      messageId: meta?.messageId,
      timestamp: meta?.timestamp ?? Date.now(),
    };
  }

  // 4. Structured Markdown or multi-line notes
  if (/^#{1,3}\s+/m.test(text) || lines.length >= 3 || text.length >= 80) {
    return {
      id: `sandbox:markdown:${text.length}:${Date.now()}`,
      title: 'sandbox-note.md',
      language: 'markdown',
      kind: 'markdown',
      content: text,
      fileName: 'sandbox-note.md',
      initialView: 'preview',
      sessionId: meta?.sessionId,
      sessionTitle: meta?.sessionTitle,
      messageId: meta?.messageId,
      timestamp: meta?.timestamp ?? Date.now(),
    };
  }

  return null;
}

export type BlankSandboxPreset = 'markdown' | 'csv' | 'text' | 'html' | 'react-app' | 'json';

export type BlankSandboxPresetGroup = 'documents' | 'interactive';

export interface BlankSandboxPresetOption {
  id: BlankSandboxPreset;
  label: string;
  extension: string;
  fileName: string;
  group: BlankSandboxPresetGroup;
  description: string;
  slashCommand: string;
  initialView: 'code' | 'preview';
}

export const BLANK_SANDBOX_PRESET_GROUPS: readonly { id: BlankSandboxPresetGroup; label: string }[] = [
  { id: 'documents', label: 'Documents & Data' },
  { id: 'interactive', label: 'Interactive Previews' },
];

export const BLANK_SANDBOX_PRESETS: readonly BlankSandboxPresetOption[] = [
  {
    id: 'markdown',
    label: 'Markdown',
    extension: '.md',
    fileName: 'notes.md',
    group: 'documents',
    description: 'Notes, specs & structured docs',
    slashCommand: '/new md',
    initialView: 'code',
  },
  {
    id: 'csv',
    label: 'CSV Sheet',
    extension: '.csv',
    fileName: 'sheet.csv',
    group: 'documents',
    description: 'Tables & spreadsheet data',
    slashCommand: '/new csv',
    initialView: 'code',
  },
  {
    id: 'text',
    label: 'Plain Text',
    extension: '.txt',
    fileName: 'notes.txt',
    group: 'documents',
    description: 'Quick scratchpad & unformatted notes',
    slashCommand: '/new txt',
    initialView: 'code',
  },
  {
    id: 'json',
    label: 'JSON Data',
    extension: '.json',
    fileName: 'data.json',
    group: 'documents',
    description: 'Structured config & payloads',
    slashCommand: '/new json',
    initialView: 'code',
  },
  {
    id: 'html',
    label: 'HTML Sandbox',
    extension: '.html',
    fileName: 'sandbox.html',
    group: 'interactive',
    description: 'Single-file webpage & script preview',
    slashCommand: '/new html',
    initialView: 'preview',
  },
  {
    id: 'react-app',
    label: 'React Mini-App',
    extension: 'app.manifest.json',
    fileName: 'app.manifest.json',
    group: 'interactive',
    description: 'Multi-file interactive React preview',
    slashCommand: '/new app',
    initialView: 'preview',
  },
];

const STARTER_REACT_MANIFEST = JSON.stringify(
  {
    entry: 'App.tsx',
    files: [
      {
        path: 'App.tsx',
        content: `import React, { useEffect, useState } from 'react';
import { CounterCard } from './components/CounterCard';
import './index.css';

const STORAGE_KEY = 'starter_counter_value';

export default function App() {
  const [count, setCount] = useState<number>(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      const parsed = saved === null ? 0 : Number(saved);
      return Number.isFinite(parsed) ? parsed : 0;
    } catch {
      return 0;
    }
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, String(count));
    } catch {
      // Ignore storage errors inside restricted frames
    }
  }, [count]);

  return (
    <main className="min-h-screen bg-zinc-50 text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100 flex items-center justify-center p-6">
      <div className="w-full max-w-md space-y-4">
        <header className="space-y-1">
          <h1 className="text-xl font-semibold tracking-tight">React Mini-App</h1>
          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            Edit files in the Code tab to customize this starter. State persists across edits.
          </p>
        </header>
        <CounterCard
          count={count}
          onIncrement={() => setCount((c) => c + 1)}
          onDecrement={() => setCount((c) => Math.max(0, c - 1))}
          onReset={() => setCount(0)}
        />
      </div>
    </main>
  );
}
`,
      },
      {
        path: 'components/CounterCard.tsx',
        content: `import React from 'react';
import { Minus, Plus, RotateCcw } from 'lucide-react';

interface CounterCardProps {
  count: number;
  onIncrement: () => void;
  onDecrement: () => void;
  onReset: () => void;
}

export function CounterCard({ count, onIncrement, onDecrement, onReset }: CounterCardProps) {
  return (
    <section className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 space-y-4">
      <div className="flex items-baseline justify-between">
        <span className="text-sm font-medium text-zinc-500 dark:text-zinc-400">Counter</span>
        <span className="text-3xl font-semibold tabular-nums">{count}</span>
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onDecrement}
          className="inline-flex items-center justify-center gap-1.5 flex-1 rounded-lg border border-zinc-200 dark:border-zinc-700 px-3 py-2 text-sm font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
        >
          <Minus size={15} />
          <span>Decrease</span>
        </button>
        <button
          type="button"
          onClick={onIncrement}
          className="inline-flex items-center justify-center gap-1.5 flex-1 rounded-lg bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 px-3 py-2 text-sm font-medium hover:opacity-90 transition-opacity"
        >
          <Plus size={15} />
          <span>Increase</span>
        </button>
        <button
          type="button"
          onClick={onReset}
          aria-label="Reset counter"
          className="inline-flex items-center justify-center rounded-lg border border-zinc-200 dark:border-zinc-700 p-2 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
        >
          <RotateCcw size={15} />
        </button>
      </div>
    </section>
  );
}
`,
      },
      {
        path: 'index.css',
        content: `body {
  margin: 0;
  font-family: system-ui, -apple-system, sans-serif;
}
`,
      },
    ],
  },
  null,
  2
);

export function createBlankSandboxArtifact(preset: BlankSandboxPreset = 'markdown'): ArtifactItem {
  const now = Date.now();
  if (preset === 'csv') {
    return {
      id: `sandbox:blank-csv:${now}`,
      title: 'sheet.csv',
      language: 'csv',
      kind: 'csv',
      content: 'Item,Category,Quantity,Status\nSample Task,Operations,1,Draft\n',
      fileName: 'sheet.csv',
      initialView: 'code',
      timestamp: now,
    };
  }
  if (preset === 'text') {
    return {
      id: `sandbox:blank-txt:${now}`,
      title: 'notes.txt',
      language: 'text',
      kind: 'code',
      content: 'Scratchpad\n\nPaste plain text, outlines, logs, or quick drafts here to edit offline.\n',
      fileName: 'notes.txt',
      initialView: 'code',
      timestamp: now,
    };
  }
  if (preset === 'json') {
    return {
      id: `sandbox:blank-json:${now}`,
      title: 'data.json',
      language: 'json',
      kind: 'code',
      content: JSON.stringify(
        {
          name: 'Untitled Dataset',
          updatedAt: new Date(now).toISOString().slice(0, 10),
          items: [
            { id: 1, title: 'Sample item', status: 'draft' },
          ],
        },
        null,
        2
      ),
      fileName: 'data.json',
      initialView: 'code',
      timestamp: now,
    };
  }
  if (preset === 'html') {
    return {
      id: `sandbox:blank-html:${now}`,
      title: 'sandbox.html',
      language: 'html',
      kind: 'html',
      content: `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Sandbox</title>
  <style>
    body { font-family: system-ui, sans-serif; padding: 24px; margin: 0; background: #0f172a; color: #f8fafc; }
    .card { max-width: 560px; margin: 0 auto; padding: 24px; border-radius: 16px; background: #1e293b; border: 1px solid rgba(255,255,255,0.1); }
  </style>
</head>
<body>
  <div class="card">
    <h1>Sandbox HTML</h1>
    <p>Edit this artifact freely without loading AI. Turn AI on anytime to collaborate.</p>
  </div>
</body>
</html>`,
      fileName: 'sandbox.html',
      initialView: 'preview',
      timestamp: now,
    };
  }
  if (preset === 'react-app') {
    return {
      id: `sandbox:blank-react-app:${now}`,
      title: 'app.manifest.json',
      language: 'json',
      kind: 'code',
      content: STARTER_REACT_MANIFEST,
      fileName: 'app.manifest.json',
      initialView: 'preview',
      timestamp: now,
    };
  }
  return {
    id: `sandbox:blank-md:${now}`,
    title: 'notes.md',
    language: 'markdown',
    kind: 'markdown',
    content: `# Sandbox Document\n\nWrite, paste, or upload CSV, Excel (.xlsx), Word (.docx), or code files to edit offline.\n\nWhen ready, switch **AI On** in the composer to chat with WesAI using this artifact as live context.\n`,
    fileName: 'notes.md',
    initialView: 'code',
    timestamp: now,
  };
}
