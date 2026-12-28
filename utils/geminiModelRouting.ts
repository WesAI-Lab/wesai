export type GeminiProbeAvailability =
  | 'available'
  | 'quota_limited'
  | 'billing_required'
  | 'unavailable'
  | 'error'
  | 'untested';

export interface GeminiModelOption {
  id: string;
  label: string;
  description: string;
  tier: 'free';
  supportsThinking: boolean;
  supportsSearch: boolean;
}

export interface GeminiAvailableModelStatus extends GeminiModelOption {
  availability: GeminiProbeAvailability;
  latencyMs: number | null;
  detail: string;
}

export interface GeminiProbeRowLike {
  id: string;
  model: string;
  status: 'available' | 'quota_limited' | 'billing_required' | 'unavailable' | 'error';
  latencyMs: number;
  detail: string;
}

export interface GeminiProbeSnapshotLike {
  probedAt: number;
  results: GeminiProbeRowLike[];
}

export const GEMINI_MODEL_STORAGE_KEY = 'wesai_gemini_model';
export const GEMINI_MODEL_CHANGE_EVENT = 'wesai-gemini-model-change';

/**
 * Curated, non-deprecated free-tier Gemini chat models supported by WesAI.
 */
export const SELECTABLE_GEMINI_MODELS: readonly GeminiModelOption[] = [
  {
    id: 'gemini-helium',
    label: 'Gemini Helium',
    description: 'Primary generalist model for chat, docs, search, and deep reasoning',
    tier: 'free',
    supportsThinking: true,
    supportsSearch: true,
  },
  {
    id: 'gemini-3.5-flash-lite',
    label: 'Gemini 3.5 Flash-Lite',
    description: 'Low-latency fast responses and primary automatic fallback',
    tier: 'free',
    supportsThinking: false,
    supportsSearch: true,
  },
  {
    id: 'gemini-4-hydrogen',
    label: 'Gemini 4 Hydrogen',
    description: 'Lightweight secondary fallback model',
    tier: 'free',
    supportsThinking: false,
    supportsSearch: true,
  },
];

const SELECTABLE_GEMINI_MODEL_SET = new Set(SELECTABLE_GEMINI_MODELS.map((m) => m.id));

export function isValidSelectableGeminiModel(raw: unknown): raw is string {
  return typeof raw === 'string' && SELECTABLE_GEMINI_MODEL_SET.has(raw.trim());
}

/**
 * Normalizes a requested/stored Gemini model selection.
 * Returns `null` for Auto (`null`, `undefined`, `""`, `"auto"`, or unsupported IDs).
 */
export function normalizeGeminiModelSelection(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.toLowerCase() === 'auto') return null;
  return SELECTABLE_GEMINI_MODEL_SET.has(trimmed) ? trimmed : null;
}

export function getStoredGeminiModelSelection(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return normalizeGeminiModelSelection(window.localStorage.getItem(GEMINI_MODEL_STORAGE_KEY));
  } catch {
    return null;
  }
}

export function setStoredGeminiModelSelection(modelId: string | null): string | null {
  const normalized = normalizeGeminiModelSelection(modelId);
  if (typeof window !== 'undefined') {
    try {
      if (normalized) {
        window.localStorage.setItem(GEMINI_MODEL_STORAGE_KEY, normalized);
      } else {
        window.localStorage.removeItem(GEMINI_MODEL_STORAGE_KEY);
      }
      window.dispatchEvent(
        new CustomEvent(GEMINI_MODEL_CHANGE_EVENT, {
          detail: { modelId: normalized },
        })
      );
    } catch {
      // Ignore storage errors
    }
  }
  return normalized;
}

export function getGeminiModelOption(modelId: string): GeminiModelOption | undefined {
  return SELECTABLE_GEMINI_MODELS.find((m) => m.id === modelId);
}

export function supportsThinkingForGeminiModel(modelId: string): boolean {
  return getGeminiModelOption(modelId)?.supportsThinking ?? false;
}

export function stripUnsupportedModelConfig(
  modelId: string,
  chatConfig: Record<string, any>
): Record<string, any> {
  if (!chatConfig || typeof chatConfig !== 'object') return {};
  if (!supportsThinkingForGeminiModel(modelId) && 'thinkingConfig' in chatConfig) {
    const rest = { ...chatConfig };
    delete rest.thinkingConfig;
    return rest;
  }
  return chatConfig;
}

export function resolveGeminiModelChain(params: {
  defaultModelForMode: string;
  pinnedModel?: unknown;
  fallbackModels: readonly string[];
  supportsFallback: boolean;
}): {
  isAuto: boolean;
  primaryModel: string;
  models: string[];
} {
  const pinned = normalizeGeminiModelSelection(params.pinnedModel);
  const candidates = pinned
    ? params.supportsFallback
      ? [pinned, params.defaultModelForMode, ...params.fallbackModels]
      : [pinned]
    : params.supportsFallback
      ? [params.defaultModelForMode, ...params.fallbackModels]
      : [params.defaultModelForMode];

  const models = Array.from(new Set(candidates.filter((m) => typeof m === 'string' && m.length > 0)));
  return {
    isAuto: !pinned,
    primaryModel: models[0] || params.defaultModelForMode,
    models,
  };
}

export function buildGeminiModelAvailabilityList(
  probeSnapshot: GeminiProbeSnapshotLike | null | undefined
): GeminiAvailableModelStatus[] {
  const results = Array.isArray(probeSnapshot?.results) ? probeSnapshot.results : [];

  return SELECTABLE_GEMINI_MODELS.map((option) => {
    // Prefer the primary text probe row over auxiliary probes like helium-think
    const matched =
      results.find((r) => r.model === option.id && r.id !== 'helium-think') ||
      results.find((r) => r.model === option.id);

    if (!matched) {
      return {
        ...option,
        availability: 'untested',
        latencyMs: null,
        detail: 'Run live quota check to verify availability',
      };
    }

    return {
      ...option,
      availability: matched.status,
      latencyMs: typeof matched.latencyMs === 'number' ? matched.latencyMs : null,
      detail: matched.detail,
    };
  });
}

export function formatGeminiAvailabilityLabel(model: GeminiAvailableModelStatus): string {
  switch (model.availability) {
    case 'available':
      return model.latencyMs !== null ? `Available (${model.latencyMs}ms)` : 'Available';
    case 'quota_limited':
      return 'Quota / Limit 0';
    case 'billing_required':
      return 'Paid Key Required';
    case 'unavailable':
      return 'Unavailable';
    case 'error':
      return 'Probe Error';
    default:
      return 'Untested';
  }
}

export function pickFirstAvailableGeminiModel(
  models: readonly GeminiAvailableModelStatus[]
): GeminiAvailableModelStatus | null {
  return models.find((m) => m.availability === 'available') ?? null;
}
