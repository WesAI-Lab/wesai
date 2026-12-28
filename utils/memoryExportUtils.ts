import type { MemoryEntry, MemorySource } from '../services/memoryService';

export const WESAI_MEMORY_EXPORT_FORMAT = 'wesai-memory' as const;
export const WESAI_MEMORY_EXPORT_VERSION = 1 as const;

const MAX_EXPORT_MEMORIES = 100;
const MAX_MEMORY_CONTENT_LEN = 2000;
const MAX_SUMMARY_LEN = 4000;
const MAX_INSTRUCTION_LEN = 8000;

export interface ExportedMemoryItem {
  content: string;
  source: MemorySource;
  createdAt: number;
  updatedAt: number;
}

export interface WesAiMemoryExport {
  format: typeof WESAI_MEMORY_EXPORT_FORMAT;
  version: typeof WESAI_MEMORY_EXPORT_VERSION;
  exportedAt: string;
  app: 'WesAI';
  enabled: boolean;
  summary: string;
  customInstruction: string;
  memories: ExportedMemoryItem[];
}

export interface BuildMemoryExportInput {
  memories: readonly MemoryEntry[];
  enabled?: boolean;
  summary?: string;
  customInstruction?: string;
  exportedAt?: string;
}

function normalizeSource(raw: unknown): MemorySource {
  return raw === 'import' || raw === 'chat' ? raw : 'manual';
}

function normalizeTimestamp(raw: unknown, fallback: number): number {
  return typeof raw === 'number' && Number.isFinite(raw) && raw > 0 ? Math.round(raw) : fallback;
}

/**
 * Builds a portable, PII-free WesAI memory export payload (JSON-serializable).
 */
export function buildWesAiMemoryExport(input: BuildMemoryExportInput): WesAiMemoryExport {
  const now = Date.now();
  const cleanMemories: ExportedMemoryItem[] = [];
  const seen = new Set<string>();

  for (const entry of input.memories) {
    if (!entry || typeof entry.content !== 'string') continue;
    const content = entry.content.trim().slice(0, MAX_MEMORY_CONTENT_LEN);
    if (!content) continue;
    const key = content.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);

    const createdAt = normalizeTimestamp(entry.createdAt, now);
    const updatedAt = normalizeTimestamp(entry.updatedAt, createdAt);
    cleanMemories.push({
      content,
      source: normalizeSource(entry.source),
      createdAt,
      updatedAt,
    });

    if (cleanMemories.length >= MAX_EXPORT_MEMORIES) break;
  }

  return {
    format: WESAI_MEMORY_EXPORT_FORMAT,
    version: WESAI_MEMORY_EXPORT_VERSION,
    exportedAt: input.exportedAt || new Date(now).toISOString(),
    app: 'WesAI',
    enabled: input.enabled ?? true,
    summary: (input.summary ?? '').trim().slice(0, MAX_SUMMARY_LEN),
    customInstruction: (input.customInstruction ?? '').trim().slice(0, MAX_INSTRUCTION_LEN),
    memories: cleanMemories,
  };
}

/**
 * Formats memories as clean bullet notes suitable for copying or pasting into another assistant.
 */
export function formatMemoriesAsBullets(input: {
  memories: readonly MemoryEntry[];
  summary?: string;
  customInstruction?: string;
}): string {
  const blocks: string[] = [];
  const summary = (input.summary ?? '').trim();
  const customInstruction = (input.customInstruction ?? '').trim();
  const items = input.memories
    .map((m) => m.content.trim())
    .filter(Boolean);

  if (summary) {
    blocks.push(`# WesAI Memory Summary\n${summary}`);
  }
  if (items.length > 0) {
    blocks.push(`# Saved Memories\n${items.map((line) => `- ${line}`).join('\n')}`);
  }
  if (customInstruction) {
    blocks.push(`# Instructions for WesAI\n${customInstruction}`);
  }
  return blocks.join('\n\n');
}

/**
 * Detects and parses a WesAI memory export JSON string for round-trip restore/import.
 * Returns null if the JSON is not a valid WesAI memory export file.
 */
export function parseWesAiMemoryExportJson(rawText: string): {
  memories: ExportedMemoryItem[];
  summary: string;
  customInstruction: string;
  enabled: boolean;
} | null {
  let parsed: any;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return null;
  }

  if (!parsed || typeof parsed !== 'object' || parsed.format !== WESAI_MEMORY_EXPORT_FORMAT) {
    return null;
  }
  if (!Array.isArray(parsed.memories)) {
    return null;
  }

  const now = Date.now();
  const seen = new Set<string>();
  const memories: ExportedMemoryItem[] = [];

  for (const item of parsed.memories) {
    const rawContent = typeof item === 'string' ? item : item?.content;
    if (typeof rawContent !== 'string') continue;
    const content = rawContent.trim().slice(0, MAX_MEMORY_CONTENT_LEN);
    if (!content) continue;
    const key = content.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);

    const createdAt = normalizeTimestamp(item?.createdAt, now);
    const updatedAt = normalizeTimestamp(item?.updatedAt, createdAt);
    memories.push({
      content,
      source: normalizeSource(item?.source),
      createdAt,
      updatedAt,
    });
    if (memories.length >= 60) break;
  }

  return {
    memories,
    summary: typeof parsed.summary === 'string' ? parsed.summary.trim().slice(0, MAX_SUMMARY_LEN) : '',
    customInstruction:
      typeof parsed.customInstruction === 'string'
        ? parsed.customInstruction.trim().slice(0, MAX_INSTRUCTION_LEN)
        : '',
    enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : true,
  };
}

export function getMemoryExportFilename(date: Date = new Date()): string {
  return `wesai-memory-${date.toISOString().slice(0, 10)}.json`;
}

export function downloadWesAiMemoryExport(payload: WesAiMemoryExport): string {
  const filename = getMemoryExportFilename();
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  return filename;
}
