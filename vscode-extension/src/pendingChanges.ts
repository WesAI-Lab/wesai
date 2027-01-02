export interface PendingFileChangeSummary {
  relPath: string;
  exists: boolean;
  addedLines: number;
  removedLines: number;
}

export interface LineDiffStats {
  addedLines: number;
  removedLines: number;
}

function splitNormalizedLines(text: string): string[] {
  if (!text) return [];
  const normalized = text.replace(/\r\n/g, '\n');
  const lines = normalized.split('\n');
  if (lines.length > 0 && lines[lines.length - 1] === '') {
    lines.pop();
  }
  return lines;
}

/**
 * Computes added/removed line counts between original and proposed file contents.
 * Uses prefix/suffix trimming plus a bounded LCS window so typical edits are exact
 * while very large files remain fast in the extension host.
 */
export function computeLineDiffStats(
  originalText: string,
  proposedText: string
): LineDiffStats {
  if (originalText === proposedText) {
    return { addedLines: 0, removedLines: 0 };
  }

  const orig = splitNormalizedLines(originalText);
  const prop = splitNormalizedLines(proposedText);

  let prefix = 0;
  const minLen = Math.min(orig.length, prop.length);
  while (prefix < minLen && orig[prefix] === prop[prefix]) {
    prefix += 1;
  }

  let origEnd = orig.length;
  let propEnd = prop.length;
  while (
    origEnd > prefix &&
    propEnd > prefix &&
    orig[origEnd - 1] === prop[propEnd - 1]
  ) {
    origEnd -= 1;
    propEnd -= 1;
  }

  const origMid = orig.slice(prefix, origEnd);
  const propMid = prop.slice(prefix, propEnd);

  if (origMid.length === 0 || propMid.length === 0) {
    return { addedLines: propMid.length, removedLines: origMid.length };
  }

  // Exact LCS for reasonably sized edit windows
  if (origMid.length * propMid.length <= 250_000) {
    const m = origMid.length;
    const n = propMid.length;
    let prev = new Uint32Array(n + 1);
    let curr = new Uint32Array(n + 1);

    for (let i = 1; i <= m; i += 1) {
      curr.fill(0);
      const a = origMid[i - 1];
      for (let j = 1; j <= n; j += 1) {
        if (a === propMid[j - 1]) {
          curr[j] = prev[j - 1] + 1;
        } else {
          curr[j] = prev[j] >= curr[j - 1] ? prev[j] : curr[j - 1];
        }
      }
      const swap = prev;
      prev = curr;
      curr = swap;
    }

    const common = prev[n];
    return {
      addedLines: n - common,
      removedLines: m - common,
    };
  }

  // Fast multiset fallback for huge diffs
  const counts = new Map<string, number>();
  for (const line of origMid) {
    counts.set(line, (counts.get(line) ?? 0) + 1);
  }
  let matched = 0;
  for (const line of propMid) {
    const remaining = counts.get(line) ?? 0;
    if (remaining > 0) {
      counts.set(line, remaining - 1);
      matched += 1;
    }
  }
  return {
    addedLines: propMid.length - matched,
    removedLines: origMid.length - matched,
  };
}

export type SnippetDiffResolution =
  | { kind: 'already_present' }
  | { kind: 'patch'; proposedFull: string; startLine: number; endLine: number }
  | { kind: 'full_file'; proposedFull: string }
  | { kind: 'needs_selection' };

function normalizeWhitespaceLines(text: string): string {
  return text
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .join('\n');
}

function tokenizeLine(line: string): string[] {
  return line.match(/[A-Za-z_$][A-Za-z0-9_$]*|\d+/g) ?? [];
}

function tokenOverlapScore(a: string[], b: string[]): number {
  if (a.length === 0 || b.length === 0) return 0;
  const setA = new Set(a);
  const setB = new Set(b);
  let shared = 0;
  for (const tok of setA) {
    if (setB.has(tok)) shared += 1;
  }
  return shared / Math.max(setA.size, setB.size);
}

function getLeadingIndent(line: string): string {
  const match = line.match(/^[ \t]*/);
  return match ? match[0] : '';
}

function reindentSnippetToMatch(snippetLines: string[], targetIndent: string): string[] {
  const nonEmpty = snippetLines.filter((l) => l.trim().length > 0);
  if (nonEmpty.length === 0) return snippetLines;
  const minIndent = Math.min(...nonEmpty.map((l) => getLeadingIndent(l).length));
  return snippetLines.map((line) => {
    if (!line.trim()) return '';
    return targetIndent + line.slice(minIndent);
  });
}

function isDiffLanguage(language?: string): boolean {
  const norm = (language || '').trim().toLowerCase();
  return norm === 'diff' || norm === 'patch' || norm === 'udiff';
}

function parseUnifiedDiffBlock(
  snippetText: string
): { oldLines: string[]; newLines: string[] } | null {
  const rawLines = snippetText.replace(/\r\n/g, '\n').replace(/\n+$/, '').split('\n');
  const oldLines: string[] = [];
  const newLines: string[] = [];
  let hasMinus = false;
  let hasPlus = false;

  for (const line of rawLines) {
    if (
      line.startsWith('diff --git ') ||
      line.startsWith('index ') ||
      line.startsWith('--- ') ||
      line.startsWith('+++ ') ||
      line.startsWith('@@')
    ) {
      continue;
    }
    if (line.startsWith('-')) {
      hasMinus = true;
      oldLines.push(line.slice(1));
    } else if (line.startsWith('+')) {
      hasPlus = true;
      newLines.push(line.slice(1));
    } else if (line.startsWith(' ')) {
      const ctx = line.slice(1);
      oldLines.push(ctx);
      newLines.push(ctx);
    } else {
      oldLines.push(line);
      newLines.push(line);
    }
  }

  if (!hasMinus && !hasPlus) return null;
  if (oldLines.length === 0 && newLines.length === 0) return null;
  return { oldLines, newLines };
}

function findTrimmedLineSequence(haystack: string[], needle: string[]): number[] {
  if (needle.length === 0 || needle.length > haystack.length) return [];
  const trimmedNeedle = needle.map((l) => l.trim());
  const trimmedHaystack = haystack.map((l) => l.trim());
  const matches: number[] = [];

  for (let i = 0; i <= trimmedHaystack.length - trimmedNeedle.length; i += 1) {
    let ok = true;
    for (let j = 0; j < trimmedNeedle.length; j += 1) {
      if (trimmedHaystack[i + j] !== trimmedNeedle[j]) {
        ok = false;
        break;
      }
    }
    if (ok) matches.push(i);
  }
  return matches;
}

function countDelimiterDelta(line: string): number {
  let delta = 0;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '(' || ch === '{' || ch === '[') delta += 1;
    else if (ch === ')' || ch === '}' || ch === ']') delta -= 1;
  }
  return delta;
}

/**
 * Safely determines how a chat code block should be diffed against an active editor file
 * when the user has not highlighted a selection.
 */
export function resolveSnippetDiffReplacement(
  fullText: string,
  snippetText: string,
  language?: string
): SnippetDiffResolution {
  const eol = fullText.includes('\r\n') ? '\r\n' : '\n';
  const normalizedFull = fullText.replace(/\r\n/g, '\n');
  const normalizedSnippet = snippetText.replace(/\r\n/g, '\n').replace(/\n+$/, '');
  if (!normalizedSnippet.trim()) {
    return { kind: 'needs_selection' };
  }

  const origLines = normalizedFull.split('\n');

  // 0. Unified diff / patch fenced blocks: match oldLines cleanly and replace with newLines
  //    (never paste raw '-' / '+' markers into source files).
  const looksLikeDiff =
    isDiffLanguage(language) ||
    (/(?:^|\n)-(?!-|\s*$)/.test(normalizedSnippet) &&
      /(?:^|\n)\+(?!\+|\s*$)/.test(normalizedSnippet));
  if (looksLikeDiff) {
    const parsedDiff = parseUnifiedDiffBlock(normalizedSnippet);
    if (!parsedDiff) {
      return { kind: 'needs_selection' };
    }
    const oldMatches = findTrimmedLineSequence(origLines, parsedDiff.oldLines);
    if (oldMatches.length === 1) {
      const startIdx = oldMatches[0];
      const endIdx = startIdx + parsedDiff.oldLines.length - 1;
      const baseIndent = getLeadingIndent(origLines[startIdx]);
      const baseOldIndentLen = getLeadingIndent(parsedDiff.oldLines[0] ?? '').length;
      const replacementLines = parsedDiff.newLines.map((line) => {
        if (!line.trim()) return '';
        const lineIndentLen = getLeadingIndent(line).length;
        const extraSpaces = Math.max(0, lineIndentLen - baseOldIndentLen);
        return baseIndent + ' '.repeat(extraSpaces) + line.trimStart();
      });
      const nextLines = [
        ...origLines.slice(0, startIdx),
        ...replacementLines,
        ...origLines.slice(endIdx + 1),
      ];
      const joined = nextLines.join('\n');
      return {
        kind: 'patch',
        proposedFull: eol === '\r\n' ? joined.replace(/\n/g, '\r\n') : joined,
        startLine: startIdx + 1,
        endLine: endIdx + 1,
      };
    }

    if (oldMatches.length === 0 && parsedDiff.newLines.length > 0) {
      const alreadyMatches = findTrimmedLineSequence(origLines, parsedDiff.newLines);
      if (alreadyMatches.length > 0) {
        return { kind: 'already_present' };
      }
    }

    return { kind: 'needs_selection' };
  }

  // 1. Already present verbatim (ignoring leading/trailing indent differences)
  const fullTrimmedBlock = normalizeWhitespaceLines(normalizedFull);
  const snippetTrimmedBlock = normalizeWhitespaceLines(normalizedSnippet);
  if (snippetTrimmedBlock && fullTrimmedBlock.includes(snippetTrimmedBlock)) {
    return { kind: 'already_present' };
  }

  const snippetLines = normalizedSnippet.split('\n');

  // 2. Clearly a full-file replacement
  const nonEmptyOrig = origLines.filter((l) => l.trim().length > 0).length;
  const nonEmptySnippet = snippetLines.filter((l) => l.trim().length > 0).length;
  if (nonEmptyOrig === 0 || (nonEmptySnippet >= 8 && nonEmptySnippet >= nonEmptyOrig * 0.6)) {
    const trailingNewline = normalizedFull.endsWith('\n') ? '\n' : '';
    const next = normalizedSnippet + trailingNewline;
    return { kind: 'full_file', proposedFull: eol === '\r\n' ? next.replace(/\n/g, '\r\n') : next };
  }

  // 3. Find a unique high-confidence anchor line (single-line edit or variable/statement replacement)
  const firstSnippetLine = snippetLines.find((l) => l.trim().length > 0) ?? '';
  const firstTokens = tokenizeLine(firstSnippetLine);
  const firstTrimmed = firstSnippetLine.trim();
  const declMatch = firstTrimmed.match(/^(?:export\s+)?(?:const|let|var|function|class|interface|type)\s+([A-Za-z_$][A-Za-z0-9_$]*)/);
  const declKey = declMatch ? declMatch[1] : null;

  let bestIdx = -1;
  let bestScore = 0;
  let secondScore = 0;

  for (let i = 0; i < origLines.length; i += 1) {
    const line = origLines[i];
    if (!line.trim()) continue;
    let score = tokenOverlapScore(firstTokens, tokenizeLine(line));
    if (declKey) {
      const lineDecl = line.trim().match(/^(?:export\s+)?(?:const|let|var|function|class|interface|type)\s+([A-Za-z_$][A-Za-z0-9_$]*)/);
      if (lineDecl && lineDecl[1] === declKey) {
        score = Math.max(score, 0.9);
      }
    }
    if (score > bestScore) {
      secondScore = bestScore;
      bestScore = score;
      bestIdx = i;
    } else if (score > secondScore) {
      secondScore = score;
    }
  }

  if (bestIdx >= 0 && bestScore >= 0.6 && bestScore - secondScore >= 0.15) {
    // Expand endIdx if the matched statement spans multiple lines, stopping as soon as
    // delimiter depth returns to 0 and a terminating ';' or '}' is reached.
    let endIdx = bestIdx;
    const snippetLastTrimmed = (snippetLines[snippetLines.length - 1] ?? '').trim();
    const snippetOpensMulti = snippetLines.length > 1;
    const startLineTrimmed = origLines[bestIdx].trim();
    let depth = countDelimiterDelta(origLines[bestIdx]);
    const startAlreadyClosed = depth <= 0 && /[;}]$/.test(startLineTrimmed);

    if (snippetOpensMulti && !startAlreadyClosed) {
      const maxScan = Math.min(origLines.length - 1, bestIdx + Math.max(snippetLines.length + 4, 10));
      for (let j = bestIdx + 1; j <= maxScan; j += 1) {
        const trimmed = origLines[j].trim();
        depth += countDelimiterDelta(origLines[j]);
        endIdx = j;
        if (snippetLastTrimmed && trimmed === snippetLastTrimmed) {
          break;
        }
        if (depth <= 0 && /[;}]$/.test(trimmed)) {
          break;
        }
      }
    }

    const indent = getLeadingIndent(origLines[bestIdx]);
    const replacementLines = reindentSnippetToMatch(snippetLines, indent);
    const nextLines = [
      ...origLines.slice(0, bestIdx),
      ...replacementLines,
      ...origLines.slice(endIdx + 1),
    ];
    const joined = nextLines.join('\n');
    return {
      kind: 'patch',
      proposedFull: eol === '\r\n' ? joined.replace(/\n/g, '\r\n') : joined,
      startLine: bestIdx + 1,
      endLine: endIdx + 1,
    };
  }

  return { kind: 'needs_selection' };
}
