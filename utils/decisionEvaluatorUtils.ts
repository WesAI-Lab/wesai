import type { Attachment } from '../types';
import type {
  BatchDecisionItemInput,
  BatchDecisionItemResult,
  DecisionOutcome,
  DecisionQuestionSpec,
  DecisionQuestionType,
  EvaluateDecisionResponse,
} from '../services/decisionsService';

export type EvaluationMode = 'single' | 'batch';

export interface EditableRule {
  id: string;
  key: string;
  type: DecisionQuestionType;
  instructions: string;
  trueDesc: string;
  falseDesc: string;
  choicePairs: Array<{ label: string; description: string }>;
  scoreLevels: string[];
}

export interface DecisionPreset {
  id: string;
  label: string;
  recommendedMode?: EvaluationMode;
  sampleInput: string;
  batchSamples: Array<{ label: string; input: string }>;
  rules: EditableRule[];
}

export const DECISION_PRESETS: DecisionPreset[] = [
  {
    id: 'sentiment-analysis',
    label: 'Sentiment',
    recommendedMode: 'batch',
    sampleInput:
      'Review from G2: "Setup took under 10 minutes and the workflow automations cut our weekly reporting time in half. Support responded within an hour when we had an SSO question, though the Enterprise tier jump feels steep for a 15-person team."',
    batchSamples: [
      {
        label: 'Enterprise Ops Lead',
        input:
          'This platform saved our ops team 12 hours a week right after rollout. Dashboards are fast, reliable, and our stakeholders finally trust the numbers.',
      },
      {
        label: 'Startup Founder',
        input:
          'Solid core product with clean UI, though onboarding documentation for webhooks was vague and pricing jumps steeply once we add more than 5 seats.',
      },
      {
        label: 'Support Escalation',
        input:
          'Third outage this month during peak billing hours and still no root-cause update from support. If this happens again before renewal, we are migrating to a competitor.',
      },
      {
        label: 'Design Director',
        input:
          'Works fine for daily exports and basic charts. Nothing groundbreaking, gets the job done without much friction.',
      },
    ],
    rules: [
      {
        id: 'sent-polarity',
        key: 'sentiment_polarity',
        type: 'choice',
        instructions: 'Classify the overall emotional sentiment expressed in this customer text.',
        trueDesc: '',
        falseDesc: '',
        choicePairs: [
          { label: 'very_negative', description: 'Outraged, hostile, explicitly threatens churn or warns others away' },
          { label: 'negative', description: 'Dissatisfied, frustrated, or clearly disappointed' },
          { label: 'neutral', description: 'Factual, indifferent, or balanced pros and cons' },
          { label: 'positive', description: 'Pleased, satisfied, or generally favorable' },
          { label: 'very_positive', description: 'Delighted, enthusiastic praise, or strong advocacy' },
        ],
        scoreLevels: ['Low', 'Medium', 'High'],
      },
      {
        id: 'sent-score',
        key: 'sentiment_score',
        type: 'score',
        instructions: 'Rate overall customer sentiment from strongly negative to strongly positive.',
        trueDesc: '',
        falseDesc: '',
        choicePairs: [
          { label: 'option_a', description: 'Option A' },
          { label: 'option_b', description: 'Option B' },
        ],
        scoreLevels: [
          '1 - Strongly Negative (Angry or churn-threatening)',
          '2 - Negative (Frustrated or critical)',
          '3 - Neutral / Mixed (Balanced or factual)',
          '4 - Positive (Satisfied and favorable)',
          '5 - Strongly Positive (Delighted advocate)',
        ],
      },
      {
        id: 'sent-risk',
        key: 'churn_or_escalation_risk',
        type: 'noul',
        instructions:
          'Does this feedback signal churn risk, trust erosion, or dissatisfaction that requires proactive outreach?',
        trueDesc: 'Mentions switching tools, repeated failures, billing frustration, or urgent anger',
        falseDesc: 'Constructive feedback, neutral remarks, or satisfied customer sentiment',
        choicePairs: [
          { label: 'option_a', description: 'Option A' },
          { label: 'option_b', description: 'Option B' },
        ],
        scoreLevels: ['Low', 'Medium', 'High'],
      },
      {
        id: 'sent-driver',
        key: 'primary_driver',
        type: 'choice',
        instructions: 'Which topic is the primary driver behind this sentiment?',
        trueDesc: '',
        falseDesc: '',
        choicePairs: [
          { label: 'product_quality', description: 'Core features, accuracy, or capabilities' },
          { label: 'pricing_value', description: 'Subscription cost, tiers, ROI, or billing' },
          { label: 'reliability_speed', description: 'Uptime, bugs, latency, or performance' },
          { label: 'customer_support', description: 'Help desk response time, onboarding, or docs' },
          { label: 'other', description: 'General impression or uncategorized factor' },
        ],
        scoreLevels: ['Low', 'Medium', 'High'],
      },
    ],
  },
  {
    id: 'competitor-benchmark',
    label: 'Competitor Benchmark',
    recommendedMode: 'batch',
    sampleInput:
      'Competitor X ("FlowGrid"): Targets mid-market SaaS ops teams at $29/seat/mo. Offers native Salesforce & Snowflake sync, SOC2 Type II, and real-time collaborative workflows, but lacks offline exports and charges extra for custom API rate limits.',
    batchSamples: [
      {
        label: 'ApexFlow Enterprise',
        input:
          'Full-stack enterprise workflow suite at $79/seat/mo. Deep RBAC, SOC2/HIPAA, 150+ native ERP connectors, and dedicated TAMs, though setup takes 4-6 weeks and UI feels dated.',
      },
      {
        label: 'PulseLite Cloud',
        input:
          'Self-serve freemium challenger ($15/seat/mo Pro). Launches in 2 minutes with modern AI templates and viral team sharing, but lacks audit logs, SSO, and granular permissions.',
      },
      {
        label: 'Vektor Analytics',
        input:
          'Developer-first open-core tool with programmable SQL/TypeScript pipelines and generous free tier. Strong engineering community moat, weak out-of-the-box dashboards for non-technical buyers.',
      },
      {
        label: 'LegacyDesk Pro',
        input:
          'On-premise incumbent installed across regulated banks and healthcare. High switching costs and long annual contracts, slow release cadence and minimal automation.',
      },
    ],
    rules: [
      {
        id: 'comp-threat',
        key: 'competitive_threat',
        type: 'score',
        instructions:
          'Rate how strong a direct competitive threat this product poses to a modern SaaS workspace.',
        trueDesc: '',
        falseDesc: '',
        choicePairs: [
          { label: 'option_a', description: 'Option A' },
          { label: 'option_b', description: 'Option B' },
        ],
        scoreLevels: [
          '1 - Low Overlap (Adjacent niche or minimal buyer overlap)',
          '2 - Moderate Challenger (Competes on specific features or price)',
          '3 - Strong Contender (Frequently shortlisted head-to-head)',
          '4 - Direct Tier-1 Threat (Matches core value prop with strong execution)',
        ],
      },
      {
        id: 'comp-moat',
        key: 'differentiation_strength',
        type: 'score',
        instructions:
          'Evaluate the defensibility and uniqueness of this competitor’s product differentiation or moat.',
        trueDesc: '',
        falseDesc: '',
        choicePairs: [
          { label: 'option_a', description: 'Option A' },
          { label: 'option_b', description: 'Option B' },
        ],
        scoreLevels: [
          '1 - Commodity (Easily replicated table-stakes features)',
          '2 - Incremental (Modest UX polish or pricing packaging edge)',
          '3 - Differentiated (Clear workflow, ecosystem, or compliance advantage)',
          '4 - Deep Moat (High switching costs, network effect, or proprietary platform)',
        ],
      },
      {
        id: 'comp-segment',
        key: 'market_positioning',
        type: 'choice',
        instructions: 'Classify this competitor’s primary go-to-market positioning tier.',
        trueDesc: '',
        falseDesc: '',
        choicePairs: [
          { label: 'enterprise_suite', description: 'Top-down enterprise sales, compliance, and heavy IT governance' },
          { label: 'mid_market_leader', description: 'Balanced B2B SaaS targeting scaling teams and departments' },
          { label: 'self_serve_disruptor', description: 'Freemium or PLG motion competing on speed and low entry price' },
          { label: 'developer_first', description: 'API, open-core, or programmable workflow built for engineers' },
          { label: 'legacy_incumbent', description: 'Older established vendor relying on lock-in or on-prem contracts' },
        ],
        scoreLevels: ['Low', 'Medium', 'High'],
      },
      {
        id: 'comp-price',
        key: 'aggressive_pricing_play',
        type: 'noul',
        instructions:
          'Does this competitor compete aggressively on low price, freemium tiers, or undercutting incumbents?',
        trueDesc: 'Explicit freemium tier, low per-seat cost, or price-led disruption strategy',
        falseDesc: 'Premium, enterprise, or custom-contract pricing focused on value over low cost',
        choicePairs: [
          { label: 'option_a', description: 'Option A' },
          { label: 'option_b', description: 'Option B' },
        ],
        scoreLevels: ['Low', 'Medium', 'High'],
      },
    ],
  },
  {
    id: 'support-triage',
    label: 'Support Triage',
    recommendedMode: 'single',
    sampleInput:
      'Subject: Double charge on invoice #INV-4092\nHi team, my company card was charged twice today ($299 x 2) right before our payroll batch runs. Can someone refund the duplicate charge urgently?',
    batchSamples: [
      {
        label: 'INV-4092 Double Charge',
        input: 'My company card was charged twice today ($299 x 2) right before our payroll batch runs. Please refund urgently.',
      },
      {
        label: 'API 502 Timeout',
        input: 'Production webhook endpoint started returning HTTP 502 errors 15 minutes ago across us-east-1.',
      },
      {
        label: 'Seat Upgrade Question',
        input: 'Can we add 3 seasonal intern seats next month and remove them in February without changing our annual plan?',
      },
    ],
    rules: [
      {
        id: 'r1',
        key: 'ticket_category',
        type: 'choice',
        instructions: 'Classify this incoming customer message into the primary support queue.',
        trueDesc: '',
        falseDesc: '',
        choicePairs: [
          { label: 'billing', description: 'Invoices, charges, refunds, or subscription plans' },
          { label: 'technical', description: 'Bugs, API errors, outages, or login problems' },
          { label: 'account', description: 'Team seats, permissions, or profile updates' },
          { label: 'general', description: 'Pre-sales questions, feedback, or anything else' },
        ],
        scoreLevels: ['Low', 'Medium', 'High'],
      },
      {
        id: 'r2',
        key: 'needs_urgent_escalation',
        type: 'noul',
        instructions: 'Does this request require immediate priority escalation within 1 hour?',
        trueDesc: 'Duplicate billing, production blocker, security incident, or imminent deadline',
        falseDesc: 'Routine inquiry or non-blocking issue suitable for standard queue SLA',
        choicePairs: [
          { label: 'option_a', description: 'Description A' },
          { label: 'option_b', description: 'Description B' },
        ],
        scoreLevels: ['Low', 'Medium', 'High'],
      },
      {
        id: 'r3',
        key: 'urgency_score',
        type: 'score',
        instructions: 'Rate business urgency from lowest (routine) to highest (critical).',
        trueDesc: '',
        falseDesc: '',
        choicePairs: [
          { label: 'option_a', description: 'Description A' },
          { label: 'option_b', description: 'Description B' },
        ],
        scoreLevels: [
          '1 - Low (Routine informational request)',
          '2 - Normal (Standard follow-up)',
          '3 - Elevated (Financial or workflow impact)',
          '4 - Critical (Immediate action needed)',
        ],
      },
    ],
  },
  {
    id: 'defect-check',
    label: 'Defect / Claim',
    recommendedMode: 'single',
    sampleInput:
      'Customer note: Box arrived dry, but opening the sealed sleeve revealed a cracked corner on the anodized aluminum frame and a non-responsive power button.',
    batchSamples: [
      {
        label: 'Claim #901 Frame Crack',
        input: 'Opening the sealed sleeve revealed a cracked corner on the aluminum frame and a dead power button.',
      },
      {
        label: 'Claim #902 Color Swap',
        input: 'Everything turns on fine, I just realized the slate gray clashes with my desk and want green instead.',
      },
    ],
    rules: [
      {
        id: 'd1',
        key: 'is_defective_or_damaged',
        type: 'noul',
        instructions:
          'Does the provided note, document, or image indicate a genuine physical defect or functional failure eligible for replacement?',
        trueDesc: 'Clear hardware damage, cracked component, dead-on-arrival, or broken seal defect',
        falseDesc: 'Cosmetic preference, buyer remorse, or fully functional item',
        choicePairs: [
          { label: 'option_a', description: 'Description A' },
          { label: 'option_b', description: 'Description B' },
        ],
        scoreLevels: ['Low', 'Medium', 'High'],
      },
    ],
  },
  {
    id: 'rubric-score',
    label: 'Proposal Rubric',
    recommendedMode: 'single',
    sampleInput:
      'Proposal summary: Automated nightly Postgres backup verification using pg_restore dry-runs into an ephemeral container, alerting Slack if checksum validation fails or restore exceeds 15 minutes.',
    batchSamples: [
      {
        label: 'Option A: Automated PG Verify',
        input: 'Automated nightly pg_restore dry-runs into ephemeral containers with checksum verification and 15-minute SLA alerting.',
      },
      {
        label: 'Option B: Manual Monthly Dump',
        input: 'Someone on the ops rotation remembers to download a SQL snapshot once a month and check file size.',
      },
    ],
    rules: [
      {
        id: 's1',
        key: 'engineering_readiness',
        type: 'score',
        instructions:
          'Score the technical readiness and operational rigor of this proposal from weakest to strongest.',
        trueDesc: '',
        falseDesc: '',
        choicePairs: [
          { label: 'option_a', description: 'Description A' },
          { label: 'option_b', description: 'Description B' },
        ],
        scoreLevels: [
          '1 - Incomplete (Vague goal, no verification steps)',
          '2 - Basic (Clear intent, missing failure metrics)',
          '3 - Solid (Executable steps with clear verification)',
          '4 - Production-grade (Automated verification, thresholds, and alerting)',
        ],
      },
    ],
  },
];

export function createBlankRule(index: number): EditableRule {
  return {
    id: `custom-${Date.now()}-${index}`,
    key: `check_${index}`,
    type: 'noul',
    instructions: 'Evaluate whether this input meets the stated requirement.',
    trueDesc: 'Clearly satisfies the requirement',
    falseDesc: 'Does not satisfy the requirement',
    choicePairs: [
      { label: 'category_a', description: 'First classification category' },
      { label: 'category_b', description: 'Second classification category' },
    ],
    scoreLevels: ['1 - Poor', '2 - Acceptable', '3 - Strong', '4 - Exceptional'],
  };
}

export function buildBatchItemsFromPreset(preset: DecisionPreset): BatchDecisionItemInput[] {
  return preset.batchSamples.map((s, idx) => ({
    id: `${preset.id}-item-${idx + 1}`,
    label: s.label,
    input: s.input,
  }));
}

export function parseBulkLines(
  bulkPasteText: string,
  nowMs = Date.now(),
  maxItems = 15
): { ok: true; items: BatchDecisionItemInput[] } | { ok: false; error: string } {
  const lines = bulkPasteText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, maxItems);
  if (lines.length < 2) {
    return {
      ok: false,
      error: 'Paste at least 2 non-empty lines (optional format: "Label: Description").',
    };
  }
  const items: BatchDecisionItemInput[] = lines.map((line, idx) => {
    const colonIdx = line.indexOf(':');
    if (colonIdx > 1 && colonIdx < 36) {
      return {
        id: `paste-${nowMs}-${idx + 1}`,
        label: line.slice(0, colonIdx).trim(),
        input: line.slice(colonIdx + 1).trim() || line,
      };
    }
    return {
      id: `paste-${nowMs}-${idx + 1}`,
      label: `Item ${idx + 1}`,
      input: line,
    };
  });
  return { ok: true, items };
}

export function buildQuestionsMapFromRules(
  rules: EditableRule[]
): { ok: true; questionsMap: Record<string, DecisionQuestionSpec> } | { ok: false; error: string } {
  const questionsMap: Record<string, DecisionQuestionSpec> = {};
  for (const rule of rules) {
    const cleanKey = rule.key.trim().replace(/[^a-zA-Z0-9_-]/g, '_');
    if (!cleanKey) {
      return { ok: false, error: 'Every evaluation rule needs a valid field key.' };
    }
    if (!rule.instructions.trim()) {
      return { ok: false, error: `Rule "${cleanKey}" needs instructions.` };
    }

    if (rule.type === 'noul') {
      questionsMap[cleanKey] = {
        type: 'noul',
        instructions: rule.instructions.trim(),
        ...(rule.trueDesc.trim() || rule.falseDesc.trim()
          ? {
              criteria: {
                ...(rule.trueDesc.trim() ? { true_description: rule.trueDesc.trim() } : {}),
                ...(rule.falseDesc.trim() ? { false_description: rule.falseDesc.trim() } : {}),
              },
            }
          : {}),
      };
    } else if (rule.type === 'choice') {
      const criteria: Record<string, string> = {};
      for (const pair of rule.choicePairs) {
        const k = pair.label.trim();
        const d = pair.description.trim();
        if (k && d) criteria[k] = d;
      }
      if (Object.keys(criteria).length < 2) {
        return {
          ok: false,
          error: `Categorize rule "${cleanKey}" needs at least 2 options with descriptions.`,
        };
      }
      questionsMap[cleanKey] = {
        type: 'choice',
        instructions: rule.instructions.trim(),
        criteria,
      };
    } else {
      const levels = rule.scoreLevels.map((s) => s.trim()).filter(Boolean);
      if (levels.length < 2) {
        return {
          ok: false,
          error: `Score rule "${cleanKey}" needs at least 2 ordered rubric levels.`,
        };
      }
      questionsMap[cleanKey] = {
        type: 'score',
        instructions: rule.instructions.trim(),
        criteria: levels,
      };
    }
  }
  return { ok: true, questionsMap };
}

export function formatScoreDisplay(outcome: Extract<DecisionOutcome, { type: 'score' }>): string {
  if (typeof outcome.score === 'number') {
    const maxIdx = outcome.legend ? Math.max(0, Object.keys(outcome.legend).length - 1) : null;
    const roundedIdx = Math.round(outcome.score);
    const label = outcome.legend?.[String(roundedIdx)];
    const scorePart = maxIdx !== null ? `${outcome.score.toFixed(2)} / ${maxIdx}` : outcome.score.toFixed(2);
    const pctPart = maxIdx && maxIdx > 0 ? ` · ${Math.round((outcome.score / maxIdx) * 100)}%` : '';
    return label ? `${label} (${scorePart}${pctPart})` : `${scorePart}${pctPart}`;
  }
  return String(outcome.score);
}

export function formatCompactOutcomeValue(outcome: DecisionOutcome): string {
  if (outcome.type === 'noul') {
    const verdict = outcome.noul >= 0.5 ? 'YES' : 'NO';
    return `${verdict} (${(outcome.noul * 100).toFixed(0)}%)`;
  }
  if (outcome.type === 'choice') {
    return outcome.choice;
  }
  if (typeof outcome.score === 'number') {
    const maxIdx = outcome.legend ? Math.max(1, Object.keys(outcome.legend).length - 1) : null;
    return maxIdx ? `${outcome.score.toFixed(2)}/${maxIdx}` : outcome.score.toFixed(2);
  }
  return String(outcome.score);
}

export function getNumericSortValue(outcome: DecisionOutcome | undefined): number {
  if (!outcome) return -1;
  if (outcome.type === 'score') {
    return typeof outcome.score === 'number' ? outcome.score : Number(outcome.score) || 0;
  }
  if (outcome.type === 'noul') {
    return outcome.noul;
  }
  if (outcome.type === 'choice') {
    if (outcome.probabilities && 'very_positive' in outcome.probabilities) {
      const p = outcome.probabilities;
      return (
        (p.very_negative ?? 0) * 1 +
        (p.negative ?? 0) * 2 +
        (p.neutral ?? 0) * 3 +
        (p.positive ?? 0) * 4 +
        (p.very_positive ?? 0) * 5
      );
    }
    return outcome.confidence;
  }
  return 0;
}

export function filterAndSortBatchResults(
  results: BatchDecisionItemResult[],
  filterQuery: string,
  sortKey: string,
  sortDescending: boolean
): BatchDecisionItemResult[] {
  const query = filterQuery.trim().toLowerCase();
  const filtered = results.filter((row) => {
    if (!query) return true;
    if (row.label.toLowerCase().includes(query)) return true;
    if (row.decisions) {
      return Object.values(row.decisions).some((o) =>
        formatCompactOutcomeValue(o).toLowerCase().includes(query)
      );
    }
    return false;
  });

  return [...filtered].sort((a, b) => {
    if (!a.ok && b.ok) return 1;
    if (a.ok && !b.ok) return -1;
    if (!sortKey) return 0;
    const valA = getNumericSortValue(a.decisions?.[sortKey]);
    const valB = getNumericSortValue(b.decisions?.[sortKey]);
    return sortDescending ? valB - valA : valA - valB;
  });
}

export interface BatchSummaryStats {
  okCount: number;
  totalCount: number;
  topLabel: string;
  avgLabel: string;
}

export function computeBatchSummaryStats(
  totalCount: number,
  sortedRows: BatchDecisionItemResult[],
  sortKey: string
): BatchSummaryStats | null {
  if (sortedRows.length === 0) return null;
  const okRows = sortedRows.filter((r) => r.ok && r.decisions);
  const sortOutcomes = okRows
    .map((r) => r.decisions?.[sortKey])
    .filter((o): o is DecisionOutcome => Boolean(o));

  let avgLabel = '—';
  if (sortOutcomes.length > 0) {
    const sample = sortOutcomes[0];
    if (sample.type === 'score') {
      const avg =
        sortOutcomes.reduce(
          (acc, o) => acc + (o.type === 'score' && typeof o.score === 'number' ? o.score : 0),
          0
        ) / sortOutcomes.length;
      const maxIdx = sample.legend ? Math.max(1, Object.keys(sample.legend).length - 1) : null;
      avgLabel = maxIdx ? `${avg.toFixed(2)} / ${maxIdx}` : avg.toFixed(2);
    } else if (sample.type === 'noul') {
      const yesCount = sortOutcomes.filter((o) => o.type === 'noul' && o.noul >= 0.5).length;
      avgLabel = `${yesCount}/${sortOutcomes.length} YES`;
    } else {
      const avgConf =
        (sortOutcomes.reduce((acc, o) => acc + o.confidence, 0) / sortOutcomes.length) * 100;
      avgLabel = `${avgConf.toFixed(0)}% avg conf`;
    }
  }

  return {
    okCount: okRows.length,
    totalCount,
    topLabel: okRows[0]?.label ?? '—',
    avgLabel,
  };
}

export function formatOutcomeSummaryMarkdown(
  inputText: string,
  attachments: Attachment[],
  response: EvaluateDecisionResponse
): string {
  const lines: string[] = [
    `### Decision Evaluation (\`${response.model}\` · ${response.latencyMs}ms)`,
  ];
  if (attachments.length > 0) {
    lines.push(
      `**Attachments:** ${attachments.map((a) => `\`${a.fileName || a.mimeType}\``).join(', ')}`
    );
  }
  if (inputText.trim()) {
    const snippet = inputText.trim().slice(0, 260);
    lines.push(`**Input:** ${snippet}${inputText.trim().length > 260 ? '…' : ''}`);
  }
  lines.push('');

  for (const [key, outcome] of Object.entries(response.decisions)) {
    const pct = `${(outcome.confidence * 100).toFixed(1)}%`;
    if (outcome.type === 'noul') {
      const verdict = outcome.noul >= 0.5 ? 'YES' : 'NO';
      lines.push(
        `- **\`${key}\`** (Yes/No): **${verdict}** — \`${(outcome.noul * 100).toFixed(1)}%\` true probability (confidence ${pct})`
      );
    } else if (outcome.type === 'choice') {
      lines.push(`- **\`${key}\`** (Categorize): **${outcome.choice}** (${pct} confidence)`);
    } else if (outcome.type === 'score') {
      const scoreSummary = formatScoreDisplay(outcome);
      lines.push(`- **\`${key}\`** (Rubric Score): **${scoreSummary}** (${pct} confidence)`);
    }
  }
  return lines.join('\n');
}

export function formatBatchSummaryMarkdown(
  sortedResults: BatchDecisionItemResult[],
  ruleKeys: string[],
  sortByKey: string,
  totalLatencyMs: number,
  model: string
): string {
  const headers = ['Rank', 'Item', ...ruleKeys];
  const lines: string[] = [
    `### Batch Sort & Score Ranking (\`${model}\` · ${totalLatencyMs}ms · sorted by \`${sortByKey}\`)`,
    '',
    `| ${headers.join(' | ')} |`,
    `| ${headers.map(() => '---').join(' | ')} |`,
  ];

  sortedResults.forEach((row, idx) => {
    const safeLabel = row.label.replace(/\|/g, '\\|');
    if (!row.ok || !row.decisions) {
      lines.push(`| #${idx + 1} | ${safeLabel} | ${ruleKeys.map(() => 'Error').join(' | ')} |`);
      return;
    }
    const cols = ruleKeys.map((k) => {
      const o = row.decisions?.[k];
      return o ? formatCompactOutcomeValue(o).replace(/\|/g, '\\|') : '—';
    });
    lines.push(`| #${idx + 1} | **${safeLabel}** | ${cols.join(' | ')} |`);
  });

  return lines.join('\n');
}

export function buildBatchCsv(
  sortedRows: BatchDecisionItemResult[],
  ruleKeys: string[]
): string {
  const headers = ['rank', 'label', 'status', ...ruleKeys];
  const escapeCsv = (val: string) => `"${val.replace(/"/g, '""')}"`;
  const rows = sortedRows.map((row, idx) => {
    const cols = [
      String(idx + 1),
      row.label,
      row.ok ? 'ok' : row.error || 'error',
      ...ruleKeys.map((k) => {
        const o = row.decisions?.[k];
        return o ? formatCompactOutcomeValue(o) : '';
      }),
    ];
    return cols.map(escapeCsv).join(',');
  });
  return [headers.map(escapeCsv).join(','), ...rows].join('\n');
}
