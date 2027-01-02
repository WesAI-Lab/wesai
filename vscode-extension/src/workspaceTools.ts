import { execFile, spawn } from 'node:child_process';
import * as path from 'node:path';
import { promisify } from 'node:util';
import * as vscode from 'vscode';
import { matchExcludedContextFile } from './contextFilter';
import { previewAndApplyFileEdit } from './diffPreview';
import { applyExactSearchReplace } from './manifestScaffold';
import {
  formatWorkspaceSnapshotBlock,
  summarizePackageJson,
} from './workspaceSnapshot';
import {
  DEFAULT_GIT_DIFF_MAX_CHARS,
  DEFAULT_READ_FILE_MAX_CHARS,
  isIgnoredWorkspaceRelativePath,
  MAX_COMMAND_OUTPUT_CHARS,
  normalizeSafeRelativePath,
  sliceLinesWithNumbers,
  truncateWithNotice,
  validateRunCommandArgs,
  type ParsedToolCall,
  type WorkspaceToolResult,
} from './workspaceToolProtocol';

const execFileAsync = promisify(execFile);

const DEFAULT_EXCLUDE_GLOB =
  '{**/node_modules/**,**/.git/**,**/dist/**,**/out/**,**/build/**,**/.next/**,**/.nuxt/**,**/.turbo/**,**/.cache/**,**/coverage/**,**/.vscode-test/**}';

const MAX_SEARCH_FILE_BYTES = 1_000_000;
const GIT_TIMEOUT_MS = 10_000;

function getPrimaryWorkspaceFolder(): vscode.WorkspaceFolder | undefined {
  const editorUri = vscode.window.activeTextEditor?.document.uri;
  if (editorUri) {
    const owner = vscode.workspace.getWorkspaceFolder(editorUri);
    if (owner) return owner;
  }
  return vscode.workspace.workspaceFolders?.[0];
}

export function getActiveWorkspaceName(): string | undefined {
  return getPrimaryWorkspaceFolder()?.name;
}

function isBinaryBuffer(bytes: Uint8Array): boolean {
  const sampleLen = Math.min(bytes.length, 4096);
  for (let i = 0; i < sampleLen; i++) {
    if (bytes[i] === 0) return true;
  }
  return false;
}

async function resolveSafeFileUri(
  folder: vscode.WorkspaceFolder,
  rawPath: string,
  excludedPatterns: string[]
): Promise<{ uri: vscode.Uri; relPath: string } | { error: string }> {
  const relPath = normalizeSafeRelativePath(rawPath);
  if (!relPath || relPath === '.') {
    return { error: `Invalid or unsafe workspace path: "${rawPath}".` };
  }
  const filterMatch = matchExcludedContextFile(relPath, excludedPatterns);
  if (filterMatch.excluded) {
    return {
      error: `Blocked "${relPath}" because it matches excluded pattern (${filterMatch.matchedPattern || 'sensitive file'}).`,
    };
  }

  const rootFsPath = path.resolve(folder.uri.fsPath);
  const candidateFsPath = path.resolve(rootFsPath, relPath);
  const relCheck = path.relative(rootFsPath, candidateFsPath);
  if (relCheck.startsWith('..') || path.isAbsolute(relCheck)) {
    return { error: `Path escapes workspace root: "${rawPath}".` };
  }

  return {
    uri: vscode.Uri.joinPath(folder.uri, ...relPath.split('/')),
    relPath,
  };
}

async function runListFiles(
  folder: vscode.WorkspaceFolder,
  args: Record<string, unknown>,
  excludedPatterns: string[]
): Promise<WorkspaceToolResult> {
  const rawDir = typeof args.dir === 'string' && args.dir.trim() ? args.dir.trim() : '.';
  const safeDir = normalizeSafeRelativePath(rawDir);
  if (!safeDir) {
    return {
      tool: 'list_files',
      ok: false,
      summary: 'invalid dir',
      output: `Invalid directory path: "${rawDir}".`,
    };
  }
  const rawPattern =
    typeof args.pattern === 'string' && args.pattern.trim() ? args.pattern.trim() : '**/*';
  const maxResultsRaw =
    typeof args.maxResults === 'number' && Number.isFinite(args.maxResults)
      ? Math.floor(args.maxResults)
      : 120;
  const maxResults = Math.max(1, Math.min(300, maxResultsRaw));

  const includePattern =
    safeDir === '.'
      ? new vscode.RelativePattern(folder, rawPattern)
      : new vscode.RelativePattern(
          vscode.Uri.joinPath(folder.uri, ...safeDir.split('/')),
          rawPattern
        );

  const uris = await vscode.workspace.findFiles(
    includePattern,
    DEFAULT_EXCLUDE_GLOB,
    Math.min(1000, maxResults * 3)
  );

  const files: string[] = [];
  let hiddenCount = 0;
  for (const uri of uris) {
    const rel = path.relative(folder.uri.fsPath, uri.fsPath).replace(/\\/g, '/');
    if (!rel || isIgnoredWorkspaceRelativePath(rel)) continue;
    if (matchExcludedContextFile(rel, excludedPatterns).excluded) {
      hiddenCount += 1;
      continue;
    }
    files.push(rel);
  }
  files.sort((a, b) => a.localeCompare(b));
  const sliced = files.slice(0, maxResults);
  const moreNote =
    files.length > maxResults
      ? `\n\n... [${files.length - maxResults} more files omitted; pass dir or pattern to narrow down]`
      : '';
  const hiddenNote =
    hiddenCount > 0 ? `\n(${hiddenCount} excluded sensitive file(s) hidden)` : '';

  return {
    tool: 'list_files',
    ok: true,
    summary: `${sliced.length} file${sliced.length === 1 ? '' : 's'}`,
    output:
      sliced.length > 0
        ? `${sliced.join('\n')}${moreNote}${hiddenNote}`
        : `No files found under "${safeDir}" matching "${rawPattern}".`,
  };
}

async function runReadFile(
  folder: vscode.WorkspaceFolder,
  args: Record<string, unknown>,
  excludedPatterns: string[]
): Promise<WorkspaceToolResult> {
  const rawPath = typeof args.path === 'string' ? args.path.trim() : '';
  if (!rawPath) {
    return {
      tool: 'read_file',
      ok: false,
      summary: 'missing path',
      output: 'Missing required argument: path.',
    };
  }

  const resolved = await resolveSafeFileUri(folder, rawPath, excludedPatterns);
  if ('error' in resolved) {
    return {
      tool: 'read_file',
      ok: false,
      summary: 'blocked',
      output: resolved.error,
    };
  }

  try {
    const rawBytes = await vscode.workspace.fs.readFile(resolved.uri);
    if (isBinaryBuffer(rawBytes)) {
      return {
        tool: 'read_file',
        ok: false,
        summary: 'binary file',
        output: `"${resolved.relPath}" appears to be a binary file and cannot be read as text.`,
      };
    }

    const content = Buffer.from(rawBytes).toString('utf8');
    const slice = sliceLinesWithNumbers(content, {
      startLine: typeof args.startLine === 'number' ? args.startLine : undefined,
      endLine: typeof args.endLine === 'number' ? args.endLine : undefined,
      maxChars: DEFAULT_READ_FILE_MAX_CHARS,
    });

    const footer =
      slice.endLine < slice.totalLines
        ? `\n\n[Showing lines ${slice.startLine}-${slice.endLine} of ${slice.totalLines}. Call read_file with startLine=${slice.endLine + 1} to continue.]`
        : `\n\n[End of file: ${slice.totalLines} lines total.]`;

    return {
      tool: 'read_file',
      ok: true,
      summary: `L${slice.startLine}–L${slice.endLine}/${slice.totalLines}`,
      output: `File: ${resolved.relPath}\n${slice.formatted}${footer}`,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      tool: 'read_file',
      ok: false,
      summary: 'not found',
      output: `Could not read "${resolved.relPath}": ${message}`,
    };
  }
}

async function runSearchText(
  folder: vscode.WorkspaceFolder,
  args: Record<string, unknown>,
  excludedPatterns: string[]
): Promise<WorkspaceToolResult> {
  const query = typeof args.query === 'string' ? args.query : '';
  if (!query.trim()) {
    return {
      tool: 'search_text',
      ok: false,
      summary: 'missing query',
      output: 'Missing required argument: query.',
    };
  }

  const rawDir = typeof args.dir === 'string' && args.dir.trim() ? args.dir.trim() : '.';
  const safeDir = normalizeSafeRelativePath(rawDir);
  if (!safeDir) {
    return {
      tool: 'search_text',
      ok: false,
      summary: 'invalid dir',
      output: `Invalid directory path: "${rawDir}".`,
    };
  }

  const isRegex = Boolean(args.isRegex);
  const caseSensitive = Boolean(args.caseSensitive);
  const maxMatchesRaw =
    typeof args.maxMatches === 'number' && Number.isFinite(args.maxMatches)
      ? Math.floor(args.maxMatches)
      : 60;
  const maxMatches = Math.max(1, Math.min(150, maxMatchesRaw));

  let matcher: RegExp;
  try {
    const source = isRegex ? query : query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    matcher = new RegExp(source, caseSensitive ? '' : 'i');
  } catch (err) {
    return {
      tool: 'search_text',
      ok: false,
      summary: 'invalid regex',
      output: `Invalid search regex "${query}": ${err instanceof Error ? err.message : String(err)}`,
    };
  }

  const includePattern =
    safeDir === '.'
      ? new vscode.RelativePattern(folder, '**/*')
      : new vscode.RelativePattern(
          vscode.Uri.joinPath(folder.uri, ...safeDir.split('/')),
          '**/*'
        );

  const uris = await vscode.workspace.findFiles(includePattern, DEFAULT_EXCLUDE_GLOB, 1500);
  const matches: string[] = [];
  let scannedFiles = 0;

  for (const uri of uris) {
    if (matches.length >= maxMatches) break;
    const rel = path.relative(folder.uri.fsPath, uri.fsPath).replace(/\\/g, '/');
    if (!rel || isIgnoredWorkspaceRelativePath(rel)) continue;
    if (matchExcludedContextFile(rel, excludedPatterns).excluded) continue;

    let stat: vscode.FileStat;
    try {
      stat = await vscode.workspace.fs.stat(uri);
    } catch {
      continue;
    }
    if (stat.size > MAX_SEARCH_FILE_BYTES) continue;

    let rawBytes: Uint8Array;
    try {
      rawBytes = await vscode.workspace.fs.readFile(uri);
    } catch {
      continue;
    }
    if (isBinaryBuffer(rawBytes)) continue;

    scannedFiles += 1;
    const lines = Buffer.from(rawBytes).toString('utf8').replace(/\r\n/g, '\n').split('\n');
    for (let i = 0; i < lines.length; i++) {
      if (matcher.test(lines[i])) {
        const preview = lines[i].trim().slice(0, 220);
        matches.push(`${rel}:${i + 1}: ${preview}`);
        if (matches.length >= maxMatches) break;
      }
    }
  }

  const truncatedNote =
    matches.length >= maxMatches
      ? `\n\n... [Stopped at ${maxMatches} matches. Narrow query or pass dir to refine.]`
      : '';

  return {
    tool: 'search_text',
    ok: true,
    summary: `${matches.length} match${matches.length === 1 ? '' : 'es'}`,
    output:
      matches.length > 0
        ? `Searched ${scannedFiles} files:\n${matches.join('\n')}${truncatedNote}`
        : `No matches found for "${query}" across ${scannedFiles} files.`,
  };
}

export function collectWorkspaceDiagnosticsSummary(
  excludedPatterns: string[],
  options: {
    targetPath?: string;
    severity?: 'error' | 'warning' | 'all';
    maxItems?: number;
  } = {}
): { count: number; errorCount: number; warningCount: number; text: string } {
  const folder = getPrimaryWorkspaceFolder();
  const severityMode = options.severity || 'all';
  const maxItems = Math.max(1, Math.min(200, options.maxItems || 80));
  const normalizedTarget = options.targetPath
    ? normalizeSafeRelativePath(options.targetPath)
    : undefined;

  const entries = vscode.languages.getDiagnostics();
  const lines: string[] = [];
  let errorCount = 0;
  let warningCount = 0;

  for (const [uri, diagnostics] of entries) {
    if (uri.scheme !== 'file' && uri.scheme !== 'untitled' && uri.scheme !== 'vscode-remote') {
      continue;
    }
    const rel = folder
      ? path.relative(folder.uri.fsPath, uri.fsPath).replace(/\\/g, '/')
      : vscode.workspace.asRelativePath(uri, false);
    if (!rel || rel.startsWith('..')) continue;
    if (isIgnoredWorkspaceRelativePath(rel)) continue;
    if (matchExcludedContextFile(rel, excludedPatterns).excluded) continue;
    if (normalizedTarget && normalizedTarget !== '.' && rel !== normalizedTarget) continue;

    for (const d of diagnostics) {
      const isErr = d.severity === vscode.DiagnosticSeverity.Error;
      const isWarn = d.severity === vscode.DiagnosticSeverity.Warning;
      if (!isErr && !isWarn) continue;
      if (severityMode === 'error' && !isErr) continue;
      if (severityMode === 'warning' && !isWarn) continue;

      if (isErr) errorCount += 1;
      if (isWarn) warningCount += 1;

      if (lines.length < maxItems) {
        const label = isErr ? 'ERROR' : 'WARN';
        const line = d.range.start.line + 1;
        const col = d.range.start.character + 1;
        const source = d.source ? ` [${d.source}]` : '';
        lines.push(`${rel}:${line}:${col} [${label}]${source} ${d.message}`);
      }
    }
  }

  const total = errorCount + warningCount;
  const suffix = total > maxItems ? `\n\n... [${total - maxItems} more diagnostic(s) omitted]` : '';
  return {
    count: total,
    errorCount,
    warningCount,
    text: total > 0 ? `${lines.join('\n')}${suffix}` : 'No errors or warnings reported.',
  };
}

function runGetDiagnostics(
  args: Record<string, unknown>,
  excludedPatterns: string[]
): WorkspaceToolResult {
  const targetPath = typeof args.path === 'string' && args.path.trim() ? args.path.trim() : undefined;
  const rawSeverity = typeof args.severity === 'string' ? args.severity : 'all';
  const severity =
    rawSeverity === 'error' || rawSeverity === 'warning' ? rawSeverity : 'all';

  const result = collectWorkspaceDiagnosticsSummary(excludedPatterns, {
    targetPath,
    severity,
    maxItems: 80,
  });

  return {
    tool: 'get_diagnostics',
    ok: true,
    summary:
      result.count === 0
        ? 'clean'
        : `${result.errorCount} err, ${result.warningCount} warn`,
    output: result.text,
  };
}

export async function runGitStatusSummary(
  folder: vscode.WorkspaceFolder
): Promise<WorkspaceToolResult> {
  try {
    const { stdout } = await execFileAsync('git', ['status', '--short', '-b'], {
      cwd: folder.uri.fsPath,
      timeout: GIT_TIMEOUT_MS,
      maxBuffer: 2 * 1024 * 1024,
    });
    const trimmed = stdout.trim();
    const lines = trimmed ? trimmed.split('\n') : [];
    const changeCount = Math.max(0, lines.length - (lines[0]?.startsWith('##') ? 1 : 0));
    return {
      tool: 'git_status',
      ok: true,
      summary: changeCount === 0 ? 'clean' : `${changeCount} changed`,
      output: trimmed || 'Working tree clean.',
    };
  } catch (err) {
    return {
      tool: 'git_status',
      ok: false,
      summary: 'git error',
      output: `Could not run git status: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

export async function runGitDiffSummary(
  folder: vscode.WorkspaceFolder,
  args: Record<string, unknown>,
  excludedPatterns: string[]
): Promise<WorkspaceToolResult> {
  const gitArgs = ['diff'];
  if (args.staged) {
    gitArgs.push('--staged');
  }
  const rawPath = typeof args.path === 'string' && args.path.trim() ? args.path.trim() : '';
  if (rawPath) {
    const resolved = await resolveSafeFileUri(folder, rawPath, excludedPatterns);
    if ('error' in resolved) {
      return {
        tool: 'git_diff',
        ok: false,
        summary: 'blocked',
        output: resolved.error,
      };
    }
    gitArgs.push('--', resolved.relPath);
  } else if (excludedPatterns.length > 0) {
    gitArgs.push('--', '.');
    for (const pattern of excludedPatterns) {
      const cleaned = pattern.trim();
      if (cleaned && !cleaned.includes('\0')) {
        gitArgs.push(`:(exclude)${cleaned}`);
      }
    }
  }

  try {
    const { stdout } = await execFileAsync('git', gitArgs, {
      cwd: folder.uri.fsPath,
      timeout: GIT_TIMEOUT_MS,
      maxBuffer: 4 * 1024 * 1024,
    });
    const raw = stdout.trim();
    if (!raw) {
      return {
        tool: 'git_diff',
        ok: true,
        summary: 'no diff',
        output: args.staged ? 'No staged changes.' : 'No unstaged changes.',
      };
    }
    const capped = truncateWithNotice(
      raw,
      DEFAULT_GIT_DIFF_MAX_CHARS,
      'Diff truncated; pass path="..." to inspect a specific file.'
    );
    const lineCount = raw.split('\n').length;
    return {
      tool: 'git_diff',
      ok: true,
      summary: capped.truncated ? `${lineCount} lines (capped)` : `${lineCount} lines`,
      output: capped.text,
    };
  } catch (err) {
    return {
      tool: 'git_diff',
      ok: false,
      summary: 'git error',
      output: `Could not run git diff: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

export interface WorkspaceEditStager {
  getStagedContent(relPath: string): string | undefined;
  stageEdit(params: {
    relPath: string;
    targetUri: vscode.Uri;
    exists: boolean;
    originalContent: string;
    proposedContent: string;
  }): Promise<{ addedLines: number; removedLines: number }>;
}

export interface CommandApprovalPrompter {
  requestApproval(params: {
    command: string;
    cwdRel: string;
    timeoutSec: number;
    highRisk: boolean;
    signal?: AbortSignal;
  }): Promise<'allow' | 'deny'>;
}

export async function collectWorkspaceSnapshot(excludedPatterns: string[]): Promise<string> {
  const folder = getPrimaryWorkspaceFolder();
  if (!folder) return '';

  try {
    const uris = await vscode.workspace.findFiles(
      new vscode.RelativePattern(folder, '**/*'),
      DEFAULT_EXCLUDE_GLOB,
      400
    );

    const files: string[] = [];
    let hiddenCount = 0;
    for (const uri of uris) {
      const rel = path.relative(folder.uri.fsPath, uri.fsPath).replace(/\\/g, '/');
      if (!rel || isIgnoredWorkspaceRelativePath(rel)) continue;
      if (matchExcludedContextFile(rel, excludedPatterns).excluded) {
        hiddenCount += 1;
        continue;
      }
      files.push(rel);
    }
    files.sort((a, b) => a.localeCompare(b));

    let packageSummary: string | null = null;
    try {
      const pkgUri = vscode.Uri.joinPath(folder.uri, 'package.json');
      const pkgBytes = await vscode.workspace.fs.readFile(pkgUri);
      packageSummary = summarizePackageJson(Buffer.from(pkgBytes).toString('utf8'));
    } catch {
      packageSummary = null;
    }

    let hasGit = false;
    try {
      await vscode.workspace.fs.stat(vscode.Uri.joinPath(folder.uri, '.git'));
      hasGit = true;
    } catch {
      hasGit = false;
    }

    const diag = collectWorkspaceDiagnosticsSummary(excludedPatterns, { maxItems: 1 });
    return formatWorkspaceSnapshotBlock({
      workspaceName: folder.name,
      files,
      totalFiles: files.length,
      hiddenCount,
      packageSummary,
      errorCount: diag.errorCount,
      warningCount: diag.warningCount,
      hasGit,
      maxFiles: 60,
    });
  } catch {
    return '';
  }
}

async function runShellCommand(
  folder: vscode.WorkspaceFolder,
  args: Record<string, unknown>,
  commandPrompter?: CommandApprovalPrompter,
  signal?: AbortSignal
): Promise<WorkspaceToolResult> {
  const validated = validateRunCommandArgs(args);
  if (validated.ok === false) {
    return {
      tool: 'run_command',
      ok: false,
      summary: 'invalid args',
      output: validated.error,
    };
  }

  const rootFsPath = path.resolve(folder.uri.fsPath);
  const cwdFsPath =
    validated.cwdRel === '.' ? rootFsPath : path.resolve(rootFsPath, validated.cwdRel);
  const relCheck = path.relative(rootFsPath, cwdFsPath);
  if (relCheck.startsWith('..') || path.isAbsolute(relCheck)) {
    return {
      tool: 'run_command',
      ok: false,
      summary: 'blocked cwd',
      output: `Working directory escapes workspace root: "${validated.cwdRel}".`,
    };
  }

  if (!commandPrompter) {
    return {
      tool: 'run_command',
      ok: false,
      summary: 'approval unavailable',
      output: 'Command execution requires interactive user approval, which is unavailable right now.',
    };
  }

  if (signal?.aborted) {
    return {
      tool: 'run_command',
      ok: false,
      summary: 'cancelled',
      output: 'Command cancelled before execution.',
    };
  }

  const decision = await commandPrompter.requestApproval({
    command: validated.command,
    cwdRel: validated.cwdRel,
    timeoutSec: validated.timeoutSec,
    highRisk: validated.highRisk,
    signal,
  });

  if (decision !== 'allow' || signal?.aborted) {
    return {
      tool: 'run_command',
      ok: false,
      summary: signal?.aborted ? 'cancelled' : 'denied',
      output: signal?.aborted
        ? 'Command cancelled before execution.'
        : `User denied running command: ${validated.command}. Do not claim it ran.`,
    };
  }

  const startedAt = Date.now();
  return new Promise<WorkspaceToolResult>((resolve) => {
    let combined = '';
    let truncated = false;
    let settled = false;
    let timedOut = false;
    let aborted = false;

    const appendOutput = (chunk: Buffer | string) => {
      const text = typeof chunk === 'string' ? chunk : chunk.toString('utf8');
      if (!text) return;
      combined += text;
      // Keep the tail where compiler/test errors normally appear
      if (combined.length > MAX_COMMAND_OUTPUT_CHARS * 2) {
        combined = combined.slice(-MAX_COMMAND_OUTPUT_CHARS);
        truncated = true;
      }
    };

    const child = spawn(validated.command, {
      cwd: cwdFsPath,
      shell: true,
      windowsHide: true,
      env: { ...process.env, CI: 'true', NO_COLOR: '1' },
    });

    const killChild = () => {
      try {
        child.kill('SIGTERM');
        setTimeout(() => {
          try {
            if (!child.killed) child.kill('SIGKILL');
          } catch {
            // Process already exited
          }
        }, 1500).unref?.();
      } catch {
        // Process already exited
      }
    };

    const timeoutHandle = setTimeout(() => {
      timedOut = true;
      killChild();
    }, validated.timeoutMs);

    const onAbort = () => {
      aborted = true;
      killChild();
    };
    signal?.addEventListener('abort', onAbort, { once: true });

    const finish = (result: WorkspaceToolResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeoutHandle);
      signal?.removeEventListener('abort', onAbort);
      resolve(result);
    };

    child.stdout?.on('data', appendOutput);
    child.stderr?.on('data', appendOutput);

    child.on('error', (err) => {
      finish({
        tool: 'run_command',
        ok: false,
        summary: 'spawn error',
        output: `Failed to execute command: ${err instanceof Error ? err.message : String(err)}`,
      });
    });

    child.on('close', (code) => {
      const elapsedSec = ((Date.now() - startedAt) / 1000).toFixed(1);
      let body = combined.trim();
      if (body.length > MAX_COMMAND_OUTPUT_CHARS) {
        body = `... [earlier output omitted]\n${body.slice(-MAX_COMMAND_OUTPUT_CHARS)}`;
        truncated = true;
      }
      if (!body) {
        body = '(no output)';
      } else if (truncated && !body.startsWith('... [')) {
        body = `... [earlier output omitted]\n${body}`;
      }

      if (aborted) {
        finish({
          tool: 'run_command',
          ok: false,
          summary: `cancelled (${elapsedSec}s)`,
          output: `Command cancelled after ${elapsedSec}s.\n\n${body}`,
        });
        return;
      }
      if (timedOut) {
        finish({
          tool: 'run_command',
          ok: false,
          summary: `timeout (${validated.timeoutSec}s)`,
          output: `Command timed out after ${validated.timeoutSec}s.\n\n${body}`,
        });
        return;
      }

      const exitCode = typeof code === 'number' ? code : -1;
      finish({
        tool: 'run_command',
        ok: exitCode === 0,
        summary: `exit ${exitCode} (${elapsedSec}s)`,
        output: `Command: ${validated.command}\nCWD: ${validated.cwdRel}\nExit code: ${exitCode} (${elapsedSec}s)\n\n${body}`,
      });
    });
  });
}

async function runReplaceInFile(
  folder: vscode.WorkspaceFolder,
  args: Record<string, unknown>,
  excludedPatterns: string[],
  editStager?: WorkspaceEditStager
): Promise<WorkspaceToolResult> {
  const rawPath = typeof args.path === 'string' ? args.path.trim() : '';
  const searchText = typeof args.search === 'string' ? args.search : '';
  const replaceText = typeof args.replace === 'string' ? args.replace : '';
  if (!rawPath || !searchText) {
    return {
      tool: 'replace_in_file',
      ok: false,
      summary: 'missing args',
      output: 'Missing required arguments: path and search.',
    };
  }

  const resolved = await resolveSafeFileUri(folder, rawPath, excludedPatterns);
  if ('error' in resolved) {
    return {
      tool: 'replace_in_file',
      ok: false,
      summary: 'blocked',
      output: resolved.error,
    };
  }

  let diskText: string;
  try {
    const rawBytes = await vscode.workspace.fs.readFile(resolved.uri);
    if (isBinaryBuffer(rawBytes)) {
      return {
        tool: 'replace_in_file',
        ok: false,
        summary: 'binary file',
        output: `"${resolved.relPath}" is a binary file and cannot be patched.`,
      };
    }
    diskText = Buffer.from(rawBytes).toString('utf8');
  } catch (err) {
    return {
      tool: 'replace_in_file',
      ok: false,
      summary: 'not found',
      output: `Could not read "${resolved.relPath}": ${err instanceof Error ? err.message : String(err)}`,
    };
  }

  const baseText = editStager?.getStagedContent(resolved.relPath) ?? diskText;
  const patched = applyExactSearchReplace(baseText, searchText, replaceText);
  if (!patched.ok) {
    return {
      tool: 'replace_in_file',
      ok: false,
      summary: 'patch mismatch',
      output: patched.error,
    };
  }

  if (editStager) {
    const stats = await editStager.stageEdit({
      relPath: resolved.relPath,
      targetUri: resolved.uri,
      exists: true,
      originalContent: diskText,
      proposedContent: patched.nextText,
    });
    return {
      tool: 'replace_in_file',
      ok: true,
      summary: `staged (+${stats.addedLines} -${stats.removedLines})`,
      output: `Staged edit to "${resolved.relPath}" in the Pending Changes review bar (+${stats.addedLines} -${stats.removedLines} lines). The user can inspect the diff and click Apply or Reject (or Apply All / Reject All). Do not claim the file has already been saved to disk.`,
    };
  }

  const outcome = await previewAndApplyFileEdit({
    targetUri: resolved.uri,
    displayPath: resolved.relPath,
    proposedContent: patched.nextText,
  });

  return {
    tool: 'replace_in_file',
    ok: outcome.applied,
    summary: outcome.applied ? 'applied' : 'rejected',
    output: outcome.applied
      ? `Applied exact patch to "${resolved.relPath}" after user approval.`
      : `Edit to "${resolved.relPath}" was NOT applied: ${outcome.reason}`,
  };
}

async function runWriteFile(
  folder: vscode.WorkspaceFolder,
  args: Record<string, unknown>,
  excludedPatterns: string[],
  editStager?: WorkspaceEditStager
): Promise<WorkspaceToolResult> {
  const rawPath = typeof args.path === 'string' ? args.path.trim() : '';
  const content = typeof args.content === 'string' ? args.content : null;
  if (!rawPath || content === null) {
    return {
      tool: 'write_file',
      ok: false,
      summary: 'missing args',
      output: 'Missing required arguments: path and content.',
    };
  }

  const resolved = await resolveSafeFileUri(folder, rawPath, excludedPatterns);
  if ('error' in resolved) {
    return {
      tool: 'write_file',
      ok: false,
      summary: 'blocked',
      output: resolved.error,
    };
  }

  if (editStager) {
    let exists = false;
    let originalContent = '';
    try {
      const rawBytes = await vscode.workspace.fs.readFile(resolved.uri);
      exists = true;
      originalContent = Buffer.from(rawBytes).toString('utf8');
    } catch {
      exists = false;
    }

    const stats = await editStager.stageEdit({
      relPath: resolved.relPath,
      targetUri: resolved.uri,
      exists,
      originalContent,
      proposedContent: content,
    });
    const label = exists ? 'staged' : 'new';
    return {
      tool: 'write_file',
      ok: true,
      summary: `${label} (+${stats.addedLines} -${stats.removedLines})`,
      output: `Staged ${exists ? 'update' : 'new file'} "${resolved.relPath}" in the Pending Changes review bar (+${stats.addedLines} -${stats.removedLines} lines). The user can inspect the diff and click Apply or Reject (or Apply All / Reject All). Do not claim the file has already been saved to disk.`,
    };
  }

  const outcome = await previewAndApplyFileEdit({
    targetUri: resolved.uri,
    displayPath: resolved.relPath,
    proposedContent: content,
  });

  return {
    tool: 'write_file',
    ok: outcome.applied,
    summary: outcome.applied ? (outcome.created ? 'created' : 'updated') : 'rejected',
    output: outcome.applied
      ? `${outcome.created ? 'Created' : 'Updated'} "${resolved.relPath}" after user approval.`
      : `Write to "${resolved.relPath}" was NOT applied: ${outcome.reason}`,
  };
}

export async function executeWorkspaceTool(
  call: ParsedToolCall,
  excludedPatterns: string[],
  editStager?: WorkspaceEditStager,
  options?: {
    commandPrompter?: CommandApprovalPrompter;
    signal?: AbortSignal;
  }
): Promise<WorkspaceToolResult> {
  const folder = getPrimaryWorkspaceFolder();
  if (!folder) {
    return {
      tool: call.tool,
      ok: false,
      summary: 'no workspace',
      output: 'No folder or workspace is currently open in VS Code.',
    };
  }

  switch (call.tool) {
    case 'list_files':
      return runListFiles(folder, call.args, excludedPatterns);
    case 'read_file':
      return runReadFile(folder, call.args, excludedPatterns);
    case 'search_text':
      return runSearchText(folder, call.args, excludedPatterns);
    case 'get_diagnostics':
      return runGetDiagnostics(call.args, excludedPatterns);
    case 'git_status':
      return runGitStatusSummary(folder);
    case 'git_diff':
      return runGitDiffSummary(folder, call.args, excludedPatterns);
    case 'replace_in_file':
      return runReplaceInFile(folder, call.args, excludedPatterns, editStager);
    case 'write_file':
      return runWriteFile(folder, call.args, excludedPatterns, editStager);
    case 'run_command':
      return runShellCommand(folder, call.args, options?.commandPrompter, options?.signal);
    default:
      return {
        tool: call.tool,
        ok: false,
        summary: 'unsupported',
        output: `Unsupported tool: ${String(call.tool)}`,
      };
  }
}
