import React, { useState, useRef, useMemo } from 'react';
import clsx from 'clsx';
import {
  X,
  Scale,
  Plus,
  Trash2,
  Paperclip,
  Loader2,
  ArrowUpRight,
  AlertCircle,
  CheckCircle2,
  Sparkles,
  ArrowUpDown,
  Download,
  ChevronDown,
  ChevronRight,
  ListPlus,
  Search,
} from 'lucide-react';
import type { Attachment } from '../types';
import { processFileAttachments } from '../utils/fileUtils';
import { getFileTypeStyling } from '../utils/uiConstants';
import {
  evaluateDecision,
  evaluateDecisionBatch,
  type DecisionQuestionType,
  type DecisionQuestionSpec,
  type EvaluateDecisionResponse,
  type EvaluateDecisionBatchResponse,
  type BatchDecisionItemInput,
  type BatchDecisionItemResult,
  type DecisionOutcome,
} from '../services/decisionsService';
import WorkspaceViewShell from './WorkspaceViewShell';

interface DecisionEvaluatorViewProps {
  onSendSummaryToChat?: (summaryMarkdown: string) => void;
  isSidebarCollapsed?: boolean;
}

type EvaluationMode = 'single' | 'batch';

interface EditableRule {
  id: string;
  key: string;
  type: DecisionQuestionType;
  instructions: string;
  trueDesc: string;
  falseDesc: string;
  choicePairs: Array<{ label: string; description: string }>;
  scoreLevels: string[];
}

interface DecisionPreset {
  id: string;
  label: string;
  recommendedMode?: EvaluationMode;
  sampleInput: string;
  batchSamples: Array<{ label: string; input: string }>;
  rules: EditableRule[];
}

const PRESETS: DecisionPreset[] = [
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

function createBlankRule(index: number): EditableRule {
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

function buildBatchItemsFromPreset(preset: DecisionPreset): BatchDecisionItemInput[] {
  return preset.batchSamples.map((s, idx) => ({
    id: `${preset.id}-item-${idx + 1}`,
    label: s.label,
    input: s.input,
  }));
}

function formatScoreDisplay(outcome: Extract<DecisionOutcome, { type: 'score' }>): string {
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

function formatCompactOutcomeValue(outcome: DecisionOutcome): string {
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

function getNumericSortValue(outcome: DecisionOutcome | undefined): number {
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

function formatOutcomeSummaryMarkdown(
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

function formatBatchSummaryMarkdown(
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

function renderProbabilityOutcome(outcome: DecisionOutcome) {
  if (outcome.type === 'noul') {
    return (
      <div className="space-y-2">
        <div className="flex items-baseline justify-between">
          <span
            className={clsx(
              'inline-flex items-center gap-1.5 text-sm font-semibold',
              outcome.noul >= 0.5
                ? 'text-emerald-600 dark:text-[#34d399]'
                : 'text-zinc-600 dark:text-zinc-300'
            )}
          >
            <CheckCircle2 size={15} />
            <span>{outcome.noul >= 0.5 ? 'YES (True)' : 'NO (False)'}</span>
          </span>
          <span className="text-xs font-mono tabular-nums text-zinc-500">
            P(true) = {(outcome.noul * 100).toFixed(1)}%
          </span>
        </div>
        <div className="h-2 rounded-full bg-zinc-100 dark:bg-white/[0.06] overflow-hidden">
          <div
            className={clsx(
              'h-full rounded-full transition-all duration-300',
              outcome.noul >= 0.5 ? 'bg-emerald-500' : 'bg-zinc-400'
            )}
            style={{ width: `${Math.max(2, Math.min(100, outcome.noul * 100))}%` }}
          />
        </div>
      </div>
    );
  }

  if (outcome.type === 'choice') {
    return (
      <div className="space-y-2.5">
        <div className="text-sm font-semibold text-emerald-600 dark:text-[#34d399]">
          {outcome.choice}
        </div>
        {outcome.probabilities && (
          <div className="space-y-1.5">
            {Object.entries(outcome.probabilities)
              .sort(([, a], [, b]) => b - a)
              .map(([label, prob]) => (
                <div key={label} className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-mono text-zinc-700 dark:text-zinc-300 truncate">
                      {label}
                    </span>
                    <span className="font-mono tabular-nums text-zinc-500">
                      {(prob * 100).toFixed(1)}%
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-zinc-100 dark:bg-white/[0.06] overflow-hidden">
                    <div
                      className={clsx(
                        'h-full rounded-full',
                        label === outcome.choice
                          ? 'bg-emerald-500'
                          : 'bg-zinc-300 dark:bg-zinc-600'
                      )}
                      style={{ width: `${Math.max(1, prob * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      <div className="text-sm font-semibold text-emerald-600 dark:text-[#34d399] tabular-nums">
        {formatScoreDisplay(outcome)}
      </div>
      {outcome.probabilities && (
        <div className="space-y-1.5">
          {Object.entries(outcome.probabilities).map(([lvlKey, prob]) => {
            const displayLabel = outcome.legend?.[lvlKey] ?? lvlKey;
            const isClosest =
              typeof outcome.score === 'number'
                ? String(Math.round(outcome.score)) === lvlKey
                : lvlKey === String(outcome.score);
            return (
              <div key={lvlKey} className="space-y-1">
                <div className="flex items-center justify-between text-[11px] gap-2">
                  <span className="text-zinc-700 dark:text-zinc-300 truncate">
                    {displayLabel}
                  </span>
                  <span className="font-mono tabular-nums text-zinc-500 shrink-0">
                    {(prob * 100).toFixed(1)}%
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-zinc-100 dark:bg-white/[0.06] overflow-hidden">
                  <div
                    className={clsx(
                      'h-full rounded-full',
                      isClosest ? 'bg-emerald-500' : 'bg-zinc-300 dark:bg-zinc-600'
                    )}
                    style={{ width: `${Math.max(1, prob * 100)}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

const DecisionEvaluatorView: React.FC<DecisionEvaluatorViewProps> = ({
  onSendSummaryToChat,
  isSidebarCollapsed = false,
}) => {
  const [evaluationMode, setEvaluationMode] = useState<EvaluationMode>(
    PRESETS[0].recommendedMode ?? 'batch'
  );
  const [selectedPresetId, setSelectedPresetId] = useState<string>(PRESETS[0].id);

  // Single-item inputs
  const [inputText, setInputText] = useState<string>(PRESETS[0].sampleInput);
  const [attachments, setAttachments] = useState<Attachment[]>([]);

  // Batch inputs (sentiment reviews, competitor profiles, etc.)
  const [batchItems, setBatchItems] = useState<BatchDecisionItemInput[]>(() =>
    buildBatchItemsFromPreset(PRESETS[0])
  );
  const [showBulkPaste, setShowBulkPaste] = useState(false);
  const [bulkPasteText, setBulkPasteText] = useState('');

  // Shared evaluation rules
  const [rules, setRules] = useState<EditableRule[]>(PRESETS[0].rules);

  // Results & UI state
  const [isEvaluating, setIsEvaluating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<EvaluateDecisionResponse | null>(null);
  const [batchResult, setBatchResult] = useState<EvaluateDecisionBatchResponse | null>(null);

  // Batch sorting & filtering
  const [sortByKey, setSortByKey] = useState<string>(
    PRESETS[0].rules.find((r) => r.type === 'score')?.key ?? PRESETS[0].rules[0].key
  );
  const [sortDescending, setSortDescending] = useState(true);
  const [batchFilterQuery, setBatchFilterQuery] = useState('');
  const [expandedBatchIds, setExpandedBatchIds] = useState<Record<string, boolean>>({});

  const fileInputRef = useRef<HTMLInputElement>(null);

  const applyPreset = (preset: DecisionPreset) => {
    setSelectedPresetId(preset.id);
    setInputText(preset.sampleInput);
    setBatchItems(buildBatchItemsFromPreset(preset));
    setRules(
      preset.rules.map((r) => ({
        ...r,
        choicePairs: [...r.choicePairs],
        scoreLevels: [...r.scoreLevels],
      }))
    );
    const defaultSortRule =
      preset.rules.find((r) => r.type === 'score') ?? preset.rules[0];
    setSortByKey(defaultSortRule.key);
    setSortDescending(true);
    if (preset.recommendedMode) {
      setEvaluationMode(preset.recommendedMode);
    }
    setResult(null);
    setBatchResult(null);
    setErrorMsg(null);
    setShowBulkPaste(false);
    setExpandedBatchIds({});
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    if (files.length === 0) return;
    setErrorMsg(null);
    const { attachments: parsed, error } = await processFileAttachments(files, 15 * 1024 * 1024);
    if (error) {
      setErrorMsg(error);
    } else {
      setAttachments((prev) => [...prev, ...parsed].slice(0, 5));
    }
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const updateRule = (id: string, updater: (prev: EditableRule) => EditableRule) => {
    setSelectedPresetId('custom');
    setRules((prev) => prev.map((r) => (r.id === id ? updater(r) : r)));
  };

  const handleAddRule = () => {
    if (rules.length >= 6) return;
    setSelectedPresetId('custom');
    setRules((prev) => [...prev, createBlankRule(prev.length + 1)]);
  };

  const handleRemoveRule = (id: string) => {
    if (rules.length <= 1) return;
    setSelectedPresetId('custom');
    setRules((prev) => prev.filter((r) => r.id !== id));
  };

  const handleAddBatchItem = () => {
    if (batchItems.length >= 15) return;
    setBatchItems((prev) => [
      ...prev,
      {
        id: `batch-${Date.now()}-${prev.length + 1}`,
        label: `Item ${prev.length + 1}`,
        input: '',
      },
    ]);
  };

  const handleImportBulkLines = () => {
    const lines = bulkPasteText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .slice(0, 15);
    if (lines.length < 2) {
      setErrorMsg('Paste at least 2 non-empty lines (optional format: "Label: Description").');
      return;
    }
    const parsed: BatchDecisionItemInput[] = lines.map((line, idx) => {
      const colonIdx = line.indexOf(':');
      if (colonIdx > 1 && colonIdx < 36) {
        return {
          id: `paste-${Date.now()}-${idx + 1}`,
          label: line.slice(0, colonIdx).trim(),
          input: line.slice(colonIdx + 1).trim() || line,
        };
      }
      return {
        id: `paste-${Date.now()}-${idx + 1}`,
        label: `Item ${idx + 1}`,
        input: line,
      };
    });
    setBatchItems(parsed);
    setBulkPasteText('');
    setShowBulkPaste(false);
    setErrorMsg(null);
  };

  const buildQuestionsMap = (): Record<string, DecisionQuestionSpec> | null => {
    const questionsMap: Record<string, DecisionQuestionSpec> = {};
    for (const rule of rules) {
      const cleanKey = rule.key.trim().replace(/[^a-zA-Z0-9_-]/g, '_');
      if (!cleanKey) {
        setErrorMsg('Every evaluation rule needs a valid field key.');
        return null;
      }
      if (!rule.instructions.trim()) {
        setErrorMsg(`Rule "${cleanKey}" needs instructions.`);
        return null;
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
          setErrorMsg(`Categorize rule "${cleanKey}" needs at least 2 options with descriptions.`);
          return null;
        }
        questionsMap[cleanKey] = {
          type: 'choice',
          instructions: rule.instructions.trim(),
          criteria,
        };
      } else {
        const levels = rule.scoreLevels.map((s) => s.trim()).filter(Boolean);
        if (levels.length < 2) {
          setErrorMsg(`Score rule "${cleanKey}" needs at least 2 ordered rubric levels.`);
          return null;
        }
        questionsMap[cleanKey] = {
          type: 'score',
          instructions: rule.instructions.trim(),
          criteria: levels,
        };
      }
    }
    return questionsMap;
  };

  const handleRunEvaluation = async () => {
    setErrorMsg(null);
    const questionsMap = buildQuestionsMap();
    if (!questionsMap) return;

    const cleanKeys = Object.keys(questionsMap);
    const activeSortKey = cleanKeys.includes(sortByKey) ? sortByKey : cleanKeys[0];
    setSortByKey(activeSortKey);

    if (evaluationMode === 'single') {
      if (!inputText.trim() && attachments.length === 0) {
        setErrorMsg('Enter text or attach a document/image to evaluate.');
        return;
      }
      setIsEvaluating(true);
      try {
        const response = await evaluateDecision({
          input: inputText,
          attachments,
          questions: questionsMap,
        });
        setResult(response);
      } catch (err: any) {
        setErrorMsg(err?.message || 'Decision evaluation failed.');
        setResult(null);
      } finally {
        setIsEvaluating(false);
      }
      return;
    }

    const validItems = batchItems
      .map((item, idx) => ({
        id: item.id || `item_${idx + 1}`,
        label: item.label.trim() || `Item ${idx + 1}`,
        input: item.input.trim(),
      }))
      .filter((item) => item.input.length > 0);

    if (validItems.length < 2) {
      setErrorMsg('Provide at least 2 non-empty items to compare and sort in Batch mode.');
      return;
    }

    setIsEvaluating(true);
    setExpandedBatchIds({});
    try {
      const response = await evaluateDecisionBatch({
        items: validItems,
        questions: questionsMap,
      });
      setBatchResult(response);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Batch evaluation failed.');
      setBatchResult(null);
    } finally {
      setIsEvaluating(false);
    }
  };

  const ruleKeysInResults = useMemo(() => {
    if (!batchResult) return [];
    const firstOk = batchResult.results.find((r) => r.ok && r.decisions);
    return firstOk?.decisions ? Object.keys(firstOk.decisions) : [];
  }, [batchResult]);

  const effectiveSortKey = useMemo(() => {
    if (ruleKeysInResults.includes(sortByKey)) return sortByKey;
    return ruleKeysInResults[0] ?? '';
  }, [ruleKeysInResults, sortByKey]);

  const sortedBatchRows = useMemo(() => {
    if (!batchResult) return [];
    const query = batchFilterQuery.trim().toLowerCase();
    const filtered = batchResult.results.filter((row) => {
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
      if (!effectiveSortKey) return 0;
      const valA = getNumericSortValue(a.decisions?.[effectiveSortKey]);
      const valB = getNumericSortValue(b.decisions?.[effectiveSortKey]);
      return sortDescending ? valB - valA : valA - valB;
    });
  }, [batchResult, batchFilterQuery, effectiveSortKey, sortDescending]);

  const batchSummaryStats = useMemo(() => {
    if (!batchResult || sortedBatchRows.length === 0) return null;
    const okRows = sortedBatchRows.filter((r) => r.ok && r.decisions);
    const sortOutcomes = okRows
      .map((r) => r.decisions?.[effectiveSortKey])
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
      totalCount: batchResult.results.length,
      topLabel: okRows[0]?.label ?? '—',
      avgLabel,
    };
  }, [batchResult, sortedBatchRows, effectiveSortKey]);

  const handleExportBatchCsv = () => {
    if (!batchResult || sortedBatchRows.length === 0) return;
    const headers = ['rank', 'label', 'status', ...ruleKeysInResults];
    const escapeCsv = (val: string) => `"${val.replace(/"/g, '""')}"`;
    const rows = sortedBatchRows.map((row, idx) => {
      const cols = [
        String(idx + 1),
        row.label,
        row.ok ? 'ok' : row.error || 'error',
        ...ruleKeysInResults.map((k) => {
          const o = row.decisions?.[k];
          return o ? formatCompactOutcomeValue(o) : '';
        }),
      ];
      return cols.map(escapeCsv).join(',');
    });
    const csv = [headers.map(escapeCsv).join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `wesai-sort-score-${selectedPresetId}-${Date.now()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const hasInsertableResult =
    (evaluationMode === 'single' && Boolean(result)) ||
    (evaluationMode === 'batch' && Boolean(batchResult && sortedBatchRows.length > 0));

  return (
    <WorkspaceViewShell
      title="Sort, Score & Decide"
      subtitle="Calibrated sentiment polarity, competitor benchmarking, and rubric scoring via gemini-decision-2."
      isSidebarCollapsed={isSidebarCollapsed}
      fullBleedBody
      headerActions={
        <>
          <div className="inline-flex items-center p-0.5 rounded-lg bg-zinc-100 dark:bg-white/[0.06] border border-zinc-200 dark:border-white/10">
            <button
              type="button"
              onClick={() => {
                setEvaluationMode('single');
                setErrorMsg(null);
              }}
              className={clsx(
                'min-h-[44px] lg:min-h-0 px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0',
                evaluationMode === 'single'
                  ? 'bg-white dark:bg-[#27272c] text-zinc-950 dark:text-white shadow-sm'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
              )}
            >
              Single Item
            </button>
            <button
              type="button"
              onClick={() => {
                setEvaluationMode('batch');
                setErrorMsg(null);
              }}
              className={clsx(
                'min-h-[44px] lg:min-h-0 px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0',
                evaluationMode === 'batch'
                  ? 'bg-white dark:bg-[#27272c] text-zinc-950 dark:text-white shadow-sm'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
              )}
            >
              Batch Rank &amp; Sort
            </button>
          </div>

          {hasInsertableResult && onSendSummaryToChat && (
            <button
              type="button"
              onClick={() => {
                if (evaluationMode === 'single' && result) {
                  onSendSummaryToChat(
                    formatOutcomeSummaryMarkdown(inputText, attachments, result)
                  );
                } else if (evaluationMode === 'batch' && batchResult) {
                  onSendSummaryToChat(
                    formatBatchSummaryMarkdown(
                      sortedBatchRows,
                      ruleKeysInResults,
                      effectiveSortKey,
                      batchResult.totalLatencyMs,
                      batchResult.model
                    )
                  );
                }
              }}
              className="inline-flex items-center gap-1.5 min-h-[44px] lg:min-h-0 px-3 py-1.5 rounded-lg text-xs font-medium border border-zinc-200 dark:border-white/10 text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors whitespace-nowrap shrink-0"
            >
              <span>Insert into chat</span>
              <ArrowUpRight size={13} />
            </button>
          )}

          <button
            type="button"
            onClick={handleRunEvaluation}
            disabled={isEvaluating}
            className="inline-flex items-center gap-1.5 min-h-[44px] lg:min-h-0 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-accent-solid hover:opacity-90 disabled:opacity-50 transition-opacity whitespace-nowrap shrink-0"
          >
            {isEvaluating ? (
              <Loader2 size={13} className="animate-spin" />
            ) : (
              <Sparkles size={13} />
            )}
            <span>
              {isEvaluating
                ? 'Evaluating…'
                : evaluationMode === 'batch'
                  ? 'Rank & Sort Items'
                  : 'Run Evaluation'}
            </span>
          </button>
        </>
      }
      headerSubBar={
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
          {PRESETS.map((preset) => {
            const isActive = selectedPresetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyPreset(preset)}
                className={clsx(
                  'min-h-[44px] lg:min-h-0 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors border shrink-0',
                  isActive
                    ? 'bg-zinc-900 dark:bg-white text-white dark:text-[#020202] border-transparent'
                    : 'bg-transparent text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-white/10 hover:bg-zinc-100 dark:hover:bg-white/5'
                )}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      }
    >
      {/* Split Workspace Inside max-w-6xl */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-5 px-4 sm:px-6 lg:px-8 py-5 sm:py-6 overflow-y-auto lg:overflow-hidden">
        {/* Left Column: Inputs + Evaluation Rules */}
        <div className="min-w-0 lg:col-span-6 lg:overflow-y-auto lg:pr-2 space-y-5 custom-scrollbar">
          {evaluationMode === 'single' ? (
            <section className="p-4 sm:p-5 rounded-xl bg-white dark:bg-[#111114] border border-zinc-200 dark:border-white/10">
              <div className="flex items-center justify-between gap-2 mb-2.5">
                <label
                  htmlFor="decision-input-text"
                  className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400"
                >
                  Content or Document to Evaluate
                </label>
                <div>
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    accept="image/*,application/pdf,.docx,.xlsx,.pptx,.csv,.json,.md,.txt"
                    aria-label="Attach files for evaluation"
                    onChange={handleFileUpload}
                    aria-describedby={errorMsg ? 'decision-evaluator-error' : undefined}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    aria-describedby={errorMsg ? 'decision-evaluator-error' : undefined}
                    className="inline-flex items-center gap-1.5 min-h-[44px] lg:min-h-0 px-2.5 py-1 rounded-lg text-xs font-medium text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-white/10 hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors whitespace-nowrap"
                  >
                    <Paperclip size={12} />
                    <span>Attach file</span>
                  </button>
                </div>
              </div>

              <textarea
                id="decision-input-text"
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                rows={4}
                placeholder="Paste customer feedback, a competitor profile, support ticket, contract clause, or attach a PDF/Word/Excel/image file..."
                aria-label="Evaluation input"
                className="w-full rounded-xl bg-zinc-50 dark:bg-[#18181c] border border-zinc-200 dark:border-white/10 px-3.5 py-2.5 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-600 dark:placeholder:text-zinc-400 focus:outline-none focus:border-primary resize-y"
              />

              {attachments.length > 0 && (
                <div className="flex flex-wrap gap-2 mt-2.5">
                  {attachments.map((att, idx) => {
                    const styling = getFileTypeStyling(att.mimeType, att.fileName);
                    const Icon = styling.icon;
                    return (
                      <div
                        key={`${att.fileName || att.mimeType}-${idx}`}
                        className={clsx(
                          'inline-flex items-center gap-2 px-2.5 py-1 rounded-lg border text-xs',
                          styling.bg,
                          styling.border
                        )}
                      >
                        <Icon size={13} className={styling.color} />
                        <span className="max-w-[180px] truncate text-zinc-800 dark:text-zinc-200">
                          {att.fileName || att.mimeType}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setAttachments((prev) => prev.filter((_, i) => i !== idx))
                          }
                          aria-label="Remove attachment"
                          className="text-zinc-400 hover:text-zinc-900 dark:hover:text-white"
                        >
                          <X size={12} />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          ) : (
            <section className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  Comparison Items ({batchItems.length} / 15)
                </h2>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setShowBulkPaste((v) => !v)}
                    className="inline-flex items-center gap-1 min-h-[44px] lg:min-h-0 px-2.5 py-1 rounded-lg text-xs font-medium text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114] hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors whitespace-nowrap"
                  >
                    <ListPlus size={12} />
                    <span>Paste lines</span>
                  </button>
                  {batchItems.length < 15 && (
                    <button
                      type="button"
                      onClick={handleAddBatchItem}
                      className="inline-flex items-center gap-1 min-h-[44px] lg:min-h-0 px-2.5 py-1 rounded-lg text-xs font-medium text-accent-ink hover:bg-primary/10 transition-colors whitespace-nowrap"
                    >
                      <Plus size={13} />
                      <span>Add item</span>
                    </button>
                  )}
                </div>
              </div>

              {showBulkPaste && (
                <div className="p-3.5 rounded-xl bg-white dark:bg-[#111114] border border-zinc-200 dark:border-white/10 space-y-2">
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    Paste up to 15 reviews or competitors (one per line, optional{' '}
                    <code className="font-mono">Name: details</code> prefix):
                  </p>
                  <textarea
                    value={bulkPasteText}
                    onChange={(e) => setBulkPasteText(e.target.value)}
                    rows={4}
                    placeholder={
                      'Acme Cloud: $49/seat enterprise tool with strong SSO\nSwiftApp: $12/seat freemium, fast setup but weak analytics'
                    }
                    aria-label="Paste multiple items"
                    className="w-full rounded-lg bg-zinc-50 dark:bg-[#18181c] border border-zinc-200 dark:border-white/10 px-3 py-2 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-primary"
                  />
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowBulkPaste(false)}
                      className="px-2.5 py-1 rounded-lg text-xs text-zinc-500 hover:text-zinc-900 dark:hover:text-white"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleImportBulkLines}
                      className="px-3 py-1 rounded-lg text-xs font-medium bg-accent-solid"
                    >
                      Replace items
                    </button>
                  </div>
                </div>
              )}

              <div className="space-y-2">
                {batchItems.map((item, idx) => (
                  <div
                    key={item.id}
                    role="group"
                    aria-label={`Batch item ${idx + 1}${item.label ? `: ${item.label}` : ''}`}
                    className="p-3 rounded-xl bg-white dark:bg-[#111114] border border-zinc-200 dark:border-white/10 space-y-2"
                  >
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-mono tabular-nums text-zinc-400 w-5 shrink-0">
                        {idx + 1}.
                      </span>
                      <input
                        type="text"
                        value={item.label}
                        onChange={(e) =>
                          setBatchItems((prev) =>
                            prev.map((row) =>
                              row.id === item.id ? { ...row, label: e.target.value } : row
                            )
                          )
                        }
                        placeholder={`Item ${idx + 1} label (e.g. Competitor A or Customer #1)`}
                        aria-label={`Batch item ${idx + 1} label`}
                        className="flex-1 px-2.5 py-1 rounded-lg bg-zinc-50 dark:bg-[#18181c] border border-zinc-200 dark:border-white/10 text-xs font-medium text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-primary"
                      />
                      {batchItems.length > 2 && (
                        <button
                          type="button"
                          onClick={() =>
                            setBatchItems((prev) => prev.filter((row) => row.id !== item.id))
                          }
                          aria-label="Remove item"
                          className="min-h-[44px] min-w-[44px] lg:min-h-[28px] lg:min-w-[28px] flex items-center justify-center rounded-lg text-zinc-400 hover:text-red-500 hover:bg-red-500/10 transition-colors shrink-0"
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>
                    <textarea
                      value={item.input}
                      onChange={(e) =>
                        setBatchItems((prev) =>
                          prev.map((row) =>
                            row.id === item.id ? { ...row, input: e.target.value } : row
                          )
                        )
                      }
                      rows={2}
                      placeholder="Paste review, customer feedback, or competitor notes..."
                      aria-label={`Batch item ${idx + 1} text`}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-zinc-50 dark:bg-[#18181c] border border-zinc-200 dark:border-white/10 text-xs text-zinc-800 dark:text-zinc-200 focus:outline-none focus:border-primary resize-y"
                    />
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Decision Rules Section */}
          <section className="space-y-3 pb-4">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                Evaluation Rules ({rules.length})
              </h2>
              {rules.length < 6 && (
                <button
                  type="button"
                  onClick={handleAddRule}
                  className="inline-flex items-center gap-1 min-h-[44px] lg:min-h-0 px-2.5 py-1 rounded-lg text-xs font-medium text-accent-ink hover:bg-primary/10 transition-colors whitespace-nowrap"
                >
                  <Plus size={13} />
                  <span>Add rule</span>
                </button>
              )}
            </div>

            {rules.map((rule, idx) => (
              <div
                key={rule.id}
                className="p-4 rounded-xl bg-white dark:bg-[#111114] border border-zinc-200 dark:border-white/10 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <span className="text-[11px] font-mono tabular-nums text-zinc-400 shrink-0">
                      #{idx + 1}
                    </span>
                    <input
                      type="text"
                      value={rule.key}
                      onChange={(e) =>
                        updateRule(rule.id, (r) => ({ ...r, key: e.target.value }))
                      }
                      placeholder="field_name"
                      aria-label={`Rule ${idx + 1} key`}
                      className="w-full min-w-0 sm:w-48 px-2.5 py-1 rounded-lg bg-zinc-50 dark:bg-[#18181c] border border-zinc-200 dark:border-white/10 font-mono text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-primary"
                    />
                  </div>

                  <div className="flex items-center gap-1.5">
                    <div className="inline-flex rounded-lg bg-zinc-100 dark:bg-black/30 p-0.5">
                      {(['noul', 'choice', 'score'] as DecisionQuestionType[]).map((t) => (
                        <button
                          key={t}
                          type="button"
                          onClick={() => updateRule(rule.id, (r) => ({ ...r, type: t }))}
                          className={clsx(
                            'min-h-[44px] lg:min-h-0 px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap',
                            rule.type === t
                              ? 'bg-white dark:bg-[#27272c] text-zinc-950 dark:text-white shadow-sm'
                              : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                          )}
                        >
                          {t === 'noul' ? 'Yes / No' : t === 'choice' ? 'Categorize' : 'Score'}
                        </button>
                      ))}
                    </div>

                    {rules.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveRule(rule.id)}
                        aria-label="Remove rule"
                        className="min-h-[44px] min-w-[44px] lg:min-h-[30px] lg:min-w-[30px] flex items-center justify-center rounded-lg text-zinc-400 hover:text-red-500 hover:bg-red-500/10 transition-colors"
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                  </div>
                </div>

                <input
                  type="text"
                  value={rule.instructions}
                  onChange={(e) =>
                    updateRule(rule.id, (r) => ({ ...r, instructions: e.target.value }))
                  }
                  placeholder="Question or instruction for the evaluator..."
                  aria-label="Evaluation instruction"
                  className="w-full px-3 py-1.5 rounded-lg bg-zinc-50 dark:bg-[#18181c] border border-zinc-200 dark:border-white/10 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-primary"
                />

                {rule.type === 'noul' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={rule.trueDesc}
                      onChange={(e) =>
                        updateRule(rule.id, (r) => ({ ...r, trueDesc: e.target.value }))
                      }
                      placeholder="Optional: When True / Yes..."
                      aria-label="True outcome description"
                      className="px-2.5 py-1.5 rounded-lg bg-zinc-50 dark:bg-[#18181c] border border-zinc-200 dark:border-white/10 text-xs text-zinc-800 dark:text-zinc-200 focus:outline-none focus:border-primary"
                    />
                    <input
                      type="text"
                      value={rule.falseDesc}
                      onChange={(e) =>
                        updateRule(rule.id, (r) => ({ ...r, falseDesc: e.target.value }))
                      }
                      placeholder="Optional: When False / No..."
                      aria-label="False outcome description"
                      className="px-2.5 py-1.5 rounded-lg bg-zinc-50 dark:bg-[#18181c] border border-zinc-200 dark:border-white/10 text-xs text-zinc-800 dark:text-zinc-200 focus:outline-none focus:border-primary"
                    />
                  </div>
                )}

                {rule.type === 'choice' && (
                  <div className="space-y-1.5">
                    {rule.choicePairs.map((pair, pIdx) => (
                      <div key={pIdx} className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                        <input
                          type="text"
                          value={pair.label}
                          onChange={(e) =>
                            updateRule(rule.id, (r) => {
                              const next = [...r.choicePairs];
                              next[pIdx] = { ...next[pIdx], label: e.target.value };
                              return { ...r, choicePairs: next };
                            })
                          }
                          placeholder="label"
                          aria-label={`Choice ${pIdx + 1} label`}
                          className="w-full sm:w-32 px-2.5 py-1.5 sm:py-1 rounded-lg bg-zinc-50 dark:bg-[#18181c] border border-zinc-200 dark:border-white/10 font-mono text-xs text-zinc-900 dark:text-zinc-100"
                        />
                        <input
                          type="text"
                          value={pair.description}
                          onChange={(e) =>
                            updateRule(rule.id, (r) => {
                              const next = [...r.choicePairs];
                              next[pIdx] = { ...next[pIdx], description: e.target.value };
                              return { ...r, choicePairs: next };
                            })
                          }
                          placeholder="Category definition"
                          aria-label={`Choice ${pIdx + 1} definition`}
                          className="min-w-[140px] flex-1 px-2.5 py-1.5 sm:py-1 rounded-lg bg-zinc-50 dark:bg-[#18181c] border border-zinc-200 dark:border-white/10 text-xs text-zinc-800 dark:text-zinc-200"
                        />
                        {rule.choicePairs.length > 2 && (
                          <button
                            type="button"
                            onClick={() =>
                              updateRule(rule.id, (r) => ({
                                ...r,
                                choicePairs: r.choicePairs.filter((_, i) => i !== pIdx),
                              }))
                            }
                            className="min-h-[44px] min-w-[44px] lg:min-h-[26px] lg:min-w-[26px] flex items-center justify-center text-zinc-400 hover:text-red-500"
                            aria-label="Remove category"
                          >
                            <X size={12} />
                          </button>
                        )}
                      </div>
                    ))}
                    <button
                      type="button"
                      onClick={() =>
                        updateRule(rule.id, (r) => ({
                          ...r,
                          choicePairs: [
                            ...r.choicePairs,
                            { label: `option_${r.choicePairs.length + 1}`, description: '' },
                          ],
                        }))
                      }
                      className="text-[11px] font-medium text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200"
                    >
                      + Add category
                    </button>
                  </div>
                )}

                {rule.type === 'score' && (
                  <div className="space-y-1.5">
                    <p className="text-[11px] text-zinc-400">
                      Ordered rubric levels (lowest to highest):
                    </p>
                    {rule.scoreLevels.map((lvl, lIdx) => (
                      <div key={lIdx} className="flex items-center gap-2">
                        <span className="w-5 text-[11px] font-mono tabular-nums text-zinc-400 text-right shrink-0">
                          {lIdx + 1}.
                        </span>
                        <input
                          type="text"
                          value={lvl}
                          onChange={(e) =>
                            updateRule(rule.id, (r) => {
                              const next = [...r.scoreLevels];
                              next[lIdx] = e.target.value;
                              return { ...r, scoreLevels: next };
                            })
                          }
                          placeholder={`Level ${lIdx + 1}`}
                          aria-label={`Score level ${lIdx + 1}`}
                          className="flex-1 px-2.5 py-1 rounded-lg bg-zinc-50 dark:bg-[#18181c] border border-zinc-200 dark:border-white/10 text-xs text-zinc-800 dark:text-zinc-200"
                        />
                        {rule.scoreLevels.length > 2 && (
                          <button
                            type="button"
                            onClick={() =>
                              updateRule(rule.id, (r) => ({
                                ...r,
                                scoreLevels: r.scoreLevels.filter((_, i) => i !== lIdx),
                              }))
                            }
                            className="p-1 text-zinc-400 hover:text-red-500"
                            aria-label="Remove level"
                          >
                            <X size={12} />
                          </button>
                        )}
                      </div>
                    ))}
                    <button
                      type="button"
                      onClick={() =>
                        updateRule(rule.id, (r) => ({
                          ...r,
                          scoreLevels: [...r.scoreLevels, `Level ${r.scoreLevels.length + 1}`],
                        }))
                      }
                      className="text-[11px] font-medium text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200"
                    >
                      + Add rubric level
                    </button>
                  </div>
                )}
              </div>
            ))}
          </section>
        </div>

        {/* Right Column: Calibrated Results / Sorted Leaderboard */}
        <div className="min-w-0 lg:col-span-6 lg:overflow-y-auto lg:pl-2 pb-4 custom-scrollbar">
          <div className="flex items-center justify-between mb-3 gap-2">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              {evaluationMode === 'batch' ? 'Sorted Leaderboard' : 'Calibrated Results'}
            </h2>
            <div className="flex items-center gap-2">
              {evaluationMode === 'batch' && batchResult && sortedBatchRows.length > 0 && (
                <button
                  type="button"
                  onClick={handleExportBatchCsv}
                  className="inline-flex items-center gap-1 min-h-[44px] lg:min-h-0 px-2.5 py-1 rounded-lg text-xs font-medium text-zinc-600 dark:text-zinc-300 bg-white dark:bg-[#111114] border border-zinc-200 dark:border-white/10 hover:bg-zinc-100 dark:hover:bg-white/[0.06] whitespace-nowrap"
                >
                  <Download size={12} />
                  <span>Export CSV</span>
                </button>
              )}
              {evaluationMode === 'single' && result && (
                <span className="text-[11px] font-mono tabular-nums text-zinc-400">
                  {result.latencyMs}ms
                </span>
              )}
              {evaluationMode === 'batch' && batchResult && (
                <span className="text-[11px] font-mono tabular-nums text-zinc-400">
                  {batchResult.totalLatencyMs}ms
                </span>
              )}
            </div>
          </div>

          {errorMsg && (
            <div
              id="decision-evaluator-error"
              role="alert"
              aria-live="assertive"
              className="mb-4 p-3.5 rounded-xl bg-red-500/10 border border-red-500/25 flex items-start gap-2.5 text-xs text-red-700 dark:text-red-300"
            >
              <AlertCircle size={15} className="shrink-0 mt-0.5" aria-hidden="true" />
              <div className="leading-relaxed">{errorMsg}</div>
            </div>
          )}

          {isEvaluating ? (
            <div className="h-72 flex flex-col items-center justify-center text-center gap-2.5 text-zinc-500 rounded-xl bg-white dark:bg-[#111114] border border-zinc-200 dark:border-white/10">
              <Loader2 size={22} className="animate-spin text-primary" />
              <p className="text-xs">
                {evaluationMode === 'batch'
                  ? `Evaluating and ranking ${batchItems.filter((i) => i.input.trim()).length} items…`
                  : 'Running calibrated evaluation…'}
              </p>
            </div>
          ) : evaluationMode === 'single' ? (
            !result ? (
              <div className="h-72 flex flex-col items-center justify-center text-center px-4 bg-white dark:bg-[#111114] border border-dashed border-zinc-200 dark:border-white/10 rounded-xl">
                <Scale size={24} className="text-zinc-400 mb-2" />
                <p className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
                  Ready to evaluate
                </p>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1 max-w-xs leading-relaxed">
                  Pick <strong>Sentiment</strong>, <strong>Competitor Benchmark</strong>, or customize your rules, then click <strong>Run Evaluation</strong>.
                </p>
              </div>
            ) : (
              <div className="space-y-3.5">
                {Object.entries(result.decisions).map(([key, outcome]: [string, DecisionOutcome]) => {
                  const confidencePct = (outcome.confidence * 100).toFixed(1);
                  return (
                    <div
                      key={key}
                      className="p-4 rounded-xl bg-white dark:bg-[#111114] border border-zinc-200 dark:border-white/10 space-y-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-semibold text-zinc-800 dark:text-zinc-100 truncate">
                          {key}
                        </span>
                        <span className="text-[11px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400 shrink-0">
                          {confidencePct}% conf
                        </span>
                      </div>
                      {renderProbabilityOutcome(outcome)}
                    </div>
                  );
                })}
              </div>
            )
          ) : !batchResult ? (
            <div className="h-72 flex flex-col items-center justify-center text-center px-4 bg-white dark:bg-[#111114] border border-dashed border-zinc-200 dark:border-white/10 rounded-xl">
              <Scale size={24} className="text-zinc-400 mb-2" />
              <p className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
                Compare &amp; sort multiple items
              </p>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1 max-w-xs leading-relaxed">
                Evaluate 2–15 customer reviews or rival competitors side-by-side and sort them by score, sentiment, or risk. Click <strong>Rank &amp; Sort Items</strong> to begin.
              </p>
            </div>
          ) : (
            <div className="space-y-3.5">
              {batchSummaryStats && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div className="p-3.5 rounded-xl bg-white dark:bg-[#111114] border border-zinc-200 dark:border-white/10">
                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Evaluated</div>
                    <div className="text-sm font-semibold font-mono tabular-nums text-zinc-900 dark:text-zinc-100 mt-0.5">
                      {batchSummaryStats.okCount} / {batchSummaryStats.totalCount}
                    </div>
                  </div>
                  <div className="p-3.5 rounded-xl bg-white dark:bg-[#111114] border border-zinc-200 dark:border-white/10">
                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                      Avg ({effectiveSortKey})
                    </div>
                    <div className="text-sm font-semibold font-mono tabular-nums text-zinc-900 dark:text-zinc-100 mt-0.5 truncate">
                      {batchSummaryStats.avgLabel}
                    </div>
                  </div>
                  <div className="p-3.5 rounded-xl bg-white dark:bg-[#111114] border border-zinc-200 dark:border-white/10">
                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                      {sortDescending ? 'Highest Ranked' : 'Lowest Ranked'}
                    </div>
                    <div className="text-sm font-semibold text-emerald-600 dark:text-[#34d399] mt-0.5 truncate">
                      {batchSummaryStats.topLabel}
                    </div>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 min-w-[140px]">
                  <Search
                    size={12}
                    className="absolute left-2.5 top-1/2 -translate-y-1/2 text-zinc-400 pointer-events-none"
                  />
                  <input
                    type="text"
                    value={batchFilterQuery}
                    onChange={(e) => setBatchFilterQuery(e.target.value)}
                    placeholder="Filter ranked items..."
                    aria-label="Filter ranked items"
                    className="w-full pl-7 pr-2.5 py-1.5 rounded-lg bg-white dark:bg-[#111114] border border-zinc-200 dark:border-white/10 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-primary"
                  />
                </div>

                {ruleKeysInResults.length > 0 && (
                  <select
                    value={effectiveSortKey}
                    onChange={(e) => setSortByKey(e.target.value)}
                    aria-label="Sort by evaluation rule"
                    className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#111114] border border-zinc-200 dark:border-white/10 font-mono text-xs text-zinc-800 dark:text-zinc-200 focus:outline-none focus:border-primary"
                  >
                    {ruleKeysInResults.map((k) => (
                      <option key={k} value={k}>
                        Sort: {k}
                      </option>
                    ))}
                  </select>
                )}

                <button
                  type="button"
                  onClick={() => setSortDescending((v) => !v)}
                  className="inline-flex items-center gap-1 min-h-[44px] lg:min-h-0 px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#111114] border border-zinc-200 dark:border-white/10 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/[0.06] whitespace-nowrap"
                >
                  <ArrowUpDown size={12} />
                  <span>{sortDescending ? 'High → Low' : 'Low → High'}</span>
                </button>
              </div>

              <span role="status" aria-live="polite" aria-atomic="true" className="sr-only">
                {batchFilterQuery.trim()
                  ? `Showing ${sortedBatchRows.length} ranked ${sortedBatchRows.length === 1 ? 'item' : 'items'}`
                  : ''}
              </span>
              <div className="space-y-2">
                {sortedBatchRows.map((row, idx) => {
                  const isExpanded = Boolean(expandedBatchIds[row.id]);
                  const primaryOutcome = row.decisions?.[effectiveSortKey];
                  const secondaryKeys = ruleKeysInResults.filter((k) => k !== effectiveSortKey);

                  return (
                    <div
                      key={row.id}
                      className="rounded-xl bg-white dark:bg-[#111114] border border-zinc-200 dark:border-white/10 overflow-hidden"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedBatchIds((prev) => ({
                            ...prev,
                            [row.id]: !prev[row.id],
                          }))
                        }
                        className="w-full px-3.5 py-3 text-left flex items-start justify-between gap-3 hover:bg-zinc-50 dark:hover:bg-white/[0.03] transition-colors"
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          <span className="mt-0.5 text-zinc-400 shrink-0">
                            {isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                          </span>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-xs tabular-nums text-zinc-400 shrink-0">
                                #{idx + 1}
                              </span>
                              <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                                {row.label}
                              </span>
                            </div>

                            {row.ok && row.decisions ? (
                              <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                                {secondaryKeys.map((sk, sIdx) => {
                                  const out = row.decisions?.[sk];
                                  if (!out) return null;
                                  return (
                                    <React.Fragment key={sk}>
                                      {sIdx > 0 && <span aria-hidden="true">·</span>}
                                      <span className="tabular-nums">
                                        <span className="font-mono text-zinc-400">{sk}:</span>{' '}
                                        <span className="text-zinc-700 dark:text-zinc-300">
                                          {formatCompactOutcomeValue(out)}
                                        </span>
                                      </span>
                                    </React.Fragment>
                                  );
                                })}
                              </div>
                            ) : (
                              <div className="mt-1 text-xs text-red-600 dark:text-red-400">
                                {row.error || 'Evaluation failed'}
                              </div>
                            )}
                          </div>
                        </div>

                        {row.ok && primaryOutcome && (
                          <div className="text-right shrink-0">
                            <div className="text-xs font-semibold font-mono tabular-nums text-emerald-600 dark:text-[#34d399]">
                              {formatCompactOutcomeValue(primaryOutcome)}
                            </div>
                            <div className="text-[11px] font-mono tabular-nums text-zinc-400 mt-0.5">
                              {(primaryOutcome.confidence * 100).toFixed(0)}% conf
                            </div>
                          </div>
                        )}
                      </button>

                      {isExpanded && row.ok && row.decisions && (
                        <div className="px-4 py-3 border-t border-zinc-200/80 dark:border-white/10 bg-zinc-50/60 dark:bg-[#16161a] space-y-3">
                          {Object.entries(row.decisions).map(([k, out]) => (
                            <div key={k} className="space-y-1.5">
                              <div className="flex items-center justify-between text-[11px]">
                                <span className="font-mono font-semibold text-zinc-700 dark:text-zinc-200">
                                  {k}
                                </span>
                                <span className="font-mono tabular-nums text-zinc-400">
                                  {(out.confidence * 100).toFixed(1)}% conf
                                </span>
                              </div>
                              {renderProbabilityOutcome(out)}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </WorkspaceViewShell>
  );
};

export default DecisionEvaluatorView;
