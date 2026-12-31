import type { ArtifactItem, ArtifactKind } from '../contexts/ArtifactContext';
import type { LibraryArtifactItem, LibraryItemKind } from './artifactExtractor';
import type { LoadableTemplate } from './templateItemUtils';
import type { ExtendedTemplateCategory } from '../services/templateService';
import { isPreviewableArtifact } from './sandboxUtils';

export type PrivateArtifactKind = Exclude<ArtifactKind, 'pdf'>;

export interface PrivateArtifactRecord {
  id: string;
  userId: string;
  artifactKey: string;
  title: string;
  fileName: string;
  kind: PrivateArtifactKind;
  language: string;
  content: string;
  note?: string;
  sourceSessionId?: string;
  sourceSessionTitle?: string;
  publishedTemplateId?: string;
  projectId?: string;
  createdAt: number;
  updatedAt: number;
}

export const PRIVATE_ARTIFACT_MAX_TITLE_LEN = 160;
export const PRIVATE_ARTIFACT_MAX_FILENAME_LEN = 160;
export const PRIVATE_ARTIFACT_MAX_LANGUAGE_LEN = 32;
export const PRIVATE_ARTIFACT_MAX_NOTE_LEN = 240;
export const PRIVATE_ARTIFACT_MAX_SOURCE_SESSION_TITLE_LEN = 120;
export const PRIVATE_ARTIFACT_MAX_CONTENT_LEN = 100000;
export const PRIVATE_ARTIFACT_ID_PATTERN = /^[a-zA-Z0-9_\-]+$/;

const VALID_KINDS = new Set<PrivateArtifactKind>(['html', 'svg', 'csv', 'markdown', 'code']);

export function normalizePrivateArtifactKind(raw: unknown): PrivateArtifactKind {
  if (typeof raw === 'string' && VALID_KINDS.has(raw as PrivateArtifactKind)) {
    return raw as PrivateArtifactKind;
  }
  return 'code';
}

export function isValidPrivateArtifactId(id: unknown): id is string {
  return (
    typeof id === 'string' &&
    id.length >= 1 &&
    id.length <= 128 &&
    PRIVATE_ARTIFACT_ID_PATTERN.test(id)
  );
}

export function inferTemplateCategoryForKind(
  kind: PrivateArtifactKind,
  language: string
): ExtendedTemplateCategory {
  if (kind === 'html' || kind === 'svg') return 'dashboards';
  if (kind === 'csv') return 'data-tools';
  if (kind === 'markdown') return 'documents';
  const lower = (language || '').toLowerCase();
  if (lower === 'json' || lower === 'sql') return 'data-tools';
  return 'code';
}

export interface SanitizedPrivateArtifactPayload {
  title: string;
  fileName: string;
  kind: PrivateArtifactKind;
  language: string;
  content: string;
  note?: string;
  sourceSessionId?: string;
  sourceSessionTitle?: string;
  publishedTemplateId?: string;
  projectId?: string;
}

export function sanitizePrivateArtifactInput(input: {
  title?: string | null;
  fileName?: string | null;
  kind?: unknown;
  language?: string | null;
  content: string;
  note?: string | null;
  sourceSessionId?: string | null;
  sourceSessionTitle?: string | null;
  publishedTemplateId?: string | null;
  projectId?: string | null;
}): SanitizedPrivateArtifactPayload {
  const cleanContent = (input.content ?? '').slice(0, PRIVATE_ARTIFACT_MAX_CONTENT_LEN);
  if (!cleanContent.trim()) {
    throw new Error('Cannot save an empty artifact.');
  }

  const kind = normalizePrivateArtifactKind(input.kind);
  const rawLang = (input.language ?? '').trim().slice(0, PRIVATE_ARTIFACT_MAX_LANGUAGE_LEN);
  const language = rawLang || (kind === 'code' ? 'text' : kind);

  const fallbackExt =
    kind === 'markdown'
      ? 'md'
      : kind === 'html' || kind === 'svg' || kind === 'csv'
        ? kind
        : 'txt';

  const rawFileName = (input.fileName ?? '').trim().slice(0, PRIVATE_ARTIFACT_MAX_FILENAME_LEN);
  const rawTitle = (input.title ?? '').trim().slice(0, PRIVATE_ARTIFACT_MAX_TITLE_LEN);

  const fileName =
    rawFileName ||
    `${(rawTitle || 'saved-artifact')
      .toLowerCase()
      .replace(/[^a-z0-9._-]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'saved-artifact'}.${fallbackExt}`.slice(
      0,
      PRIVATE_ARTIFACT_MAX_FILENAME_LEN
    );

  const title = (rawTitle || fileName).slice(0, PRIVATE_ARTIFACT_MAX_TITLE_LEN);
  const note = (input.note ?? '').trim().slice(0, PRIVATE_ARTIFACT_MAX_NOTE_LEN);
  const rawSessionId = (input.sourceSessionId ?? '').trim();
  const sourceSessionId = isValidPrivateArtifactId(rawSessionId) ? rawSessionId : undefined;
  const sourceSessionTitle = (input.sourceSessionTitle ?? '')
    .trim()
    .slice(0, PRIVATE_ARTIFACT_MAX_SOURCE_SESSION_TITLE_LEN);
  const rawPublishedTemplateId = (input.publishedTemplateId ?? '').trim();
  const publishedTemplateId = isValidPrivateArtifactId(rawPublishedTemplateId)
    ? rawPublishedTemplateId
    : undefined;
  const rawProjectId = (input.projectId ?? '').trim();
  const projectId = isValidPrivateArtifactId(rawProjectId) ? rawProjectId : undefined;

  return {
    title,
    fileName,
    kind,
    language,
    content: cleanContent,
    ...(note ? { note } : {}),
    ...(sourceSessionId ? { sourceSessionId } : {}),
    ...(sourceSessionTitle ? { sourceSessionTitle } : {}),
    ...(publishedTemplateId ? { publishedTemplateId } : {}),
    ...(projectId ? { projectId } : {}),
  };
}

export function privateArtifactToArtifactItem(
  record: PrivateArtifactRecord
): ArtifactItem {
  return {
    id: `private:${record.id}`,
    privateArtifactId: record.id,
    publishedTemplateId: record.publishedTemplateId,
    ...(record.projectId ? { projectId: record.projectId } : {}),
    artifactKey: record.artifactKey,
    title: record.title || record.fileName,
    language: record.language || 'text',
    kind: record.kind,
    content: record.content,
    fileName: record.fileName,
    initialView: isPreviewableArtifact(record.content, record.language, record.fileName, record.kind)
      ? 'preview'
      : 'code',
    sessionTitle: record.sourceSessionTitle || 'Saved Private Artifact',
    timestamp: record.updatedAt,
  };
}

export interface LibraryDisplayArtifactItem extends LibraryArtifactItem {
  privateArtifactId?: string;
  publishedTemplateId?: string;
  projectId?: string;
  artifactKey?: string;
  note?: string;
  isPrivateSaved?: boolean;
}

export function privateArtifactToLibraryItem(
  record: PrivateArtifactRecord
): LibraryDisplayArtifactItem {
  return {
    id: `private:${record.id}`,
    privateArtifactId: record.id,
    publishedTemplateId: record.publishedTemplateId,
    ...(record.projectId ? { projectId: record.projectId } : {}),
    artifactKey: record.artifactKey,
    isPrivateSaved: true,
    note: record.note,
    title: record.title || record.fileName,
    language: record.language || 'text',
    kind: record.kind as LibraryItemKind,
    content: record.content,
    fileName: record.fileName,
    sessionId: record.sourceSessionId || '',
    sessionTitle: record.sourceSessionTitle || 'Saved Private Artifact',
    messageId: '',
    timestamp: record.updatedAt,
  };
}

export function privateArtifactToLoadableTemplate(
  record: PrivateArtifactRecord
): LoadableTemplate {
  const category = inferTemplateCategoryForKind(record.kind, record.language);
  const summary =
    record.note?.trim() ||
    (record.sourceSessionTitle
      ? `Saved private artifact from "${record.sourceSessionTitle}".`
      : 'Saved private artifact from your personal library.');

  return {
    id: `pa_tpl_${record.id}`,
    title: record.title || record.fileName,
    category,
    categoryLabel: 'Saved Artifact',
    fileName: record.fileName,
    summary,
    followUpHint:
      'Loaded your saved private artifact as a reusable template. Ask WesAI to customize, remix, or extend it — your saved original remains safe in Artifacts Library.',
    kind: record.kind,
    language: record.language || 'text',
    content: record.content,
    source: 'mine',
    visibility: 'private',
    updatedAt: record.updatedAt,
  };
}

export function upsertPrivateArtifactList(
  list: readonly PrivateArtifactRecord[],
  record: PrivateArtifactRecord,
  maxItems = 100
): PrivateArtifactRecord[] {
  return [record, ...list.filter((item) => item.id !== record.id)]
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
    .slice(0, maxItems);
}

export function buildCombinedSearchArtifacts(
  sessionArtifacts: readonly LibraryArtifactItem[],
  privateArtifacts: readonly PrivateArtifactRecord[]
): LibraryDisplayArtifactItem[] {
  const savedItems = privateArtifacts.map(privateArtifactToLibraryItem);
  return [...savedItems, ...sessionArtifacts].sort(
    (a, b) => (b.timestamp || 0) - (a.timestamp || 0)
  );
}

export function countPrivateArtifactsByProject(
  privateArtifacts: readonly PrivateArtifactRecord[]
): Map<string, number> {
  const counts = new Map<string, number>();
  for (const record of privateArtifacts) {
    if (record.projectId) {
      counts.set(record.projectId, (counts.get(record.projectId) ?? 0) + 1);
    }
  }
  return counts;
}

export function filterPrivateArtifactsByProject(
  privateArtifacts: readonly PrivateArtifactRecord[],
  projectFilter: string
): PrivateArtifactRecord[] {
  if (!projectFilter || projectFilter === 'all') {
    return [...privateArtifacts];
  }
  if (projectFilter === 'unassigned') {
    return privateArtifacts.filter((item) => !item.projectId);
  }
  return privateArtifacts.filter((item) => item.projectId === projectFilter);
}
