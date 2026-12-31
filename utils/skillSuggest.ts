import type { Skill } from '../types';
import { AUTO_SKILL_ID, resolveSkillIdAlias } from './skillUtils';

interface SkillIntentRule {
  skillId: string;
  keywords: string[];
  patterns?: RegExp[];
  priority?: number;
}

const TEMPLATE_INTENT_RULES: SkillIntentRule[] = [
  {
    skillId: 'code-reviewer',
    keywords: [
      'code review',
      'review this code',
      'pull request',
      'pr review',
      'clean code',
      'refactor',
      'code quality',
      'best practice',
      'review my',
      'critique my code',
      'audit this code',
    ],
    patterns: [/\b(review|critique|audit)\s+(this|my|our)?\s*(code|diff|function|class|component|pr|file)\b/i],
    priority: 10,
  },
  {
    skillId: 'bug-investigator',
    keywords: [
      'fix bug',
      'debugging',
      'troubleshoot',
      'stack trace',
      'runtime error',
      'failing test',
      'undefined is not',
      'null pointer',
      'why is this error',
      'why is it failing',
      'typeerror',
      'referenceerror',
      'infinite loop',
      'exception',
    ],
    patterns: [/\b(debug|why is this (failing|broken|throwing|crashing)|fix this (error|bug)|root cause)\b/i],
    priority: 10,
  },
  {
    skillId: 'sql-data-helper',
    keywords: [
      'sql query',
      'postgres',
      'postgresql',
      'mysql',
      'database schema',
      'select query',
      'inner join',
      'left join',
      'slow query',
      'sql index',
      'sqlite',
      'cte query',
    ],
    patterns: [/\b(write|optimize|explain|fix|debug)\s+(a\s+)?(sql|query|join|schema|cte)\b/i],
    priority: 10,
  },
  {
    skillId: 'data-spreadsheet-analyst',
    keywords: [
      'google sheets',
      'excel formula',
      'spreadsheet formula',
      'spreadsheet model',
      'xlookup',
      'arrayformula',
      'sumifs',
      'pivot table',
      'clean this csv',
      'messy csv',
      'csv cleanup',
      'kpi analysis',
      'cohort analysis',
      'retention analysis',
      'variance analysis',
      'unit economics',
      'runway model',
      'financial model',
      'sensitivity table',
      'break-even',
      'which chart',
      'best chart',
    ],
    patterns: [
      /\b(build|write|create|fix)\s+(an?\s+)?(excel|google\s+sheets?|spreadsheet)\s+(formula|model|sheet|tracker|template)\b/i,
      /\b(clean|dedupe|deduplicate|audit|normalize)\s+(this|my|the)?\s*(csv|excel|spreadsheet|dataset|export)\b/i,
      /\b(analyze|summarize|explain)\s+(?:(these|this|my|the|our)\s+)?(?:[a-z0-9-]+\s+){0,2}(kpis?|metrics?|cohorts?|retention|funnel|revenue|spreadsheet|csv)\b/i,
      /\b(model|forecast|project)\s+(our|my|the|a)?\s*(\d+[-\s]?month\s+)?(runway|cash\s*flow|revenue|unit economics|break-even|budget|financials?)\b/i,
      /\b(which|what|best)\s+chart(\s+type)?\s+(should|to|for)\b/i,
    ],
    priority: 9,
  },
  {
    skillId: 'technical-writer',
    keywords: [
      'api doc',
      'technical doc',
      'architecture doc',
      'readme.md',
      'write documentation',
      'swagger',
      'openapi',
      'system design doc',
      'release notes',
    ],
    patterns: [/\b(write|draft|generate|update)\s+(a\s+)?(readme|documentation|api doc|spec|onboarding guide)\b/i],
    priority: 9,
  },
  {
    skillId: 'executive-editor',
    keywords: [
      'executive summary',
      'proofread',
      'polish this email',
      'edit this draft',
      'professional tone',
      'fix grammar',
      'memo to leadership',
      'stakeholder update',
      'rewrite this email',
    ],
    patterns: [/\b(proofread|edit|polish|tighten|rewrite)\s+(this|my)?\s*(draft|email|memo|message|letter|proposal)\b/i],
    priority: 9,
  },
  {
    skillId: 'research-analyst',
    keywords: [
      'market research',
      'competitor analysis',
      'industry trends',
      'literature review',
      'swot analysis',
      'deep dive on',
      'synthesize findings',
      'compare options',
    ],
    patterns: [/\b(research|analyze|deep dive|compare)\s+(the\s+)?(market|competitor|industry|trend|landscape|vendors?)\b/i],
    priority: 8,
  },
  {
    skillId: 'meeting-summarizer',
    keywords: [
      'meeting notes',
      'meeting transcript',
      'action items from meeting',
      'summarize this meeting',
      'minutes of meeting',
      'standup summary',
    ],
    patterns: [/\b(summarize|extract action items from)\s+(this|the|our)?\s*(meeting|call|transcript|sync|standup)\b/i],
    priority: 10,
  },
  {
    skillId: 'frontend-ui-builder',
    keywords: [
      'interactive tool',
      'single file app',
      'html dashboard',
      'html calculator',
      'interactive widget',
      'standalone html',
      'single-file web app',
      'ui prototype',
      'landing page',
      'responsive layout',
      'html mockup',
      'css animation',
      'navbar component',
      'modal dialog',
      'pricing card',
    ],
    patterns: [
      /\b(build|create|generate)\s+(an?\s+)?(interactive|html|single-file)\s+(tool|app|widget|dashboard|calculator|visualizer)\b/i,
      /\b(build|design|prototype|create)\s+(a\s+)?(responsive|modern|clean)?\s*(ui|layout|page|card|form|modal|navbar)\b/i,
    ],
    priority: 9,
  },
  {
    skillId: 'js-ts-sandbox',
    keywords: [
      'runnable snippet',
      'sandbox snippet',
      'test in sandbox',
      'typescript snippet',
      'javascript algorithm',
      'run in console',
      'console.log demo',
    ],
    patterns: [/\b(write|run|test)\s+(a\s+)?(runnable\s+)?(js|ts|javascript|typescript)\s+(snippet|demo|script|algorithm|example)\b/i],
    priority: 10,
  },
  {
    skillId: 'sandbox-app-builder',
    keywords: [
      'app.manifest.json',
      'run in sandbox',
      'run this in sandbox',
      'run it in sandbox',
      'in the sandbox',
      'live preview sandbox',
      'sandbox preview',
      'multi-file react',
      'multifile react',
      'manifest artifact',
    ],
    patterns: [
      /\b(run|preview|port|adapt|convert|move|put|bundle)\s+(this|it|my|the|our)?\s*(react|app|project|code|demo|mini-?app)?\s*(in|into|for|to)\s+(the\s+)?(wesai\s+)?(preview\s+)?sandbox\b/i,
      /\b(app\.manifest\.json|manifest\.json)\b/i,
    ],
    priority: 11,
  },
  {
    skillId: 'svg-motion-artist',
    keywords: [
      'svg icon',
      'svg logo',
      'svg chart',
      'svg animation',
      'vector graphic',
      'animated svg',
      'draw an svg',
    ],
    patterns: [/\b(draw|create|generate|animate)\s+(an?\s+)?(svg|vector)\b/i],
    priority: 10,
  },
  {
    skillId: 'unit-test-writer',
    keywords: [
      'unit test',
      'write tests',
      'edge case test',
      'test suite',
      'test harness',
      'regression test',
      'assertion check',
    ],
    patterns: [/\b(write|add|generate|create)\s+(some\s+)?(unit\s+|regression\s+)?tests?\b/i],
    priority: 10,
  },
  {
    skillId: 'perf-refactor-coach',
    keywords: [
      'optimize performance',
      'speed up this',
      'clean up this function',
      'reduce complexity',
      'time complexity',
      'memory usage',
      'eliminate re-render',
    ],
    patterns: [/\b(optimize|simplify|clean up|refactor)\s+(this|my)?\s*(code|function|loop|component|file)\b/i],
    priority: 9,
  },
];

const TRIVIAL_GREETING_PATTERN =
  /^(hi|hello|hey|yo|sup|hola|thanks|thank you|thx|ty|ok|okay|cool|nice|great|awesome|got it|sounds good|good morning|good afternoon|good evening|bye|goodbye|yes|no|yep|nope|lol|haha)[!?.~\s]*$/i;

const CODE_OR_SIGNAL_CHARS = /[`{}();=<>]|select\s+\*|error:|exception|http|sql|svg|html|css/i;

const STOP_WORDS = new Set([
  'a',
  'an',
  'and',
  'are',
  'as',
  'at',
  'be',
  'by',
  'for',
  'from',
  'how',
  'in',
  'is',
  'it',
  'my',
  'of',
  'on',
  'or',
  'our',
  'that',
  'the',
  'this',
  'to',
  'use',
  'with',
  'you',
  'your',
]);

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .split(' ')
    .map((w) => w.trim())
    .filter((w) => w.length >= 3 && !STOP_WORDS.has(w));
}

/**
 * Checks whether a prompt is too short or purely conversational/greeting to benefit
 * from either local or AI skill routing.
 */
export function isTrivialRoutingPrompt(prompt: string, hasAttachments = false): boolean {
  const clean = (prompt || '').trim();
  if (!clean) return !hasAttachments;
  if (TRIVIAL_GREETING_PATTERN.test(clean)) return true;
  if (clean.length < 8 && !hasAttachments && !CODE_OR_SIGNAL_CHARS.test(clean)) {
    return true;
  }
  return false;
}

export interface LocalSkillRouteMatch {
  skill: Skill | null;
  confidence: 'high' | 'medium' | 'none';
  score: number;
  reason?: string;
  shouldSkipAiRouter: boolean;
}

/**
 * Inspects prompt text to suggest a matching skill if the user's intent clearly aligns.
 * Returns null if the matched skill is already active, Auto mode is active, or text is too short.
 */
export function suggestSkillForPrompt(
  prompt: string,
  allSkills: readonly Skill[],
  currentActiveSkillId?: string | null
): Skill | null {
  if (currentActiveSkillId === AUTO_SKILL_ID) return null;
  const cleanPrompt = (prompt || '').trim();
  if (cleanPrompt.length < 12) return null;

  const lower = cleanPrompt.toLowerCase();

  // 1. Check custom skills first (highest user ownership)
  const customSkills = allSkills.filter((s) => !s.isBuiltIn);
  for (const skill of customSkills) {
    if (skill.id === currentActiveSkillId) continue;
    const nameLower = skill.name.toLowerCase();
    if (nameLower.length >= 3 && lower.includes(nameLower)) {
      return skill;
    }
  }

  const normalizedActiveSkillId = resolveSkillIdAlias(currentActiveSkillId);

  // 2. Check template intent rules
  let bestMatch: { rule: SkillIntentRule; score: number } | null = null;

  for (const rule of TEMPLATE_INTENT_RULES) {
    if (rule.skillId === currentActiveSkillId || rule.skillId === normalizedActiveSkillId) continue;

    let score = 0;

    if (rule.patterns) {
      for (const pattern of rule.patterns) {
        if (pattern.test(cleanPrompt)) {
          score += 15;
          break;
        }
      }
    }

    for (const kw of rule.keywords) {
      if (lower.includes(kw)) {
        score += 8;
        break;
      }
    }

    if (score > 0) {
      const totalScore = score + (rule.priority || 0);
      if (!bestMatch || totalScore > bestMatch.score) {
        bestMatch = { rule, score: totalScore };
      }
    }
  }

  if (bestMatch && bestMatch.score >= 10) {
    const matched = allSkills.find((s) => s.id === bestMatch!.rule.skillId);
    if (matched && matched.id !== currentActiveSkillId && matched.id !== normalizedActiveSkillId) {
      return matched;
    }
  }

  return null;
}

/**
 * Tier 1 of the Smart Hybrid Skill Router: scores both custom skills and built-in
 * template rules locally. High-confidence matches resolve instantly at 0ms without an
 * extra network call; ambiguous/medium/unmatched prompts pass `shouldSkipAiRouter: false`
 * so Tier 2 AI routing can evaluate custom + built-in candidates semantically.
 */
export function matchSkillLocallyForAuto(
  prompt: string,
  allSkills: readonly Skill[],
  opts: { hasAttachments?: boolean } = {}
): LocalSkillRouteMatch {
  const cleanPrompt = (prompt || '').trim();
  const hasAttachments = Boolean(opts.hasAttachments);

  if (isTrivialRoutingPrompt(cleanPrompt, hasAttachments)) {
    return {
      skill: null,
      confidence: 'none',
      score: 0,
      shouldSkipAiRouter: true,
    };
  }

  // Attachment-only message with no prompt text defaults cleanly to standard multimodal chat
  if (!cleanPrompt && hasAttachments) {
    return {
      skill: null,
      confidence: 'none',
      score: 0,
      shouldSkipAiRouter: true,
    };
  }

  const lower = cleanPrompt.toLowerCase();
  const promptTokens = new Set(tokenize(cleanPrompt));
  const customSkills = allSkills.filter((s) => !s.isBuiltIn && s.id !== AUTO_SKILL_ID);

  // 1. Explicit custom skill name mention is immediate high confidence
  for (const skill of customSkills) {
    const nameLower = skill.name.trim().toLowerCase();
    if (nameLower.length >= 3 && lower.includes(nameLower)) {
      return {
        skill,
        confidence: 'high',
        score: 35,
        reason: `Matched custom skill "${skill.name}"`,
        shouldSkipAiRouter: false,
      };
    }
  }

  // 2. Compute soft token overlap against custom skill names + descriptions
  let bestCustomCandidate: { skill: Skill; overlapCount: number } | null = null;
  for (const skill of customSkills) {
    const skillTokens = new Set([
      ...tokenize(skill.name),
      ...tokenize(skill.description || ''),
    ]);
    let overlapCount = 0;
    for (const token of skillTokens) {
      if (promptTokens.has(token)) overlapCount += 1;
    }
    if (overlapCount > 0 && (!bestCustomCandidate || overlapCount > bestCustomCandidate.overlapCount)) {
      bestCustomCandidate = { skill, overlapCount };
    }
  }

  // 3. Score built-in template intent rules
  const rankedRules: Array<{ rule: SkillIntentRule; skill: Skill; score: number }> = [];

  for (const rule of TEMPLATE_INTENT_RULES) {
    const matchedSkill = allSkills.find((s) => s.id === rule.skillId);
    if (!matchedSkill) continue;

    let patternHits = 0;
    if (rule.patterns) {
      for (const pattern of rule.patterns) {
        if (pattern.test(cleanPrompt)) {
          patternHits += 1;
        }
      }
    }

    let keywordHits = 0;
    for (const kw of rule.keywords) {
      if (lower.includes(kw)) {
        keywordHits += 1;
        if (keywordHits >= 2) break;
      }
    }

    if (patternHits === 0 && keywordHits === 0) continue;

    const score =
      (patternHits > 0 ? 15 : 0) +
      Math.min(keywordHits, 2) * 8 +
      (rule.priority || 0);

    rankedRules.push({ rule, skill: matchedSkill, score });
  }

  rankedRules.sort((a, b) => b.score - a.score);
  const top = rankedRules[0];
  const second = rankedRules[1];

  if (top) {
    const margin = second ? top.score - second.score : top.score;
    const hasCustomContender = Boolean(bestCustomCandidate && bestCustomCandidate.overlapCount >= 2);

    // Clear high-confidence match: strong pattern+keyword or high score with clear margin and no strong competing custom skill
    if (!hasCustomContender && ((top.score >= 28 && margin >= 4) || (top.score >= 23 && margin >= 6))) {
      return {
        skill: top.skill,
        confidence: 'high',
        score: top.score,
        reason: `Clear task match for ${top.skill.name}`,
        shouldSkipAiRouter: false,
      };
    }

    // Medium confidence: hand off to Stage 2 AI router when available, keep as fallback
    return {
      skill: top.skill,
      confidence: 'medium',
      score: top.score,
      reason: `Likely match: ${top.skill.name}`,
      shouldSkipAiRouter: false,
    };
  }

  if (bestCustomCandidate && bestCustomCandidate.overlapCount >= 2) {
    return {
      skill: bestCustomCandidate.skill,
      confidence: 'medium',
      score: 12 + bestCustomCandidate.overlapCount * 3,
      reason: `Possible custom skill: ${bestCustomCandidate.skill.name}`,
      shouldSkipAiRouter: false,
    };
  }

  return {
    skill: null,
    confidence: 'none',
    score: 0,
    shouldSkipAiRouter: false,
  };
}
