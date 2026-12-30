import { randomUUID } from 'node:crypto';
import express from 'express';
import { FALLBACK_MODELS, TEXT_MODEL } from '../config';
import {
  classifyGeminiFailure,
  parseGeminiError,
  type GeminiCore,
} from '../geminiCore';
import type { AuthAndQuotaService } from '../authAndQuota';
import {
  BACKGROUND_JOB_TTL_MS,
  MAX_STORED_JOBS,
  buildBackgroundJobPrompts,
  cleanBackgroundJobOutput,
  validateBackgroundJobRequest,
  type BackgroundJobPreset,
  type BackgroundJobStatus,
  type SanitizedBackgroundJobInput,
} from '../../utils/backgroundJobUtils';
import {
  resolveGeminiModelChain,
  stripUnsupportedModelConfig,
} from '../../utils/geminiModelRouting';
import { recordGeminiCall } from '../../utils/adminTelemetry';
import { applyQuotaHeaders } from '../../utils/userQuota';
import type { QuotaSyncIdentity } from '../../utils/userFirestoreQuota';

interface ServerBackgroundJob {
  id: string;
  title: string;
  prompt: string;
  preset: BackgroundJobPreset;
  artifactKind: 'html' | 'markdown';
  suggestedFileName: string;
  status: BackgroundJobStatus;
  createdAt: number;
  runAt: number;
  startedAt?: number;
  completedAt?: number;
  projectId?: string;
  projectName?: string;
  projectContext?: string;
  preferredModel?: string;
  ownerKey?: string;
  ownerUid?: string;
  ownerBearerToken?: string;
  ownerIsAdmin?: boolean;
  ownerIsAdminApiKey?: boolean;
  result?: string;
  model?: string;
  error?: string;
}

const MAX_ACTIVE_JOBS_PER_OWNER = 5;
const MAX_ADMIN_STORED_JOBS = MAX_STORED_JOBS * 2;

export function createJobRouter(
  geminiCore: GeminiCore,
  authQuota: AuthAndQuotaService
): express.Router {
  const router = express.Router();
  const { geminiKeyPool, getConfiguredClientBundles, getEffectivePinnedGeminiModel } = geminiCore;
  const { resolveRequestIdentity, userQuotaStore, quotaSync } = authQuota;

  const backgroundJobs = new Map<string, ServerBackgroundJob>();
  const backgroundJobTimers = new Map<string, ReturnType<typeof setTimeout>>();
  const backgroundJobAbortControllers = new Map<string, AbortController>();
  const backgroundJobQueue: string[] = [];
  let isBackgroundRunnerBusy = false;

  const serializeBackgroundJob = (job: ServerBackgroundJob) => ({
    id: job.id,
    title: job.title,
    prompt: job.prompt,
    preset: job.preset,
    artifactKind: job.artifactKind,
    suggestedFileName: job.suggestedFileName,
    status: job.status,
    createdAt: job.createdAt,
    runAt: job.runAt,
    startedAt: job.startedAt,
    completedAt: job.completedAt,
    projectId: job.projectId,
    projectName: job.projectName,
    result: job.result,
    model: job.model,
    error: job.error,
  });

  const isAuthorizedForJob = (
    job: ServerBackgroundJob,
    identity: QuotaSyncIdentity
  ): boolean => {
    if (identity.isAdmin) return true;
    return Boolean(job.ownerKey && job.ownerKey === identity.key);
  };

  const pruneBackgroundJobs = (reserveSlot = false) => {
    const now = Date.now();
    for (const [id, job] of backgroundJobs.entries()) {
      const isTerminal =
        job.status === 'completed' || job.status === 'failed' || job.status === 'cancelled';
      if (isTerminal && now - (job.completedAt ?? job.createdAt) > BACKGROUND_JOB_TTL_MS) {
        backgroundJobs.delete(id);
      }
    }
    const targetSize = reserveSlot ? MAX_STORED_JOBS - 1 : MAX_STORED_JOBS;
    for (const [id, job] of backgroundJobs.entries()) {
      if (backgroundJobs.size <= targetSize) break;
      if (job.status === 'completed' || job.status === 'failed' || job.status === 'cancelled') {
        backgroundJobs.delete(id);
      }
    }
  };

  const processBackgroundQueue = async () => {
    if (isBackgroundRunnerBusy) return;
    const nextId = backgroundJobQueue.shift();
    if (!nextId) return;

    const job = backgroundJobs.get(nextId);
    if (!job || job.status === 'cancelled') {
      queueMicrotask(processBackgroundQueue);
      return;
    }

    isBackgroundRunnerBusy = true;
    const abortController = new AbortController();
    backgroundJobAbortControllers.set(job.id, abortController);
    job.status = 'running';
    job.startedAt = Date.now();

    try {
      const bundles = getConfiguredClientBundles();
      const bundleBySlot = new Map(bundles.map((b) => [b.slot.slotId, b]));
      const input: SanitizedBackgroundJobInput = {
        title: job.title,
        prompt: job.prompt,
        preset: job.preset,
        delayMs: 0,
        projectId: job.projectId,
        projectName: job.projectName,
        projectContext: job.projectContext,
        preferredModel: job.preferredModel,
      };
      const { systemInstruction, prompt, artifactKind } = buildBackgroundJobPrompts(input);
      const { models: modelsToTry } = resolveGeminiModelChain({
        defaultModelForMode: TEXT_MODEL,
        pinnedModel: getEffectivePinnedGeminiModel(job.preferredModel),
        fallbackModels: FALLBACK_MODELS,
        supportsFallback: true,
      });
      const attempts = geminiKeyPool.planAttempts(
        bundles.map((b) => b.slot),
        modelsToTry
      );

      let finalOutput = '';
      let usedModel = '';
      let lastError: any = null;

      for (const attempt of attempts) {
        if (abortController.signal.aborted) break;
        const attemptStart = Date.now();
        const bundle = bundleBySlot.get(attempt.slot.slotId) ?? bundles[0];
        try {
          const response = await bundle.ai.models.generateContent({
            model: attempt.model,
            contents: prompt,
            config: stripUnsupportedModelConfig(attempt.model, {
              systemInstruction,
              temperature: artifactKind === 'html' ? 0.35 : 0.45,
            }),
          });
          geminiKeyPool.recordSuccess(attempt.slot.slotId, attempt.model);
          const u = (response as any)?.usageMetadata;
          recordGeminiCall({
            endpoint: 'job:background',
            model: attempt.model,
            ok: true,
            statusCode: 200,
            latencyMs: Date.now() - attemptStart,
            inputTokens: Number(u?.promptTokenCount) || 0,
            outputTokens: Number(u?.candidatesTokenCount) || 0,
            totalTokens: Number(u?.totalTokenCount) || 0,
          });
          if (job.ownerKey) {
            quotaSync.recordTokensAndPersist(
              {
                key: job.ownerKey,
                uid: job.ownerUid,
                bearerToken: job.ownerBearerToken,
                isAdmin: Boolean(job.ownerIsAdmin),
                isAdminApiKey: job.ownerIsAdminApiKey,
              },
              Number(u?.totalTokenCount) || 0
            );
          }
          const cleaned = cleanBackgroundJobOutput(response.text || '', artifactKind);
          if (cleaned) {
            finalOutput = cleaned;
            usedModel = attempt.model;
            break;
          }
        } catch (err: any) {
          lastError = err;
          const parsedMsg = parseGeminiError(err);
          const { isQuota, isAuthOrBilling } = classifyGeminiFailure(err, parsedMsg);
          geminiKeyPool.recordFailure({
            slotId: attempt.slot.slotId,
            model: attempt.model,
            isQuotaError: isQuota,
            isAuthOrBillingError: isAuthOrBilling,
            errorSummary: parsedMsg,
          });
          recordGeminiCall({
            endpoint: 'job:background',
            model: attempt.model,
            ok: false,
            statusCode: typeof err?.status === 'number' ? err.status : isQuota ? 429 : 500,
            latencyMs: Date.now() - attemptStart,
            isQuotaError: isQuota,
            errorSummary: parsedMsg,
          });
        }
      }

      if (abortController.signal.aborted) {
        job.status = 'cancelled';
        job.completedAt = Date.now();
      } else if (!finalOutput) {
        job.status = 'failed';
        job.completedAt = Date.now();
        job.error = lastError
          ? parseGeminiError(lastError)
          : 'Background task returned empty output.';
      } else {
        job.status = 'completed';
        job.completedAt = Date.now();
        job.result = finalOutput;
        job.model = usedModel;
      }
    } catch (err: any) {
      job.status = abortController.signal.aborted ? 'cancelled' : 'failed';
      job.completedAt = Date.now();
      if (!abortController.signal.aborted) {
        job.error = parseGeminiError(err);
      }
    } finally {
      // Clear retained bearer token once background task finishes
      job.ownerBearerToken = undefined;
      backgroundJobAbortControllers.delete(job.id);
      isBackgroundRunnerBusy = false;
      pruneBackgroundJobs();
      if (backgroundJobQueue.length > 0) {
        queueMicrotask(processBackgroundQueue);
      }
    }
  };

  const enqueueBackgroundJob = (jobId: string) => {
    const job = backgroundJobs.get(jobId);
    if (!job || job.status === 'cancelled') return;
    job.status = 'queued';
    if (!backgroundJobQueue.includes(jobId)) {
      backgroundJobQueue.push(jobId);
    }
    void processBackgroundQueue();
  };

  router.post('/', async (req, res) => {
    const validated = validateBackgroundJobRequest(req.body);
    if (validated.ok === false) {
      res.status(400).json({ error: validated.error });
      return;
    }

    const identity = await resolveRequestIdentity(req);
    pruneBackgroundJobs(true);

    if (!identity.isAdmin) {
      let activeForOwner = 0;
      for (const existing of backgroundJobs.values()) {
        const isActive =
          existing.status === 'scheduled' ||
          existing.status === 'queued' ||
          existing.status === 'running';
        if (isActive && existing.ownerKey === identity.key) {
          activeForOwner += 1;
        }
      }
      if (activeForOwner >= MAX_ACTIVE_JOBS_PER_OWNER) {
        res.status(429).json({
          error:
            'You already have several background tasks queued or running. Please wait for one to finish.',
        });
        return;
      }
      if (backgroundJobs.size >= MAX_STORED_JOBS) {
        res.status(429).json({
          error: 'The background task queue is full. Please try again later.',
        });
        return;
      }
    } else if (backgroundJobs.size >= MAX_ADMIN_STORED_JOBS) {
      res.status(429).json({
        error:
          'The background task queue has reached its safety limit. Please wait for active tasks to finish.',
      });
      return;
    }

    await quotaSync.ensureHydrated(identity);
    const quotaDecision = userQuotaStore.checkAndConsume(identity, 'chat');
    applyQuotaHeaders(res, quotaDecision.snapshot, 'chat');
    if (!quotaDecision.allowed) {
      res.setHeader('Retry-After', String(quotaDecision.snapshot.secondsUntilReset));
      res.status(429).json({
        error: quotaDecision.message || 'Daily usage quota reached.',
        code: 'USER_QUOTA_EXCEEDED',
        quota: quotaDecision.snapshot,
      });
      return;
    }
    quotaSync.schedulePersist(identity);

    const data = validated.data;
    const { artifactKind, suggestedFileName } = buildBackgroundJobPrompts(data);
    const id = `job_${randomUUID()}`;
    const now = Date.now();
    const runAt = now + data.delayMs;

    const job: ServerBackgroundJob = {
      id,
      title: data.title,
      prompt: data.prompt,
      preset: data.preset,
      artifactKind,
      suggestedFileName,
      status: data.delayMs > 0 ? 'scheduled' : 'queued',
      createdAt: now,
      runAt,
      projectId: data.projectId,
      projectName: data.projectName,
      projectContext: data.projectContext,
      preferredModel: data.preferredModel,
      ownerKey: identity.key,
      ownerUid: identity.uid,
      ownerBearerToken: identity.bearerToken,
      ownerIsAdmin: identity.isAdmin,
      ownerIsAdminApiKey: identity.isAdminApiKey,
    };

    backgroundJobs.set(id, job);

    if (data.delayMs > 0) {
      const timer = setTimeout(() => {
        backgroundJobTimers.delete(id);
        enqueueBackgroundJob(id);
      }, data.delayMs);
      backgroundJobTimers.set(id, timer);
    } else {
      enqueueBackgroundJob(id);
    }

    res.status(202).json({ job: serializeBackgroundJob(job) });
  });

  // Owner- or admin-scoped job read (prevents cross-user prompt/output access)
  router.get('/:id', async (req, res) => {
    pruneBackgroundJobs();
    const id = typeof req.params.id === 'string' ? req.params.id.trim() : '';
    const job = backgroundJobs.get(id);
    if (!job) {
      res.status(404).json({ error: 'Background task not found or expired.' });
      return;
    }
    const identity = await resolveRequestIdentity(req);
    if (!isAuthorizedForJob(job, identity)) {
      res.status(404).json({ error: 'Background task not found or expired.' });
      return;
    }
    res.json({ job: serializeBackgroundJob(job) });
  });

  // Owner- or admin-scoped job cancellation
  router.post('/:id/cancel', async (req, res) => {
    const id = typeof req.params.id === 'string' ? req.params.id.trim() : '';
    const job = backgroundJobs.get(id);
    if (!job) {
      res.status(404).json({ error: 'Background task not found.' });
      return;
    }
    const identity = await resolveRequestIdentity(req);
    if (!isAuthorizedForJob(job, identity)) {
      res.status(404).json({ error: 'Background task not found.' });
      return;
    }

    const timer = backgroundJobTimers.get(id);
    if (timer) {
      clearTimeout(timer);
      backgroundJobTimers.delete(id);
    }

    const idx = backgroundJobQueue.indexOf(id);
    if (idx >= 0) backgroundJobQueue.splice(idx, 1);

    const controller = backgroundJobAbortControllers.get(id);
    if (controller) controller.abort();

    if (job.status === 'scheduled' || job.status === 'queued' || job.status === 'running') {
      job.status = 'cancelled';
      job.completedAt = Date.now();
      job.ownerBearerToken = undefined;
    }

    res.json({ job: serializeBackgroundJob(job) });
  });

  return router;
}
