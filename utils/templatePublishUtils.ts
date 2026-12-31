import { parseArtifactManifest } from './artifactManifestUtils';
import { hasVersionContentChanged } from './artifactVersionUtils';
import { normalizeTag } from './sessionUtils';
import type { PrivateArtifactRecord } from './privateArtifactUtils';
import type {
  ExtendedTemplateCategory,
  TemplateArtifactKind,
  UserTemplateRecord,
} from '../services/templateService';

export const TEMPLATE_MAX_TAGS = 5;
export const TEMPLATE_MAX_TAG_LEN = 24;

export function normalizeTemplateTag(raw: string): string {
  return normalizeTag(raw).slice(0, TEMPLATE_MAX_TAG_LEN);
}

export function normalizeTemplateTags(tags?: readonly string[]): string[] {
  if (!Array.isArray(tags) || tags.length === 0) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of tags) {
    if (typeof raw !== 'string') continue;
    const clean = normalizeTemplateTag(raw);
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
      if (out.length >= TEMPLATE_MAX_TAGS) break;
    }
  }
  return out;
}

const GENERIC_FILENAMES = new Set([
  'app.manifest.json',
  'manifest.json',
  'app.tsx',
  'app.jsx',
  'index.html',
  'index.tsx',
  'saved-artifact',
  'template',
  'artifact',
  'code',
]);

const GENERIC_HTML_TITLES = new Set([
  'document',
  'vite + react',
  'vite + react + ts',
  'react app',
  'untitled',
  'app',
  'wesai',
]);

function humanizeSlug(raw: string): string {
  const withoutExt = raw.trim().replace(/\.[a-zA-Z0-9]{1,16}$/, '');
  if (!withoutExt) return '';
  return withoutExt
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function cleanExtractedTitle(raw: string): string {
  return raw
    .replace(/<[^>]+>/g, ' ')
    .replace(/\{[^}]*\}/g, ' ')
    .replace(/[`*_#]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractTitleFromHtml(content: string): string | null {
  const titleMatch = content.match(/<title[^>]*>([\s\S]{1,120}?)<\/title>/i);
  if (titleMatch) {
    const clean = cleanExtractedTitle(titleMatch[1]);
    if (clean.length >= 2 && !GENERIC_HTML_TITLES.has(clean.toLowerCase())) {
      return clean;
    }
  }
  const h1Match = content.match(/<h1[^>]*>([\s\S]{1,120}?)<\/h1>/i);
  if (h1Match) {
    const clean = cleanExtractedTitle(h1Match[1]);
    if (clean.length >= 2 && clean.length <= 90) {
      return clean;
    }
  }
  return null;
}

function extractTitleFromMarkdown(content: string): string | null {
  const lines = content.split(/\r?\n/);
  for (const line of lines.slice(0, 25)) {
    const match = line.match(/^\s{0,3}#{1,2}\s+(.{2,100})$/);
    if (match) {
      const clean = cleanExtractedTitle(match[1]);
      if (clean.length >= 2) return clean;
    }
  }
  return null;
}

function extractTitleFromSvg(content: string): string | null {
  const titleMatch = content.match(/<title[^>]*>([\s\S]{1,100}?)<\/title>/i);
  if (titleMatch) {
    const clean = cleanExtractedTitle(titleMatch[1]);
    if (clean.length >= 2) return clean;
  }
  const ariaMatch = content.match(/aria-label=["']([^"']{2,100})["']/i);
  if (ariaMatch) {
    const clean = cleanExtractedTitle(ariaMatch[1]);
    if (clean.length >= 2) return clean;
  }
  return null;
}

function extractTitleFromScript(content: string): string | null {
  const jsxH1 = content.match(/<h1[^>]*>([^<{}]{2,90})<\/h1>/i);
  if (jsxH1) {
    const clean = cleanExtractedTitle(jsxH1[1]);
    if (clean.length >= 2) return clean;
  }
  const headingProp = content.match(/(?:title|appTitle|gameTitle)\s*[:=]\s*['"`]([^'"`\n]{2,80})['"`]/);
  if (headingProp) {
    const clean = cleanExtractedTitle(headingProp[1]);
    if (clean.length >= 2 && !GENERIC_HTML_TITLES.has(clean.toLowerCase())) {
      return clean;
    }
  }
  const exportMatch = content.match(
    /export\s+(?:default\s+)?(?:function|const|class)\s+([A-Z][A-Za-z0-9]{2,50})/
  );
  if (exportMatch && exportMatch[1] !== 'App' && exportMatch[1] !== 'Main') {
    return humanizeSlug(exportMatch[1]);
  }
  return null;
}

export function inferTemplateTitle(params: {
  kind: TemplateArtifactKind;
  language?: string | null;
  fileName?: string | null;
  content: string;
  initialTitle?: string | null;
}): string {
  const { kind, language, fileName, content, initialTitle } = params;
  const manifest = parseArtifactManifest(content, language, fileName);

  const initialClean = (initialTitle ?? '').trim();
  const initialLower = initialClean.toLowerCase();
  const fileLower = (fileName ?? '').trim().toLowerCase();
  const isGenericInitial =
    !initialClean ||
    GENERIC_FILENAMES.has(initialLower) ||
    initialLower === fileLower ||
    /\.(tsx|jsx|ts|js|html|svg|csv|md|json|txt)$/i.test(initialClean);

  if (!isGenericInitial) {
    return initialClean.slice(0, 120);
  }

  if (manifest) {
    for (const file of manifest.files) {
      if (/\.html?$/i.test(file.path)) {
        const htmlTitle = extractTitleFromHtml(file.content);
        if (htmlTitle) return htmlTitle.slice(0, 120);
      }
      const scriptTitle = extractTitleFromScript(file.content);
      if (scriptTitle) return scriptTitle.slice(0, 120);
    }
  }

  if (kind === 'html') {
    const found = extractTitleFromHtml(content);
    if (found) return found.slice(0, 120);
  } else if (kind === 'markdown') {
    const found = extractTitleFromMarkdown(content);
    if (found) return found.slice(0, 120);
  } else if (kind === 'svg') {
    const found = extractTitleFromSvg(content);
    if (found) return found.slice(0, 120);
  } else if (kind === 'csv') {
    const headerLine = content.split(/\r?\n/).find((l) => l.trim().length > 0);
    if (headerLine) {
      const cols = headerLine
        .split(',')
        .map((c) => c.replace(/^"|"$/g, '').trim())
        .filter(Boolean)
        .slice(0, 3);
      const fromFile = fileName && !GENERIC_FILENAMES.has(fileLower) ? humanizeSlug(fileName) : '';
      if (fromFile) return fromFile.slice(0, 120);
      if (cols.length >= 2) return `${cols.join(' & ')} Dataset`.slice(0, 120);
    }
  } else {
    const found = extractTitleFromScript(content);
    if (found) return found.slice(0, 120);
  }

  if (initialClean && !GENERIC_FILENAMES.has(initialLower)) {
    const humanized = humanizeSlug(initialClean);
    if (humanized) return humanized.slice(0, 120);
  }
  if (fileName && !GENERIC_FILENAMES.has(fileLower)) {
    const humanized = humanizeSlug(fileName);
    if (humanized) return humanized.slice(0, 120);
  }
  return manifest ? 'Interactive React Mini-App' : 'Custom Template';
}

const CATEGORY_RULES: ReadonlyArray<{
  category: ExtendedTemplateCategory;
  keywords: readonly string[];
}> = [
  {
    category: 'finance',
    keywords: [
      'invoice', 'budget', 'expense', 'revenue', 'profit', 'cashflow', 'cash flow',
      'roi', 'ledger', 'payroll', 'pricing', 'mortgage', 'portfolio', 'dividend',
      'balance sheet', 'p&l', 'forecast', 'tax', 'stripe', 'billing',
    ],
  },
  {
    category: 'dashboards',
    keywords: [
      'dashboard', 'kpi', 'analytics', 'telemetry', 'metrics', 'chart', 'recharts',
      'chart.js', 'echarts', 'funnel', 'heatmap', 'sparkline', 'monitoring', 'report card',
    ],
  },
  {
    category: 'data-tools',
    keywords: [
      'csv', 'sql', 'dataset', 'converter', 'formatter', 'parser', 'json schema',
      'normalizer', 'regex', 'pivot', 'spreadsheet', 'export', 'import', 'query builder',
    ],
  },
  {
    category: 'productivity',
    keywords: [
      'kanban', 'todo', 'to-do', 'checklist', 'planner', 'calendar', 'pomodoro',
      'habit', 'sprint', 'roadmap', 'tracker', 'agenda', 'meeting', 'retrospective',
      'timebox', 'okr',
    ],
  },
  {
    category: 'documents',
    keywords: [
      'readme', 'proposal', 'brief', 'memo', 'specification', 'rfc', 'playbook',
      'runbook', 'sop', 'changelog', 'architecture doc', 'guide', 'onboarding',
    ],
  },
];

export function inferTemplateCategory(params: {
  kind: TemplateArtifactKind;
  language?: string | null;
  fileName?: string | null;
  title?: string | null;
  content: string;
}): ExtendedTemplateCategory {
  const manifest = parseArtifactManifest(params.content, params.language, params.fileName);
  const searchableContent = manifest
    ? manifest.files.map((f) => `${f.path}\n${f.content.slice(0, 2500)}`).join('\n')
    : params.content.slice(0, 8000);
  const haystack = `${params.title || ''} ${params.fileName || ''} ${searchableContent}`.toLowerCase();

  let bestCategory: ExtendedTemplateCategory | null = null;
  let bestScore = 0;

  for (const rule of CATEGORY_RULES) {
    let score = 0;
    for (const kw of rule.keywords) {
      if (haystack.includes(kw)) {
        score += params.title?.toLowerCase().includes(kw) ? 3 : 1;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestCategory = rule.category;
    }
  }

  if (bestCategory && bestScore >= 2) {
    return bestCategory;
  }
  if (params.kind === 'csv') return 'data-tools';
  if (params.kind === 'markdown') return 'documents';
  if (params.kind === 'html' || params.kind === 'svg') {
    return bestCategory || 'dashboards';
  }
  return bestCategory || 'code';
}

const DOMAIN_TAG_KEYWORDS: ReadonlyArray<{ tag: string; patterns: readonly string[] }> = [
  { tag: 'tailwind', patterns: ['tailwindcss', 'className="', 'bg-slate-', 'bg-zinc-', 'flex items-center'] },
  { tag: 'charts', patterns: ['recharts', 'chart.js', 'new chart(', '<canvas', 'sparkline'] },
  { tag: 'dashboard', patterns: ['dashboard', 'kpi', 'analytics', 'metrics'] },
  { tag: 'finance', patterns: ['budget', 'invoice', 'revenue', 'expense', 'cashflow', 'roi'] },
  { tag: 'kanban', patterns: ['kanban', 'backlog', 'in progress', 'drag'] },
  { tag: 'game', patterns: ['highscore', 'best score', 'requestanimationframe', 'canvas', 'gamepad', 'jump', 'score'] },
  { tag: 'calculator', patterns: ['calculator', 'compute', 'formula', 'slider'] },
  { tag: 'tracker', patterns: ['tracker', 'habit', 'streak', 'log entry'] },
  { tag: 'table', patterns: ['<table', 'sortable', 'csv', 'pagination'] },
  { tag: 'form', patterns: ['<form', 'onsubmit', 'validation'] },
  { tag: 'sql', patterns: ['select ', 'create table', 'where '] },
  { tag: 'api', patterns: ['fetch(', 'endpoint', 'rest api', 'webhook'] },
];

export function inferTemplateTags(params: {
  kind: TemplateArtifactKind;
  language?: string | null;
  fileName?: string | null;
  title?: string | null;
  content: string;
  category?: ExtendedTemplateCategory;
}): string[] {
  const tags: string[] = [];
  const manifest = parseArtifactManifest(params.content, params.language, params.fileName);
  const langLower = (params.language || '').trim().toLowerCase();
  const fileLower = (params.fileName || '').trim().toLowerCase();

  if (manifest) {
    tags.push('mini-app', 'react');
  } else if (
    langLower === 'tsx' ||
    langLower === 'jsx' ||
    fileLower.endsWith('.tsx') ||
    fileLower.endsWith('.jsx') ||
    /\bfrom\s+['"]react['"]/.test(params.content)
  ) {
    tags.push('react');
  } else if (params.kind === 'html') {
    tags.push('html');
  } else if (params.kind === 'svg') {
    tags.push('svg');
  } else if (params.kind === 'csv') {
    tags.push('csv', 'data');
  } else if (params.kind === 'markdown') {
    tags.push('markdown');
  } else if (langLower && langLower !== 'text') {
    tags.push(langLower);
  }

  const combinedText = (
    manifest
      ? `${params.title || ''} ${params.fileName || ''} ${manifest.files.map((f) => `${f.path} ${f.content.slice(0, 2000)}`).join(' ')}`
      : `${params.title || ''} ${params.fileName || ''} ${params.content.slice(0, 6000)}`
  ).toLowerCase();

  for (const spec of DOMAIN_TAG_KEYWORDS) {
    if (tags.length >= TEMPLATE_MAX_TAGS) break;
    if (spec.patterns.some((p) => combinedText.includes(p))) {
      tags.push(spec.tag);
    }
  }

  if (tags.length < 3 && params.category && params.category !== 'other') {
    tags.push(params.category);
  }

  return normalizeTemplateTags(tags);
}

export function inferTemplateSummary(params: {
  kind: TemplateArtifactKind;
  language?: string | null;
  fileName?: string | null;
  content: string;
  title?: string | null;
  tags?: readonly string[];
}): string {
  const { kind, language, fileName, content, title, tags } = params;
  const manifest = parseArtifactManifest(content, language, fileName);
  const cleanTitle = (title || '').trim();

  if (manifest) {
    const filePreview = manifest.files
      .slice(0, 3)
      .map((f) => f.path)
      .join(', ');
    const more = manifest.files.length > 3 ? ` +${manifest.files.length - 3} more` : '';
    const highlights = (tags || [])
      .filter((t) => t !== 'mini-app' && t !== 'react')
      .slice(0, 2)
      .join(', ');
    const featureNote = highlights ? ` built with ${highlights}` : '';
    return `Multi-file React mini-app (${manifest.files.length} files: ${filePreview}${more})${featureNote}.`.slice(
      0,
      320
    );
  }

  if (kind === 'html') {
    const hasCanvasOrSvg = /<canvas|<svg/i.test(content);
    const hasScript = /<script/i.test(content);
    const detail = hasCanvasOrSvg
      ? 'with custom graphics and live controls'
      : hasScript
        ? 'with interactive state and controls'
        : 'ready for instant live preview';
    return `${cleanTitle || 'Interactive HTML template'} — single-file web layout ${detail}.`.slice(0, 320);
  }

  if (kind === 'csv') {
    const lines = content
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const colCount = lines[0] ? lines[0].split(',').length : 0;
    const rowCount = Math.max(0, lines.length - 1);
    return `Structured CSV dataset with ${colCount} columns and ${rowCount} data ${rowCount === 1 ? 'row' : 'rows'}.`.slice(
      0,
      320
    );
  }

  if (kind === 'markdown') {
    const headings = (content.match(/^\s{0,3}#{1,3}\s+.+$/gm) || []).length;
    const hasChecklist = /^\s*[-*]\s+\[[ xX]\]/m.test(content);
    const extra = hasChecklist ? 'including actionable checklists' : headings > 1 ? `organized across ${headings} sections` : 'formatted for quick editing';
    return `Reusable Markdown template ${extra}.`.slice(0, 320);
  }

  if (kind === 'svg') {
    const shapeCount = (content.match(/<(path|rect|circle|polygon|line|ellipse)\b/gi) || []).length;
    return `Scalable SVG vector asset with ${shapeCount} vector ${shapeCount === 1 ? 'element' : 'elements'}.`.slice(
      0,
      320
    );
  }

  const lineCount = content.split(/\r?\n/).length;
  const langLabel = (language || 'code').toUpperCase();
  return `Reusable ${langLabel} module (${lineCount} lines) from ${fileName || 'your workspace'}.`.slice(
    0,
    320
  );
}

export interface InferredTemplateMetadata {
  title: string;
  summary: string;
  category: ExtendedTemplateCategory;
  tags: string[];
  followUpHint: string;
}

export function inferTemplatePublishDefaults(params: {
  kind: TemplateArtifactKind;
  language?: string | null;
  fileName?: string | null;
  content: string;
  initialTitle?: string | null;
  initialSummary?: string | null;
  initialCategory?: ExtendedTemplateCategory;
  initialFollowUpHint?: string | null;
  initialTags?: readonly string[];
}): InferredTemplateMetadata {
  const title = inferTemplateTitle({
    kind: params.kind,
    language: params.language,
    fileName: params.fileName,
    content: params.content,
    initialTitle: params.initialTitle,
  });

  const category =
    params.initialCategory ||
    inferTemplateCategory({
      kind: params.kind,
      language: params.language,
      fileName: params.fileName,
      title,
      content: params.content,
    });

  const inferredTags = inferTemplateTags({
    kind: params.kind,
    language: params.language,
    fileName: params.fileName,
    title,
    content: params.content,
    category,
  });

  const tags =
    params.initialTags && params.initialTags.length > 0
      ? normalizeTemplateTags(params.initialTags)
      : inferredTags;

  const summary =
    (params.initialSummary ?? '').trim() ||
    inferTemplateSummary({
      kind: params.kind,
      language: params.language,
      fileName: params.fileName,
      content: params.content,
      title,
      tags,
    });

  const manifest = parseArtifactManifest(params.content, params.language, params.fileName);
  const followUpHint =
    (params.initialFollowUpHint ?? '').trim() ||
    (manifest
      ? 'Ask WesAI to customize components, styling, or state behavior inside this multi-file React mini-app.'
      : params.kind === 'csv'
        ? 'Ask WesAI to populate this dataset with your numbers, add calculated columns, or summarize trends.'
        : params.kind === 'markdown'
          ? 'Ask WesAI to tailor sections, tone, and action items in this template to your project.'
          : 'Ask WesAI to adapt the design, layout, or data bindings of this template to your needs.');

  return {
    title,
    summary,
    category,
    tags,
    followUpHint,
  };
}

export function getEffectiveTemplateTags(template: {
  tags?: readonly string[];
  kind: TemplateArtifactKind;
  language?: string | null;
  fileName?: string | null;
  title?: string | null;
  content: string;
  category?: ExtendedTemplateCategory;
}): string[] {
  if (template.tags && template.tags.length > 0) {
    return normalizeTemplateTags(template.tags);
  }
  return inferTemplateTags({
    kind: template.kind,
    language: template.language,
    fileName: template.fileName,
    title: template.title,
    content: template.content,
    category: template.category,
  }).slice(0, 4);
}

export interface DuplicateTemplateMatch {
  exactContentMatch?: UserTemplateRecord;
  nameOrFileMatch?: UserTemplateRecord;
}

export function findDuplicateUserTemplates(
  candidate: {
    title: string;
    fileName: string;
    content: string;
  },
  userTemplates: readonly UserTemplateRecord[],
  excludeTemplateId?: string
): DuplicateTemplateMatch {
  const normTitle = candidate.title.trim().toLowerCase();
  const normFile = candidate.fileName.trim().toLowerCase();
  let exactContentMatch: UserTemplateRecord | undefined;
  let nameOrFileMatch: UserTemplateRecord | undefined;

  for (const tpl of userTemplates) {
    if (excludeTemplateId && tpl.id === excludeTemplateId) continue;

    if (!exactContentMatch && !hasVersionContentChanged(tpl.content, candidate.content)) {
      exactContentMatch = tpl;
    }

    if (
      !nameOrFileMatch &&
      ((normTitle && tpl.title.trim().toLowerCase() === normTitle) ||
        (normFile && tpl.fileName.trim().toLowerCase() === normFile))
    ) {
      nameOrFileMatch = tpl;
    }
  }

  return { exactContentMatch, nameOrFileMatch };
}

export function hasPrivateArtifactTemplateDrift(
  artifact: Pick<PrivateArtifactRecord, 'title' | 'fileName' | 'content'>,
  template: Pick<UserTemplateRecord, 'title' | 'fileName' | 'content'>
): boolean {
  if (hasVersionContentChanged(artifact.content, template.content)) return true;
  if (artifact.title.trim() !== template.title.trim()) return true;
  if (artifact.fileName.trim() !== template.fileName.trim()) return true;
  return false;
}
