import { PROJECT_TEMPLATES } from '../data/projectTemplates';
import type { Project, Session } from '../types';
import { Role, MessageType } from '../types';
import { MAX_SESSION_TAGS, normalizeSessionTags, normalizeTag } from './sessionUtils';
import { sanitizeProjectId } from './projectUtils';
import type { TagSearchEntry } from './globalSearchUtils';

export interface TemplateMatchResult {
  id: string;
  name: string;
  isCustomProject: boolean;
  score: number;
  presetTags: string[];
  matchedSignals: string[];
}

export interface AutoTagResult {
  tags: string[];
  added: string[];
  matchedFolders: string[];
}

interface TemplateSignalSpec {
  templateId: string;
  phrases: readonly string[];
  keywords: readonly string[];
}

const TEMPLATE_SIGNAL_SPECS: readonly TemplateSignalSpec[] = [
  {
    templateId: 'coding-engineering',
    phrases: [
      'stack trace', 'code review', 'pull request', 'unit test', 'type error',
      'build failed', 'software engineer', 'web app', 'api endpoint', 'security rule',
    ],
    keywords: [
      'code', 'coding', 'debug', 'debugging', 'typescript', 'javascript', 'react',
      'python', 'sql', 'api', 'backend', 'frontend', 'repo', 'github', 'git',
      'deploy', 'build', 'lint', 'refactor', 'function', 'component', 'database',
      'firestore', 'schema', 'compiler', 'error', 'exception', 'vite', 'node',
      'tsx', 'css', 'html', 'endpoint', 'architecture', 'engineer', 'engineering',
    ],
  },
  {
    templateId: 'writing-content',
    phrases: [
      'release notes', 'blog post', 'style guide', 'cover copy', 'case study',
      'editorial rewrite', 'newsletter issue',
    ],
    keywords: [
      'write', 'writing', 'draft', 'essay', 'article', 'blog', 'newsletter',
      'copywriting', 'proofread', 'rewrite', 'editorial', 'documentation',
      'docs', 'readme', 'headline', 'summary', 'paragraph', 'script', 'editing',
      'grammar', 'tone', 'prose',
    ],
  },
  {
    templateId: 'creative-design',
    phrases: [
      'visual direction', 'design system', 'user interface', 'color palette',
      'creative brief', 'mood board', 'brand identity',
    ],
    keywords: [
      'creative', 'design', 'ui', 'ux', 'figma', 'layout', 'typography',
      'palette', 'contrast', 'visual', 'brand', 'logo', 'illustration',
      'wireframe', 'mockup', 'storyboard', 'aesthetic', 'brainstorm', 'concept',
      'animation', 'prototype',
    ],
  },
  {
    templateId: 'operations-workflows',
    phrases: [
      'standard operating procedure', 'e-commerce operations', 'marketplace operations',
      'supply chain', 'launch checklist', 'process audit', 'vendor coordination',
      'operating cadence',
    ],
    keywords: [
      'operations', 'operational', 'ops', 'workflow', 'workflows', 'sop',
      'checklist', 'process', 'vendor', 'inventory', 'logistics', 'fulfillment',
      'marketplace', 'ecommerce', 'e-commerce', 'amazon', 'runbook', 'automation',
      'handoff', 'sla', 'cadence', 'spreadsheet',
    ],
  },
  {
    templateId: 'marketing-growth',
    phrases: [
      'landing page', 'ad copy', 'ideal customer profile', 'value proposition',
      'social media', 'email sequence', 'go to market', 'launch campaign',
    ],
    keywords: [
      'marketing', 'growth', 'campaign', 'funnel', 'seo', 'conversion',
      'audience', 'icp', 'positioning', 'cta', 'retention', 'acquisition',
      'branding', 'promotion', 'ctr', 'roas', 'messaging',
    ],
  },
  {
    templateId: 'research-strategy',
    phrases: [
      'market analysis', 'decision memo', 'competitive analysis', 'second-order effects',
      'evaluation rubric', 'strategic roadmap',
    ],
    keywords: [
      'research', 'strategy', 'strategic', 'competitor', 'competitive', 'market',
      'benchmark', 'decision', 'memo', 'tradeoff', 'trade-off', 'roadmap',
      'swot', 'pricing', 'analysis', 'evaluate', 'synthesis', 'forecast',
    ],
  },
  {
    templateId: 'client-relations-crm',
    phrases: [
      'lead tracking', 'client handling', 'client onboarding', 'follow-up cadence',
      'sales pipeline', 'account management', 'discovery call',
    ],
    keywords: [
      'crm', 'lead', 'leads', 'client', 'clients', 'prospect', 'prospects',
      'pipeline', 'follow-up', 'followup', 'outreach', 'proposal', 'renewal',
      'churn', 'upsell', 'sales', 'deal', 'hubspot', 'salesforce', 'account',
    ],
  },
  {
    templateId: 'career-skill-growth',
    phrases: [
      'job application', 'job transition', 'cover letter', 'interview prep',
      'skill growth', 'career coach', 'study plan', 'star story',
    ],
    keywords: [
      'career', 'job', 'jobs', 'resume', 'cv', 'interview', 'linkedin',
      'portfolio', 'application', 'applications', 'applying', 'hiring',
      'recruiter', 'salary', 'upskill', 'upskilling', 'credential', 'licensed',
      'resign', 'resigning', 'transition', 'role', 'roles',
    ],
  },
  {
    templateId: 'support-issue-triage',
    phrases: [
      'support ticket', 'issue triage', 'reproduction steps', 'root cause',
      'severity level', 'customer status', 'known workaround', 'bug report',
    ],
    keywords: [
      'support', 'ticket', 'tickets', 'triage', 'incident', 'severity',
      'p1', 'p2', 'p3', 'repro', 'workaround', 'escalation', 'escalate',
      'helpdesk', 'zendesk', 'troubleshoot', 'outage', 'resolve', 'resolving',
    ],
  },
];

const SIGNAL_LOOKUP = new Map(
  TEMPLATE_SIGNAL_SPECS.map((spec) => [spec.templateId, spec])
);

const MIN_STOPWORDS = new Set([
  'with', 'from', 'that', 'this', 'have', 'will', 'your', 'about', 'into',
  'when', 'what', 'which', 'their', 'them', 'then', 'there', 'would', 'could',
  'should', 'work', 'project', 'folder', 'notes', 'general', 'assistant',
]);

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function containsWholeKeyword(lowerText: string, tokenSet: Set<string>, kw: string): boolean {
  if (kw.includes('-') || kw.includes(' ')) {
    const pattern = new RegExp(`(^|[^a-z0-9])${escapeRegex(kw)}([^a-z0-9]|$)`, 'i');
    return pattern.test(lowerText);
  }
  return tokenSet.has(kw);
}

function extractTextTokens(lowerText: string): Set<string> {
  const words = lowerText
    .replace(/[`*_#>\[\]()~,/\\|]+/g, ' ')
    .split(/\s+/)
    .map((w) => w.replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, ''))
    .filter((w) => w.length >= 2);
  return new Set(words);
}

/**
 * Matches free text (chat transcript or saved memory) against built-in folder
 * templates AND the user's custom project folders.
 */
export function detectFolderTemplateMatches(
  rawText: string,
  customProjects: readonly Project[] = []
): TemplateMatchResult[] {
  const text = (rawText || '').trim();
  if (!text) return [];

  const lower = text.toLowerCase();
  const tokenSet = extractTextTokens(lower);
  const results: TemplateMatchResult[] = [];

  // 1. Score user's custom project folders first (by name, description, and presetTags)
  for (const project of customProjects) {
    const presetTags = normalizeSessionTags(project.presetTags);
    if (presetTags.length === 0) continue;

    const matchedSignals: string[] = [];
    let score = 0;

    const nameWords = (project.name || '')
      .toLowerCase()
      .split(/[^a-z0-9\-_]+/)
      .filter((w) => w.length >= 3 && !MIN_STOPWORDS.has(w));
    const descWords = (project.description || '')
      .toLowerCase()
      .split(/[^a-z0-9\-_]+/)
      .filter((w) => w.length >= 4 && !MIN_STOPWORDS.has(w));

    const cleanName = (project.name || '').trim().toLowerCase();
    if (cleanName.length >= 4 && lower.includes(cleanName)) {
      score += 6;
      matchedSignals.push(project.name.trim());
    }

    for (const tag of presetTags) {
      if (containsWholeKeyword(lower, tokenSet, tag)) {
        score += 3;
        matchedSignals.push(`#${tag}`);
      }
    }

    for (const word of nameWords) {
      if (containsWholeKeyword(lower, tokenSet, word)) {
        score += 2.5;
        matchedSignals.push(word);
      }
    }

    for (const word of descWords) {
      if (containsWholeKeyword(lower, tokenSet, word)) {
        score += 1.25;
        matchedSignals.push(word);
      }
    }

    if (score >= 2.5) {
      results.push({
        id: project.id,
        name: project.name,
        isCustomProject: true,
        score,
        presetTags,
        matchedSignals: Array.from(new Set(matchedSignals)),
      });
    }
  }

  // 2. Score built-in starter folder templates
  for (const template of PROJECT_TEMPLATES) {
    const spec = SIGNAL_LOOKUP.get(template.id);
    if (!spec) continue;

    const matchedSignals: string[] = [];
    let score = 0;

    for (const phrase of spec.phrases) {
      if (lower.includes(phrase)) {
        score += 4;
        matchedSignals.push(phrase);
      }
    }

    for (const kw of spec.keywords) {
      if (containsWholeKeyword(lower, tokenSet, kw)) {
        score += 1.8;
        matchedSignals.push(kw);
      }
    }

    for (const tag of template.presetTags) {
      if (containsWholeKeyword(lower, tokenSet, tag) && !matchedSignals.includes(tag)) {
        score += 2.0;
        matchedSignals.push(`#${tag}`);
      }
    }

    if (score >= 1.8) {
      results.push({
        id: template.id,
        name: template.name,
        isCustomProject: false,
        score,
        presetTags: normalizeSessionTags([...template.presetTags]),
        matchedSignals: Array.from(new Set(matchedSignals)),
      });
    }
  }

  return results.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (a.isCustomProject !== b.isCustomProject) return a.isCustomProject ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
}

/**
 * Generates bounded folder-template tags non-destructively while respecting existing
 * user tags and an assigned project's presetTags.
 */
export function generateTemplateAutoTags(
  text: string,
  customProjects: readonly Project[] = [],
  options?: {
    existingTags?: readonly string[];
    assignedProjectId?: string | null;
    maxTags?: number;
  }
): AutoTagResult {
  const maxTags = Math.min(MAX_SESSION_TAGS, Math.max(1, options?.maxTags ?? MAX_SESSION_TAGS));
  const existing = normalizeSessionTags(
    options?.existingTags ? [...options.existingTags] : undefined
  );
  const existingSet = new Set(existing);

  const candidateTags: string[] = [];
  const matchedFolders: string[] = [];
  const seenFolders = new Set<string>();

  const cleanAssignedId = sanitizeProjectId(options?.assignedProjectId);
  if (cleanAssignedId) {
    const assignedProject = customProjects.find((p) => p.id === cleanAssignedId);
    if (assignedProject) {
      const assignedPresets = normalizeSessionTags(assignedProject.presetTags);
      if (assignedPresets.length > 0) {
        candidateTags.push(...assignedPresets);
        seenFolders.add(assignedProject.name);
        matchedFolders.push(assignedProject.name);
      }
    }
  }

  const matches = detectFolderTemplateMatches(text, customProjects);
  // Take up to top 2 matching templates so multi-domain notes (e.g. Career + Operations) connect both!
  const topScore = matches[0]?.score ?? 0;
  for (const match of matches.slice(0, 3)) {
    if (matchedFolders.length >= 2 && match.score < topScore * 0.55) break;
    if (!seenFolders.has(match.name)) {
      seenFolders.add(match.name);
      matchedFolders.push(match.name);
    }
    candidateTags.push(...match.presetTags);
  }

  // Also capture explicit #hashtags written by the user in text
  const explicitMatches = (text || '').match(/(?:^|[\s([{"'`])#([a-zA-Z0-9][a-zA-Z0-9\-_]{1,23})/g);
  if (explicitMatches) {
    for (const rawHit of explicitMatches) {
      const norm = normalizeTag(rawHit);
      if (norm) candidateTags.unshift(norm);
    }
  }

  const merged = [...existing];
  const added: string[] = [];

  for (const rawCandidate of candidateTags) {
    if (merged.length >= maxTags) break;
    const clean = normalizeTag(rawCandidate);
    if (!clean || existingSet.has(clean)) continue;
    existingSet.add(clean);
    merged.push(clean);
    added.push(clean);
  }

  return {
    tags: merged,
    added,
    matchedFolders,
  };
}

/**
 * Generates template-based tags for a chat session from its project, title, and messages.
 */
export function generateSessionTemplateAutoTags(
  session: Session,
  customProjects: readonly Project[] = [],
  options?: { maxTags?: number }
): AutoTagResult {
  const userMessages = (session.messages || [])
    .filter(
      (m) =>
        m &&
        m.type !== MessageType.ERROR &&
        m.role === Role.USER &&
        typeof m.content === 'string' &&
        m.content.trim().length > 0
    )
    .slice(-6)
    .map((m) => m.content.trim());

  const modelMessages = (session.messages || [])
    .filter(
      (m) =>
        m &&
        m.type !== MessageType.ERROR &&
        m.role === Role.MODEL &&
        typeof m.content === 'string' &&
        m.content.trim().length > 0
    );

  // Skip lone initial greeting when no user prompt exists
  const meaningfulModel = userMessages.length > 0
    ? modelMessages.slice(-4).map((m) => m.content.slice(0, 600))
    : [];

  const titleText =
    session.title && session.title !== 'New Conversation' && session.title !== 'New Chat'
      ? session.title
      : '';

  const corpus = [titleText, ...userMessages, ...meaningfulModel]
    .filter(Boolean)
    .join('\n');

  return generateTemplateAutoTags(corpus, customProjects, {
    existingTags: session.tags,
    assignedProjectId: session.projectId,
    maxTags: options?.maxTags ?? MAX_SESSION_TAGS,
  });
}

/**
 * Auto-generates folder-template contextTags for a saved memory entry.
 */
export function generateMemoryTemplateTags(
  content: string,
  customProjects: readonly Project[] = [],
  existingTags?: readonly string[]
): AutoTagResult {
  return generateTemplateAutoTags(content, customProjects, {
    existingTags,
    maxTags: MAX_SESSION_TAGS,
  });
}

/**
 * Builds a unified #tag suggestion catalog combining session usage counts with
 * folder template preset tags and memory context tags.
 */
export function buildUnifiedTagCatalog(params: {
  sessionTags?: readonly TagSearchEntry[];
  projects?: readonly Project[];
  memoryContextTags?: readonly string[][];
}): TagSearchEntry[] {
  const map = new Map<string, TagSearchEntry>();

  for (const entry of params.sessionTags ?? []) {
    const clean = normalizeTag(entry.tag);
    if (!clean) continue;
    map.set(clean, {
      tag: clean,
      count: entry.count,
      archivedCount: entry.archivedCount,
    });
  }

  for (const memTags of params.memoryContextTags ?? []) {
    for (const raw of memTags) {
      const clean = normalizeTag(raw);
      if (!clean) continue;
      const prev = map.get(clean);
      if (prev) {
        prev.count += 1;
      } else {
        map.set(clean, { tag: clean, count: 1, archivedCount: 0 });
      }
    }
  }

  for (const project of params.projects ?? []) {
    for (const raw of project.presetTags ?? []) {
      const clean = normalizeTag(raw);
      if (!clean) continue;
      if (!map.has(clean)) {
        map.set(clean, { tag: clean, count: 0, archivedCount: 0 });
      }
    }
  }

  for (const tpl of PROJECT_TEMPLATES) {
    for (const raw of tpl.presetTags) {
      const clean = normalizeTag(raw);
      if (!clean) continue;
      if (!map.has(clean)) {
        map.set(clean, { tag: clean, count: 0, archivedCount: 0 });
      }
    }
  }

  return Array.from(map.values()).sort(
    (a, b) => b.count - a.count || a.tag.localeCompare(b.tag)
  );
}
