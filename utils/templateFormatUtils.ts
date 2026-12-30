import {
  isArtifactManifest,
  isManifestLanguageOrName,
  parseArtifactManifest,
} from './artifactManifestUtils';
import { isReactRunnableCode } from './reactSandboxUtils';
import { isScriptRunnableLanguage } from './sandboxUtils';

export type TemplateFormatFilter = 'all' | 'html' | 'mini-app';
export type TemplateFormatCategory = 'html' | 'mini-app' | 'other';

export interface TemplateFormatInput {
  kind: string;
  language?: string | null;
  fileName?: string | null;
  content?: string | null;
}

/**
 * Classifies a template as a simple single-file HTML/SVG preview, a React/manifest Mini-App,
 * or another format (markdown, csv, plain script).
 */
export function getTemplateFormatCategory(tpl: TemplateFormatInput): TemplateFormatCategory {
  if (tpl.kind === 'html' || tpl.kind === 'svg') {
    return 'html';
  }
  const content = tpl.content || '';
  if (
    isManifestLanguageOrName(tpl.language, tpl.fileName) ||
    isArtifactManifest(content, tpl.language, tpl.fileName) ||
    isReactRunnableCode(content, tpl.language, tpl.fileName)
  ) {
    return 'mini-app';
  }
  return 'other';
}

export function getTemplateFormatLabel(tpl: TemplateFormatInput): string {
  const format = getTemplateFormatCategory(tpl);
  if (format === 'mini-app') {
    const manifest = parseArtifactManifest(tpl.content || '', tpl.language, tpl.fileName);
    return manifest ? 'Mini-App' : 'React';
  }
  if (tpl.kind === 'svg') return 'SVG';
  if (tpl.kind === 'html') return 'HTML';
  if (tpl.kind === 'csv') return 'CSV';
  if (tpl.kind === 'markdown') return 'Markdown';
  return (tpl.language || tpl.kind || 'Code').toUpperCase();
}

export function isTemplateRunnablePreview(tpl: TemplateFormatInput): boolean {
  if (tpl.kind === 'html' || tpl.kind === 'svg') return true;
  if (getTemplateFormatCategory(tpl) === 'mini-app') return true;
  return tpl.kind === 'code' && isScriptRunnableLanguage(tpl.language, tpl.fileName);
}

export function isTemplatePreviewable(tpl: TemplateFormatInput): boolean {
  return (
    tpl.kind === 'html' ||
    tpl.kind === 'svg' ||
    tpl.kind === 'markdown' ||
    tpl.kind === 'csv' ||
    isTemplateRunnablePreview(tpl)
  );
}

export function matchesTemplateFormatFilter(
  tpl: TemplateFormatInput,
  filter: TemplateFormatFilter
): boolean {
  if (filter === 'all') return true;
  return getTemplateFormatCategory(tpl) === filter;
}
