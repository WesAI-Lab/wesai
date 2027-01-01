import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import express from 'express';
import { ThinkingLevel } from '@google/genai';
import {
  DECISION_MODEL,
  FALLBACK_MODELS,
  IMAGE_MODEL,
  SEARCH_MODEL,
  TEXT_MODEL,
  THINKING_MODEL,
} from '../config';
import {
  createDecisionEvaluation,
  parseGeminiError,
  type GeminiCore,
} from '../geminiCore';
import { extractBearerToken, type AuthAndQuotaService } from '../authAndQuota';
import {
  PRIMARY_ADMIN_EMAIL,
  checkAdminAuthorization,
} from '../../utils/firebaseTokenVerifier';
import {
  getTelemetryOverview,
  setLastQuotaProbeSnapshot,
  type QuotaProbeModelResult,
} from '../../utils/adminTelemetry';
import {
  buildGeminiModelAvailabilityList,
  isValidSelectableGeminiModel,
  normalizeGeminiModelSelection,
  resolveGeminiModelChain,
} from '../../utils/geminiModelRouting';
import { loadGeminiKeySlotsFromEnv } from '../../utils/geminiKeyPool';
import {
  getGroqStatusSnapshot,
  probeGroqHealth,
} from '../../utils/groqClient';
import {
  normalizeApiKeyScopes,
  validateApiKeyLabel,
  type AdminApiKeyExpiry,
} from '../../utils/adminApiKeyUtils';
import {
  getApiKeyLastUsedSnapshot,
  getRevocationStatusSnapshot,
  hasStaticEnvKeysConfigured,
  isApiKeySecretConfigured,
  issueSignedAdminApiKey,
  markApiKeyRevoked,
  syncRevokedApiKeyIds,
  syncRevokedKeysFromFirestoreRest,
} from '../../utils/adminApiKeyServer';

const VALID_API_KEY_EXPIRIES = new Set<AdminApiKeyExpiry>(['30d', '90d', 'never']);

function getFirebaseProjectMeta(projectRootDir: string) {
  try {
    const cfgPath = path.resolve(projectRootDir, 'firebase-applet-config.json');
    if (existsSync(cfgPath)) {
      const cfg = JSON.parse(readFileSync(cfgPath, 'utf8'));
      return {
        projectId: String(cfg.projectId || ''),
        firestoreDatabaseId: String(cfg.firestoreDatabaseId || ''),
      };
    }
  } catch {
    // Ignore read errors
  }
  return { projectId: '', firestoreDatabaseId: '' };
}

export function createAdminRouter(
  geminiCore: GeminiCore,
  authQuota: AuthAndQuotaService,
  projectRootDir: string
): express.Router {
  const router = express.Router();
  const { requireVerifiedAdmin } = authQuota;

  router.get('/access', async (req, res) => {
    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({ error: 'Authentication token required.' });
      return;
    }

    try {
      const status = await checkAdminAuthorization(token);
      res.json({
        isAdmin: status.isAdmin,
        isPrimaryOwner: status.isPrimaryOwner,
        email: status.email,
        allowlistConfigured: status.allowlistConfigured,
      });
    } catch (err: any) {
      res.status(401).json({ error: err?.message || 'Invalid authentication token.' });
    }
  });

  router.get('/overview', async (req, res) => {
    const admin = await requireVerifiedAdmin(req, res);
    if (!admin) return;

    const fbMeta = getFirebaseProjectMeta(projectRootDir);
    const overview = getTelemetryOverview();
    const adminSelectedGeminiModel = geminiCore.getAdminSelectedModel();

    res.json({
      admin: {
        email: admin.email,
        uid: admin.uid,
        isPrimaryOwner: admin.isPrimaryOwner,
        primaryOwnerEmail: PRIMARY_ADMIN_EMAIL,
        allowlistEmails: admin.allowlistEmails,
        allowlistConfigured: admin.allowlistConfigured,
      },
      environment: {
        geminiConfigured: loadGeminiKeySlotsFromEnv(process.env).length > 0,
        nodeEnv: process.env.NODE_ENV || 'development',
        serverStartedAt: overview.startedAt,
        uptimeSeconds: overview.uptimeSeconds,
      },
      groq: getGroqStatusSnapshot(),
      keyPool: geminiCore.geminiKeyPool.getSnapshot(loadGeminiKeySlotsFromEnv(process.env)),
      geminiModelSelection: adminSelectedGeminiModel,
      availableGeminiModels: buildGeminiModelAvailabilityList(overview.lastQuotaProbe),
      routingTable: [
        {
          feature: 'General Chat & Docs',
          model: adminSelectedGeminiModel
            ? `${adminSelectedGeminiModel} (Pinned)`
            : `${TEXT_MODEL} (Auto)`,
          tier: 'free',
          notes: adminSelectedGeminiModel
            ? 'Pinned in Admin Dashboard; automatic fallback remains enabled'
            : 'PDF, Word (.docx), Excel (.xlsx), PPT (.pptx), media',
        },
        {
          feature: 'Deep Reasoning (Think)',
          model:
            adminSelectedGeminiModel && adminSelectedGeminiModel !== THINKING_MODEL
              ? `${adminSelectedGeminiModel} (Pinned)`
              : THINKING_MODEL,
          tier: 'free',
          notes:
            adminSelectedGeminiModel && adminSelectedGeminiModel !== THINKING_MODEL
              ? 'Pinned override active (thinking budget applied only on thinking-capable models)'
              : 'thinkingLevel: HIGH',
        },
        {
          feature: 'Fast Mode & Fallbacks',
          model: resolveGeminiModelChain({
            defaultModelForMode: 'gemini-3.5-flash-lite',
            pinnedModel: adminSelectedGeminiModel,
            fallbackModels: FALLBACK_MODELS,
            supportsFallback: true,
          }).models.join(' → '),
          tier: 'free',
          notes: 'Automatic failover chain',
        },
        {
          feature: 'Sort, Score & Decide',
          model: DECISION_MODEL,
          tier: 'free',
          notes: 'Calibrated noul / choice / score (v1beta)',
        },
        {
          feature: 'Web Search Grounding',
          model: `${adminSelectedGeminiModel || SEARCH_MODEL} + googleSearch`,
          tier: 'restricted',
          notes: 'Free tier quota may be 0 on developer keys',
        },
        {
          feature: 'Image Generation',
          model: IMAGE_MODEL,
          tier: 'restricted',
          notes: 'gemini-3.1-flash-lite-image requires paid key; legacy free quota may be 0',
        },
        {
          feature: 'Deep Reasoning / Interactive Tier',
          model: 'gemini-4-carbon, gemini-4-neon',
          tier: 'paid_only',
          notes: 'Requires paid API key (not active in free routing)',
        },
      ],
      usage: overview,
      firebase: {
        projectId: fbMeta.projectId,
        firestoreDatabaseId: fbMeta.firestoreDatabaseId,
        enterpriseFreeDailyLimits: {
          readUnitsPerDay: 50_000,
          writeUnitsPerDay: 40_000,
          realtimeUpdatesPerDay: 50_000,
          resetSchedule: 'Midnight Pacific (PT)',
        },
        consoleUsageUrl:
          fbMeta.projectId && fbMeta.firestoreDatabaseId
            ? `https://console.firebase.google.com/project/${fbMeta.projectId}/firestore/databases/${fbMeta.firestoreDatabaseId}/usage`
            : null,
      },
    });
  });

  router.put('/gemini-model', async (req, res) => {
    const admin = await requireVerifiedAdmin(req, res);
    if (!admin) return;

    const rawModel = req.body?.model;
    const isAuto =
      rawModel === null ||
      rawModel === undefined ||
      rawModel === '' ||
      (typeof rawModel === 'string' && rawModel.trim().toLowerCase() === 'auto');

    if (!isAuto && !isValidSelectableGeminiModel(rawModel)) {
      res.status(400).json({
        error:
          'Unsupported Gemini model selection. Choose Auto or an available free-tier chat model.',
      });
      return;
    }

    const nextSelection = isAuto ? null : normalizeGeminiModelSelection(rawModel);
    geminiCore.setAdminSelectedModel(nextSelection);
    const overview = getTelemetryOverview();

    res.json({
      selectedModel: nextSelection,
      availableGeminiModels: buildGeminiModelAvailabilityList(overview.lastQuotaProbe),
    });
  });

  router.post('/probe-groq', async (req, res) => {
    const admin = await requireVerifiedAdmin(req, res);
    if (!admin) return;

    await probeGroqHealth();
    res.json({ groq: getGroqStatusSnapshot() });
  });

  router.get('/api-keys/status', async (req, res) => {
    const admin = await requireVerifiedAdmin(req, res);
    if (!admin) return;
    const token = extractBearerToken(req);
    if (token) {
      await syncRevokedKeysFromFirestoreRest({ idToken: token, source: 'admin_sync' });
    }
    res.json({
      secretConfigured: isApiKeySecretConfigured(),
      staticEnvKeysConfigured: hasStaticEnvKeysConfigured(),
      lastUsedByKeyId: getApiKeyLastUsedSnapshot(),
      revocationStatus: getRevocationStatusSnapshot(),
    });
  });

  router.post('/api-keys', async (req, res) => {
    const admin = await requireVerifiedAdmin(req, res);
    if (!admin) return;

    const labelCheck = validateApiKeyLabel(req.body?.label);
    if (!labelCheck.valid) {
      res.status(400).json({ error: labelCheck.error });
      return;
    }

    const scopes = normalizeApiKeyScopes(req.body?.scopes);
    if (scopes.length === 0) {
      res.status(400).json({ error: 'Select at least one scope (Chat, OpenAI Endpoint, or MCP).' });
      return;
    }

    const rawExpiry = typeof req.body?.expiry === 'string' ? req.body.expiry : '90d';
    const expiry: AdminApiKeyExpiry = VALID_API_KEY_EXPIRIES.has(rawExpiry as AdminApiKeyExpiry)
      ? (rawExpiry as AdminApiKeyExpiry)
      : '90d';

    const { key, record } = issueSignedAdminApiKey({
      label: labelCheck.label,
      scopes,
      expiry,
      createdByEmail: admin.email,
    });

    res.status(201).json({
      key,
      record,
      secretConfigured: isApiKeySecretConfigured(),
    });
  });

  router.post('/api-keys/sync-revoked', async (req, res) => {
    const admin = await requireVerifiedAdmin(req, res);
    if (!admin) return;

    const rawIds = Array.isArray(req.body?.ids) ? req.body.ids.slice(0, 200) : [];
    const added = syncRevokedApiKeyIds(rawIds, { source: 'admin_sync' });
    res.json({
      synced: added,
      lastUsedByKeyId: getApiKeyLastUsedSnapshot(),
      revocationStatus: getRevocationStatusSnapshot(),
    });
  });

  router.post('/api-keys/:id/revoke', async (req, res) => {
    const admin = await requireVerifiedAdmin(req, res);
    if (!admin) return;

    const keyId = typeof req.params.id === 'string' ? req.params.id.trim() : '';
    if (!/^ak_[a-f0-9]{12,32}$/.test(keyId)) {
      res.status(400).json({ error: 'Invalid API key ID.' });
      return;
    }
    markApiKeyRevoked(keyId);
    res.json({
      revoked: true,
      id: keyId,
      revokedAt: Date.now(),
      revocationStatus: getRevocationStatusSnapshot(),
    });
  });

  router.post('/probe-quotas', async (req, res) => {
    const admin = await requireVerifiedAdmin(req, res);
    if (!admin) return;

    try {
      const { ai, decisionsAi } = geminiCore.ensureClients();

      const classifyProbeError = (err: any): {
        status: QuotaProbeModelResult['status'];
        detail: string;
      } => {
        const rawMsg = String(err?.message || 'Request failed');
        const lower = rawMsg.toLowerCase();
        if (err?.status === 429 || lower.includes('resource_exhausted') || lower.includes('quota')) {
          return {
            status: 'quota_limited',
            detail: '429 Quota exhausted or limit 0 on current API key',
          };
        }
        if (lower.includes('billing') || lower.includes('not enabled')) {
          return { status: 'billing_required', detail: 'Requires billing-enabled Cloud project' };
        }
        if (
          err?.status === 404 ||
          lower.includes('not found') ||
          lower.includes('no longer available')
        ) {
          return { status: 'unavailable', detail: 'Model unavailable or retired' };
        }
        return { status: 'error', detail: parseGeminiError(err).slice(0, 140) };
      };

      const runTimed = async (
        id: string,
        label: string,
        model: string,
        tier: QuotaProbeModelResult['tier'],
        fn: () => Promise<void>
      ): Promise<QuotaProbeModelResult> => {
        const start = Date.now();
        try {
          await Promise.race([
            fn(),
            new Promise<never>((_, reject) =>
              setTimeout(() => reject(new Error('Probe timed out after 8000ms')), 8000)
            ),
          ]);
          return {
            id,
            label,
            model,
            tier,
            status: 'available',
            latencyMs: Date.now() - start,
            detail: 'Responded normally on current API key',
          };
        } catch (err: any) {
          const classified = classifyProbeError(err);
          return {
            id,
            label,
            model,
            tier,
            status: classified.status,
            latencyMs: Date.now() - start,
            detail: classified.detail,
          };
        }
      };

      const results = await Promise.all([
        runTimed('helium-text', 'General Chat & Docs', 'gemini-helium', 'free', async () => {
          await ai.models.generateContent({ model: 'gemini-helium', contents: 'OK' });
        }),
        runTimed('helium-think', 'Deep Reasoning (HIGH)', 'gemini-helium', 'free', async () => {
          await ai.models.generateContent({
            model: 'gemini-helium',
            contents: 'OK',
            config: { thinkingConfig: { thinkingLevel: ThinkingLevel.HIGH } },
          });
        }),
        runTimed('flash-lite', 'Fast & Fallback Tier', 'gemini-3.5-flash-lite', 'free', async () => {
          await ai.models.generateContent({ model: 'gemini-3.5-flash-lite', contents: 'OK' });
        }),
        runTimed('hydrogen', 'Secondary Fallback', 'gemini-4-hydrogen', 'free', async () => {
          await ai.models.generateContent({ model: 'gemini-4-hydrogen', contents: 'OK' });
        }),
        runTimed('decisions', 'Sort, Score & Decide', DECISION_MODEL, 'free', async () => {
          await createDecisionEvaluation(decisionsAi, 'ping', {
            ok: { type: 'noul', instructions: 'Is this valid?' },
          });
        }),
        runTimed(
          'search',
          'Web Search Grounding',
          'gemini-helium + googleSearch',
          'paid_or_restricted',
          async () => {
            await ai.models.generateContent({
              model: 'gemini-helium',
              contents: 'What year is it?',
              config: { tools: [{ googleSearch: {} }] },
            });
          }
        ),
        runTimed(
          'image',
          'Image Generation',
          'gemini-2.5-flash-image',
          'paid_or_restricted',
          async () => {
            await ai.models.generateContent({
              model: 'gemini-2.5-flash-image',
              contents: '1px white dot',
            });
          }
        ),
      ]);

      const snapshot = { probedAt: Date.now(), results };
      setLastQuotaProbeSnapshot(snapshot);
      res.json(snapshot);
    } catch (err: any) {
      res.status(500).json({ error: parseGeminiError(err) });
    }
  });

  return router;
}
