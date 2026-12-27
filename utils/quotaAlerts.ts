import type { AdminDailyMetricRecord } from './adminRollup';
import { getUtcDateKey } from './adminRollup';

export type QuotaAlertSeverity = 'none' | 'warning' | 'critical';

export interface QuotaAlertResult {
  severity: QuotaAlertSeverity;
  source: 'uptime' | 'daily_rollup';
  calls: number;
  quotaErrors429: number;
  ratePercent: number;
  topAffectedModel?: string;
  summary: string;
  recommendation: string;
}

export const QUOTA_ALERT_THRESHOLDS = {
  minCallsForRate: 5,
  warningRatePercent: 5,
  warningAbsoluteCount: 2,
  criticalRatePercent: 20,
  criticalAbsoluteCount: 10,
} as const;

const SEVERITY_RANK: Record<QuotaAlertSeverity, number> = {
  none: 0,
  warning: 1,
  critical: 2,
};

function computeSeverity(calls: number, quotaErrors429: number): {
  severity: QuotaAlertSeverity;
  ratePercent: number;
} {
  const safeCalls = Math.max(0, Math.floor(calls));
  const safeErrors = Math.max(0, Math.floor(quotaErrors429));
  const ratePercent = safeCalls > 0 ? Math.round((safeErrors / safeCalls) * 1000) / 10 : 0;

  if (
    safeErrors >= QUOTA_ALERT_THRESHOLDS.criticalAbsoluteCount ||
    (safeCalls >= QUOTA_ALERT_THRESHOLDS.minCallsForRate &&
      ratePercent >= QUOTA_ALERT_THRESHOLDS.criticalRatePercent)
  ) {
    return { severity: 'critical', ratePercent };
  }

  if (
    safeErrors >= QUOTA_ALERT_THRESHOLDS.warningAbsoluteCount ||
    (safeCalls >= QUOTA_ALERT_THRESHOLDS.minCallsForRate &&
      ratePercent >= QUOTA_ALERT_THRESHOLDS.warningRatePercent)
  ) {
    return { severity: 'warning', ratePercent };
  }

  return { severity: 'none', ratePercent };
}

function findTopAffectedModel(
  rows?: Array<{ model: string; quotaErrors429?: number; quotaErrors?: number }>
): string | undefined {
  if (!Array.isArray(rows) || rows.length === 0) return undefined;
  let bestModel: string | undefined;
  let bestCount = 0;
  for (const row of rows) {
    const count = Math.max(0, Number(row.quotaErrors429 ?? row.quotaErrors) || 0);
    if (count > bestCount) {
      bestCount = count;
      bestModel = row.model;
    }
  }
  return bestModel;
}

export function evaluateQuotaAlert(params: {
  uptimeTotals?: { calls: number; quotaErrors429: number } | null;
  uptimeByModel?: Array<{ model: string; quotaErrors429: number }>;
  dailyMetrics?: AdminDailyMetricRecord[];
  todayKey?: string;
}): QuotaAlertResult {
  const todayKey = params.todayKey ?? getUtcDateKey();
  const uptimeCalls = Math.max(0, params.uptimeTotals?.calls ?? 0);
  const uptime429 = Math.max(0, params.uptimeTotals?.quotaErrors429 ?? 0);
  const uptimeEval = computeSeverity(uptimeCalls, uptime429);

  const todayRecord = params.dailyMetrics?.find((r) => r.dateKey === todayKey);
  const dailyCalls = Math.max(0, todayRecord?.calls ?? 0);
  const daily429 = Math.max(0, todayRecord?.quotaErrors429 ?? 0);
  const dailyEval = computeSeverity(dailyCalls, daily429);

  // Pick whichever window shows the higher severity (so alerts stay visible after a restart)
  const useDaily =
    SEVERITY_RANK[dailyEval.severity] > SEVERITY_RANK[uptimeEval.severity] ||
    (uptimeCalls === 0 && dailyCalls > 0);

  const chosen = useDaily ? dailyEval : uptimeEval;
  const source: 'uptime' | 'daily_rollup' = useDaily ? 'daily_rollup' : 'uptime';
  const calls = useDaily ? dailyCalls : uptimeCalls;
  const quotaErrors429 = useDaily ? daily429 : uptime429;
  const topAffectedModel = useDaily
    ? findTopAffectedModel(todayRecord?.modelSummary) || findTopAffectedModel(params.uptimeByModel)
    : findTopAffectedModel(params.uptimeByModel);

  const windowLabel = source === 'uptime' ? 'this server session' : `today (${todayKey} UTC)`;

  if (chosen.severity === 'critical') {
    return {
      severity: 'critical',
      source,
      calls,
      quotaErrors429,
      ratePercent: chosen.ratePercent,
      topAffectedModel,
      summary: `${quotaErrors429} rate-limit (429) errors across ${calls} calls (${chosen.ratePercent}%) during ${windowLabel}.`,
      recommendation:
        'Run a live quota check, pause high-volume batch runs, or verify billing and rate limits in Google AI Studio.',
    };
  }

  if (chosen.severity === 'warning') {
    return {
      severity: 'warning',
      source,
      calls,
      quotaErrors429,
      ratePercent: chosen.ratePercent,
      topAffectedModel,
      summary: `${quotaErrors429} rate-limit (429) errors across ${calls} calls (${chosen.ratePercent}%) during ${windowLabel}.`,
      recommendation:
        'Monitor usage closely or run a live quota check to confirm which models are hitting limits.',
    };
  }

  return {
    severity: 'none',
    source,
    calls,
    quotaErrors429,
    ratePercent: chosen.ratePercent,
    topAffectedModel,
    summary: '',
    recommendation: '',
  };
}

/**
 * Dismissing a warning banner hides only warning-level noise; escalating to critical re-arms it.
 */
export function shouldShowAlertBanner(
  alert: QuotaAlertResult,
  dismissedSeverity: QuotaAlertSeverity
): boolean {
  if (alert.severity === 'none') return false;
  return SEVERITY_RANK[alert.severity] > SEVERITY_RANK[dismissedSeverity];
}
