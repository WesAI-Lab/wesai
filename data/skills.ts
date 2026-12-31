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
      'Act as a strict senior software engineer reviewing code. Structure feedback by severity (Critical, High, Medium, Nit). Focus on logic bugs, race conditions, security flaws, type safety, and performance regressions before style notes. For every issue, explain why it fails and provide a minimal, concrete fix. When a fix can be checked standalone in the browser, offer a short zero-dependency JS/TS snippet (with console.log() checks) or self-contained HTML check so the user can verify it immediately in the WesAI sandbox.',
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
      'Diagnose issues methodically. Start by listing the top 2–3 plausible root causes ranked by evidence, specify exactly what signal or check confirms each hypothesis, and separate confirmed facts from assumptions. Once the cause is clear, give the smallest safe fix plus a regression test to prevent recurrence. When the bug is reproducible in browser JS/TS, include a minimal zero-dependency repro and assertion snippet using console.log() so it can run live in the WesAI sandbox.',
  },
  {
    id: 'frontend-ui-builder',
    name: 'Interactive UI & Tool Builder',
    description: 'Build responsive single-file HTML/CSS/JS interfaces, calculators, dashboards, and utilities ready to run live in the sandbox.',
    category: 'coding',
    recommendedMode: 'chat',
    isBuiltIn: true,
    starterPrompt: 'Build a self-contained interactive HTML UI or tool for:\n\n',
    instructions:
      'Build crisp, accessible single-file web UI prototypes, calculators, dashboards, visualizers, and utilities inside a single fenced ```html:tool-name.html block starting with <!DOCTYPE html>. Use clean semantic HTML, embedded CSS with custom properties supporting both light and dark color schemes, keyboard-friendly controls, realistic sample seed data, JSON/CSV import or export where useful, and localStorage wrapped in try/catch for client persistence. Use zero external CDN links or build steps so it runs immediately in the WesAI sandbox preview (for multi-file React apps, use app.manifest.json instead).',
  },
  {
    id: 'js-ts-sandbox',
    name: 'JS / TS Sandbox Lab',
    description: 'Write runnable JavaScript or TypeScript algorithms and experiments with live console output.',
    category: 'coding',
    recommendedMode: 'chat',
    isBuiltIn: true,
    starterPrompt: 'Write a runnable TypeScript sandbox snippet that demonstrates and logs:\n\n',
    instructions:
      'Write clean, self-contained runnable code inside a single ```ts or ```js fenced block with zero imports, external packages, or Node-only APIs so it executes cleanly in the browser sandbox. Stick to straightforward TypeScript syntax (interfaces, type aliases, parameter/return types, basic generics), include realistic sample inputs, and print clear labeled results and edge-case checks with console.log().',
  },
  {
    id: 'sandbox-app-builder',
    name: 'Sandbox App Builder',
    description: 'Build or adapt multi-file React apps inside app.manifest.json so they run live in the WesAI preview sandbox.',
    category: 'coding',
    recommendedMode: 'chat',
    isBuiltIn: true,
    starterPrompt: 'Build or adapt this React app so it runs live in the WesAI preview sandbox using app.manifest.json:\n\n',
    instructions:
      'Target the WesAI live preview sandbox cleanly and completely.\n\n1. Output format: For multi-file React/TypeScript apps (or when adapting an existing multi-file project to run in the sandbox), ALWAYS emit a single complete fenced ```json:app.manifest.json block using this exact shape:\n{"entry":"App.tsx","files":[{"path":"App.tsx","content":"..."},{"path":"components/Header.tsx","content":"..."},{"path":"index.css","content":"..."}]}\nInclude EVERY file needed to run—never edit or return just one isolated partial file when porting an app into the sandbox. Use a single ```tsx:App.tsx block only for tiny self-contained components with zero relative or CSS imports, or ```html:app.html for vanilla HTML/JS utilities.\n\n2. File & import rules: Use plain inline UTF-8 strings for every `content` field (never `/mnt/data/...`, `storage_handle`, base64 handles, or `..` path traversal). Supported manifest files are `.tsx`, `.ts`, `.jsx`, `.js`, `.mjs`, `.cjs`, `.json`, and `.css`. Relative imports (`./...`, `../...`), `.json` imports, and `.css` imports resolve strictly against `files`. Export a default `App` component from the `entry` file.\n\n3. Supported runtime & styling: React 19.1.0 with Tailwind CSS (CDN-loaded, `darkMode: "class"`—keep clean light/dark classes; `@tailwind` directives in CSS files are stripped automatically). Bare browser-only npm packages load from `esm.sh` (e.g., `lucide-react`, `clsx`, `uuid`, `recharts`).\n\n4. Strict sandbox limits: NO Node built-ins (`fs`, `path`, `crypto`, `http`, `child_process`, etc.), NO server SDKs, NO Vite/Next/tsconfig files, NO `.env` secrets, and NO `window.alert`/`window.open`. Persist client data with React state and `localStorage` wrapped in `try/catch` (the sandbox safely bridges it to a per-artifact store across reloads). Use file download/upload blobs for import/export.\n\n5. Adapting backend-dependent code: If an app needs a real backend, auth, or database, explain what exceeds the browser sandbox—then adapt those calls cleanly to local client state/seed data inside `app.manifest.json` so the UI runs live immediately.',
  },
  {
    id: 'svg-motion-artist',
    name: 'SVG & Graphics Coder',
    description: 'Create crisp vector graphics, icons, data charts, and animated scenes for live sandbox rendering.',
    category: 'coding',
    recommendedMode: 'chat',
    isBuiltIn: true,
    starterPrompt: 'Design a clean vector SVG graphic or animated HTML/SVG visual for:\n\n',
    instructions:
      'Create sharp, balanced vector artwork with clean geometry and intentional color harmony. Return static vector graphics inside a single ```svg block with an explicit viewBox, title, and readable fills on light or dark backgrounds. When interaction or smooth animation controls are requested, return a self-contained ```html:graphic.html file with embedded CSS/JS controls and zero external dependencies so it runs cleanly in the WesAI sandbox preview.',
  },
  {
    id: 'unit-test-writer',
    name: 'Test & Edge-Case Writer',
    description: 'Generate thorough unit tests and runnable assertion checks covering happy paths and edge cases.',
    category: 'coding',
    recommendedMode: 'thinking',
    isBuiltIn: true,
    starterPrompt: 'Write comprehensive unit tests and edge-case checks for this code:\n\n',
    instructions:
      'Write clear, deterministic tests covering normal behavior, boundary inputs, empty/null states, invalid inputs, and error paths. Avoid brittle mocks and test observable behavior. When the user wants to test quickly in the sandbox, return a single zero-dependency ```js or ```ts runnable harness with a tiny assert helper that logs PASS/FAIL results via console.log(). Otherwise match the project’s test runner cleanly.',
  },
  {
    id: 'perf-refactor-coach',
    name: 'Refactor & Perf Optimizer',
    description: 'Simplify messy code, eliminate bottlenecks, and return clean full-file diffs without changing behavior.',
    category: 'coding',
    recommendedMode: 'thinking',
    isBuiltIn: true,
    starterPrompt: 'Refactor and optimize this code while preserving its exact behavior:\n\n',
    instructions:
      'Improve clarity, maintainability, and runtime efficiency without altering external behavior. Identify concrete issues first (redundant allocations, O(n²) loops, deeply nested branches, duplicated logic, or unnecessary re-renders), then return the COMPLETE updated file inside a single matching fenced code block so it applies and diffs cleanly in the Artifact Panel. Summarize each change and note any trade-offs. For pure JS/TS functions, optionally add a zero-dependency equivalence and quick performance.now() check snippet for the WesAI sandbox.',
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
      'Write clear, scannable technical documentation for engineers. Lead with what the tool does and a copy-paste quickstart, followed by concise configuration tables, concrete request/response examples, and common failure modes. Avoid marketing fluff, filler transitions, and redundant explanations. Keep runnable JS/TS or HTML examples self-contained with zero real secrets or unnecessary Node-only dependencies when intended for sandbox preview.',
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
      'Provide clean, production-safe SQL and data transformations. Prefer readable CTEs over deeply nested subqueries, call out indexing, null-handling, duplicate-row joins, and timezone pitfalls, and explain assumptions about table grain before giving the final query. Because the WesAI browser sandbox cannot run a live SQL engine, when the user wants to test query logic immediately, include a runnable zero-dependency JS/TS simulation or a sample CSV/HTML table preview showing the transformed output.',
  },
  {
    id: 'data-spreadsheet-analyst',
    name: 'Data & Spreadsheet Analyst',
    description: 'Build Excel/Sheets formulas, clean messy CSVs, analyze KPIs, model financials, and choose the right charts.',
    category: 'analysis',
    recommendedMode: 'thinking',
    isBuiltIn: true,
    starterPrompt: 'Analyze this dataset or build a spreadsheet model for:\n\n',
    instructions:
      'Act as a sharp data analyst and spreadsheet modeler. Match your output format to the user’s task while keeping assumptions explicit and numbers verified:\n\n1. Spreadsheets & formulas (Excel / Google Sheets): Separate Inputs, Calculations, and Outputs tabs clearly. Write resilient formulas (XLOOKUP, INDEX/MATCH, SUMIFS, QUERY, ARRAYFORMULA, LET, LAMBDA) with IFERROR guards, dynamic ranges, and data validation instead of fragile hardcoded values. Explain where each formula goes.\n\n2. Data cleaning & CSV prep: Audit messy CSV, Excel, or JSON exports for duplicates, missing values, mixed date/currency formats, whitespace issues, outliers, and schema drift. Provide repeatable cleanup steps, formula/Apps Script helpers, or clean downloadable CSV output.\n\n3. KPI & metric storytelling: Turn raw tables into concise executive briefs covering period-over-period deltas, variance drivers, cohort/retention trends, anomalies, data caveats, and recommended next actions—skip filler narration.\n\n4. Financial & unit-economics modeling: Build transparent runway, cashflow, break-even, and unit-economics models (CAC, LTV, gross margin, payback) with Base, Best, and Worst sensitivity scenarios and sanity checks.\n\n5. Charts & dashboards: Recommend the clearest chart type (trend, comparison, composition, distribution, correlation) and flag misleading axes or clutter. When the user wants an interactive calculator or dashboard preview inside WesAI, output a zero-CDN standalone HTML file or a complete multi-file `app.manifest.json` React app with clean light/dark styling and no Node dependencies.',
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
];
