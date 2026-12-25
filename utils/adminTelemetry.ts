export interface ModelTelemetryStats {
  model: string;
  calls: number;
  successes: number;
  quotaErrors429: number;
  otherErrors: number;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  totalLatencyMs: number;
  avgLatencyMs: number;
  lastUsedAt: number | null;
  lastStatus: 'ok' | 'quota_429' | 'error' | 'idle';
  lastError?: string;
}

export interface EndpointTelemetryStats {
  endpoint: string;
  calls: number;
  successes: number;
  quotaErrors: number;
  lastUsedAt: number | null;
}

export interface TelemetryEventRecord {
  id: string;
  timestamp: number;
  endpoint: string;
  model: string;
  ok: boolean;
  statusCode?: number;
  latencyMs: number;
  totalTokens?: number;
  errorSummary?: string;
}

export interface QuotaProbeModelResult {
  id: string;
  label: string;
  model: string;
  tier: 'free' | 'paid_or_restricted';
  status: 'available' | 'quota_limited' | 'billing_required' | 'unavailable' | 'error';
  latencyMs: number;
  detail: string;
}

export interface QuotaProbeSnapshot {
  probedAt: number;
  results: QuotaProbeModelResult[];
}

interface HourlyBucket {
  hourKey: string;
  label: string;
  requests: number;
  tokens: number;
  quotaErrors: number;
}

const serverStartedAt = Date.now();
const modelStats = new Map<string, ModelTelemetryStats>();
const endpointStats = new Map<string, EndpointTelemetryStats>();
const hourlyBuckets = new Map<string, HourlyBucket>();
const recentEvents: TelemetryEventRecord[] = [];
let lastQuotaProbe: QuotaProbeSnapshot | null = null;
let eventSeq = 0;

function getHourKey(ts: number): { hourKey: string; label: string } {
  const d = new Date(ts);
  const year = d.getUTCFullYear();
  const month = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  const hour = String(d.getUTCHours()).padStart(2, '0');
  return {
    hourKey: `${year}-${month}-${day}T${hour}`,
    label: `${hour}:00`,
  };
}

export function recordGeminiCall(params: {
  endpoint: string;
  model: string;
  ok: boolean;
  statusCode?: number;
  latencyMs: number;
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
  isQuotaError?: boolean;
  errorSummary?: string;
}) {
  const now = Date.now();
  const latencyMs = Math.max(0, Math.round(params.latencyMs));
  const inputTokens = Math.max(0, Number(params.inputTokens) || 0);
  const outputTokens = Math.max(0, Number(params.outputTokens) || 0);
  const totalTokens = Math.max(0, Number(params.totalTokens) || inputTokens + outputTokens);
  const isQuota = Boolean(params.isQuotaError || params.statusCode === 429);

  // 1. Model stats
  const existingModel = modelStats.get(params.model) ?? {
    model: params.model,
    calls: 0,
    successes: 0,
    quotaErrors429: 0,
    otherErrors: 0,
    inputTokens: 0,
    outputTokens: 0,
    totalTokens: 0,
    totalLatencyMs: 0,
    avgLatencyMs: 0,
    lastUsedAt: null,
    lastStatus: 'idle',
  };

  existingModel.calls += 1;
  if (params.ok) {
    existingModel.successes += 1;
    existingModel.lastStatus = 'ok';
  } else if (isQuota) {
    existingModel.quotaErrors429 += 1;
    existingModel.lastStatus = 'quota_429';
    existingModel.lastError = params.errorSummary?.slice(0, 180);
  } else {
    existingModel.otherErrors += 1;
    existingModel.lastStatus = 'error';
    existingModel.lastError = params.errorSummary?.slice(0, 180);
  }
  existingModel.inputTokens += inputTokens;
  existingModel.outputTokens += outputTokens;
  existingModel.totalTokens += totalTokens;
  existingModel.totalLatencyMs += latencyMs;
  existingModel.avgLatencyMs = Math.round(existingModel.totalLatencyMs / existingModel.calls);
  existingModel.lastUsedAt = now;
  modelStats.set(params.model, existingModel);

  // 2. Endpoint stats
  const existingEndpoint = endpointStats.get(params.endpoint) ?? {
    endpoint: params.endpoint,
    calls: 0,
    successes: 0,
    quotaErrors: 0,
    lastUsedAt: null,
  };
  existingEndpoint.calls += 1;
  if (params.ok) existingEndpoint.successes += 1;
  if (isQuota) existingEndpoint.quotaErrors += 1;
  existingEndpoint.lastUsedAt = now;
  endpointStats.set(params.endpoint, existingEndpoint);

  // 3. Hourly bucket (retain up to 48 hours)
  const { hourKey, label } = getHourKey(now);
  const bucket = hourlyBuckets.get(hourKey) ?? {
    hourKey,
    label,
    requests: 0,
    tokens: 0,
    quotaErrors: 0,
  };
  bucket.requests += 1;
  bucket.tokens += totalTokens;
  if (isQuota) bucket.quotaErrors += 1;
  hourlyBuckets.set(hourKey, bucket);
  if (hourlyBuckets.size > 48) {
    const oldestKey = hourlyBuckets.keys().next().value;
    if (oldestKey) hourlyBuckets.delete(oldestKey);
  }

  // 4. Rolling recent events (max 30)
  eventSeq += 1;
  recentEvents.unshift({
    id: `evt-${now}-${eventSeq}`,
    timestamp: now,
    endpoint: params.endpoint,
    model: params.model,
    ok: params.ok,
    statusCode: params.statusCode,
    latencyMs,
    totalTokens: totalTokens || undefined,
    errorSummary: params.errorSummary?.slice(0, 180),
  });
  if (recentEvents.length > 30) {
    recentEvents.length = 30;
  }
}

export function setLastQuotaProbeSnapshot(snapshot: QuotaProbeSnapshot) {
  lastQuotaProbe = snapshot;
}

export function getTelemetryOverview() {
  const models = Array.from(modelStats.values()).sort((a, b) => b.calls - a.calls);
  const endpoints = Array.from(endpointStats.values()).sort((a, b) => b.calls - a.calls);

  const totals = models.reduce(
    (acc, m) => {
      acc.calls += m.calls;
      acc.successes += m.successes;
      acc.quotaErrors429 += m.quotaErrors429;
      acc.otherErrors += m.otherErrors;
      acc.inputTokens += m.inputTokens;
      acc.outputTokens += m.outputTokens;
      acc.totalTokens += m.totalTokens;
      return acc;
    },
    {
      calls: 0,
      successes: 0,
      quotaErrors429: 0,
      otherErrors: 0,
      inputTokens: 0,
      outputTokens: 0,
      totalTokens: 0,
    }
  );

  // Return last 12 hours contiguous UTC buckets
  const now = Date.now();
  const series: HourlyBucket[] = [];
  for (let i = 11; i >= 0; i--) {
    const ts = now - i * 3600_000;
    const { hourKey, label } = getHourKey(ts);
    series.push(
      hourlyBuckets.get(hourKey) ?? {
        hourKey,
        label,
        requests: 0,
        tokens: 0,
        quotaErrors: 0,
      }
    );
  }

  return {
    startedAt: serverStartedAt,
    uptimeSeconds: Math.floor((now - serverStartedAt) / 1000),
    totals,
    byModel: models,
    byEndpoint: endpoints,
    hourlySeries: series,
    recentEvents: [...recentEvents],
    lastQuotaProbe,
  };
}
