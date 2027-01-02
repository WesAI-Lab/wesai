import express from 'express';
import { Type, type GenerateContentResponse } from '@google/genai';
import {
  ALLOWED_MODES,
  BASE_RETRY_DELAY_MS,
  DECISION_MODEL,
  FALLBACK_MODELS,
  IMAGE_MODEL,
  MAX_RETRIES,
  STREAMING_UPDATE_INTERVAL_MS,
  TEXT_MODEL,
} from '../config';
import {
  StreamAggregator,
  classifyGeminiFailure,
  constructChatConfig,
  convertHistoryToGeminiParts,
  createDecisionEvaluation,
  establishChatStream,
  parseGeminiError,
  prepareContentParts,
  sanitizeAttachments,
  sanitizeSkillContext,
  validateAndNormalizeQuestions,
  type DecisionInputBlock,
  type GeminiClientBundle,
  type GeminiCore,
  type IncomingMessage,
} from '../geminiCore';
import { extractBearerToken, type AuthAndQuotaService } from '../authAndQuota';
import { extractAttachmentAsText } from '../../utils/officeParser';
import {
  buildArtifactRepairPrompt,
  MAX_AUTO_REPAIR_ATTEMPTS,
  validateRepairedArtifactContent,
} from '../../utils/artifactRepairUtils';
import {
  checkAdminAuthorization,
  verifyFirebaseIdToken,
} from '../../utils/firebaseTokenVerifier';
import {
  FirestoreUserContextError,
  buildWorkspacePromptInjections,
  fetchUserFirestoreWorkspaceContext,
  readFirebaseRuntimeConfig,
} from '../../utils/userFirestoreContext';
import { recordGeminiCall } from '../../utils/adminTelemetry';
import { redactStringSecrets } from '../../utils/requestLogger';
import {
  isAbortError,
  isTransientGeminiError,
  retryWithBackoff,
  runStreamWithFallback,
  runWithConcurrency,
} from '../../utils/runtimeReliability';
import {
  buildGroqMessages,
  getGroqModel,
  isGroqConfigured,
  isGroqInCooldown,
  isGroqTextMode,
  recordGroqFailure,
  recordGroqSuccess,
  streamGroqChat,
} from '../../utils/groqClient';
import {
  buildSkillRouterPrompt,
  normalizeSkillRouteRequest,
  parseSkillRouterResponse,
} from '../../utils/skillRoutingUtils';
import {
  resolveGeminiModelChain,
  stripUnsupportedModelConfig,
} from '../../utils/geminiModelRouting';
import {
  decodeAttemptTarget,
  encodeAttemptTarget,
} from '../../utils/geminiKeyPool';
import {
  buildMemorySummaryPrompts,
  cleanGeneratedMemorySummary,
  normalizeSummaryMemories,
} from '../../utils/memorySummaryUtils';
import {
  buildMemoryCleanupPrompts,
  normalizeCleanupCandidates,
  parseAndValidateCleanupProposals,
} from '../../utils/memoryCleanupUtils';
import { looksLikeAdminApiKey } from '../../utils/adminApiKeyUtils';
import {
  recordApiKeyUsage,
  verifyAdminApiKey,
} from '../../utils/adminApiKeyServer';

export function createGeminiRouter(
  geminiCore: GeminiCore,
  authQuota: AuthAndQuotaService
): express.Router {
  const router = express.Router();
  const { geminiKeyPool, getConfiguredClientBundles, getEffectivePinnedGeminiModel } = geminiCore;
  const { enforceEndpointQuota, quotaSync } = authQuota;

  // Streaming Chat Endpoint (SSE)
  router.post('/chat/stream', async (req, res) => {
    const body = req.body ?? {};
    const newMessage = typeof body.newMessage === 'string' ? body.newMessage : '';
    const userName =
      typeof body.userName === 'string' && body.userName.trim()
        ? body.userName.trim().slice(0, 100)
        : 'Partner';
    const mode =
      typeof body.mode === 'string' && ALLOWED_MODES.has(body.mode) ? body.mode : 'chat';
    const customInstruction =
      typeof body.customInstruction === 'string' ? body.customInstruction : undefined;
    const memoryContext =
      typeof body.memoryContext === 'string' ? body.memoryContext : undefined;
    const projectContext =
      typeof body.projectContext === 'string' ? body.projectContext : undefined;
    const recallContext =
      typeof body.recallContext === 'string' ? body.recallContext : undefined;
    const artifactContext =
      typeof body.artifactContext === 'string' ? body.artifactContext : undefined;
    const skillContext = sanitizeSkillContext(body.skillContext);
    const attachments = sanitizeAttachments(body.attachments);
    const rawHistory = Array.isArray(body.history) ? body.history : [];

    if (!newMessage && attachments.length === 0) {
      res.status(400).json({ error: 'Message text or attachments are required.' });
      return;
    }

    const useFirebaseContext = body.useFirebaseContext === true;
    const requestedProjectId =
      typeof body.projectId === 'string' && body.projectId.trim()
        ? body.projectId.trim().slice(0, 128)
        : undefined;
    const preBearerToken = extractBearerToken(req);

    let effectiveUserName = userName;
    let effectiveCustomInstruction = customInstruction;
    let effectiveMemoryContext = memoryContext;
    let effectiveProjectContext = projectContext;

    if (useFirebaseContext && preBearerToken && !looksLikeAdminApiKey(preBearerToken)) {
      let verifiedClaims;
      try {
        verifiedClaims = await verifyFirebaseIdToken(preBearerToken);
      } catch (err) {
        res.status(401).json({
          error:
            err instanceof Error
              ? err.message
              : 'Firebase session expired. Please sign in again.',
        });
        return;
      }

      try {
        const fbConfig = readFirebaseRuntimeConfig();
        const workspaceCtx = await fetchUserFirestoreWorkspaceContext({
          idToken: preBearerToken,
          uid: verifiedClaims.uid,
          projectId: fbConfig.projectId,
          firestoreDatabaseId: fbConfig.firestoreDatabaseId,
        });
        const injected = buildWorkspacePromptInjections(workspaceCtx, {
          selectedProjectId: requestedProjectId,
          messageQuery: newMessage,
        });

        if (effectiveUserName === 'VS Code Developer' || effectiveUserName === 'Partner') {
          effectiveUserName =
            injected.displayName || verifiedClaims.name || effectiveUserName;
        }
        if (!effectiveMemoryContext && injected.memoryContext) {
          effectiveMemoryContext = injected.memoryContext;
        }
        if (!effectiveProjectContext && injected.projectContext) {
          effectiveProjectContext = injected.projectContext;
        }
        if (injected.customInstruction) {
          effectiveCustomInstruction = [injected.customInstruction, effectiveCustomInstruction]
            .filter(Boolean)
            .join('\n\n')
            .slice(0, 8000);
        }
      } catch (err) {
        if (
          err instanceof FirestoreUserContextError &&
          (err.statusCode === 401 || err.statusCode === 403)
        ) {
          res.status(err.statusCode).json({ error: err.message });
          return;
        }
        console.warn(
          'VS Code Firebase workspace context lookup warning:',
          err instanceof Error ? err.message : String(err)
        );
      }
    } else if (useFirebaseContext && !preBearerToken) {
      res.status(401).json({ error: 'Sign in with Google/Firebase to load workspace context.' });
      return;
    }

    const quotaIdentity = await enforceEndpointQuota(req, res, 'chat');
    if (!quotaIdentity) {
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const abortController = new AbortController();
    const handleClose = () => {
      if (!res.writableEnded) {
        abortController.abort();
      }
    };
    res.on('close', handleClose);

    const sendEvent = (payload: Record<string, any>) => {
      if (!res.writableEnded && !abortController.signal.aborted) {
        res.write(`data: ${JSON.stringify(payload)}\n\n`);
      }
    };

    try {
      let isVerifiedAdmin = false;
      const bearerToken = preBearerToken;
      if (bearerToken) {
        if (looksLikeAdminApiKey(bearerToken)) {
          const keyCheck = verifyAdminApiKey(bearerToken, 'chat');
          if (!keyCheck.valid) {
            sendEvent({
              type: 'error',
              error: keyCheck.reason || 'Invalid API key.',
              statusCode: keyCheck.statusCode || 401,
            });
            res.end();
            return;
          }
          isVerifiedAdmin = true;
          if (keyCheck.keyId) recordApiKeyUsage(keyCheck.keyId);
        } else {
          try {
            const adminStatus = await checkAdminAuthorization(bearerToken);
            isVerifiedAdmin = adminStatus.isAdmin;
          } catch {
            isVerifiedAdmin = false;
          }
        }
      }

      const bundles = getConfiguredClientBundles();
      const bundleBySlot = new Map(bundles.map((b) => [b.slot.slotId, b]));
      const historyParts = convertHistoryToGeminiParts(rawHistory);
      const hasVideo =
        attachments.some((att) => att.mimeType.startsWith('video/')) ||
        rawHistory.some(
          (m: any) =>
            Array.isArray(m?.attachments) &&
            m.attachments.some(
              (a: any) => typeof a?.mimeType === 'string' && a.mimeType.startsWith('video/')
            )
        );

      const { model: defaultModeModel, chatConfig } = constructChatConfig(
        mode,
        hasVideo,
        effectiveUserName,
        newMessage,
        effectiveCustomInstruction,
        effectiveMemoryContext,
        skillContext,
        effectiveProjectContext,
        recallContext,
        isVerifiedAdmin,
        artifactContext
      );
      const parts = prepareContentParts(newMessage, attachments);

      const supportsFallback = ['chat', 'fast', 'thinking', 'search', 'image'].includes(mode);
      const pinnedModel = getEffectivePinnedGeminiModel(body.preferredModel);
      const { models: uniqueModels } = resolveGeminiModelChain({
        defaultModelForMode: defaultModeModel,
        pinnedModel,
        fallbackModels: FALLBACK_MODELS,
        supportsFallback,
      });

      const plannedAttempts = geminiKeyPool.planAttempts(
        bundles.map((b) => b.slot),
        uniqueModels
      );
      const attemptTargets = plannedAttempts.map((a) => encodeAttemptTarget(a.slot.slotId, a.model));

      const aggregator = new StreamAggregator();
      let lastChunkEmitTime = 0;
      let lastFatalGeminiError: unknown = null;

      const streamResult = await runStreamWithFallback({
        models: attemptTargets,
        signal: abortController.signal,
        retry: {
          maxRetries: attemptTargets.length > 1 ? 1 : MAX_RETRIES,
          baseDelayMs: attemptTargets.length > 1 ? 400 : BASE_RETRY_DELAY_MS,
        },
        isRetryable: (err, hasNextTarget) => {
          if (!isTransientGeminiError(err)) return false;
          if (hasNextTarget) {
            const parsedMsg = parseGeminiError(err);
            const { isQuota, isAuthOrBilling } = classifyGeminiFailure(err, parsedMsg);
            if (isQuota || isAuthOrBilling) return false;
          }
          return true;
        },
        openStream: async (target) => {
          const { slotId, model } = decodeAttemptTarget(target);
          const bundle = bundleBySlot.get(slotId) ?? bundles[0];
          const stream = await establishChatStream(
            bundle.ai,
            model,
            historyParts,
            stripUnsupportedModelConfig(model, chatConfig),
            parts
          );
          // Clear any partial output from a failed prior attempt so fallback text never splices onto it.
          aggregator.reset();
          lastChunkEmitTime = 0;
          return stream;
        },
        onChunk: (chunk) => {
          aggregator.append(chunk as GenerateContentResponse);
          const now = Date.now();
          if (now - lastChunkEmitTime > STREAMING_UPDATE_INTERVAL_MS) {
            sendEvent({
              type: 'chunk',
              text: aggregator.text,
              metadata: aggregator.metadata,
            });
            lastChunkEmitTime = now;
          }
        },
        onComplete: (target, latencyMs) => {
          const { slotId, model } = decodeAttemptTarget(target);
          geminiKeyPool.recordSuccess(slotId, model);
          recordGeminiCall({
            endpoint: `chat:${mode}`,
            model,
            ok: true,
            statusCode: 200,
            latencyMs,
            inputTokens: aggregator.usage.inputTokens,
            outputTokens: aggregator.usage.outputTokens,
            totalTokens: aggregator.usage.totalTokens,
          });
          quotaSync.recordTokensAndPersist(quotaIdentity, aggregator.usage.totalTokens);

          sendEvent({
            type: 'done',
            text: aggregator.text,
            metadata: aggregator.metadata,
            toolCalls: aggregator.toolCalls,
          });
        },
        onError: (target, err: any, latencyMs) => {
          const { slotId, model } = decodeAttemptTarget(target);
          const parsedMsg = parseGeminiError(err);
          const { isQuota, isAuthOrBilling, cooldownMs } = classifyGeminiFailure(err, parsedMsg);
          geminiKeyPool.recordFailure({
            slotId,
            model,
            isQuotaError: isQuota,
            isAuthOrBillingError: isAuthOrBilling,
            cooldownMs,
            errorSummary: parsedMsg,
          });
          recordGeminiCall({
            endpoint: `chat:${mode}`,
            model,
            ok: false,
            statusCode: typeof err?.status === 'number' ? err.status : isQuota ? 429 : 500,
            latencyMs,
            isQuotaError: isQuota,
            errorSummary: parsedMsg,
          });
        },
        onFallback: ({ fromModel, toModel, error }) => {
          const from = decodeAttemptTarget(fromModel);
          const to = decodeAttemptTarget(toModel);
          const parsedMsg = parseGeminiError(error);
          const { isQuota } = classifyGeminiFailure(error, parsedMsg);
          sendEvent({
            type: 'fallback',
            reason: isQuota
              ? 'quota_cooldown'
              : from.slotId !== to.slotId
                ? 'key_rotation'
                : 'model_fallback',
            fromModel: from.model,
            toModel: to.model,
          });
        },
        onFatalError: (lastError) => {
          lastFatalGeminiError = lastError;
        },
        isNonFallbackError: (err: any) => {
          const msg = String(err?.message || '').toLowerCase();
          return msg.includes('invalid_argument');
        },
      });

      if (!streamResult.completed && !streamResult.aborted && !abortController.signal.aborted) {
        const geminiError = streamResult.lastError ?? lastFatalGeminiError;
        const parsedGeminiMsg = parseGeminiError(geminiError);
        const { isQuota, isAuthOrBilling } = classifyGeminiFailure(geminiError, parsedGeminiMsg);

        let hasUnsupportedAttachment = false;
        const currentTextAttachments: string[] = [];
        for (const att of attachments) {
          const extracted = extractAttachmentAsText(att.data, att.mimeType, att.fileName);
          if (extracted?.text) {
            currentTextAttachments.push(extracted.text);
          } else {
            hasUnsupportedAttachment = true;
            break;
          }
        }

        const canTryGroq =
          isGroqConfigured() &&
          !isGroqInCooldown() &&
          isGroqTextMode(mode) &&
          aggregator.text.length === 0 &&
          !hasUnsupportedAttachment &&
          !isAuthOrBilling &&
          (isQuota || isTransientGeminiError(geminiError));

        if (canTryGroq) {
          const groqHistory: Array<{ role: 'user' | 'assistant'; content: string }> = [];
          for (const item of rawHistory.slice(-40)) {
            const m = item as IncomingMessage;
            if (!m || typeof m !== 'object' || m.type === 'error') continue;
            const segments: string[] = [];
            for (const att of sanitizeAttachments(m.attachments)) {
              const extracted = extractAttachmentAsText(att.data, att.mimeType, att.fileName);
              if (extracted?.text) segments.push(extracted.text);
            }
            if (typeof m.content === 'string' && m.content.trim().length > 0) {
              segments.push(m.content.trim());
            }
            if (segments.length > 0) {
              groqHistory.push({
                role: m.role === 'user' ? 'user' : 'assistant',
                content: segments.join('\n\n'),
              });
            }
          }

          const flattenedNewMessage = [...currentTextAttachments, newMessage.trim()]
            .filter(Boolean)
            .join('\n\n');
          const groqMessages = buildGroqMessages({
            systemInstruction:
              typeof chatConfig.systemInstruction === 'string'
                ? chatConfig.systemInstruction
                : undefined,
            history: groqHistory,
            newMessage: flattenedNewMessage,
          });

          sendEvent({
            type: 'fallback',
            reason: 'groq_fallback',
            toModel: getGroqModel(),
          });

          const groqStartedAt = Date.now();
          try {
            let lastGroqEmitTime = 0;
            const { text, model, usage, latencyMs } = await streamGroqChat({
              messages: groqMessages,
              signal: abortController.signal,
              onDelta: (fullText) => {
                const now = Date.now();
                if (now - lastGroqEmitTime > STREAMING_UPDATE_INTERVAL_MS) {
                  sendEvent({ type: 'chunk', text: fullText, metadata: [] });
                  lastGroqEmitTime = now;
                }
              },
            });
            recordGroqSuccess({ latencyMs, usage });
            quotaSync.recordTokensAndPersist(quotaIdentity, Number(usage?.totalTokens) || 0);
            sendEvent({ type: 'chunk', text, metadata: [] });
            sendEvent({
              type: 'done',
              text,
              metadata: [],
              toolCalls: [],
              model,
              route: 'groq',
            });
            return;
          } catch (groqError) {
            if (abortController.signal.aborted || isAbortError(groqError)) {
              return;
            }
            recordGroqFailure(groqError, { latencyMs: Math.max(0, Date.now() - groqStartedAt) });
            console.warn(
              JSON.stringify({
                ts: new Date().toISOString(),
                level: 'warn',
                event: 'groq_fallback_failed',
                error: redactStringSecrets(String((groqError as any)?.message || groqError)),
              })
            );
          }
        }

        sendEvent({ type: 'error', error: parsedGeminiMsg });
      }
    } catch (err: any) {
      if (!abortController.signal.aborted) {
        sendEvent({ type: 'error', error: parseGeminiError(err) });
      }
    } finally {
      res.off('close', handleClose);
      if (!res.writableEnded) {
        res.end();
      }
    }
  });

  // Image Generation Endpoint
  router.post('/image', async (req, res) => {
    const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
    if (!prompt || prompt.length > 4000) {
      res.status(400).json({ error: 'A valid image prompt is required.' });
      return;
    }

    const quotaIdentity = await enforceEndpointQuota(req, res, 'image');
    if (!quotaIdentity) {
      return;
    }

    try {
      const bundles = getConfiguredClientBundles();
      const bundleBySlot = new Map(bundles.map((b) => [b.slot.slotId, b]));
      const attempts = geminiKeyPool.planAttempts(
        bundles.map((b) => b.slot),
        [IMAGE_MODEL]
      );

      let response: GenerateContentResponse | null = null;
      let lastError: any = null;

      for (const attempt of attempts) {
        const attemptStart = Date.now();
        const bundle = bundleBySlot.get(attempt.slot.slotId) ?? bundles[0];
        try {
          response = await bundle.ai.models.generateContent({
            model: IMAGE_MODEL,
            contents: { parts: [{ text: prompt }] },
            config: { imageConfig: { aspectRatio: '1:1' } },
          });
          geminiKeyPool.recordSuccess(attempt.slot.slotId, IMAGE_MODEL);
          const u = (response as any)?.usageMetadata;
          recordGeminiCall({
            endpoint: 'image',
            model: IMAGE_MODEL,
            ok: true,
            statusCode: 200,
            latencyMs: Date.now() - attemptStart,
            inputTokens: Number(u?.promptTokenCount) || 0,
            outputTokens: Number(u?.candidatesTokenCount) || 0,
            totalTokens: Number(u?.totalTokenCount) || 0,
          });
          quotaSync.recordTokensAndPersist(quotaIdentity, Number(u?.totalTokenCount) || 0);
          break;
        } catch (err: any) {
          lastError = err;
          const parsedMsg = parseGeminiError(err);
          const { isQuota, isAuthOrBilling } = classifyGeminiFailure(err, parsedMsg);
          geminiKeyPool.recordFailure({
            slotId: attempt.slot.slotId,
            model: IMAGE_MODEL,
            isQuotaError: isQuota,
            isAuthOrBillingError: isAuthOrBilling,
            errorSummary: parsedMsg,
          });
          recordGeminiCall({
            endpoint: 'image',
            model: IMAGE_MODEL,
            ok: false,
            statusCode: typeof err?.status === 'number' ? err.status : isQuota ? 429 : 500,
            latencyMs: Date.now() - attemptStart,
            isQuotaError: isQuota,
            errorSummary: parsedMsg,
          });
        }
      }

      if (!response) {
        throw lastError ?? new Error('No image generated.');
      }

      const candidate = response.candidates?.[0];
      if (candidate?.content?.parts) {
        for (const part of candidate.content.parts) {
          if (part.inlineData?.data) {
            const base64Str = part.inlineData.data;
            const mime = part.inlineData.mimeType || 'image/png';
            res.json({ url: `data:${mime};base64,${base64Str}`, mimeType: mime });
            return;
          }
        }
      }

      const textPart = candidate?.content?.parts?.find((p) => p.text);
      if (textPart?.text) {
        res.status(422).json({ error: `Model Refusal: ${textPart.text}` });
        return;
      }
      if (candidate?.finishReason === 'SAFETY') {
        res.status(422).json({ error: 'Blocked by safety filters.' });
        return;
      }
      res.status(502).json({ error: 'No image generated.' });
    } catch (err: any) {
      const parsedMsg = parseGeminiError(err);
      const isQuota = err?.status === 429 || parsedMsg.startsWith('QUOTA_ERROR');
      res.status(isQuota ? 429 : 500).json({ error: parsedMsg });
    }
  });

  // Personal Intelligence Memory Summary Endpoint
  router.post('/memory/summary', async (req, res) => {
    const memories = normalizeSummaryMemories(req.body?.memories);
    if (memories.length === 0) {
      res.status(400).json({ error: 'Add at least one memory before generating a summary.' });
      return;
    }

    const quotaIdentity = await enforceEndpointQuota(req, res, 'chat');
    if (!quotaIdentity) {
      return;
    }

    try {
      const bundles = getConfiguredClientBundles();
      const bundleBySlot = new Map(bundles.map((b) => [b.slot.slotId, b]));
      const { systemInstruction, prompt } = buildMemorySummaryPrompts({
        memories,
        userName: typeof req.body?.userName === 'string' ? req.body.userName : undefined,
        customInstruction:
          typeof req.body?.customInstruction === 'string' ? req.body.customInstruction : undefined,
        previousSummary:
          typeof req.body?.previousSummary === 'string' ? req.body.previousSummary : undefined,
      });

      const { models: modelsToTry } = resolveGeminiModelChain({
        defaultModelForMode: TEXT_MODEL,
        pinnedModel: getEffectivePinnedGeminiModel(req.body?.preferredModel),
        fallbackModels: FALLBACK_MODELS,
        supportsFallback: true,
      });
      const attempts = geminiKeyPool.planAttempts(
        bundles.map((b) => b.slot),
        modelsToTry
      );
      let summary = '';
      let lastError: any = null;

      for (const attempt of attempts) {
        const attemptStartedAt = Date.now();
        const bundle = bundleBySlot.get(attempt.slot.slotId) ?? bundles[0];
        try {
          const response = await bundle.ai.models.generateContent({
            model: attempt.model,
            contents: prompt,
            config: {
              systemInstruction,
              temperature: 0.35,
            },
          });
          geminiKeyPool.recordSuccess(attempt.slot.slotId, attempt.model);
          const u = (response as any)?.usageMetadata;
          recordGeminiCall({
            endpoint: 'memory:summary',
            model: attempt.model,
            ok: true,
            statusCode: 200,
            latencyMs: Date.now() - attemptStartedAt,
            inputTokens: Number(u?.promptTokenCount) || 0,
            outputTokens: Number(u?.candidatesTokenCount) || 0,
            totalTokens: Number(u?.totalTokenCount) || 0,
          });
          quotaSync.recordTokensAndPersist(quotaIdentity, Number(u?.totalTokenCount) || 0);
          summary = cleanGeneratedMemorySummary(response.text || '');
          if (summary) break;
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
            endpoint: 'memory:summary',
            model: attempt.model,
            ok: false,
            statusCode: typeof err?.status === 'number' ? err.status : isQuota ? 429 : 500,
            latencyMs: Date.now() - attemptStartedAt,
            isQuotaError: isQuota,
            errorSummary: parsedMsg,
          });
        }
      }

      if (!summary) {
        if (lastError) throw lastError;
        res.status(502).json({ error: 'Could not generate a summary right now.' });
        return;
      }

      res.json({ summary });
    } catch (err: any) {
      const parsedMsg = parseGeminiError(err);
      const { isQuota } = classifyGeminiFailure(err, parsedMsg);
      res.status(isQuota ? 429 : 500).json({ error: parsedMsg });
    }
  });

  // Auto-generate concise conversation title endpoint (quota-enforced)
  router.post('/title', async (req, res) => {
    const userMessage =
      typeof req.body?.userMessage === 'string' ? req.body.userMessage.trim().slice(0, 1000) : '';
    const assistantMessage =
      typeof req.body?.assistantMessage === 'string'
        ? req.body.assistantMessage.trim().slice(0, 1000)
        : '';

    if (!userMessage && !assistantMessage) {
      res.status(400).json({ error: 'Message content is required to generate a title.' });
      return;
    }

    const quotaIdentity = await enforceEndpointQuota(req, res, 'chat');
    if (!quotaIdentity) {
      return;
    }

    try {
      const bundles = getConfiguredClientBundles();
      const bundleBySlot = new Map(bundles.map((b) => [b.slot.slotId, b]));
      const prompt = `Generate a concise, descriptive title (3 to 6 words, max 48 characters) for the chat below.
Rules:
- Return ONLY the title text, with no quotation marks, no markdown, no prefixes like "Title:", and no trailing period.
- Use natural Title Case matching the user's language.
- Focus on the core topic or goal, not greetings.

User: ${userMessage || '(attachment or short message)'}${assistantMessage ? `\nAssistant: ${assistantMessage}` : ''}`;

      const { models: modelsToTry } = resolveGeminiModelChain({
        defaultModelForMode: TEXT_MODEL,
        pinnedModel: getEffectivePinnedGeminiModel(req.body?.preferredModel),
        fallbackModels: FALLBACK_MODELS,
        supportsFallback: true,
      });
      const attempts = geminiKeyPool.planAttempts(
        bundles.map((b) => b.slot),
        modelsToTry
      );
      let rawTitle = '';
      let lastError: any = null;

      for (const attempt of attempts) {
        const attemptStartedAt = Date.now();
        const bundle = bundleBySlot.get(attempt.slot.slotId) ?? bundles[0];
        try {
          const response = await bundle.ai.models.generateContent({
            model: attempt.model,
            contents: prompt,
            config: { maxOutputTokens: 32 },
          });
          geminiKeyPool.recordSuccess(attempt.slot.slotId, attempt.model);
          const u = (response as any)?.usageMetadata;
          recordGeminiCall({
            endpoint: 'title',
            model: attempt.model,
            ok: true,
            statusCode: 200,
            latencyMs: Date.now() - attemptStartedAt,
            inputTokens: Number(u?.promptTokenCount) || 0,
            outputTokens: Number(u?.candidatesTokenCount) || 0,
            totalTokens: Number(u?.totalTokenCount) || 0,
          });
          quotaSync.recordTokensAndPersist(quotaIdentity, Number(u?.totalTokenCount) || 0);
          rawTitle = response.text?.trim() || '';
          if (rawTitle) break;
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
            endpoint: 'title',
            model: attempt.model,
            ok: false,
            statusCode: typeof err?.status === 'number' ? err.status : isQuota ? 429 : 500,
            latencyMs: Date.now() - attemptStartedAt,
            isQuotaError: isQuota,
            errorSummary: parsedMsg,
          });
        }
      }

      const title = rawTitle
        .split(/\r?\n/)[0]
        .replace(/^title\s*:\s*/i, '')
        .replace(/^["'`*#_\-\s]+|["'`*#_\.\!\?\s]+$/g, '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 60);

      if (!title) {
        if (lastError) throw lastError;
        res.status(502).json({ error: 'Could not generate a title right now.' });
        return;
      }

      res.json({ title });
    } catch (err: any) {
      res.status(500).json({ error: parseGeminiError(err) });
    }
  });

  // Auto-repair a previewed artifact that failed to compile or threw a runtime error
  router.post('/artifact/repair', async (req, res) => {
    const code = typeof req.body?.code === 'string' ? req.body.code : '';
    const language =
      typeof req.body?.language === 'string' ? req.body.language.trim().slice(0, 32) : 'tsx';
    const fileName =
      typeof req.body?.fileName === 'string' ? req.body.fileName.trim().slice(0, 120) : null;
    const rawErrors = Array.isArray(req.body?.errors) ? req.body.errors : [];
    const errors = rawErrors
      .filter((e: unknown): e is string => typeof e === 'string' && e.trim().length > 0)
      .map((e: string) => e.trim().slice(0, 800))
      .slice(0, 6);
    const attempt = Math.min(
      MAX_AUTO_REPAIR_ATTEMPTS,
      Math.max(1, Number(req.body?.attempt) || 1)
    );

    if (!code.trim() || code.length > 120_000) {
      res.status(400).json({ error: 'Artifact source code is required and must be under 120 KB.' });
      return;
    }
    if (errors.length === 0) {
      res.status(400).json({ error: 'At least one error message is required for repair.' });
      return;
    }

    const quotaIdentity = await enforceEndpointQuota(req, res, 'chat');
    if (!quotaIdentity) {
      return;
    }

    try {
      const bundles = getConfiguredClientBundles();
      const bundleBySlot = new Map(bundles.map((b) => [b.slot.slotId, b]));
      const prompt = buildArtifactRepairPrompt({
        code,
        language,
        fileName,
        errors,
        attempt,
      });

      const { models: modelsToTry } = resolveGeminiModelChain({
        defaultModelForMode: TEXT_MODEL,
        pinnedModel: getEffectivePinnedGeminiModel(req.body?.preferredModel),
        fallbackModels: FALLBACK_MODELS,
        supportsFallback: true,
      });
      const attempts = geminiKeyPool.planAttempts(
        bundles.map((b) => b.slot),
        modelsToTry
      );

      let rawText = '';
      let lastError: any = null;

      for (const plan of attempts) {
        const attemptStartedAt = Date.now();
        const bundle = bundleBySlot.get(plan.slot.slotId) ?? bundles[0];
        try {
          const response = await bundle.ai.models.generateContent({
            model: plan.model,
            contents: prompt,
            config: {
              responseMimeType: 'application/json',
              temperature: 0.15,
              maxOutputTokens: 8192,
            },
          });
          geminiKeyPool.recordSuccess(plan.slot.slotId, plan.model);
          const u = (response as any)?.usageMetadata;
          recordGeminiCall({
            endpoint: 'artifact-repair',
            model: plan.model,
            ok: true,
            statusCode: 200,
            latencyMs: Date.now() - attemptStartedAt,
            inputTokens: Number(u?.promptTokenCount) || 0,
            outputTokens: Number(u?.candidatesTokenCount) || 0,
            totalTokens: Number(u?.totalTokenCount) || 0,
          });
          quotaSync.recordTokensAndPersist(quotaIdentity, Number(u?.totalTokenCount) || 0);
          rawText = response.text?.trim() || '';
          if (rawText) break;
        } catch (err: any) {
          lastError = err;
          const parsedMsg = parseGeminiError(err);
          const { isQuota, isAuthOrBilling } = classifyGeminiFailure(err, parsedMsg);
          geminiKeyPool.recordFailure({
            slotId: plan.slot.slotId,
            model: plan.model,
            isQuotaError: isQuota,
            isAuthOrBillingError: isAuthOrBilling,
            errorSummary: parsedMsg,
          });
          recordGeminiCall({
            endpoint: 'artifact-repair',
            model: plan.model,
            ok: false,
            statusCode: typeof err?.status === 'number' ? err.status : isQuota ? 429 : 500,
            latencyMs: Date.now() - attemptStartedAt,
            isQuotaError: isQuota,
            errorSummary: parsedMsg,
          });
        }
      }

      if (!rawText) {
        if (lastError) throw lastError;
        res.status(502).json({ error: 'Auto-repair did not return a response.' });
        return;
      }

      let parsedPayload: { content?: unknown; summary?: unknown } | null = null;
      try {
        const cleaned = rawText.replace(/^```json\s*/i, '').replace(/\s*```$/, '').trim();
        parsedPayload = JSON.parse(cleaned);
      } catch {
        res.status(422).json({ error: 'Auto-repair returned invalid JSON payload.' });
        return;
      }

      const candidateContent =
        typeof parsedPayload?.content === 'string' ? parsedPayload.content : '';
      const summary =
        typeof parsedPayload?.summary === 'string' && parsedPayload.summary.trim()
          ? parsedPayload.summary.trim().slice(0, 140)
          : 'Fixed sandbox error.';

      const validated = validateRepairedArtifactContent(candidateContent, code, language, fileName);
      if (!validated.ok) {
        res.status(422).json({ error: validated.reason });
        return;
      }

      res.json({
        content: validated.content,
        summary,
        attempt,
      });
    } catch (err: any) {
      const parsedMsg = parseGeminiError(err);
      const { isQuota } = classifyGeminiFailure(err, parsedMsg);
      res.status(isQuota ? 429 : 500).json({ error: parsedMsg });
    }
  });

  // Extract candidate long-term memories from a completed chat turn (quota-enforced)
  router.post('/memory/extract', async (req, res) => {
    const userMessage =
      typeof req.body?.userMessage === 'string' ? req.body.userMessage.trim().slice(0, 2000) : '';
    const assistantMessage =
      typeof req.body?.assistantMessage === 'string'
        ? req.body.assistantMessage.trim().slice(0, 2000)
        : '';
    const rawExisting = Array.isArray(req.body?.existingMemories) ? req.body.existingMemories : [];
    const existingMemories = rawExisting
      .filter((item: unknown): item is string => typeof item === 'string' && item.trim().length > 0)
      .map((s: string) => s.trim().slice(0, 300))
      .slice(0, 80);

    if (userMessage.length < 8 || !assistantMessage) {
      res.json({ suggestions: [] });
      return;
    }

    const quotaIdentity = await enforceEndpointQuota(req, res, 'chat');
    if (!quotaIdentity) {
      return;
    }

    try {
      const bundles = getConfiguredClientBundles();
      const bundleBySlot = new Map(bundles.map((b) => [b.slot.slotId, b]));
      const existingSet = new Set(existingMemories.map((m) => m.toLowerCase()));
      const prompt = `Identify 0 to 3 durable, helpful facts about the user revealed in this chat exchange that are worth remembering for future conversations (such as their role, ongoing project, preferred tech stack, tools, workflow, goals, or communication preference).

Rules:
- Return JSON matching: {"suggestions": ["..."]}
- Write each item as a single concise, neutral statement (under 140 chars), avoiding first-person pronouns (e.g., "Prefers TypeScript with React and Vite").
- Return an empty array [] if nothing durable was shared, if the user was only asking a one-off question, or if all points are already covered below.
- Never include passwords, API keys, tokens, or sensitive personal data.

Already saved memories:
${existingMemories.length > 0 ? existingMemories.map((m) => `- ${m}`).join('\n') : '(none)'}

Exchange:
User: ${userMessage}
Assistant: ${assistantMessage}`;

      const { models: modelsToTry } = resolveGeminiModelChain({
        defaultModelForMode: TEXT_MODEL,
        pinnedModel: getEffectivePinnedGeminiModel(req.body?.preferredModel),
        fallbackModels: FALLBACK_MODELS,
        supportsFallback: true,
      });
      const attempts = geminiKeyPool.planAttempts(
        bundles.map((b) => b.slot),
        modelsToTry
      );
      let rawJson = '';

      for (const attempt of attempts) {
        const attemptStartedAt = Date.now();
        const bundle = bundleBySlot.get(attempt.slot.slotId) ?? bundles[0];
        try {
          const response = await bundle.ai.models.generateContent({
            model: attempt.model,
            contents: prompt,
            config: {
              responseMimeType: 'application/json',
            },
          });
          geminiKeyPool.recordSuccess(attempt.slot.slotId, attempt.model);
          const u = (response as any)?.usageMetadata;
          recordGeminiCall({
            endpoint: 'memory:extract',
            model: attempt.model,
            ok: true,
            statusCode: 200,
            latencyMs: Date.now() - attemptStartedAt,
            inputTokens: Number(u?.promptTokenCount) || 0,
            outputTokens: Number(u?.candidatesTokenCount) || 0,
            totalTokens: Number(u?.totalTokenCount) || 0,
          });
          quotaSync.recordTokensAndPersist(quotaIdentity, Number(u?.totalTokenCount) || 0);
          rawJson = response.text?.trim() || '';
          if (rawJson) break;
        } catch (err: any) {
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
            endpoint: 'memory:extract',
            model: attempt.model,
            ok: false,
            statusCode: typeof err?.status === 'number' ? err.status : isQuota ? 429 : 500,
            latencyMs: Date.now() - attemptStartedAt,
            isQuotaError: isQuota,
            errorSummary: parsedMsg,
          });
        }
      }

      if (!rawJson) {
        res.json({ suggestions: [] });
        return;
      }

      const cleaned = rawJson
        .replace(/^```json\s*/i, '')
        .replace(/^```\s*/i, '')
        .replace(/```\s*$/, '')
        .trim();

      let parsed: any = null;
      try {
        parsed = JSON.parse(cleaned);
      } catch {
        res.json({ suggestions: [] });
        return;
      }

      const candidates: unknown[] = Array.isArray(parsed?.suggestions)
        ? parsed.suggestions
        : Array.isArray(parsed)
          ? parsed
          : [];

      const suggestions: string[] = [];
      const seen = new Set<string>();
      for (const item of candidates) {
        if (typeof item !== 'string') continue;
        const normalized = item.replace(/\s+/g, ' ').trim().slice(0, 200);
        if (normalized.length < 6) continue;
        const lower = normalized.toLowerCase();
        if (existingSet.has(lower) || seen.has(lower)) continue;
        seen.add(lower);
        suggestions.push(normalized);
        if (suggestions.length >= 3) break;
      }

      res.json({ suggestions });
    } catch (err: any) {
      res.status(500).json({ error: parseGeminiError(err) });
    }
  });

  // Fast AI Skill Router Endpoint (quota-enforced)
  router.post('/skills/route', async (req, res) => {
    const normalized = normalizeSkillRouteRequest(req.body);
    if (normalized.ok === false) {
      res.status(400).json({ error: normalized.error });
      return;
    }

    const quotaIdentity = await enforceEndpointQuota(req, res, 'chat');
    if (!quotaIdentity) {
      return;
    }

    const { prompt, candidates, recentUserMessages, mode, preferredModel } = normalized.data;
    const allowedIds = new Set(candidates.map((c) => c.id));
    const routerPrompt = buildSkillRouterPrompt({
      prompt,
      candidates,
      recentUserMessages,
      mode,
    });

    try {
      const bundles = getConfiguredClientBundles();
      const bundleBySlot = new Map(bundles.map((b) => [b.slot.slotId, b]));
      const { models: modelsToTry } = resolveGeminiModelChain({
        defaultModelForMode: 'gemini-3.5-flash-lite',
        pinnedModel: getEffectivePinnedGeminiModel(preferredModel),
        fallbackModels: [TEXT_MODEL, ...FALLBACK_MODELS],
        supportsFallback: true,
      });
      const attempts = geminiKeyPool.planAttempts(
        bundles.map((b) => b.slot),
        modelsToTry
      );

      let rawJson = '';
      let usedModel = '';

      for (const attempt of attempts) {
        const attemptStartedAt = Date.now();
        const bundle = bundleBySlot.get(attempt.slot.slotId) ?? bundles[0];
        try {
          const response = await bundle.ai.models.generateContent({
            model: attempt.model,
            contents: routerPrompt,
            config: stripUnsupportedModelConfig(attempt.model, {
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  skillId: { type: Type.STRING, nullable: true },
                  reason: { type: Type.STRING },
                },
                required: ['skillId', 'reason'],
              },
              temperature: 0.1,
              maxOutputTokens: 96,
            }),
          });
          geminiKeyPool.recordSuccess(attempt.slot.slotId, attempt.model);
          const u = (response as any)?.usageMetadata;
          recordGeminiCall({
            endpoint: 'skills:route',
            model: attempt.model,
            ok: true,
            statusCode: 200,
            latencyMs: Date.now() - attemptStartedAt,
            inputTokens: Number(u?.promptTokenCount) || 0,
            outputTokens: Number(u?.candidatesTokenCount) || 0,
            totalTokens: Number(u?.totalTokenCount) || 0,
          });
          quotaSync.recordTokensAndPersist(quotaIdentity, Number(u?.totalTokenCount) || 0);
          rawJson = response.text?.trim() || '';
          usedModel = attempt.model;
          if (rawJson) break;
        } catch (err: any) {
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
            endpoint: 'skills:route',
            model: attempt.model,
            ok: false,
            statusCode: typeof err?.status === 'number' ? err.status : isQuota ? 429 : 500,
            latencyMs: Date.now() - attemptStartedAt,
            isQuotaError: isQuota,
            errorSummary: parsedMsg,
          });
        }
      }

      if (!rawJson) {
        res.json({ skillId: null, reason: 'General chat', model: usedModel || undefined });
        return;
      }

      const decision = parseSkillRouterResponse(rawJson, allowedIds);
      res.json({
        skillId: decision.skillId,
        reason: decision.reason,
        model: usedModel || undefined,
      });
    } catch (err: any) {
      res.status(500).json({ error: parseGeminiError(err) });
    }
  });

  // Smart Memory Duplicate Cleanup Endpoint
  router.post('/memory/cleanup', async (req, res) => {
    const candidates = normalizeCleanupCandidates(req.body?.memories);
    if (candidates.length < 2) {
      res.json({ groups: [] });
      return;
    }

    const quotaIdentity = await enforceEndpointQuota(req, res, 'chat');
    if (!quotaIdentity) {
      return;
    }

    try {
      const bundles = getConfiguredClientBundles();
      const bundleBySlot = new Map(bundles.map((b) => [b.slot.slotId, b]));
      const { systemInstruction, prompt } = buildMemoryCleanupPrompts(candidates);

      const { models: modelsToTry } = resolveGeminiModelChain({
        defaultModelForMode: TEXT_MODEL,
        pinnedModel: getEffectivePinnedGeminiModel(req.body?.preferredModel),
        fallbackModels: FALLBACK_MODELS,
        supportsFallback: true,
      });
      const attempts = geminiKeyPool.planAttempts(
        bundles.map((b) => b.slot),
        modelsToTry
      );

      let rawJson = '';
      let lastError: any = null;

      for (const attempt of attempts) {
        const attemptStartedAt = Date.now();
        const bundle = bundleBySlot.get(attempt.slot.slotId) ?? bundles[0];
        try {
          const response = await bundle.ai.models.generateContent({
            model: attempt.model,
            contents: prompt,
            config: {
              systemInstruction,
              responseMimeType: 'application/json',
              temperature: 0.2,
            },
          });
          geminiKeyPool.recordSuccess(attempt.slot.slotId, attempt.model);
          const u = (response as any)?.usageMetadata;
          recordGeminiCall({
            endpoint: 'memory:cleanup',
            model: attempt.model,
            ok: true,
            statusCode: 200,
            latencyMs: Date.now() - attemptStartedAt,
            inputTokens: Number(u?.promptTokenCount) || 0,
            outputTokens: Number(u?.candidatesTokenCount) || 0,
            totalTokens: Number(u?.totalTokenCount) || 0,
          });
          quotaSync.recordTokensAndPersist(quotaIdentity, Number(u?.totalTokenCount) || 0);
          rawJson = response.text?.trim() || '';
          if (rawJson) break;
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
            endpoint: 'memory:cleanup',
            model: attempt.model,
            ok: false,
            statusCode: typeof err?.status === 'number' ? err.status : isQuota ? 429 : 500,
            latencyMs: Date.now() - attemptStartedAt,
            isQuotaError: isQuota,
            errorSummary: parsedMsg,
          });
        }
      }

      if (!rawJson) {
        if (lastError) throw lastError;
        res.status(502).json({ error: 'Could not scan memories for duplicates right now.' });
        return;
      }

      const groups = parseAndValidateCleanupProposals(rawJson, candidates);
      res.json({ groups });
    } catch (err: any) {
      const parsedMsg = parseGeminiError(err);
      const { isQuota } = classifyGeminiFailure(err, parsedMsg);
      res.status(isQuota ? 429 : 500).json({ error: parsedMsg });
    }
  });

  // Decisions API Endpoint
  router.post('/decide', async (req, res) => {
    const body = req.body ?? {};
    const validated = validateAndNormalizeQuestions(body.questions);
    if (validated.ok === false) {
      res.status(400).json({ error: validated.error });
      return;
    }
    const normalizedQuestions = validated.questions;

    const textInput = typeof body.input === 'string' ? body.input.trim().slice(0, 80_000) : '';
    const attachments = sanitizeAttachments(body.attachments);

    const decisionBlocks: DecisionInputBlock[] = [];
    for (const att of attachments) {
      const lowerMime = att.mimeType.toLowerCase();
      const extracted = extractAttachmentAsText(att.data, att.mimeType, att.fileName);
      if (extracted) {
        decisionBlocks.push({ type: 'text', text: `${extracted.text}\n` });
      } else if (lowerMime.startsWith('image/')) {
        decisionBlocks.push({ type: 'image', data: att.data, mime_type: att.mimeType });
      } else if (lowerMime === 'application/pdf') {
        decisionBlocks.push({ type: 'document', data: att.data, mime_type: 'application/pdf' });
      } else {
        res.status(400).json({
          error: `Unsupported attachment "${att.fileName || att.mimeType}" for Decisions evaluation. Use images, PDFs, Office docs (.docx/.xlsx/.pptx), or text files.`,
        });
        return;
      }
    }

    if (textInput) {
      decisionBlocks.push({ type: 'text', text: textInput });
    }

    if (decisionBlocks.length === 0) {
      res.status(400).json({ error: 'Provide input text or an attachment to evaluate.' });
      return;
    }

    const normalizedInput: string | DecisionInputBlock[] =
      decisionBlocks.length === 1 && decisionBlocks[0].type === 'text'
        ? decisionBlocks[0].text
        : decisionBlocks;

    const quotaIdentity = await enforceEndpointQuota(req, res, 'chat');
    if (!quotaIdentity) {
      return;
    }

    try {
      const bundles = getConfiguredClientBundles();
      const bundleBySlot = new Map(bundles.map((b) => [b.slot.slotId, b]));
      const attempts = geminiKeyPool.planAttempts(
        bundles.map((b) => b.slot),
        [DECISION_MODEL]
      );

      let result: Awaited<ReturnType<typeof createDecisionEvaluation>> | null = null;
      let lastError: any = null;
      let successLatency = 0;

      for (const attempt of attempts) {
        const attemptStartedAt = Date.now();
        const bundle = bundleBySlot.get(attempt.slot.slotId) ?? bundles[0];
        try {
          result = await createDecisionEvaluation(
            bundle.decisionsAi,
            normalizedInput,
            normalizedQuestions
          );
          successLatency = Date.now() - attemptStartedAt;
          geminiKeyPool.recordSuccess(attempt.slot.slotId, DECISION_MODEL);
          const usage = (result as any)?.usage;
          recordGeminiCall({
            endpoint: 'decide',
            model: DECISION_MODEL,
            ok: true,
            statusCode: 200,
            latencyMs: successLatency,
            inputTokens: Number(usage?.total_input_tokens) || 0,
            outputTokens: Number(usage?.total_output_tokens) || 0,
            totalTokens: Number(usage?.total_tokens) || 0,
          });
          quotaSync.recordTokensAndPersist(quotaIdentity, Number(usage?.total_tokens) || 0);
          break;
        } catch (err: any) {
          lastError = err;
          const parsedMsg = parseGeminiError(err);
          const { isQuota, isAuthOrBilling } = classifyGeminiFailure(err, parsedMsg);
          geminiKeyPool.recordFailure({
            slotId: attempt.slot.slotId,
            model: DECISION_MODEL,
            isQuotaError: isQuota,
            isAuthOrBillingError: isAuthOrBilling,
            errorSummary: parsedMsg,
          });
          const status =
            typeof err?.status === 'number' && err.status >= 400 && err.status < 600
              ? err.status
              : isQuota
                ? 429
                : 500;
          recordGeminiCall({
            endpoint: 'decide',
            model: DECISION_MODEL,
            ok: false,
            statusCode: status,
            latencyMs: Date.now() - attemptStartedAt,
            isQuotaError: isQuota,
            errorSummary: parsedMsg,
          });
        }
      }

      if (!result) {
        throw lastError ?? new Error('The decision model returned no answers.');
      }

      res.json({
        model: DECISION_MODEL,
        decisions: result.answers,
        latencyMs: successLatency,
      });
    } catch (err: any) {
      const parsedMsg = parseGeminiError(err);
      const isQuota = err?.status === 429 || parsedMsg.startsWith('QUOTA_ERROR');
      const status =
        typeof err?.status === 'number' && err.status >= 400 && err.status < 600
          ? err.status
          : isQuota
            ? 429
            : 500;
      res.status(status).json({ error: parsedMsg });
    }
  });

  // Batch Decisions API Endpoint
  router.post('/decide/batch', async (req, res) => {
    const body = req.body ?? {};
    const validated = validateAndNormalizeQuestions(body.questions);
    if (validated.ok === false) {
      res.status(400).json({ error: validated.error });
      return;
    }
    const normalizedQuestions = validated.questions;

    if (!Array.isArray(body.items) || body.items.length < 2 || body.items.length > 15) {
      res.status(400).json({ error: 'Provide between 2 and 15 items for batch evaluation.' });
      return;
    }

    const normalizedItems: Array<{ id: string; label: string; input: string }> = [];
    for (let i = 0; i < body.items.length; i++) {
      const raw = body.items[i];
      if (!raw || typeof raw !== 'object') {
        res.status(400).json({ error: `Item #${i + 1} must be an object.` });
        return;
      }
      const id =
        typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim().slice(0, 64) : `item_${i + 1}`;
      const label =
        typeof raw.label === 'string' && raw.label.trim()
          ? raw.label.trim().slice(0, 120)
          : `Item ${i + 1}`;
      const input = typeof raw.input === 'string' ? raw.input.trim().slice(0, 25_000) : '';
      if (!input) {
        res.status(400).json({ error: `Item "${label}" cannot have empty text.` });
        return;
      }
      normalizedItems.push({ id, label, input });
    }

    const quotaIdentity = await enforceEndpointQuota(req, res, 'chat');
    if (!quotaIdentity) {
      return;
    }

    let bundles: GeminiClientBundle[];
    try {
      bundles = getConfiguredClientBundles();
    } catch (err: any) {
      res.status(500).json({ error: parseGeminiError(err) });
      return;
    }
    const bundleBySlot = new Map(bundles.map((b) => [b.slot.slotId, b]));

    const batchStartedAt = Date.now();
    const batchAbortController = new AbortController();
    const handleBatchClose = () => {
      if (!res.writableEnded) {
        batchAbortController.abort();
      }
    };
    res.on('close', handleBatchClose);

    try {
      const itemResults = await runWithConcurrency(
        normalizedItems,
        4,
        async (item) => {
          const itemStart = Date.now();
          const pickedSlot =
            geminiKeyPool.pickBestSlot(
              bundles.map((b) => b.slot),
              DECISION_MODEL
            ) ?? bundles[0].slot;
          const bundle = bundleBySlot.get(pickedSlot.slotId) ?? bundles[0];
          try {
            const { value: result, attempts } = await retryWithBackoff(
              () => createDecisionEvaluation(bundle.decisionsAi, item.input, normalizedQuestions),
              {
                maxRetries: 2,
                baseDelayMs: 250,
                maxDelayMs: 2000,
                jitterRatio: 0.25,
                signal: batchAbortController.signal,
                isRetryable: isTransientGeminiError,
              }
            );

            geminiKeyPool.recordSuccess(bundle.slot.slotId, DECISION_MODEL);
            const usage = (result as any)?.usage;
            const latencyMs = Date.now() - itemStart;
            recordGeminiCall({
              endpoint: 'decide_batch',
              model: DECISION_MODEL,
              ok: true,
              statusCode: 200,
              latencyMs,
              inputTokens: Number(usage?.total_input_tokens) || 0,
              outputTokens: Number(usage?.total_output_tokens) || 0,
              totalTokens: Number(usage?.total_tokens) || 0,
            });
            quotaSync.recordTokensAndPersist(quotaIdentity, Number(usage?.total_tokens) || 0);

            return {
              id: item.id,
              label: item.label,
              ok: true as const,
              decisions: result.answers,
              latencyMs,
              attempts,
            };
          } catch (err: any) {
            if (batchAbortController.signal.aborted || isAbortError(err)) {
              return {
                id: item.id,
                label: item.label,
                ok: false as const,
                latencyMs: Date.now() - itemStart,
                statusCode: 499,
                error: 'Request cancelled by client.',
              };
            }

            const parsedMsg = parseGeminiError(err);
            const { isQuota, isAuthOrBilling } = classifyGeminiFailure(err, parsedMsg);
            geminiKeyPool.recordFailure({
              slotId: bundle.slot.slotId,
              model: DECISION_MODEL,
              isQuotaError: isQuota,
              isAuthOrBillingError: isAuthOrBilling,
              errorSummary: parsedMsg,
            });
            const statusCode =
              typeof err?.status === 'number' && err.status >= 400 && err.status < 600
                ? err.status
                : isQuota
                  ? 429
                  : 500;
            const latencyMs = Date.now() - itemStart;
            recordGeminiCall({
              endpoint: 'decide_batch',
              model: DECISION_MODEL,
              ok: false,
              statusCode,
              latencyMs,
              isQuotaError: isQuota,
              errorSummary: parsedMsg,
            });

            return {
              id: item.id,
              label: item.label,
              ok: false as const,
              latencyMs,
              statusCode,
              error: parsedMsg,
            };
          }
        },
        batchAbortController.signal
      );

      if (batchAbortController.signal.aborted || res.writableEnded) {
        return;
      }

      const completedResults = itemResults.filter(Boolean);
      if (completedResults.every((r) => !r.ok)) {
        const firstErr = completedResults[0];
        res.status((firstErr && 'statusCode' in firstErr && firstErr.statusCode) || 500).json({
          error: firstErr?.error || 'Batch evaluation failed.',
          results: completedResults,
        });
        return;
      }

      res.json({
        model: DECISION_MODEL,
        totalLatencyMs: Date.now() - batchStartedAt,
        results: completedResults.map((row) => {
          if ('statusCode' in row) {
            const { statusCode: _statusCode, ...rest } = row;
            return rest;
          }
          return row;
        }),
      });
    } finally {
      res.off('close', handleBatchClose);
    }
  });

  return router;
}
