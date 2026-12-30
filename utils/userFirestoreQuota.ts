import {
  MAX_STORED_QUOTA_CHAT_REQUESTS,
  MAX_STORED_QUOTA_IMAGE_REQUESTS,
  MAX_STORED_QUOTA_TOKENS,
  type UserQuotaStore,
  type UserQuotaUsage,
} from './userQuota';
import {
  decodeFirestoreFields,
  readFirebaseRuntimeConfig,
  type FirebaseRuntimeConfig,
} from './userFirestoreContext';
import type { RateLimitIdentity } from './rateLimit';

const UID_RE = /^[a-zA-Z0-9_-]{1,128}$/;
const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isValidQuotaDateKey(value: unknown): value is string {
  return typeof value === 'string' && DATE_KEY_RE.test(value);
}

export function isValidQuotaUid(value: unknown): value is string {
  return typeof value === 'string' && UID_RE.test(value);
}

export function clampQuotaUsage(raw: Partial<UserQuotaUsage>): UserQuotaUsage {
  const clamp = (value: unknown, max: number): number => {
    const num = typeof value === 'number' ? value : Number(value);
    if (!Number.isFinite(num) || num <= 0) return 0;
    return Math.min(max, Math.floor(num));
  };
  return {
    chatRequests: clamp(raw.chatRequests, MAX_STORED_QUOTA_CHAT_REQUESTS),
    imageRequests: clamp(raw.imageRequests, MAX_STORED_QUOTA_IMAGE_REQUESTS),
    tokens: clamp(raw.tokens, MAX_STORED_QUOTA_TOKENS),
  };
}

function buildQuotaDocumentPath(
  projectId: string,
  firestoreDatabaseId: string,
  uid: string,
  dateKey: string
): string {
  return `projects/${projectId}/databases/${firestoreDatabaseId}/documents/users/${uid}/dailyQuotas/${dateKey}`;
}

function buildQuotaDocumentUrl(
  projectId: string,
  firestoreDatabaseId: string,
  uid: string,
  dateKey: string
): string {
  return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId
  )}/databases/${encodeURIComponent(
    firestoreDatabaseId
  )}/documents/users/${encodeURIComponent(uid)}/dailyQuotas/${encodeURIComponent(dateKey)}`;
}

function buildCommitUrl(projectId: string, firestoreDatabaseId: string): string {
  return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId
  )}/databases/${encodeURIComponent(firestoreDatabaseId)}/documents:commit`;
}

export function buildUserDailyQuotaCommitWrites(params: {
  projectId: string;
  firestoreDatabaseId: string;
  uid: string;
  dateKey: string;
  usage: UserQuotaUsage;
  isCreate: boolean;
}): Record<string, unknown>[] {
  if (!isValidQuotaUid(params.uid)) {
    throw new Error('Invalid Firebase user identifier for daily quota write.');
  }
  if (!isValidQuotaDateKey(params.dateKey)) {
    throw new Error('Invalid UTC date key for daily quota write.');
  }

  const safeUsage = clampQuotaUsage(params.usage);
  const name = buildQuotaDocumentPath(
    params.projectId,
    params.firestoreDatabaseId,
    params.uid,
    params.dateKey
  );

  if (params.isCreate) {
    return [
      {
        currentDocument: { exists: false },
        update: {
          name,
          fields: {
            dateKey: { stringValue: params.dateKey },
            userId: { stringValue: params.uid },
            chatRequests: { integerValue: String(safeUsage.chatRequests) },
            imageRequests: { integerValue: String(safeUsage.imageRequests) },
            tokens: { integerValue: String(safeUsage.tokens) },
          },
        },
        updateTransforms: [
          { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
          { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
        ],
      },
    ];
  }

  return [
    {
      currentDocument: { exists: true },
      updateMask: {
        fieldPaths: ['chatRequests', 'imageRequests', 'tokens'],
      },
      update: {
        name,
        fields: {
          chatRequests: { integerValue: String(safeUsage.chatRequests) },
          imageRequests: { integerValue: String(safeUsage.imageRequests) },
          tokens: { integerValue: String(safeUsage.tokens) },
        },
      },
      updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
    },
  ];
}

export async function fetchUserDailyQuota(params: {
  idToken: string;
  uid: string;
  dateKey: string;
  projectId: string;
  firestoreDatabaseId: string;
  fetchFn?: typeof fetch;
}): Promise<{ exists: boolean; usage: UserQuotaUsage; unauthorized?: boolean }> {
  if (!isValidQuotaUid(params.uid) || !isValidQuotaDateKey(params.dateKey)) {
    return { exists: false, usage: { chatRequests: 0, imageRequests: 0, tokens: 0 } };
  }

  const doFetch = params.fetchFn ?? fetch;
  const resp = await doFetch(
    buildQuotaDocumentUrl(
      params.projectId,
      params.firestoreDatabaseId,
      params.uid,
      params.dateKey
    ),
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${params.idToken}`,
      },
      signal: AbortSignal.timeout(5_000),
    }
  );

  if (resp.status === 404) {
    return { exists: false, usage: { chatRequests: 0, imageRequests: 0, tokens: 0 } };
  }
  if (resp.status === 401 || resp.status === 403) {
    return {
      exists: false,
      unauthorized: true,
      usage: { chatRequests: 0, imageRequests: 0, tokens: 0 },
    };
  }
  if (!resp.ok) {
    throw new Error(`Firestore daily quota fetch failed (${resp.status}).`);
  }

  const docJson = (await resp.json().catch(() => ({}))) as { fields?: Record<string, unknown> };
  const decoded = decodeFirestoreFields(docJson?.fields as Record<string, any> | undefined);
  return {
    exists: true,
    usage: clampQuotaUsage({
      chatRequests: Number(decoded.chatRequests) || 0,
      imageRequests: Number(decoded.imageRequests) || 0,
      tokens: Number(decoded.tokens) || 0,
    }),
  };
}

export async function upsertUserDailyQuota(params: {
  idToken: string;
  uid: string;
  dateKey: string;
  projectId: string;
  firestoreDatabaseId: string;
  usage: UserQuotaUsage;
  knownExists: boolean | null;
  fetchFn?: typeof fetch;
}): Promise<{ ok: boolean; exists: boolean; status?: number; remoteUsage?: UserQuotaUsage }> {
  if (!isValidQuotaUid(params.uid) || !isValidQuotaDateKey(params.dateKey)) {
    return { ok: false, exists: Boolean(params.knownExists), status: 400 };
  }

  const doFetch = params.fetchFn ?? fetch;
  let tryCreate = params.knownExists === false;
  let effectiveUsage = clampQuotaUsage(params.usage);

  // If existence is unknown, check once first so we don't blindly overwrite higher persisted counts.
  if (params.knownExists === null) {
    const existing = await fetchUserDailyQuota({
      idToken: params.idToken,
      uid: params.uid,
      dateKey: params.dateKey,
      projectId: params.projectId,
      firestoreDatabaseId: params.firestoreDatabaseId,
      fetchFn: doFetch,
    });
    if (existing.unauthorized) {
      return { ok: false, exists: false, status: 401 };
    }
    tryCreate = !existing.exists;
    if (existing.exists) {
      effectiveUsage = {
        chatRequests: Math.max(effectiveUsage.chatRequests, existing.usage.chatRequests),
        imageRequests: Math.max(effectiveUsage.imageRequests, existing.usage.imageRequests),
        tokens: Math.max(effectiveUsage.tokens, existing.usage.tokens),
      };
    }
  }

  const sendCommit = async (isCreate: boolean, usagePayload: UserQuotaUsage) => {
    const writes = buildUserDailyQuotaCommitWrites({
      projectId: params.projectId,
      firestoreDatabaseId: params.firestoreDatabaseId,
      uid: params.uid,
      dateKey: params.dateKey,
      usage: usagePayload,
      isCreate,
    });
    return doFetch(buildCommitUrl(params.projectId, params.firestoreDatabaseId), {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${params.idToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ writes }),
      signal: AbortSignal.timeout(5_000),
    });
  };

  let resp = await sendCommit(tryCreate, effectiveUsage);

  // Recover once from create/update race (400/409 FAILED_PRECONDITION or ALREADY_EXISTS).
  if (!resp.ok && (resp.status === 400 || resp.status === 404 || resp.status === 409)) {
    const refreshed = await fetchUserDailyQuota({
      idToken: params.idToken,
      uid: params.uid,
      dateKey: params.dateKey,
      projectId: params.projectId,
      firestoreDatabaseId: params.firestoreDatabaseId,
      fetchFn: doFetch,
    });
    if (refreshed.unauthorized) {
      return { ok: false, exists: tryCreate ? false : true, status: 401 };
    }
    effectiveUsage = {
      chatRequests: Math.max(effectiveUsage.chatRequests, refreshed.usage.chatRequests),
      imageRequests: Math.max(effectiveUsage.imageRequests, refreshed.usage.imageRequests),
      tokens: Math.max(effectiveUsage.tokens, refreshed.usage.tokens),
    };
    resp = await sendCommit(!refreshed.exists, effectiveUsage);
    if (resp.ok) {
      return { ok: true, exists: true, status: resp.status, remoteUsage: effectiveUsage };
    }
    return { ok: false, exists: refreshed.exists, status: resp.status };
  }

  if (!resp.ok) {
    return { ok: false, exists: tryCreate ? false : true, status: resp.status };
  }

  return { ok: true, exists: true, status: resp.status, remoteUsage: effectiveUsage };
}

export interface QuotaSyncIdentity extends RateLimitIdentity {
  uid?: string;
  bearerToken?: string;
  isAdminApiKey?: boolean;
}

export interface QuotaPersistenceCoordinatorOptions {
  quotaStore: UserQuotaStore;
  readConfig?: () => FirebaseRuntimeConfig;
  fetchFn?: typeof fetch;
  onWarning?: (message: string) => void;
  debounceMs?: number;
}

const MAX_TRACKED_SYNC_KEYS = 2_000;

/**
 * Coordinates cold-start Firestore hydration (one read per uid+dateKey) and
 * debounced non-blocking turn-end Firestore commits using each caller's own
 * verified Firebase Bearer token (zero-IAM).
 */
export function createQuotaPersistenceCoordinator(options: QuotaPersistenceCoordinatorOptions) {
  const { quotaStore } = options;
  const readConfig = options.readConfig ?? readFirebaseRuntimeConfig;
  const fetchFn = options.fetchFn ?? fetch;
  const debounceMs = Math.max(0, options.debounceMs ?? 250);
  const onWarning =
    options.onWarning ??
    ((msg: string) => {
      console.warn(
        JSON.stringify({
          ts: new Date().toISOString(),
          level: 'warn',
          event: 'quota_firestore_sync_warning',
          message: msg,
        })
      );
    });

  const hydratedKeys = new Set<string>();
  const docExistsByKey = new Map<string, boolean>();
  const inflightHydrations = new Map<string, Promise<void>>();
  const pendingFlushTimers = new Map<string, ReturnType<typeof setTimeout>>();
  const pendingTokens = new Map<string, { identity: QuotaSyncIdentity; dateKey: string }>();
  const inflightFlushes = new Map<string, Promise<void>>();

  const makeKey = (uid: string, dateKey: string) => `${uid}:${dateKey}`;

  const pruneCaches = (todayKey: string) => {
    if (hydratedKeys.size <= MAX_TRACKED_SYNC_KEYS) return;
    const suffix = `:${todayKey}`;
    for (const k of hydratedKeys) {
      if (!k.endsWith(suffix)) {
        hydratedKeys.delete(k);
        docExistsByKey.delete(k);
      }
    }
  };

  const canSyncIdentity = (
    identity: QuotaSyncIdentity
  ): identity is QuotaSyncIdentity & { uid: string; bearerToken: string } => {
    return Boolean(
      identity.uid &&
        identity.bearerToken &&
        !identity.isAdminApiKey &&
        isValidQuotaUid(identity.uid)
    );
  };

  const ensureHydrated = async (identity: QuotaSyncIdentity): Promise<void> => {
    if (!canSyncIdentity(identity)) return;
    const dateKey = quotaStore.getCurrentDateKey();
    const cacheKey = makeKey(identity.uid, dateKey);
    if (hydratedKeys.has(cacheKey) && quotaStore.hasBucket(identity, dateKey)) {
      return;
    }

    const existingPromise = inflightHydrations.get(cacheKey);
    if (existingPromise) {
      await existingPromise;
      return;
    }

    const hydrationTask = (async () => {
      try {
        const fbConfig = readConfig();
        const remote = await fetchUserDailyQuota({
          idToken: identity.bearerToken,
          uid: identity.uid,
          dateKey,
          projectId: fbConfig.projectId,
          firestoreDatabaseId: fbConfig.firestoreDatabaseId,
          fetchFn,
        });
        if (remote.unauthorized) {
          return;
        }
        pruneCaches(dateKey);
        hydratedKeys.add(cacheKey);
        docExistsByKey.set(cacheKey, remote.exists);
        quotaStore.hydrateUsage(identity, remote.usage, {
          dateKey,
          persisted: true,
        });
      } catch (err) {
        onWarning(err instanceof Error ? err.message : String(err));
      } finally {
        inflightHydrations.delete(cacheKey);
      }
    })();

    inflightHydrations.set(cacheKey, hydrationTask);
    await hydrationTask;
  };

  const executeFlush = async (cacheKey: string, identity: QuotaSyncIdentity, dateKey: string) => {
    if (!canSyncIdentity(identity)) return;
    const usage = quotaStore.getBucketUsage(identity, dateKey);
    if (!usage) return;

    const prior = inflightFlushes.get(cacheKey);
    if (prior) {
      await prior.catch(() => {});
    }

    const task = (async () => {
      try {
        const fbConfig = readConfig();
        const latestUsage = quotaStore.getBucketUsage(identity, dateKey) ?? usage;
        const knownExists = docExistsByKey.has(cacheKey)
          ? (docExistsByKey.get(cacheKey) ?? null)
          : null;
        const result = await upsertUserDailyQuota({
          idToken: identity.bearerToken,
          uid: identity.uid,
          dateKey,
          projectId: fbConfig.projectId,
          firestoreDatabaseId: fbConfig.firestoreDatabaseId,
          usage: latestUsage,
          knownExists,
          fetchFn,
        });
        if (result.ok) {
          docExistsByKey.set(cacheKey, true);
          hydratedKeys.add(cacheKey);
          if (result.remoteUsage) {
            quotaStore.hydrateUsage(identity, result.remoteUsage, {
              dateKey,
              persisted: true,
            });
          } else {
            quotaStore.markPersisted(identity, dateKey);
          }
        } else if (result.status !== 401 && result.status !== 403) {
          onWarning(`Failed to commit daily quota (${result.status ?? 'unknown'}).`);
        }
      } catch (err) {
        onWarning(err instanceof Error ? err.message : String(err));
      } finally {
        inflightFlushes.delete(cacheKey);
      }
    })();

    inflightFlushes.set(cacheKey, task);
    await task;
  };

  const schedulePersist = (identity: QuotaSyncIdentity): void => {
    if (!canSyncIdentity(identity)) return;
    const dateKey = quotaStore.getCurrentDateKey();
    const cacheKey = makeKey(identity.uid, dateKey);
    pendingTokens.set(cacheKey, { identity, dateKey });

    if (debounceMs === 0) {
      const entry = pendingTokens.get(cacheKey);
      pendingTokens.delete(cacheKey);
      if (entry) {
        void executeFlush(cacheKey, entry.identity, entry.dateKey);
      }
      return;
    }

    const existingTimer = pendingFlushTimers.get(cacheKey);
    if (existingTimer) return;

    const timer = setTimeout(() => {
      pendingFlushTimers.delete(cacheKey);
      const entry = pendingTokens.get(cacheKey);
      pendingTokens.delete(cacheKey);
      if (entry) {
        void executeFlush(cacheKey, entry.identity, entry.dateKey);
      }
    }, debounceMs);
    timer.unref?.();
    pendingFlushTimers.set(cacheKey, timer);
  };

  const recordTokensAndPersist = (identity: QuotaSyncIdentity, totalTokens: number) => {
    const snapshot = quotaStore.recordTokens(identity, totalTokens);
    schedulePersist(identity);
    return snapshot;
  };

  const flushNow = async (identity?: QuotaSyncIdentity): Promise<void> => {
    if (identity && canSyncIdentity(identity)) {
      const dateKey = quotaStore.getCurrentDateKey();
      const cacheKey = makeKey(identity.uid, dateKey);
      const timer = pendingFlushTimers.get(cacheKey);
      if (timer) {
        clearTimeout(timer);
        pendingFlushTimers.delete(cacheKey);
      }
      pendingTokens.delete(cacheKey);
      await executeFlush(cacheKey, identity, dateKey);
      return;
    }

    const entries = Array.from(pendingTokens.entries());
    pendingTokens.clear();
    for (const [k, timer] of pendingFlushTimers.entries()) {
      clearTimeout(timer);
      pendingFlushTimers.delete(k);
    }
    await Promise.all(
      entries.map(([cacheKey, entry]) => executeFlush(cacheKey, entry.identity, entry.dateKey))
    );
  };

  return {
    ensureHydrated,
    schedulePersist,
    recordTokensAndPersist,
    flushNow,
  };
}

export type QuotaPersistenceCoordinator = ReturnType<typeof createQuotaPersistenceCoordinator>;
