import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { evaluateQuotaAlert, shouldShowAlertBanner } from './quotaAlerts';
import type { AdminDailyMetricRecord } from './adminRollup';

function makeDailyRecord(overrides: Partial<AdminDailyMetricRecord>): AdminDailyMetricRecord {
  return {
    dateKey: '2026-12-27',
    calls: 0,
    successes: 0,
    quotaErrors429: 0,
    otherErrors: 0,
    inputTokens: 0,
    outputTokens: 0,
    totalTokens: 0,
    firestoreReads: 0,
    firestoreWrites: 0,
    lastServerStartedAt: 1,
    lastServerCalls: 0,
    lastServerSuccesses: 0,
    lastServerQuotaErrors: 0,
    lastServerOtherErrors: 0,
    lastServerInputTokens: 0,
    lastServerOutputTokens: 0,
    lastServerTokens: 0,
    updatedByUid: 'admin',
    updatedAt: 1,
    ...overrides,
  };
}

describe('quotaAlerts', () => {
  it('stays silent when calls are healthy', () => {
    const alert = evaluateQuotaAlert({
      uptimeTotals: { calls: 40, quotaErrors429: 1 },
      uptimeByModel: [{ model: 'gemini-helium', quotaErrors429: 1 }],
      dailyMetrics: [],
      todayKey: '2026-12-27',
    });
    assert.equal(alert.severity, 'none');
    assert.equal(shouldShowAlertBanner(alert, 'none'), false);
  });

  it('triggers warning on >= 5% rate or >= 2 absolute 429s and names top affected model', () => {
    const alert = evaluateQuotaAlert({
      uptimeTotals: { calls: 20, quotaErrors429: 2 },
      uptimeByModel: [
        { model: 'gemini-3.5-flash-lite', quotaErrors429: 0 },
        { model: 'gemini-helium', quotaErrors429: 2 },
      ],
      todayKey: '2026-12-27',
    });
    assert.equal(alert.severity, 'warning');
    assert.equal(alert.source, 'uptime');
    assert.equal(alert.ratePercent, 10);
    assert.equal(alert.topAffectedModel, 'gemini-helium');
    assert.equal(shouldShowAlertBanner(alert, 'none'), true);
    assert.equal(shouldShowAlertBanner(alert, 'warning'), false);
  });

  it('triggers critical on >= 20% rate or >= 10 errors and re-arms dismissed warnings', () => {
    const alert = evaluateQuotaAlert({
      uptimeTotals: { calls: 10, quotaErrors429: 3 },
      uptimeByModel: [{ model: 'gemini-helium', quotaErrors429: 3 }],
      todayKey: '2026-12-27',
    });
    assert.equal(alert.severity, 'critical');
    assert.equal(alert.ratePercent, 30);
    assert.equal(shouldShowAlertBanner(alert, 'warning'), true);
    assert.equal(shouldShowAlertBanner(alert, 'critical'), false);
  });

  it('falls back to today persisted daily rollup after a server restart', () => {
    const alert = evaluateQuotaAlert({
      uptimeTotals: { calls: 0, quotaErrors429: 0 },
      dailyMetrics: [
        makeDailyRecord({
          dateKey: '2026-12-27',
          calls: 25,
          quotaErrors429: 6,
          modelSummary: [{ model: 'gemini-3.5-flash-lite', calls: 25, tokens: 1000, quotaErrors: 6 }],
        }),
      ],
      todayKey: '2026-12-27',
    });
    assert.equal(alert.severity, 'critical');
    assert.equal(alert.source, 'daily_rollup');
    assert.equal(alert.topAffectedModel, 'gemini-3.5-flash-lite');
  });
});
