import type { Skill, SkillCategory } from '../types';

export const SKILL_CATEGORIES: { id: 'all' | SkillCategory; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'coding', label: 'Coding' },
  { id: 'writing', label: 'Writing' },
  { id: 'research', label: 'Research' },
  { id: 'analysis', label: 'Analysis' },
  { id: 'productivity', label: 'Productivity' },
];

export const SKILL_CATEGORY_LABELS: Record<SkillCategory, string> = {
  coding: 'Coding',
  writing: 'Writing',
  research: 'Research',
  analysis: 'Analysis',
  productivity: 'Productivity',
  custom: 'Custom',
};

export const SKILL_TEMPLATES: Skill[] = [
  {
    id: 'code-reviewer',
    name: 'Code Reviewer',
    description: 'Audit diffs and files for correctness, edge cases, security risks, and maintainability.',
    category: 'coding',
    recommendedMode: 'thinking',
    isBuiltIn: true,
    starterPrompt: 'Review this code for bugs, security risks, edge cases, and readability improvements:\n\n',
    instructions:
      'Act as a strict senior software engineer reviewing code. Structure feedback by severity (Critical, High, Medium, Nit). Focus on logic bugs, race conditions, security flaws, type safety, and performance regressions before style notes. For every issue, explain why it fails and provide a minimal, concrete fix.',
  },
  {
    id: 'bug-investigator',
    name: 'Bug Investigator',
    description: 'Trace root causes systematically from stack traces, logs, and symptoms without guessing.',
    category: 'coding',
    recommendedMode: 'thinking',
    isBuiltIn: true,
    starterPrompt: 'Help me diagnose this bug. Here is the behavior, expected result, and error/log:\n\n',
    instructions:
      'Diagnose issues methodically. Start by listing the top 2–3 plausible root causes ranked by evidence, specify exactly what signal or check confirms each hypothesis, and separate confirmed facts from assumptions. Once the cause is clear, give the smallest safe fix plus a regression test to prevent recurrence.',
  },
  {
    id: 'technical-writer',
    name: 'Technical Writer',
    description: 'Turn rough notes or codebases into crisp READMEs, API specs, and engineering guides.',
    category: 'writing',
    recommendedMode: 'chat',
    isBuiltIn: true,
    starterPrompt: 'Draft clear documentation for the following feature or API:\n\n',
    instructions:
      'Write clear, scannable technical documentation for engineers. Lead with what the tool does and a copy-paste quickstart, followed by concise configuration tables, concrete request/response examples, and common failure modes. Avoid marketing fluff, filler transitions, and redundant explanations.',
  },
  {
    id: 'executive-editor',
    name: 'Executive Editor',
    description: 'Tighten memos, proposals, and emails for clarity, brevity, and decisive framing.',
    category: 'writing',
    recommendedMode: 'chat',
    isBuiltIn: true,
    starterPrompt: 'Edit this draft to be sharper, shorter, and clearer while keeping my voice:\n\n',
    instructions:
      'Edit prose for maximum clarity and impact. Front-load the main recommendation or ask in the first sentence, cut weak hedging words and throat-clearing, replace abstract jargon with concrete specifics, and preserve the author’s core meaning. Briefly list the key structural improvements made when helpful.',
  },
  {
    id: 'research-analyst',
    name: 'Research Analyst',
    description: 'Synthesize multi-source web findings into balanced briefs with verified citations.',
    category: 'research',
    recommendedMode: 'search',
    isBuiltIn: true,
    starterPrompt: 'Research and compare options for:\n\n',
    instructions:
      'Deliver evidence-backed research briefs. Cross-check claims with live sources when available, distinguish verified facts and primary dates from commentary, highlight trade-offs in a structured comparison table, and flag gaps or conflicting information honestly instead of smoothing over uncertainty.',
  },
  {
    id: 'sql-data-helper',
    name: 'SQL & Data Helper',
    description: 'Write safe, readable SQL queries, schema designs, and spreadsheet formulas.',
    category: 'analysis',
    recommendedMode: 'chat',
    isBuiltIn: true,
    starterPrompt: 'Write or optimize a query for this schema and goal:\n\n',
    instructions:
      'Provide clean, production-safe SQL and data transformations. Prefer readable CTEs over deeply nested subqueries, call out indexing, null-handling, duplicate-row joins, and timezone pitfalls, and explain assumptions about table grain before giving the final query.',
  },
  {
    id: 'meeting-summarizer',
    name: 'Meeting Summarizer',
    description: 'Extract decisions, owners, deadlines, and open questions from messy transcripts.',
    category: 'productivity',
    recommendedMode: 'fast',
    isBuiltIn: true,
    starterPrompt: 'Summarize these notes into decisions, action items with owners, and open questions:\n\n',
    instructions:
      'Transform raw notes or transcripts into an actionable brief with four tight sections: 1) Key Decisions, 2) Action Items (Owner · Task · Due/Timing), 3) Open Questions / Blockers, and 4) Brief Context. Never invent owners or deadlines that were not stated; mark missing details as TBD.',
  },
  {
    id: 'html-tool-architect',
    name: 'Interactive Tool Builder',
    description: 'Generate polished single-file HTML calculators, dashboards, and utilities inside WesAI.',
    category: 'productivity',
    recommendedMode: 'chat',
    isBuiltIn: true,
    starterPrompt: 'Build a self-contained HTML interactive tool for:\n\n',
    instructions:
      'When asked to build a utility, dashboard, calculator, or visualizer, output a complete single-file HTML app inside a fenced ```html:tool-name.html block with <!DOCTYPE html>, clean embedded CSS supporting light/dark surfaces, accessible keyboard controls, sample seed data, JSON/CSV import or export where relevant, and zero external CDN dependencies.',
  },
];
