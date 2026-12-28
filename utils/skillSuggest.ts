import type { Skill } from '../types';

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
    ],
    patterns: [/\b(review|critique|audit)\s+(this|my)?\s*(code|function|class|component|pr)\b/i],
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
    ],
    patterns: [/\b(debug|why is this (failing|broken|throwing)|fix this error)\b/i],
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
    ],
    patterns: [/\b(write|optimize|explain|fix)\s+(a\s+)?(sql|query|join|schema)\b/i],
    priority: 10,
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
    patterns: [/\b(write|draft|generate)\s+(a\s+)?(readme|documentation|api doc|spec)\b/i],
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
    ],
    patterns: [/\b(proofread|edit|polish)\s+(this|my)?\s*(draft|email|memo|message|letter)\b/i],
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
    ],
    patterns: [/\b(research|analyze|deep dive)\s+(the\s+)?(market|competitor|industry|trend)\b/i],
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
    patterns: [/\b(summarize|action items from)\s+(this|the)?\s*(meeting|call|transcript|sync)\b/i],
    priority: 10,
  },
  {
    skillId: 'html-tool-architect',
    keywords: [
      'interactive tool',
      'single file app',
      'html dashboard',
      'html calculator',
      'interactive widget',
      'standalone html',
      'single-file web app',
    ],
    patterns: [/\b(build|create|generate)\s+(an?\s+)?(interactive|html|single-file)\s+(tool|app|widget|dashboard|calculator)\b/i],
    priority: 9,
  },
];

/**
 * Inspects prompt text to suggest a matching skill if the user's intent clearly aligns.
 * Returns null if the matched skill is already active, or if text is too short.
 */
export function suggestSkillForPrompt(
  prompt: string,
  allSkills: readonly Skill[],
  currentActiveSkillId?: string | null
): Skill | null {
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

  // 2. Check template intent rules
  let bestMatch: { rule: SkillIntentRule; score: number } | null = null;

  for (const rule of TEMPLATE_INTENT_RULES) {
    if (rule.skillId === currentActiveSkillId) continue;

    let score = 0;

    // Pattern matches
    if (rule.patterns) {
      for (const pattern of rule.patterns) {
        if (pattern.test(cleanPrompt)) {
          score += 15;
          break;
        }
      }
    }

    // Keyword matches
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
    if (matched && matched.id !== currentActiveSkillId) {
      return matched;
    }
  }

  return null;
}
