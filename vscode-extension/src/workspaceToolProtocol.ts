export type WorkspaceToolName =
  | 'list_files'
  | 'read_file'
  | 'search_text'
  | 'get_diagnostics'
  | 'git_status'
  | 'git_diff'
  | 'replace_in_file'
  | 'write_file'
  | 'run_command';

export const ALLOWED_WORKSPACE_TOOLS: readonly WorkspaceToolName[] = [
  'list_files',
  'read_file',
  'search_text',
  'get_diagnostics',
  'git_status',
  'git_diff',
  'replace_in_file',
  'write_file',
  'run_command',
];

const TOOL_NAME_SET = new Set<string>(ALLOWED_WORKSPACE_TOOLS);

export interface ParsedToolCall {
  tool: WorkspaceToolName;
  args: Record<string, unknown>;
  raw: string;
}

export interface WorkspaceToolResult {
  tool: WorkspaceToolName;
  ok: boolean;
  summary: string;
  output: string;
}

export const DEFAULT_MAX_TOOL_ROUNDS = 6;
export const MAX_TOOL_CALLS_PER_ROUND = 12;
export const PRUNE_TOOL_RESULT_MIN_CHARS = 4_000;
export const DEFAULT_READ_FILE_MAX_CHARS = 100_000;
export const DEFAULT_GIT_DIFF_MAX_CHARS = 60_000;
export const DEFAULT_COMMAND_TIMEOUT_MS = 60_000;
export const MAX_COMMAND_TIMEOUT_MS = 120_000;
export const MAX_COMMAND_OUTPUT_CHARS = 16_000;
export const LIGHTWEIGHT_CHAT_CONTEXT_CHARS = 20_000;

export function pruneOlderToolResults(
  history: ReadonlyArray<{ role: 'user' | 'model'; content: string; type: 'text' | 'error' }>,
  keepFullLatestCount = 4,
  minPruneChars = PRUNE_TOOL_RESULT_MIN_CHARS
): Array<{ role: 'user' | 'model'; content: string; type: 'text' | 'error' }> {
  const toolResultMsgIndices: number[] = [];
  for (let i = 0; i < history.length; i++) {
    if (history[i].role === 'user' && history[i].content.includes('<wesai_tool_result ')) {
      toolResultMsgIndices.push(i);
    }
  }
  const cutoffIdx = Math.max(0, toolResultMsgIndices.length - Math.max(0, keepFullLatestCount));
  const indicesToPrune = new Set(toolResultMsgIndices.slice(0, cutoffIdx));
  if (indicesToPrune.size === 0) {
    return history.map((item) => ({ ...item }));
  }

  return history.map((item, idx) => {
    if (!indicesToPrune.has(idx)) return { ...item };
    const pruned = item.content.replace(
      /<wesai_tool_result\s+tool="([^"]+)"\s+status="([^"]+)"\s+summary="([^"]*)">([\s\S]*?)<\/wesai_tool_result>/gi,
      (match, tool, status, summary, body) => {
        if (String(body).length <= minPruneChars) {
          return match;
        }
        return `<wesai_tool_result tool="${tool}" status="${status}" summary="${summary}">\n[Output pruned from earlier round to save context tokens. Re-run ${tool} only if you still need exact lines.]\n</wesai_tool_result>`;
      }
    );
    return { ...item, content: pruned };
  });
}

export const DEFAULT_IGNORED_WORKSPACE_DIRS = new Set([
  'node_modules',
  '.git',
  'dist',
  'out',
  'build',
  '.next',
  '.nuxt',
  '.turbo',
  '.cache',
  'coverage',
  '.vscode-test',
]);

export const WORKSPACE_TOOL_SYSTEM_PROMPT = `
You have VS Code workspace tools (read + approval-gated diff edits)! Whenever a file is truncated, you need to inspect other files, search the codebase, check compiler/lint errors, review git changes, or propose exact file edits, CALL TOOLS directly instead of asking the user to paste code.

To call one or more tools, emit exact XML tags containing a single JSON object per tag:
<wesai_tool>{"tool":"read_file","args":{"path":"src/App.tsx","startLine":1,"endLine":250}}</wesai_tool>

Available tools:
1. list_files — list files in the repo (respects ignored dirs & secret filters)
   args: { "dir"?: string, "pattern"?: string, "maxResults"?: number (default 120, max 300) }
2. read_file — read any workspace file with numbered lines (up to 100,000 chars per call; use startLine/endLine for very large files)
   args: { "path": string, "startLine"?: number, "endLine"?: number }
3. search_text — search text or regex across workspace files
   args: { "query": string, "dir"?: string, "isRegex"?: boolean, "caseSensitive"?: boolean, "maxMatches"?: number (default 60, max 150) }
4. get_diagnostics — read VS Code Problems (errors & warnings) for the workspace or one file
   args: { "path"?: string, "severity"?: "error" | "warning" | "all" }
5. git_status — short git status of modified/untracked files
   args: {}
6. git_diff — git diff for the repo or a specific file
   args: { "path"?: string, "staged"?: boolean }
7. replace_in_file — propose an exact unique search/replace edit (stages a diff in the Pending Changes review bar; multiple calls to the same file compose cleanly)
   args: { "path": string, "search": string, "replace": string }
8. write_file — propose creating a new file or replacing a file (stages a diff in the Pending Changes review bar)
   args: { "path": string, "content": string }
9. run_command — run a shell command inside the workspace AFTER explicit user approval (e.g. npm install, npm test, tsc --noEmit, npm run build)
   args: { "command": string, "cwd"?: string, "timeoutSec"?: number (default 60, max 120) }

Rules:
- You may receive an automatic <workspace_snapshot> block on the first message (file tree, package.json summary, diagnostics count, git status). Use it directly instead of re-running list_files / read_file package.json / git_status just to orient yourself.
- If an attached file says "truncated", call read_file immediately to inspect the missing lines—never ask the user to paste the rest.
- Always read a file before calling replace_in_file so "search" matches verbatim and uniquely.
- Prefer replace_in_file for small surgical edits; use write_file for new files.
- Staged edits are NOT written to disk until the user clicks Apply / Apply All in the Pending Changes bar. Never claim an edit is already saved on disk or applied if rejected/failed.
- run_command pauses for user approval (Run / Deny). Never claim a command ran or succeeded if it was denied, timed out, or returned a non-zero exit code.
- Do not re-read files or line ranges already returned in this turn, and never claim a file is staged unless it appears in the Current Pending Changes bar.
- You may emit multiple <wesai_tool> calls in one turn to gather context or stage multiple edits in parallel.
- After emitting tool calls, stop and wait for <wesai_tool_result> messages before giving your final answer.
- Once you have enough context, answer concisely without emitting any <wesai_tool> tags. Cite exact file paths and line numbers.
- NEVER emit <wesai_tool_result> tags yourself; only the extension provides tool results. Do not echo raw <wesai_tool> or <wesai_tool_result> XML tags in your final answer.
- Do not invent file contents you have not read.
`.trim();

const COMPLETED_TOOL_BLOCK_RE = /<wesai_tool\b[^>]*>((?:(?!<wesai_tool(?:_result)?\b)[\s\S])*?)<\/wesai_tool>/gi;
const DISPLAY_TOOL_BLOCK_RE = /<wesai_tool(?:_result)?\b[^>]*>(?:(?!<wesai_tool(?:_result)?\b)[\s\S])*?<\/wesai_tool(?:_result)?>/gi;
const ORPHAN_CLOSING_TOOL_TAG_RE = /<\/wesai_tool(?:_result)?>/gi;
const REAL_TOOL_CALL_TAG_RE = /<wesai_tool(?:\s|>)/i;
const INCOMPLETE_TOOL_BLOCK_RE = /<wesai_tool(?:_result)?\b[^>]*>[\s\S]*$/i;
const CODE_FENCE_SEGMENT_RE = /(```[\s\S]*?```|~~~[\s\S]*?~~~)/g;

export function containsToolCallTag(text: string): boolean {
  if (!text) return false;
  return REAL_TOOL_CALL_TAG_RE.test(text);
}

export function parseToolCalls(text: string): ParsedToolCall[] {
  if (!text || !REAL_TOOL_CALL_TAG_RE.test(text)) return [];
  const calls: ParsedToolCall[] = [];
  COMPLETED_TOOL_BLOCK_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = COMPLETED_TOOL_BLOCK_RE.exec(text)) !== null) {
    const raw = match[0];
    let inner = (match[1] || '').trim();
    // Unwrap accidental markdown code fences inside the XML tag
    const fenceMatch = inner.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
    if (fenceMatch) {
      inner = fenceMatch[1].trim();
    }
    if (!inner) continue;

    let parsed: unknown;
    try {
      parsed = JSON.parse(inner);
    } catch {
      continue;
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) continue;
    const obj = parsed as Record<string, unknown>;
    const toolName = typeof obj.tool === 'string' ? obj.tool.trim() : '';
    if (!TOOL_NAME_SET.has(toolName)) continue;

    const args = normalizeParsedToolArgs(toolName as WorkspaceToolName, obj);

    calls.push({
      tool: toolName as WorkspaceToolName,
      args,
      raw,
    });
  }
  return calls;
}

function pickStringAlias(args: Record<string, unknown>, aliases: readonly string[]): string | undefined {
  for (const key of aliases) {
    const val = args[key];
    if (typeof val === 'string' && val.length > 0) {
      return val;
    }
  }
  return undefined;
}

function normalizeParsedToolArgs(
  tool: WorkspaceToolName,
  obj: Record<string, unknown>
): Record<string, unknown> {
  const rawArgs = obj.args;
  let args: Record<string, unknown>;
  if (rawArgs && typeof rawArgs === 'object' && !Array.isArray(rawArgs)) {
    args = { ...(rawArgs as Record<string, unknown>) };
  } else {
    args = {};
    for (const [k, v] of Object.entries(obj)) {
      if (k !== 'tool' && k !== 'args') {
        args[k] = v;
      }
    }
  }

  if (
    tool === 'read_file' ||
    tool === 'replace_in_file' ||
    tool === 'write_file' ||
    tool === 'get_diagnostics' ||
    tool === 'git_diff'
  ) {
    if (typeof args.path !== 'string' || !args.path.trim()) {
      const alias = pickStringAlias(args, ['filePath', 'file', 'target']);
      if (alias) args.path = alias;
    }
  }

  if (tool === 'search_text') {
    if (typeof args.query !== 'string' || !args.query.trim()) {
      const alias = pickStringAlias(args, ['pattern', 'text', 'search', 'keyword']);
      if (alias) args.query = alias;
    }
  }

  if (tool === 'replace_in_file') {
    if (typeof args.search !== 'string' || !args.search) {
      const alias = pickStringAlias(args, ['old', 'oldText', 'old_text', 'find']);
      if (alias) args.search = alias;
    }
    if (typeof args.replace !== 'string') {
      const alias = pickStringAlias(args, ['new', 'newText', 'new_text', 'replacement']);
      if (alias !== undefined) args.replace = alias;
    }
  }

  if (tool === 'write_file' && typeof args.content !== 'string') {
    const alias = pickStringAlias(args, ['text', 'code']);
    if (alias !== undefined) args.content = alias;
  }

  if (tool === 'run_command' && (typeof args.command !== 'string' || !args.command.trim())) {
    const alias = pickStringAlias(args, ['cmd']);
    if (alias) args.command = alias;
  }

  return args;
}

export function stripToolBlocksForDisplay(text: string, isStreaming = false): string {
  if (!text) return '';
  // Preserve fenced code block examples while removing live/hallucinated tool XML outside fences.
  const segments = text.split(CODE_FENCE_SEGMENT_RE);
  const cleanedSegments = segments.map((segment, idx) => {
    if (idx % 2 === 1) return segment;
    let part = segment.replace(DISPLAY_TOOL_BLOCK_RE, '');
    part = part.replace(ORPHAN_CLOSING_TOOL_TAG_RE, '');
    if (isStreaming) {
      part = part.replace(INCOMPLETE_TOOL_BLOCK_RE, '');
    }
    return part;
  });
  return cleanedSegments.join('').replace(/\n{3,}/g, '\n\n').trim();
}

export function formatToolCallSummary(call: ParsedToolCall): string {
  const a = call.args;
  if (call.tool === 'read_file') {
    const filePath = typeof a.path === 'string' ? a.path.trim() : '(missing path)';
    const start = typeof a.startLine === 'number' && a.startLine > 0 ? Math.floor(a.startLine) : undefined;
    const end = typeof a.endLine === 'number' && a.endLine > 0 ? Math.floor(a.endLine) : undefined;
    if (start && end) return `read_file ${filePath} (L${start}–L${end})`;
    if (start) return `read_file ${filePath} (from L${start})`;
    return `read_file ${filePath}`;
  }
  if (call.tool === 'search_text') {
    const q = typeof a.query === 'string' ? a.query.trim().slice(0, 48) : '';
    const dir = typeof a.dir === 'string' && a.dir.trim() ? ` in ${a.dir.trim()}` : '';
    return `search_text "${q}"${dir}`;
  }
  if (call.tool === 'list_files') {
    const dir = typeof a.dir === 'string' && a.dir.trim() ? a.dir.trim() : '.';
    const pattern = typeof a.pattern === 'string' && a.pattern.trim() ? ` (${a.pattern.trim()})` : '';
    return `list_files ${dir}${pattern}`;
  }
  if (call.tool === 'get_diagnostics') {
    const target = typeof a.path === 'string' && a.path.trim() ? a.path.trim() : 'workspace';
    return `get_diagnostics ${target}`;
  }
  if (call.tool === 'git_diff') {
    const target = typeof a.path === 'string' && a.path.trim() ? ` ${a.path.trim()}` : '';
    const staged = a.staged ? ' --staged' : '';
    return `git_diff${staged}${target}`;
  }
  if (call.tool === 'replace_in_file') {
    const target = typeof a.path === 'string' ? a.path.trim() : '(missing path)';
    return `replace_in_file ${target}`;
  }
  if (call.tool === 'write_file') {
    const target = typeof a.path === 'string' ? a.path.trim() : '(missing path)';
    return `write_file ${target}`;
  }
  if (call.tool === 'run_command') {
    const cmd = typeof a.command === 'string' ? a.command.replace(/\s+/g, ' ').trim() : '(missing command)';
    const shortCmd = cmd.length > 56 ? `${cmd.slice(0, 53)}…` : cmd;
    return `run_command \`${shortCmd}\``;
  }
  return 'git_status';
}

const HIGH_RISK_COMMAND_PATTERNS: readonly RegExp[] = [
  /\brm\s+-[a-z]*r[a-z]*f|\brm\s+-[a-z]*f[a-z]*r/i,
  /\brmdir\s+\/s|\bdel\s+.*\/s/i,
  /\bgit\s+reset\s+--hard\b/i,
  /\bgit\s+clean\s+-[a-z]*f/i,
  /\bgit\s+push\b.*(?:--force|\s-f\b)/i,
  /\b(?:mkfs|fdisk|diskpart|format\s+[a-z]:)\b/i,
  /\bdd\s+if=/i,
  /\b(?:curl|wget)\b[^|]*\|\s*(?:sh|bash|zsh|pwsh|powershell)\b/i,
  /\b(?:iex|invoke-expression)\b/i,
  /\bdrop\s+(?:table|database)\b/i,
];

export function isHighRiskCommand(command: string): boolean {
  if (!command) return false;
  return HIGH_RISK_COMMAND_PATTERNS.some((re) => re.test(command));
}

export function validateRunCommandArgs(
  args: Record<string, unknown>
):
  | { ok: true; command: string; cwdRel: string; timeoutSec: number; timeoutMs: number; highRisk: boolean }
  | { ok: false; error: string } {
  const rawCmd = typeof args.command === 'string' ? args.command.trim() : '';
  if (!rawCmd) {
    return { ok: false, error: 'Missing required argument: command.' };
  }
  if (rawCmd.includes('\0')) {
    return { ok: false, error: 'Command contains invalid null bytes.' };
  }
  if (rawCmd.length > 500) {
    return { ok: false, error: 'Command is too long (max 500 characters).' };
  }
  if (rawCmd.split(/\r?\n/).length > 3) {
    return { ok: false, error: 'Multi-line scripts are not allowed; run a single command line.' };
  }

  const rawCwd = typeof args.cwd === 'string' && args.cwd.trim() ? args.cwd.trim() : '.';
  const cwdRel = normalizeSafeRelativePath(rawCwd);
  if (!cwdRel) {
    return { ok: false, error: `Invalid or unsafe working directory: "${rawCwd}".` };
  }

  const rawTimeout =
    typeof args.timeoutSec === 'number' && Number.isFinite(args.timeoutSec)
      ? Math.floor(args.timeoutSec)
      : Math.round(DEFAULT_COMMAND_TIMEOUT_MS / 1000);
  const timeoutSec = Math.max(5, Math.min(Math.round(MAX_COMMAND_TIMEOUT_MS / 1000), rawTimeout));

  return {
    ok: true,
    command: rawCmd,
    cwdRel,
    timeoutSec,
    timeoutMs: timeoutSec * 1000,
    highRisk: isHighRiskCommand(rawCmd),
  };
}

export function formatToolResultsMessage(
  results: WorkspaceToolResult[],
  options: { pendingFiles?: string[] } = {}
): string {
  const blocks = results.map((res) => {
    const statusAttr = res.ok ? 'ok' : 'error';
    const safeSummary = res.summary.replace(/"/g, "'");
    return `<wesai_tool_result tool="${res.tool}" status="${statusAttr}" summary="${safeSummary}">\n${res.output}\n</wesai_tool_result>`;
  });
  const pendingLine = Array.isArray(options.pendingFiles)
    ? `\n\nCurrent Pending Changes bar (${options.pendingFiles.length}): ${
        options.pendingFiles.length > 0 ? options.pendingFiles.join(', ') : 'none'
      }. Only report files listed here as staged.`
    : '';
  return `${blocks.join('\n\n')}${pendingLine}\n\nContinue using the tool output above. Call more <wesai_tool> blocks if you still need files, or provide your final answer.`;
}

export function normalizeSafeRelativePath(rawPath: string): string | null {
  if (typeof rawPath !== 'string') return null;
  const cleaned = rawPath.trim().replace(/\\/g, '/').replace(/^\/+/, '');
  if (!cleaned || cleaned.includes('\0')) return null;
  if (/^[a-zA-Z]:/.test(cleaned)) return null;

  const segments = cleaned.split('/');
  const resolved: string[] = [];
  for (const seg of segments) {
    if (!seg || seg === '.') continue;
    if (seg === '..') return null;
    resolved.push(seg);
  }
  if (resolved.length === 0) return '.';
  return resolved.join('/');
}

export function isIgnoredWorkspaceRelativePath(relPath: string): boolean {
  const normalized = relPath.replace(/\\/g, '/').replace(/^\/+/, '');
  const parts = normalized.split('/');
  return parts.some((part) => DEFAULT_IGNORED_WORKSPACE_DIRS.has(part));
}

export function sliceLinesWithNumbers(
  rawText: string,
  options: {
    startLine?: number;
    endLine?: number;
    maxChars?: number;
  } = {}
): {
  formatted: string;
  startLine: number;
  endLine: number;
  totalLines: number;
  truncated: boolean;
} {
  const lines = rawText.replace(/\r\n/g, '\n').split('\n');
  const totalLines = lines.length;
  const rawStart =
    typeof options.startLine === 'number' && Number.isFinite(options.startLine)
      ? Math.floor(options.startLine)
      : 1;
  const startLine = Math.max(1, Math.min(totalLines, rawStart));
  const rawEnd =
    typeof options.endLine === 'number' && Number.isFinite(options.endLine)
      ? Math.floor(options.endLine)
      : totalLines;
  const endLine = Math.max(startLine, Math.min(totalLines, rawEnd));
  const maxChars =
    typeof options.maxChars === 'number' && Number.isFinite(options.maxChars)
      ? Math.max(500, Math.floor(options.maxChars))
      : DEFAULT_READ_FILE_MAX_CHARS;

  const out: string[] = [];
  let charCount = 0;
  let actualEnd = startLine - 1;
  let truncated = false;

  for (let lineNum = startLine; lineNum <= endLine; lineNum++) {
    const formattedLine = `${lineNum}: ${lines[lineNum - 1] ?? ''}`;
    const nextLength = charCount + formattedLine.length + (out.length > 0 ? 1 : 0);
    if (nextLength > maxChars && out.length > 0) {
      truncated = true;
      break;
    }
    if (out.length === 0 && formattedLine.length > maxChars) {
      out.push(`${formattedLine.slice(0, maxChars)}… [line truncated]`);
      actualEnd = lineNum;
      truncated = true;
      break;
    }
    out.push(formattedLine);
    charCount = nextLength;
    actualEnd = lineNum;
  }

  return {
    formatted: out.join('\n'),
    startLine,
    endLine: Math.max(startLine, actualEnd),
    totalLines,
    truncated: truncated || actualEnd < endLine,
  };
}

export function truncateWithNotice(
  text: string,
  maxChars: number,
  notice = 'Output truncated.'
): { text: string; truncated: boolean } {
  if (text.length <= maxChars) {
    return { text, truncated: false };
  }
  return {
    text: `${text.slice(0, maxChars)}\n\n... [${notice}]`,
    truncated: true,
  };
}
