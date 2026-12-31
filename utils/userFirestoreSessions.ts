import { randomUUID } from 'node:crypto';
import {
  FirestoreUserContextError,
  decodeFirestoreFields,
} from './userFirestoreContext';

export type AllowedCloudMode =
  | 'chat'
  | 'image'
  | 'video'
  | 'thinking'
  | 'search'
  | 'fast'
  | 'live';

const ALLOWED_MODES = new Set<AllowedCloudMode>([
  'chat',
  'image',
  'video',
  'thinking',
  'search',
  'fast',
  'live',
]);

export const FIRESTORE_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;
export const MAX_SESSION_TITLE_LEN = 120;
export const MAX_MESSAGE_CONTENT_LEN = 100_000;

export interface CloudSessionSummary {
  id: string;
  title: string;
  mode: AllowedCloudMode;
  projectId?: string;
  tags: string[];
  createdAt: number;
  updatedAt: number;
}

export interface CloudSessionMessage {
  id: string;
  sessionId: string;
  role: 'user' | 'model' | 'system';
  type: 'text' | 'image' | 'error';
  content: string;
  timestamp: number;
}

export function isValidFirestoreDocId(value: unknown): value is string {
  return typeof value === 'string' && FIRESTORE_ID_REGEX.test(value);
}

export function normalizeCloudMode(mode: unknown): AllowedCloudMode {
  return typeof mode === 'string' && ALLOWED_MODES.has(mode as AllowedCloudMode)
    ? (mode as AllowedCloudMode)
    : 'chat';
}

export function deriveSessionTitleFromPrompt(prompt: string): string {
  const cleaned = prompt
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return 'VS Code Chat';
  if (cleaned.length <= 56) return cleaned;
  return `${cleaned.slice(0, 53).trimEnd()}...`;
}

function sanitizeTitle(title: unknown, fallback = 'VS Code Chat'): string {
  if (typeof title !== 'string') return fallback;
  const trimmed = title.replace(/\s+/g, ' ').trim();
  if (!trimmed) return fallback;
  return trimmed.slice(0, MAX_SESSION_TITLE_LEN);
}

function sanitizeTags(rawTags: unknown): string[] {
  if (!Array.isArray(rawTags)) return [];
  const out: string[] = [];
  for (const item of rawTags) {
    if (typeof item !== 'string') continue;
    const slug = item.trim().toLowerCase().slice(0, 24);
    if (slug && !out.includes(slug)) {
      out.push(slug);
    }
    if (out.length >= 5) break;
  }
  return out;
}

function toTimestampMs(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim()) {
    const asNum = Number(value);
    if (Number.isFinite(asNum)) return asNum;
    const asDate = Date.parse(value);
    if (Number.isFinite(asDate)) return asDate;
  }
  return 0;
}

function extractDocId(docName: unknown): string {
  if (typeof docName !== 'string') return '';
  const parts = docName.split('/');
  return parts[parts.length - 1] || '';
}

function encodeFirestoreValue(value: unknown): Record<string, unknown> {
  if (value === null || value === undefined) return { nullValue: null };
  if (typeof value === 'boolean') return { booleanValue: value };
  if (typeof value === 'number') {
    if (Number.isInteger(value)) {
      return { integerValue: String(value) };
    }
    return { doubleValue: value };
  }
  if (typeof value === 'string') return { stringValue: value };
  if (Array.isArray(value)) {
    return {
      arrayValue: {
        values: value.map((item) => encodeFirestoreValue(item)),
      },
    };
  }
  if (typeof value === 'object') {
    const fields: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (v !== undefined) {
        fields[k] = encodeFirestoreValue(v);
      }
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(value) };
}

function encodeFirestoreFields(obj: Record<string, unknown>): Record<string, unknown> {
  const fields: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      fields[k] = encodeFirestoreValue(v);
    }
  }
  return fields;
}

function buildDatabaseRoot(projectId: string, firestoreDatabaseId: string): string {
  return `projects/${projectId}/databases/${firestoreDatabaseId}/documents`;
}

function buildFirestoreBaseUrl(projectId: string, firestoreDatabaseId: string): string {
  return `https://firestore.googleapis.com/v1/${buildDatabaseRoot(projectId, firestoreDatabaseId)}`;
}

async function runUserScopedQuery(params: {
  baseUrl: string;
  parentRelativePath: string;
  collectionId: string;
  uid: string;
  idToken: string;
  limit: number;
  orderByField?: string;
  orderByDirection?: 'ASCENDING' | 'DESCENDING';
  fetchFn: typeof fetch;
}): Promise<Array<{ id: string; data: Record<string, any> }>> {
  const parentPath = params.parentRelativePath
    ? `${params.baseUrl}/${params.parentRelativePath}:runQuery`
    : `${params.baseUrl}:runQuery`;

  const resp = await params.fetchFn(parentPath, {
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
        ...(params.orderByField
          ? {
              orderBy: [
                {
                  field: { fieldPath: params.orderByField },
                  direction: params.orderByDirection ?? 'DESCENDING',
                },
              ],
            }
          : {}),
        limit: params.limit,
      },
    }),
  });

  if (resp.status === 401 || resp.status === 403) {
    throw new FirestoreUserContextError(
      'Firebase authentication expired or lacks Firestore permission.',
      resp.status
    );
  }
  if (!resp.ok) {
    throw new FirestoreUserContextError(
      `Firestore ${params.collectionId} query failed (${resp.status}).`,
      502
    );
  }

  const rows = (await resp.json()) as any[];
  if (!Array.isArray(rows)) return [];

  const docs: Array<{ id: string; data: Record<string, any> }> = [];
  for (const row of rows) {
    const doc = row?.document;
    if (!doc) continue;
    const id = extractDocId(doc.name);
    if (!id) continue;
    docs.push({
      id,
      data: decodeFirestoreFields(doc.fields),
    });
  }
  return docs;
}

export async function listUserFirestoreSessions(params: {
  idToken: string;
  uid: string;
  projectId: string;
  firestoreDatabaseId: string;
  limit?: number;
  fetchFn?: typeof fetch;
}): Promise<CloudSessionSummary[]> {
  const fetchFn = params.fetchFn ?? fetch;
  const maxSessions = Math.max(1, Math.min(50, params.limit ?? 25));
  const baseUrl = buildFirestoreBaseUrl(params.projectId, params.firestoreDatabaseId);

  const docs = await runUserScopedQuery({
    baseUrl,
    parentRelativePath: `users/${encodeURIComponent(params.uid)}`,
    collectionId: 'sessions',
    uid: params.uid,
    idToken: params.idToken,
    limit: 50,
    orderByField: 'updatedAt',
    orderByDirection: 'DESCENDING',
    fetchFn,
  });

  const sessions: CloudSessionSummary[] = [];
  for (const doc of docs) {
    if (Boolean(doc.data.archived)) continue;
    const projectIdVal = isValidFirestoreDocId(doc.data.projectId) ? doc.data.projectId : undefined;
    sessions.push({
      id: doc.id,
      title: sanitizeTitle(doc.data.title, 'New Conversation'),
      mode: normalizeCloudMode(doc.data.mode),
      ...(projectIdVal ? { projectId: projectIdVal } : {}),
      tags: sanitizeTags(doc.data.tags),
      createdAt: toTimestampMs(doc.data.createdAt),
      updatedAt: toTimestampMs(doc.data.updatedAt),
    });
  }

  sessions.sort((a, b) => b.updatedAt - a.updatedAt);
  return sessions.slice(0, maxSessions);
}

export async function listUserFirestoreSessionMessages(params: {
  idToken: string;
  uid: string;
  sessionId: string;
  projectId: string;
  firestoreDatabaseId: string;
  limit?: number;
  fetchFn?: typeof fetch;
}): Promise<CloudSessionMessage[]> {
  if (!isValidFirestoreDocId(params.sessionId)) {
    throw new FirestoreUserContextError('Invalid session ID.', 400);
  }
  const fetchFn = params.fetchFn ?? fetch;
  const maxMessages = Math.max(1, Math.min(200, params.limit ?? 100));
  const baseUrl = buildFirestoreBaseUrl(params.projectId, params.firestoreDatabaseId);

  const docs = await runUserScopedQuery({
    baseUrl,
    parentRelativePath: `users/${encodeURIComponent(params.uid)}/sessions/${encodeURIComponent(
      params.sessionId
    )}`,
    collectionId: 'messages',
    uid: params.uid,
    idToken: params.idToken,
    limit: maxMessages,
    orderByField: 'timestamp',
    orderByDirection: 'DESCENDING',
    fetchFn,
  });

  const messages: CloudSessionMessage[] = [];
  for (const doc of docs) {
    const rawRole = doc.data.role;
    const role: CloudSessionMessage['role'] =
      rawRole === 'user' || rawRole === 'model' || rawRole === 'system' ? rawRole : 'model';
    const rawType = doc.data.type;
    const type: CloudSessionMessage['type'] =
      rawType === 'text' || rawType === 'image' || rawType === 'error' ? rawType : 'text';
    messages.push({
      id: doc.id,
      sessionId: params.sessionId,
      role,
      type,
      content: typeof doc.data.content === 'string' ? doc.data.content : '',
      timestamp: toTimestampMs(doc.data.timestamp) || toTimestampMs(doc.data.createdAt),
    });
  }

  messages.sort((a, b) => a.timestamp - b.timestamp);
  return messages;
}

export interface SaveFirestoreChatTurnParams {
  idToken: string;
  uid: string;
  projectId: string;
  firestoreDatabaseId: string;
  sessionId?: string;
  title?: string;
  mode?: unknown;
  projectIdValue?: string;
  userMessage: string;
  assistantMessage: string;
  timestamp?: number;
  fetchFn?: typeof fetch;
}

export interface SaveFirestoreChatTurnResult {
  session: CloudSessionSummary;
  userMessageId: string;
  assistantMessageId: string;
  createdSession: boolean;
}

export async function saveUserFirestoreChatTurn(
  params: SaveFirestoreChatTurnParams
): Promise<SaveFirestoreChatTurnResult> {
  const fetchFn = params.fetchFn ?? fetch;
  const sessionId =
    params.sessionId && isValidFirestoreDocId(params.sessionId)
      ? params.sessionId
      : `vsc_${randomUUID().replace(/-/g, '').slice(0, 20)}`;

  const mode = normalizeCloudMode(params.mode);
  const safeUserContent = params.userMessage.slice(0, MAX_MESSAGE_CONTENT_LEN);
  const safeAssistantContent = params.assistantMessage.slice(0, MAX_MESSAGE_CONTENT_LEN);
  const cleanProjectId =
    params.projectIdValue && isValidFirestoreDocId(params.projectIdValue)
      ? params.projectIdValue
      : undefined;

  const dbRoot = buildDatabaseRoot(params.projectId, params.firestoreDatabaseId);
  const baseUrl = `https://firestore.googleapis.com/v1/${dbRoot}`;
  const sessionDocPath = `${dbRoot}/users/${encodeURIComponent(
    params.uid
  )}/sessions/${encodeURIComponent(sessionId)}`;

  // Single read determines whether to run isValidSessionCreate or isValidSessionUpdate rules
  const existingResp = await fetchFn(`${baseUrl}/users/${encodeURIComponent(params.uid)}/sessions/${encodeURIComponent(sessionId)}`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${params.idToken}`,
    },
  });

  if (existingResp.status === 401 || existingResp.status === 403) {
    throw new FirestoreUserContextError(
      'Firebase authentication expired or lacks permission to save chat history.',
      existingResp.status
    );
  }
  if (!existingResp.ok && existingResp.status !== 404) {
    throw new FirestoreUserContextError(
      `Unable to check cloud chat session (${existingResp.status}).`,
      502
    );
  }

  let isCreate = existingResp.status === 404;
  let existingTitle = '';
  let existingTags: string[] = [];
  let existingCreatedAt = 0;

  if (existingResp.ok) {
    const existingDoc = (await existingResp.json().catch(() => null)) as {
      fields?: Record<string, any>;
    } | null;
    if (existingDoc?.fields) {
      isCreate = false;
      const decoded = decodeFirestoreFields(existingDoc.fields);
      existingTitle = sanitizeTitle(decoded.title, 'New Conversation');
      existingTags = sanitizeTags(decoded.tags);
      existingCreatedAt = toTimestampMs(decoded.createdAt);
    }
  }

  const nowTs =
    typeof params.timestamp === 'number' && Number.isFinite(params.timestamp) && params.timestamp >= 0
      ? Math.floor(params.timestamp)
      : Date.now();

  const desiredTitle = params.title
    ? sanitizeTitle(params.title)
    : deriveSessionTitleFromPrompt(safeUserContent);

  const sessionWrite: Record<string, unknown> = isCreate
    ? {
        currentDocument: { exists: false },
        update: {
          name: sessionDocPath,
          fields: encodeFirestoreFields({
            id: sessionId,
            userId: params.uid,
            title: desiredTitle,
            mode,
            pinned: false,
            archived: false,
            tags: ['vscode'],
            ...(cleanProjectId ? { projectId: cleanProjectId } : {}),
          }),
        },
        updateTransforms: [
          { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
          { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
        ],
      }
    : (() => {
        const shouldUpdateTitle =
          !existingTitle || existingTitle === 'New Conversation' || existingTitle === 'VS Code Chat';
        const resolvedTitle = shouldUpdateTitle ? desiredTitle : existingTitle;
        const updateFields: Record<string, unknown> = {
          mode,
          title: resolvedTitle,
          ...(cleanProjectId ? { projectId: cleanProjectId } : {}),
        };
        const fieldPaths = ['mode', 'title'];
        if (cleanProjectId) fieldPaths.push('projectId');
        return {
          currentDocument: { exists: true },
          updateMask: { fieldPaths },
          update: {
            name: sessionDocPath,
            fields: encodeFirestoreFields(updateFields),
          },
          updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
        };
      })();

  const userMessageId = `vsc_u_${randomUUID().replace(/-/g, '').slice(0, 16)}`;
  const assistantMessageId = `vsc_m_${randomUUID().replace(/-/g, '').slice(0, 16)}`;

  const userMsgWrite = {
    currentDocument: { exists: false },
    update: {
      name: `${sessionDocPath}/messages/${userMessageId}`,
      fields: encodeFirestoreFields({
        id: userMessageId,
        userId: params.uid,
        sessionId,
        role: 'user',
        type: 'text',
        content: safeUserContent,
        timestamp: nowTs,
      }),
    },
    updateTransforms: [
      { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
      { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
    ],
  };

  const assistantMsgWrite = {
    currentDocument: { exists: false },
    update: {
      name: `${sessionDocPath}/messages/${assistantMessageId}`,
      fields: encodeFirestoreFields({
        id: assistantMessageId,
        userId: params.uid,
        sessionId,
        role: 'model',
        type: 'text',
        content: safeAssistantContent,
        timestamp: nowTs + 1,
      }),
    },
    updateTransforms: [
      { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
      { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
    ],
  };

  const commitResp = await fetchFn(`${baseUrl}:commit`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${params.idToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      writes: [sessionWrite, userMsgWrite, assistantMsgWrite],
    }),
  });

  if (commitResp.status === 401 || commitResp.status === 403) {
    throw new FirestoreUserContextError(
      'Firebase authentication expired or lacks permission to save chat history.',
      commitResp.status
    );
  }
  if (!commitResp.ok) {
    const errText = await commitResp.text().catch(() => '');
    throw new FirestoreUserContextError(
      `Failed to commit VS Code chat turn to Firestore (${commitResp.status})${
        errText ? `: ${errText.slice(0, 140)}` : '.'
      }`,
      502
    );
  }

  const finalTitle = isCreate
    ? desiredTitle
    : !existingTitle || existingTitle === 'New Conversation' || existingTitle === 'VS Code Chat'
      ? desiredTitle
      : existingTitle;

  return {
    session: {
      id: sessionId,
      title: finalTitle,
      mode,
      ...(cleanProjectId ? { projectId: cleanProjectId } : {}),
      tags: isCreate ? ['vscode'] : existingTags,
      createdAt: isCreate ? nowTs : existingCreatedAt || nowTs,
      updatedAt: nowTs,
    },
    userMessageId,
    assistantMessageId,
    createdSession: isCreate,
  };
}
