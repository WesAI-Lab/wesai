import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

export interface FirebaseRuntimeConfig {
  projectId: string;
  firestoreDatabaseId: string;
  apiKey: string;
}

export interface WorkspaceProjectRecord {
  id: string;
  name: string;
  description: string;
  instructions: string;
  notes: string;
  color: string;
  presetTags: string[];
  updatedAt: number;
}

export interface WorkspaceMemoryRecord {
  id: string;
  content: string;
  tag: string;
  contextTags: string[];
  updatedAt: number;
}

export interface UserFirestoreWorkspaceContext {
  uid: string;
  displayName?: string;
  customInstruction: string;
  memoryEnabled: boolean;
  memorySummary: string;
  projects: WorkspaceProjectRecord[];
  memories: WorkspaceMemoryRecord[];
  fetchedAt: number;
}

interface CachedWorkspaceEntry {
  data: UserFirestoreWorkspaceContext;
  expiresAt: number;
}

const UID_RE = /^[a-zA-Z0-9_-]{1,128}$/;
const MAX_CACHE_ENTRIES = 200;
const DEFAULT_CONTEXT_CACHE_TTL_MS = 60_000;
const workspaceContextCache = new Map<string, CachedWorkspaceEntry>();

export class FirestoreUserContextError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number
  ) {
    super(message);
    this.name = 'FirestoreUserContextError';
  }
}

export function clearUserFirestoreContextCache(uid?: string): void {
  if (uid) {
    workspaceContextCache.delete(uid);
  } else {
    workspaceContextCache.clear();
  }
}

export function readFirebaseRuntimeConfig(): FirebaseRuntimeConfig {
  const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  if (!existsSync(configPath)) {
    throw new FirestoreUserContextError('Firebase configuration file is missing.', 500);
  }
  const raw = JSON.parse(readFileSync(configPath, 'utf8')) as Record<string, unknown>;
  const projectId = typeof raw?.projectId === 'string' ? raw.projectId.trim() : '';
  const firestoreDatabaseId =
    typeof raw?.firestoreDatabaseId === 'string' ? raw.firestoreDatabaseId.trim() : '';
  const apiKey = typeof raw?.apiKey === 'string' ? raw.apiKey.trim() : '';

  if (!projectId || !firestoreDatabaseId || !apiKey) {
    throw new FirestoreUserContextError('Firebase configuration is incomplete.', 500);
  }

  return { projectId, firestoreDatabaseId, apiKey };
}

export function decodeFirestoreValue(value: any): unknown {
  if (!value || typeof value !== 'object') return undefined;
  if ('nullValue' in value) return null;
  if ('stringValue' in value) return String(value.stringValue);
  if ('booleanValue' in value) return Boolean(value.booleanValue);
  if ('integerValue' in value) {
    const num = Number(value.integerValue);
    return Number.isFinite(num) ? num : 0;
  }
  if ('doubleValue' in value) {
    const num = Number(value.doubleValue);
    return Number.isFinite(num) ? num : 0;
  }
  if ('timestampValue' in value) {
    const ms = Date.parse(String(value.timestampValue));
    return Number.isFinite(ms) ? ms : 0;
  }
  if ('arrayValue' in value) {
    const arr = Array.isArray(value.arrayValue?.values) ? value.arrayValue.values : [];
    return arr.map((item: unknown) => decodeFirestoreValue(item));
  }
  if ('mapValue' in value) {
    return decodeFirestoreFields(value.mapValue?.fields);
  }
  return undefined;
}

export function decodeFirestoreFields(fields: Record<string, any> | undefined): Record<string, any> {
  if (!fields || typeof fields !== 'object') return {};
  const result: Record<string, any> = {};
  for (const [key, val] of Object.entries(fields)) {
    result[key] = decodeFirestoreValue(val);
  }
  return result;
}

function docIdFromName(docName: string | undefined): string {
  if (!docName || typeof docName !== 'string') return '';
  const parts = docName.split('/');
  return parts[parts.length - 1] || '';
}

function normalizeStringArray(raw: unknown, maxItems = 5): string[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => (typeof item === 'string' ? item.trim() : ''))
    .filter(Boolean)
    .slice(0, maxItems);
}

async function runUserScopedCollectionQuery(params: {
  baseDocUrl: string;
  collectionId: string;
  uid: string;
  idToken: string;
  limitCount: number;
  fetchFn: typeof fetch;
}): Promise<Array<{ id: string; data: Record<string, any> }>> {
  const resp = await params.fetchFn(`${params.baseDocUrl}:runQuery`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${params.idToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: params.collectionId }],
        where: {
          fieldFilter: {
            field: { fieldPath: 'userId' },
            op: 'EQUAL',
            value: { stringValue: params.uid },
          },
        },
        orderBy: [{ field: { fieldPath: 'updatedAt' }, direction: 'DESCENDING' }],
        limit: params.limitCount,
      },
    }),
  });

  if (resp.status === 401 || resp.status === 403) {
    throw new FirestoreUserContextError(
      `Permission denied reading your ${params.collectionId} from Firestore.`,
      resp.status
    );
  }
  if (!resp.ok) {
    throw new FirestoreUserContextError(
      `Failed to load ${params.collectionId} from Firestore (${resp.status}).`,
      502
    );
  }

  const rows = (await resp.json().catch(() => [])) as Array<{
    document?: { name?: string; fields?: Record<string, any> };
  }>;
  if (!Array.isArray(rows)) return [];

  const docs: Array<{ id: string; data: Record<string, any> }> = [];
  for (const row of rows) {
    if (!row?.document?.fields) continue;
    const id = docIdFromName(row.document.name);
    if (!id) continue;
    docs.push({
      id,
      data: decodeFirestoreFields(row.document.fields),
    });
  }
  return docs;
}

export async function fetchUserFirestoreWorkspaceContext(params: {
  idToken: string;
  uid: string;
  projectId: string;
  firestoreDatabaseId: string;
  forceRefresh?: boolean;
  cacheTtlMs?: number;
  fetchFn?: typeof fetch;
}): Promise<UserFirestoreWorkspaceContext> {
  if (!UID_RE.test(params.uid)) {
    throw new FirestoreUserContextError('Invalid Firebase user identifier.', 400);
  }

  const now = Date.now();
  const ttlMs = params.cacheTtlMs ?? DEFAULT_CONTEXT_CACHE_TTL_MS;
  if (!params.forceRefresh && ttlMs > 0) {
    const cached = workspaceContextCache.get(params.uid);
    if (cached && cached.expiresAt > now) {
      return cached.data;
    }
  }

  const doFetch = params.fetchFn ?? fetch;
  const userDocUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    params.projectId
  )}/databases/${encodeURIComponent(
    params.firestoreDatabaseId
  )}/documents/users/${encodeURIComponent(params.uid)}`;

  const [userResp, projectRows, memoryRows] = await Promise.all([
    doFetch(userDocUrl, {
      headers: {
        Authorization: `Bearer ${params.idToken}`,
      },
    }),
    runUserScopedCollectionQuery({
      baseDocUrl: userDocUrl,
      collectionId: 'projects',
      uid: params.uid,
      idToken: params.idToken,
      limitCount: 25,
      fetchFn: doFetch,
    }),
    runUserScopedCollectionQuery({
      baseDocUrl: userDocUrl,
      collectionId: 'memories',
      uid: params.uid,
      idToken: params.idToken,
      limitCount: 50,
      fetchFn: doFetch,
    }),
  ]);

  let userData: Record<string, any> = {};
  if (userResp.status === 401 || userResp.status === 403) {
    throw new FirestoreUserContextError(
      'Permission denied reading your WesAI user profile from Firestore.',
      userResp.status
    );
  }
  if (userResp.ok) {
    const userJson = (await userResp.json().catch(() => ({}))) as {
      fields?: Record<string, any>;
    };
    userData = decodeFirestoreFields(userJson?.fields);
  } else if (userResp.status !== 404) {
    throw new FirestoreUserContextError(
      `Failed to load WesAI profile from Firestore (${userResp.status}).`,
      502
    );
  }

  const projects: WorkspaceProjectRecord[] = projectRows
    .map(({ id, data }) => ({
      id,
      name:
        typeof data.name === 'string' && data.name.trim()
          ? data.name.trim()
          : 'Untitled Project',
      description: typeof data.description === 'string' ? data.description.trim() : '',
      instructions: typeof data.instructions === 'string' ? data.instructions.trim() : '',
      notes: typeof data.notes === 'string' ? data.notes.trim() : '',
      color: typeof data.color === 'string' && data.color.trim() ? data.color.trim() : 'indigo',
      presetTags: normalizeStringArray(data.presetTags, 5),
      updatedAt: typeof data.updatedAt === 'number' ? data.updatedAt : 0,
    }))
    .sort((a, b) => b.updatedAt - a.updatedAt);

  const memories: WorkspaceMemoryRecord[] = memoryRows
    .map(({ id, data }) => ({
      id,
      content: typeof data.content === 'string' ? data.content.trim() : '',
      tag: typeof data.tag === 'string' && data.tag.trim() ? data.tag.trim() : 'Context',
      contextTags: normalizeStringArray(data.contextTags, 5),
      updatedAt: typeof data.updatedAt === 'number' ? data.updatedAt : 0,
    }))
    .filter((m) => m.content.length > 0)
    .sort((a, b) => b.updatedAt - a.updatedAt);

  const context: UserFirestoreWorkspaceContext = {
    uid: params.uid,
    displayName:
      typeof userData.displayName === 'string' && userData.displayName.trim()
        ? userData.displayName.trim()
        : undefined,
    customInstruction:
      typeof userData.customInstruction === 'string' ? userData.customInstruction.trim() : '',
    memoryEnabled:
      typeof userData.memoryEnabled === 'boolean' ? userData.memoryEnabled : true,
    memorySummary:
      typeof userData.memorySummary === 'string' ? userData.memorySummary.trim() : '',
    projects,
    memories,
    fetchedAt: now,
  };

  if (ttlMs > 0) {
    if (workspaceContextCache.size >= MAX_CACHE_ENTRIES) {
      for (const [key, entry] of workspaceContextCache) {
        if (entry.expiresAt <= now) workspaceContextCache.delete(key);
      }
      if (workspaceContextCache.size >= MAX_CACHE_ENTRIES) {
        const oldest = workspaceContextCache.keys().next().value;
        if (oldest !== undefined) workspaceContextCache.delete(oldest);
      }
    }
    workspaceContextCache.set(params.uid, {
      data: context,
      expiresAt: now + ttlMs,
    });
  }

  return context;
}

function extractSearchWords(text: string): string[] {
  return String(text || '')
    .toLowerCase()
    .split(/[^a-z0-9\-_]+/)
    .filter((w) => w.length >= 3)
    .slice(0, 24);
}

export function buildWorkspacePromptInjections(
  ctx: UserFirestoreWorkspaceContext,
  options?: {
    selectedProjectId?: string;
    messageQuery?: string;
  }
): {
  displayName?: string;
  customInstruction?: string;
  memoryContext?: string;
  projectContext?: string;
  selectedProject?: WorkspaceProjectRecord;
} {
  const selectedProjectId = String(options?.selectedProjectId || '').trim();
  const queryWords = extractSearchWords(options?.messageQuery || '');
  const selectedProject = selectedProjectId
    ? ctx.projects.find((p) => p.id === selectedProjectId)
    : undefined;

  let projectContext: string | undefined;
  if (selectedProject) {
    const parts: string[] = [`Active Project: ${selectedProject.name}`];
    if (selectedProject.description) {
      parts.push(`Description: ${selectedProject.description}`);
    }
    if (selectedProject.presetTags.length > 0) {
      parts.push(`Tags: ${selectedProject.presetTags.map((t) => `#${t}`).join(' ')}`);
    }
    if (selectedProject.instructions) {
      parts.push(`Project Instructions:\n${selectedProject.instructions.slice(0, 2500)}`);
    }
    if (selectedProject.notes) {
      parts.push(`Project Reference Notes:\n${selectedProject.notes.slice(0, 2500)}`);
    }
    const others = ctx.projects
      .filter((p) => p.id !== selectedProject.id)
      .slice(0, 8)
      .map((p) => p.name);
    if (others.length > 0) {
      parts.push(`Other Saved Projects: ${others.join(', ')}`);
    }
    projectContext = parts.join('\n\n').slice(0, 6000);
  } else if (ctx.projects.length > 0) {
    const rankedProjects = [...ctx.projects]
      .map((p, idx) => {
        let score = 0;
        if (queryWords.length > 0) {
          const haystack = `${p.name} ${p.description} ${p.instructions} ${p.notes} ${p.presetTags.join(' ')}`.toLowerCase();
          for (const word of queryWords) {
            if (haystack.includes(word)) score += 4;
          }
        }
        return { project: p, score, idx };
      })
      .sort((a, b) => b.score - a.score || a.idx - b.idx)
      .map((item) => item.project);

    const blocks: string[] = ['User Saved Workspace Projects (auto-matched from Firestore):'];
    for (const p of rankedProjects.slice(0, 10)) {
      const lines = [`## ${p.name}`];
      if (p.description) lines.push(`Description: ${p.description}`);
      if (p.presetTags.length > 0) {
        lines.push(`Tags: ${p.presetTags.map((t) => `#${t}`).join(' ')}`);
      }
      if (p.instructions) lines.push(`Instructions: ${p.instructions.slice(0, 800)}`);
      if (p.notes) lines.push(`Notes: ${p.notes.slice(0, 800)}`);
      blocks.push(lines.join('\n'));
    }
    projectContext = blocks.join('\n\n').slice(0, 6000);
  }

  let memoryContext: string | undefined;
  if (ctx.memoryEnabled && (ctx.memorySummary || ctx.memories.length > 0)) {
    const activeTagSet = new Set(
      (selectedProject?.presetTags ?? []).map((t) => t.toLowerCase())
    );
    const rankedMemories = [...ctx.memories]
      .map((m, idx) => {
        let score = 0;
        for (const tag of m.contextTags) {
          if (activeTagSet.has(tag.toLowerCase())) score += 10;
        }
        const lower = m.content.toLowerCase();
        for (const word of queryWords) {
          if (lower.includes(word)) score += 2;
        }
        return { memory: m, score, idx };
      })
      .sort((a, b) => b.score - a.score || a.idx - b.idx)
      .map((item) => item.memory);

    const blocks: string[] = [];
    if (ctx.memorySummary) {
      blocks.push(`Summary:\n${ctx.memorySummary.slice(0, 2500)}`);
    }
    if (rankedMemories.length > 0) {
      const factLines = rankedMemories.map((m) => {
        const tagPrefix =
          m.contextTags.length > 0
            ? `[${m.contextTags.map((t) => `#${t}`).join(' ')}] `
            : '';
        return `- ${tagPrefix}${m.content}`;
      });
      blocks.push(`Saved Facts:\n${factLines.join('\n')}`);
    }
    const combined = blocks.join('\n\n').slice(0, 8000);
    if (combined) memoryContext = combined;
  }

  return {
    displayName: ctx.displayName,
    customInstruction: ctx.customInstruction
      ? ctx.customInstruction.slice(0, 4000)
      : undefined,
    memoryContext,
    projectContext,
    selectedProject,
  };
}
