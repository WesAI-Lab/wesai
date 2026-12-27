export interface AdminDailyModelSummary {
  model: string;
  calls: number;
  tokens: number;
  quotaErrors: number;
}

export interface AdminDailyMetricRecord {
  dateKey: string; // YYYY-MM-DD (UTC)
  calls: number;
  successes: number;
  quotaErrors429: number;
  otherErrors: number;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  firestoreReads: number;
  firestoreWrites: number;
  lastServerStartedAt: number;
  lastServerCalls: number;
  lastServerSuccesses: number;
  lastServerQuotaErrors: number;
  lastServerOtherErrors: number;
  lastServerInputTokens: number;
  lastServerOutputTokens: number;
  lastServerTokens: number;
  modelSummary?: AdminDailyModelSummary[];
  updatedByUid: string;
  updatedAt: number;
}

export interface LiveServerUsageTotals {
  calls: number;
  successes: number;
  quotaErrors429: number;
  otherErrors: number;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
}

export interface RollupChartPoint {
  dateKey: string;
  label: string;
  shortDay: string;
  calls: number;
  tokens: number;
  quotaErrors: number;
  otherErrors: number;
}

export interface LifetimeRollupSummary {
  daysTracked: number;
  calls: number;
  successes: number;
  quotaErrors429: number;
  otherErrors: number;
  totalTokens: number;
  inputTokens: number;
  outputTokens: number;
}

export const MAX_MODEL_SUMMARY = 20;

export function getUtcDateKey(ts: number = Date.now()): string {
  const d = new Date(ts);
  const year = d.getUTCFullYear();
  const month = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function nonNeg(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

function mergeModelSummaries(
  existing: AdminDailyModelSummary[] | undefined,
  liveModels: Array<{ model: string; calls: number; totalTokens: number; quotaErrors429: number }>,
  isSameServerRun: boolean
): AdminDailyModelSummary[] {
  const map = new Map<string, AdminDailyModelSummary>();
  if (Array.isArray(existing)) {
    for (const row of existing) {
      if (!row?.model) continue;
      map.set(row.model, {
        model: String(row.model).slice(0, 80),
        calls: nonNeg(row.calls),
        tokens: nonNeg(row.tokens),
        quotaErrors: nonNeg(row.quotaErrors),
      });
    }
  }

  for (const live of liveModels) {
    if (!live?.model) continue;
    const prev = map.get(live.model);
    if (!prev) {
      map.set(live.model, {
        model: String(live.model).slice(0, 80),
        calls: nonNeg(live.calls),
        tokens: nonNeg(live.totalTokens),
        quotaErrors: nonNeg(live.quotaErrors429),
      });
    } else if (isSameServerRun) {
      map.set(live.model, {
        model: prev.model,
        calls: Math.max(prev.calls, nonNeg(live.calls)),
        tokens: Math.max(prev.tokens, nonNeg(live.totalTokens)),
        quotaErrors: Math.max(prev.quotaErrors, nonNeg(live.quotaErrors429)),
      });
    } else {
      map.set(live.model, {
        model: prev.model,
        calls: prev.calls + nonNeg(live.calls),
        tokens: prev.tokens + nonNeg(live.totalTokens),
        quotaErrors: prev.quotaErrors + nonNeg(live.quotaErrors429),
      });
    }
  }

  return Array.from(map.values())
    .sort((a, b) => b.calls - a.calls || b.tokens - a.tokens)
    .slice(0, MAX_MODEL_SUMMARY);
}

/**
 * Idempotently merges a live server uptime snapshot into today's persisted daily rollup.
 * - Same serverStartedAt: adds ONLY the positive delta since the last merged uptime snapshot (never double-counts).
 * - New serverStartedAt (after a restart): adds the full new uptime counters onto the persisted daily totals.
 */
export function mergeServerSnapshotIntoDailyRollup(params: {
  existing: AdminDailyMetricRecord | null;
  dateKey: string;
  serverStartedAt: number;
  liveTotals: LiveServerUsageTotals;
  liveModels: Array<{ model: string; calls: number; totalTokens: number; quotaErrors429: number }>;
  firestoreReads: number;
  firestoreWrites: number;
  updatedByUid: string;
  nowMs?: number;
}): { record: AdminDailyMetricRecord; changed: boolean } {
  const now = params.nowMs ?? Date.now();
  const prev = params.existing;
  const serverStartedAt = nonNeg(params.serverStartedAt);
  const liveCalls = nonNeg(params.liveTotals.calls);
  const liveSuccesses = nonNeg(params.liveTotals.successes);
  const liveQuota = nonNeg(params.liveTotals.quotaErrors429);
  const liveOther = nonNeg(params.liveTotals.otherErrors);
  const liveInput = nonNeg(params.liveTotals.inputTokens);
  const liveOutput = nonNeg(params.liveTotals.outputTokens);
  const liveTokens = nonNeg(params.liveTotals.totalTokens);
  const fsReads = nonNeg(params.firestoreReads);
  const fsWrites = nonNeg(params.firestoreWrites);

  if (!prev) {
    const record: AdminDailyMetricRecord = {
      dateKey: params.dateKey,
      calls: liveCalls,
      successes: liveSuccesses,
      quotaErrors429: liveQuota,
      otherErrors: liveOther,
      inputTokens: liveInput,
      outputTokens: liveOutput,
      totalTokens: liveTokens,
      firestoreReads: fsReads,
      firestoreWrites: fsWrites,
      lastServerStartedAt: serverStartedAt,
      lastServerCalls: liveCalls,
      lastServerSuccesses: liveSuccesses,
      lastServerQuotaErrors: liveQuota,
      lastServerOtherErrors: liveOther,
      lastServerInputTokens: liveInput,
      lastServerOutputTokens: liveOutput,
      lastServerTokens: liveTokens,
      modelSummary: mergeModelSummaries([], params.liveModels, false),
      updatedByUid: params.updatedByUid,
      updatedAt: now,
    };
    return { record, changed: true };
  }

  const isSameServerRun = prev.lastServerStartedAt === serverStartedAt;

  const deltaCalls = isSameServerRun ? Math.max(0, liveCalls - nonNeg(prev.lastServerCalls)) : liveCalls;
  const deltaSuccesses = isSameServerRun ? Math.max(0, liveSuccesses - nonNeg(prev.lastServerSuccesses)) : liveSuccesses;
  const deltaQuota = isSameServerRun ? Math.max(0, liveQuota - nonNeg(prev.lastServerQuotaErrors)) : liveQuota;
  const deltaOther = isSameServerRun ? Math.max(0, liveOther - nonNeg(prev.lastServerOtherErrors)) : liveOther;
  const deltaInput = isSameServerRun ? Math.max(0, liveInput - nonNeg(prev.lastServerInputTokens)) : liveInput;
  const deltaOutput = isSameServerRun ? Math.max(0, liveOutput - nonNeg(prev.lastServerOutputTokens)) : liveOutput;
  const deltaTokens = isSameServerRun ? Math.max(0, liveTokens - nonNeg(prev.lastServerTokens)) : liveTokens;

  const nextFsReads = Math.max(nonNeg(prev.firestoreReads), fsReads);
  const nextFsWrites = Math.max(nonNeg(prev.firestoreWrites), fsWrites);
  const fsChanged = nextFsReads !== nonNeg(prev.firestoreReads) || nextFsWrites !== nonNeg(prev.firestoreWrites);

  const hasDelta =
    !isSameServerRun ||
    deltaCalls > 0 ||
    deltaSuccesses > 0 ||
    deltaQuota > 0 ||
    deltaOther > 0 ||
    deltaInput > 0 ||
    deltaOutput > 0 ||
    deltaTokens > 0 ||
    fsChanged;

  const record: AdminDailyMetricRecord = {
    dateKey: params.dateKey,
    calls: nonNeg(prev.calls) + deltaCalls,
    successes: nonNeg(prev.successes) + deltaSuccesses,
    quotaErrors429: nonNeg(prev.quotaErrors429) + deltaQuota,
    otherErrors: nonNeg(prev.otherErrors) + deltaOther,
    inputTokens: nonNeg(prev.inputTokens) + deltaInput,
    outputTokens: nonNeg(prev.outputTokens) + deltaOutput,
    totalTokens: nonNeg(prev.totalTokens) + deltaTokens,
    firestoreReads: nextFsReads,
    firestoreWrites: nextFsWrites,
    lastServerStartedAt: serverStartedAt,
    lastServerCalls: isSameServerRun ? Math.max(nonNeg(prev.lastServerCalls), liveCalls) : liveCalls,
    lastServerSuccesses: isSameServerRun ? Math.max(nonNeg(prev.lastServerSuccesses), liveSuccesses) : liveSuccesses,
    lastServerQuotaErrors: isSameServerRun ? Math.max(nonNeg(prev.lastServerQuotaErrors), liveQuota) : liveQuota,
    lastServerOtherErrors: isSameServerRun ? Math.max(nonNeg(prev.lastServerOtherErrors), liveOther) : liveOther,
    lastServerInputTokens: isSameServerRun ? Math.max(nonNeg(prev.lastServerInputTokens), liveInput) : liveInput,
    lastServerOutputTokens: isSameServerRun ? Math.max(nonNeg(prev.lastServerOutputTokens), liveOutput) : liveOutput,
    lastServerTokens: isSameServerRun ? Math.max(nonNeg(prev.lastServerTokens), liveTokens) : liveTokens,
    modelSummary: mergeModelSummaries(prev.modelSummary, params.liveModels, isSameServerRun),
    updatedByUid: params.updatedByUid,
    updatedAt: hasDelta ? now : prev.updatedAt,
  };

  return { record, changed: hasDelta };
}

export function buildDailyRollupSeries(
  records: AdminDailyMetricRecord[],
  days = 14,
  nowMs: number = Date.now()
): RollupChartPoint[] {
  const byKey = new Map<string, AdminDailyMetricRecord>();
  for (const r of records) {
    if (r?.dateKey) byKey.set(r.dateKey, r);
  }

  const out: RollupChartPoint[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const ts = nowMs - i * 86_400_000;
    const dateKey = getUtcDateKey(ts);
    const d = new Date(`${dateKey}T00:00:00Z`);
    const label = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
    const shortDay = String(d.getUTCDate());
    const rec = byKey.get(dateKey);
    out.push({
      dateKey,
      label,
      shortDay,
      calls: nonNeg(rec?.calls),
      tokens: nonNeg(rec?.totalTokens),
      quotaErrors: nonNeg(rec?.quotaErrors429),
      otherErrors: nonNeg(rec?.otherErrors),
    });
  }
  return out;
}

export function summarizeLifetimeRollup(records: AdminDailyMetricRecord[]): LifetimeRollupSummary {
  const summary: LifetimeRollupSummary = {
    daysTracked: 0,
    calls: 0,
    successes: 0,
    quotaErrors429: 0,
    otherErrors: 0,
    totalTokens: 0,
    inputTokens: 0,
    outputTokens: 0,
  };

  for (const r of records) {
    if (!r) continue;
    if (nonNeg(r.calls) > 0 || nonNeg(r.totalTokens) > 0) summary.daysTracked += 1;
    summary.calls += nonNeg(r.calls);
    summary.successes += nonNeg(r.successes);
    summary.quotaErrors429 += nonNeg(r.quotaErrors429);
    summary.otherErrors += nonNeg(r.otherErrors);
    summary.totalTokens += nonNeg(r.totalTokens);
    summary.inputTokens += nonNeg(r.inputTokens);
    summary.outputTokens += nonNeg(r.outputTokens);
  }

  return summary;
}
