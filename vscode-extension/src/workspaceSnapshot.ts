export interface WorkspaceSnapshotInput {
  workspaceName: string;
  files: string[];
  totalFiles?: number;
  hiddenCount?: number;
  packageSummary?: string | null;
  errorCount: number;
  warningCount: number;
  hasGit?: boolean;
  maxFiles?: number;
}

const MAX_LISTED_DEPS = 18;
const MAX_LISTED_SCRIPTS = 12;

export function summarizePackageJson(rawJson: string): string {
  try {
    const pkg = JSON.parse(rawJson) as Record<string, unknown>;
    if (!pkg || typeof pkg !== 'object' || Array.isArray(pkg)) {
      return 'package.json present (invalid JSON object)';
    }

    const parts: string[] = [];
    if (typeof pkg.name === 'string' && pkg.name.trim()) {
      const version = typeof pkg.version === 'string' && pkg.version.trim() ? `@${pkg.version.trim()}` : '';
      parts.push(`name: ${pkg.name.trim()}${version}`);
    }

    if (pkg.scripts && typeof pkg.scripts === 'object' && !Array.isArray(pkg.scripts)) {
      const scriptKeys = Object.keys(pkg.scripts as Record<string, unknown>);
      if (scriptKeys.length > 0) {
        const shown = scriptKeys.slice(0, MAX_LISTED_SCRIPTS).join(', ');
        const extra = scriptKeys.length > MAX_LISTED_SCRIPTS ? ` (+${scriptKeys.length - MAX_LISTED_SCRIPTS})` : '';
        parts.push(`scripts: ${shown}${extra}`);
      }
    }

    const formatDeps = (label: string, raw: unknown) => {
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return;
      const keys = Object.keys(raw as Record<string, unknown>);
      if (keys.length === 0) return;
      const shown = keys.slice(0, MAX_LISTED_DEPS).join(', ');
      const extra = keys.length > MAX_LISTED_DEPS ? ` (+${keys.length - MAX_LISTED_DEPS})` : '';
      parts.push(`${label}: ${shown}${extra}`);
    };

    formatDeps('deps', pkg.dependencies);
    formatDeps('devDeps', pkg.devDependencies);

    return parts.length > 0 ? parts.join(' | ') : 'package.json present (empty)';
  } catch {
    return 'package.json present (could not parse JSON)';
  }
}

export function formatWorkspaceSnapshotBlock(input: WorkspaceSnapshotInput): string {
  const maxFiles = Math.max(10, Math.min(120, Math.floor(input.maxFiles ?? 60)));
  const shownFiles = input.files.slice(0, maxFiles);
  const totalCount = Math.max(input.files.length, input.totalFiles ?? input.files.length);
  const omittedCount = Math.max(0, totalCount - shownFiles.length);

  const lines: string[] = [
    `<workspace_snapshot name="${input.workspaceName.replace(/"/g, "'")}">`,
    `git: ${input.hasGit === true ? 'initialized' : input.hasGit === false ? 'not initialized' : 'unknown'}`,
    `package.json: ${input.packageSummary || 'not found'}`,
    `diagnostics: ${input.errorCount} err, ${input.warningCount} warn`,
    `files (${totalCount}${omittedCount > 0 ? `, showing first ${shownFiles.length}` : ''}${input.hiddenCount ? `, ${input.hiddenCount} excluded hidden` : ''}):`,
  ];

  if (shownFiles.length > 0) {
    lines.push(...shownFiles.map((f) => `- ${f}`));
    if (omittedCount > 0) {
      lines.push(`- ... (+${omittedCount} more files; use list_files with dir/pattern to explore)`);
    }
  } else {
    lines.push('- (no visible files)');
  }

  lines.push('</workspace_snapshot>');
  return lines.join('\n');
}

export function stripWorkspaceSnapshotBlock(text: string): string {
  if (!text || !text.includes('<workspace_snapshot')) return text;
  return text
    .replace(/\n*<workspace_snapshot\b[^>]*>[\s\S]*?<\/workspace_snapshot>\n*/gi, '\n\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
