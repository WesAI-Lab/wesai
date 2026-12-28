import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildBatchCsv,
  buildQuestionsMapFromRules,
  computeBatchSummaryStats,
  createBlankRule,
  filterAndSortBatchResults,
  formatBatchSummaryMarkdown,
  formatOutcomeSummaryMarkdown,
  parseBulkLines,
} from './decisionEvaluatorUtils';
import type { BatchDecisionItemResult } from '../services/decisionsService';

describe('decisionEvaluatorUtils', () => {
  it('parses bulk pasted lines with optional label prefixes and rejects fewer than 2 lines', () => {
    const fail = parseBulkLines('Only one line');
    assert.equal(fail.ok, false);

    const parsed = parseBulkLines('Acme: Fast onboarding\nPlain feedback line', 1000);
    assert.equal(parsed.ok, true);
    if (parsed.ok) {
      assert.equal(parsed.items.length, 2);
      assert.equal(parsed.items[0].label, 'Acme');
      assert.equal(parsed.items[0].input, 'Fast onboarding');
      assert.equal(parsed.items[1].label, 'Item 2');
      assert.equal(parsed.items[1].input, 'Plain feedback line');
    }
  });

  it('sanitizes keys and validates required criteria when building questions map', () => {
    const rule = createBlankRule(1);
    rule.key = 'has risk?';
    const built = buildQuestionsMapFromRules([rule]);
    assert.equal(built.ok, true);
    if (built.ok) {
      assert.ok('has_risk_' in built.questionsMap);
      assert.equal(built.questionsMap.has_risk_.type, 'noul');
    }

    const invalidChoice = {
      ...createBlankRule(2),
      type: 'choice' as const,
      choicePairs: [{ label: 'only_one', description: 'Single option' }],
    };
    assert.equal(buildQuestionsMapFromRules([invalidChoice]).ok, false);
  });

  it('filters, sorts, summarizes, and exports batch results to CSV and Markdown', () => {
    const rows: BatchDecisionItemResult[] = [
      {
        id: 'a',
        label: 'Alpha | Pro',
        ok: true,
        latencyMs: 120,
        decisions: {
          score_metric: {
            type: 'score',
            score: 1,
            confidence: 0.8,
            legend: { '0': 'Low', '1': 'Mid', '2': 'High' },
          },
        },
      },
      {
        id: 'b',
        label: 'Beta',
        ok: true,
        latencyMs: 110,
        decisions: {
          score_metric: {
            type: 'score',
            score: 2,
            confidence: 0.9,
            legend: { '0': 'Low', '1': 'Mid', '2': 'High' },
          },
        },
      },
      {
        id: 'c',
        label: 'Gamma Err',
        ok: false,
        error: 'Timeout',
        latencyMs: 500,
      },
    ];

    const sorted = filterAndSortBatchResults(rows, '', 'score_metric', true);
    assert.deepEqual(
      sorted.map((r) => r.id),
      ['b', 'a', 'c']
    );

    const filtered = filterAndSortBatchResults(rows, 'alpha', 'score_metric', true);
    assert.equal(filtered.length, 1);
    assert.equal(filtered[0].id, 'a');

    const stats = computeBatchSummaryStats(rows.length, sorted, 'score_metric');
    assert.deepEqual(stats, {
      okCount: 2,
      totalCount: 3,
      topLabel: 'Beta',
      avgLabel: '1.50 / 2',
    });

    const csv = buildBatchCsv(sorted, ['score_metric']);
    assert.match(csv, /"rank","label","status","score_metric"/);
    assert.match(csv, /"Beta","ok","2\.00\/2"/);
    assert.match(csv, /"Gamma Err","Timeout",""/);

    const md = formatBatchSummaryMarkdown(sorted, ['score_metric'], 'score_metric', 300, 'gemini-decision-2');
    assert.match(md, /Alpha \\| Pro/);
    assert.match(md, /\| #1 \| \*\*Beta\*\* \| 2\.00\/2 \|/);

    const singleMd = formatOutcomeSummaryMarkdown('Sample text', [], {
      model: 'gemini-decision-2',
      latencyMs: 95,
      decisions: {
        is_ready: { type: 'noul', noul: 0.82, confidence: 0.82 },
      },
    });
    assert.match(singleMd, /YES/);
    assert.match(singleMd, /82\.0%/);
  });
});
