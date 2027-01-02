export type GeminiKeySlotStatus = 'ready' | 'cooldown' | 'auth_error';

export interface GeminiKeySlotConfig {
  slotId: string;
  label: string;
  envVar: string;
  apiKey: string;
}

export interface GeminiKeySlotSnapshot {
  slotId: string;
  label: string;
  envVar: string;
  status: GeminiKeySlotStatus;
  cooldownRemainingSec: number;
  calls: number;
  successes: number;
  quotaErrors429: number;
  lastUsedAt: number | null;
  lastError?: string;
}

export interface GeminiModelCooldownSnapshot {
  model: string;
  cooldownRemainingSec: number;
  cooledKeyCount: number;
  totalKeyCount: number;
}

export interface GeminiKeyPoolSnapshot {
  configuredCount: number;
  readyCount: number;
  rotationEnabled: boolean;
  defaultCooldownSec: number;
  slots: GeminiKeySlotSnapshot[];
  activeModelCooldowns: GeminiModelCooldownSnapshot[];
}

export interface PlannedGeminiAttempt {
  slot: GeminiKeySlotConfig;
  model: string;
  inCooldown: boolean;
}

const DEFAULT_QUOTA_COOLDOWN_MS = 60_000;
const AUTH_ERROR_COOLDOWN_MS = 10 * 60_000;
const MAX_KEY_SLOTS = 5;

/**
 * Loads deduplicated Gemini API keys from server environment variables.
 * Supports GEMINI_API_KEY, GEMINI_API_KEY_2, GEMINI_API_KEY_3, and optional
 * comma/newline-separated GEMINI_API_KEYS.
 */
export function loadGeminiKeySlotsFromEnv(
  env: Record<string, string | undefined> = process.env
): GeminiKeySlotConfig[] {
  const candidates: Array<{ envVar: string; raw: string | undefined }> = [
    { envVar: 'GEMINI_API_KEY', raw: env.GEMINI_API_KEY },
    { envVar: 'GEMINI_API_KEY_2', raw: env.GEMINI_API_KEY_2 },
    { envVar: 'GEMINI_API_KEY_3', raw: env.GEMINI_API_KEY_3 },
  ];

  const listRaw = env.GEMINI_API_KEYS?.trim();
  if (listRaw) {
    const parts = listRaw
      .split(/[\r\n,;]+/)
      .map((item) => item.trim())
      .filter(Boolean);
    for (const part of parts) {
      candidates.push({ envVar: 'GEMINI_API_KEYS', raw: part });
    }
  }

  const seenKeys = new Set<string>();
  const slots: GeminiKeySlotConfig[] = [];

  for (const candidate of candidates) {
    const key = typeof candidate.raw === 'string' ? candidate.raw.trim() : '';
    if (!key || seenKeys.has(key)) continue;
    seenKeys.add(key);
    const index = slots.length + 1;
    slots.push({
      slotId: `key-${index}`,
      label: `Key ${index}`,
      envVar: candidate.envVar,
      apiKey: key,
    });
    if (slots.length >= MAX_KEY_SLOTS) break;
  }

  return slots;
}

interface SlotRuntimeState {
  calls: number;
  successes: number;
  quotaErrors429: number;
  lastUsedAt: number | null;
  lastError?: string;
  authBlockedUntil: number;
  modelCooldowns: Map<string, number>;
  modelConsecutiveQuota: Map<string, number>;
}

export class GeminiKeyPoolManager {
  private readonly nowFn: () => number;
  private readonly quotaCooldownMs: number;
  private readonly authCooldownMs: number;
  private roundRobinCursor = 0;
  private readonly slotStates = new Map<string, SlotRuntimeState>();

  constructor(options?: {
    now?: () => number;
    quotaCooldownMs?: number;
    authCooldownMs?: number;
  }) {
    this.nowFn = options?.now ?? (() => Date.now());
    this.quotaCooldownMs = options?.quotaCooldownMs ?? DEFAULT_QUOTA_COOLDOWN_MS;
    this.authCooldownMs = options?.authCooldownMs ?? AUTH_ERROR_COOLDOWN_MS;
  }

  private getOrCreateState(slotId: string): SlotRuntimeState {
    let state = this.slotStates.get(slotId);
    if (!state) {
      state = {
        calls: 0,
        successes: 0,
        quotaErrors429: 0,
        lastUsedAt: null,
        authBlockedUntil: 0,
        modelCooldowns: new Map(),
        modelConsecutiveQuota: new Map(),
      };
      this.slotStates.set(slotId, state);
    }
    return state;
  }

  private getCooldownUntil(slotId: string, model: string, now: number): number {
    const state = this.slotStates.get(slotId);
    if (!state) return 0;
    const authUntil = state.authBlockedUntil > now ? state.authBlockedUntil : 0;
    const modelUntilRaw = state.modelCooldowns.get(model) ?? 0;
    const modelUntil = modelUntilRaw > now ? modelUntilRaw : 0;
    if (modelUntil === 0 && modelUntilRaw > 0) {
      state.modelCooldowns.delete(model);
    }
    return Math.max(authUntil, modelUntil);
  }

  /**
   * Orders configured key slots starting from a round-robin cursor so traffic
   * distributes evenly across healthy keys and fails over cleanly.
   */
  public getRotatedSlots(slots: readonly GeminiKeySlotConfig[]): GeminiKeySlotConfig[] {
    if (slots.length <= 1) return [...slots];
    const start = this.roundRobinCursor % slots.length;
    this.roundRobinCursor = (this.roundRobinCursor + 1) % slots.length;
    return [...slots.slice(start), ...slots.slice(0, start)];
  }

  /**
   * Builds an ordered attempt plan across `(slot, model)` pairs:
   * 1. Ready `(slot, model)` pairs ordered by model priority, rotating healthy keys.
   *    (Preserves primary model quality via another API key before falling back to a lighter model.)
   * 2. If all pairs are currently on cooldown, falls back to cooled pairs sorted by earliest recovery.
   */
  public planAttempts(
    slots: readonly GeminiKeySlotConfig[],
    models: readonly string[]
  ): PlannedGeminiAttempt[] {
    if (slots.length === 0 || models.length === 0) return [];
    const now = this.nowFn();
    const rotatedSlots = this.getRotatedSlots(slots);

    const readyAttempts: PlannedGeminiAttempt[] = [];
    const cooledAttempts: Array<PlannedGeminiAttempt & { cooldownUntil: number }> = [];

    for (const model of models) {
      for (const slot of rotatedSlots) {
        const cooldownUntil = this.getCooldownUntil(slot.slotId, model, now);
        if (cooldownUntil > now) {
          cooledAttempts.push({
            slot,
            model,
            inCooldown: true,
            cooldownUntil,
          });
        } else {
          readyAttempts.push({
            slot,
            model,
            inCooldown: false,
          });
        }
      }
    }

    cooledAttempts.sort((a, b) => a.cooldownUntil - b.cooldownUntil);

    return [
      ...readyAttempts,
      ...cooledAttempts.map(({ slot, model, inCooldown }) => ({
        slot,
        model,
        inCooldown,
      })),
    ];
  }

  /**
   * Picks the best currently available key slot for single-key transports (e.g. Live WebSocket).
   */
  public pickBestSlot(
    slots: readonly GeminiKeySlotConfig[],
    model: string
  ): GeminiKeySlotConfig | null {
    const planned = this.planAttempts(slots, [model]);
    return planned[0]?.slot ?? null;
  }

  public recordSuccess(slotId: string, model: string): void {
    const now = this.nowFn();
    const state = this.getOrCreateState(slotId);
    state.calls += 1;
    state.successes += 1;
    state.lastUsedAt = now;
    state.authBlockedUntil = 0;
    state.lastError = undefined;
    state.modelCooldowns.delete(model);
    state.modelConsecutiveQuota.delete(model);
  }

  public recordFailure(params: {
    slotId: string;
    model: string;
    isQuotaError?: boolean;
    isAuthOrBillingError?: boolean;
    cooldownMs?: number;
    errorSummary?: string;
  }): void {
    const now = this.nowFn();
    const state = this.getOrCreateState(params.slotId);
    state.calls += 1;
    state.lastUsedAt = now;
    if (params.errorSummary) {
      state.lastError = params.errorSummary.slice(0, 160);
    }

    if (params.isQuotaError) {
      state.quotaErrors429 += 1;
      const consecutive = (state.modelConsecutiveQuota.get(params.model) ?? 0) + 1;
      state.modelConsecutiveQuota.set(params.model, consecutive);
      const escalatedDefaultMs =
        this.quotaCooldownMs * Math.pow(2, Math.min(consecutive - 1, 4));
      const requestedMs =
        typeof params.cooldownMs === 'number' && Number.isFinite(params.cooldownMs)
          ? params.cooldownMs
          : escalatedDefaultMs;
      const duration = Math.max(5_000, Math.min(10 * 60_000, requestedMs));
      state.modelCooldowns.set(params.model, now + duration);
    }

    if (params.isAuthOrBillingError) {
      state.authBlockedUntil = now + this.authCooldownMs;
    }
  }

  public getSnapshot(slots: readonly GeminiKeySlotConfig[]): GeminiKeyPoolSnapshot {
    const now = this.nowFn();
    const modelCooldownMap = new Map<string, { maxUntil: number; count: number }>();

    const slotSnapshots: GeminiKeySlotSnapshot[] = slots.map((slot) => {
      const state = this.slotStates.get(slot.slotId);
      const authBlocked = Boolean(state && state.authBlockedUntil > now);

      let maxModelCooldown = 0;
      if (state) {
        for (const [model, until] of state.modelCooldowns.entries()) {
          if (until <= now) {
            state.modelCooldowns.delete(model);
            continue;
          }
          if (until > maxModelCooldown) maxModelCooldown = until;
          const existing = modelCooldownMap.get(model) ?? { maxUntil: 0, count: 0 };
          existing.count += 1;
          if (until > existing.maxUntil) existing.maxUntil = until;
          modelCooldownMap.set(model, existing);
        }
      }

      const activeCooldownUntil = authBlocked
        ? state!.authBlockedUntil
        : maxModelCooldown;
      const status: GeminiKeySlotStatus = authBlocked
        ? 'auth_error'
        : maxModelCooldown > now
          ? 'cooldown'
          : 'ready';

      return {
        slotId: slot.slotId,
        label: slot.label,
        envVar: slot.envVar,
        status,
        cooldownRemainingSec:
          activeCooldownUntil > now
            ? Math.max(1, Math.ceil((activeCooldownUntil - now) / 1000))
            : 0,
        calls: state?.calls ?? 0,
        successes: state?.successes ?? 0,
        quotaErrors429: state?.quotaErrors429 ?? 0,
        lastUsedAt: state?.lastUsedAt ?? null,
        lastError: state?.lastError,
      };
    });

    const activeModelCooldowns: GeminiModelCooldownSnapshot[] = Array.from(
      modelCooldownMap.entries()
    )
      .map(([model, info]) => ({
        model,
        cooldownRemainingSec: Math.max(1, Math.ceil((info.maxUntil - now) / 1000)),
        cooledKeyCount: info.count,
        totalKeyCount: slots.length,
      }))
      .sort((a, b) => a.cooldownRemainingSec - b.cooldownRemainingSec);

    return {
      configuredCount: slots.length,
      readyCount: slotSnapshots.filter((s) => s.status === 'ready').length,
      rotationEnabled: slots.length > 1,
      defaultCooldownSec: Math.round(this.quotaCooldownMs / 1000),
      slots: slotSnapshots,
      activeModelCooldowns,
    };
  }
}

const TARGET_SEPARATOR = '::';

export function encodeAttemptTarget(slotId: string, model: string): string {
  return `${slotId}${TARGET_SEPARATOR}${model}`;
}

export function decodeAttemptTarget(target: string): { slotId: string; model: string } {
  const idx = target.indexOf(TARGET_SEPARATOR);
  if (idx === -1) {
    return { slotId: 'key-1', model: target };
  }
  return {
    slotId: target.slice(0, idx),
    model: target.slice(idx + TARGET_SEPARATOR.length),
  };
}
