export type DiffChangeType = 'added' | 'removed' | 'unchanged';

export interface DiffLine {
  type: DiffChangeType;
  value: string;
  oldLineNumber?: number;
  newLineNumber?: number;
}

export interface DiffSummary {
  additions: number;
  deletions: number;
  changes: number;
}

export interface DiffResult {
  lines: DiffLine[];
  summary: DiffSummary;
  hasChanges: boolean;
}

/**
 * Computes a standard longest common subsequence (LCS) line-by-line diff.
 * Optimized for code and text artifacts.
 */
export function computeLineDiff(originalText: string, modifiedText: string): DiffResult {
  const normalizedOriginal = (originalText || '').replace(/\r\n?/g, '\n');
  const normalizedModified = (modifiedText || '').replace(/\r\n?/g, '\n');
  const oldLines = normalizedOriginal ? normalizedOriginal.split('\n') : [];
  const newLines = normalizedModified ? normalizedModified.split('\n') : [];

  if (oldLines.length === 0 && newLines.length === 0) {
    return {
      lines: [],
      summary: { additions: 0, deletions: 0, changes: 0 },
      hasChanges: false,
    };
  }

  // Fast path for identical content
  if (originalText === modifiedText) {
    const lines: DiffLine[] = oldLines.map((line, idx) => ({
      type: 'unchanged',
      value: line,
      oldLineNumber: idx + 1,
      newLineNumber: idx + 1,
    }));
    return {
      lines,
      summary: { additions: 0, deletions: 0, changes: 0 },
      hasChanges: false,
    };
  }

  const n = oldLines.length;
  const m = newLines.length;

  // Build DP table for LCS
  // Note: For very large files, cap DP matrix to prevent excessive memory
  const MAX_LINES_FOR_DP = 1500;
  if (n > MAX_LINES_FOR_DP || m > MAX_LINES_FOR_DP) {
    return computeSimpleChunkDiff(oldLines, newLines);
  }

  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));

  for (let i = 0; i < n; i++) {
    for (let j = 0; j < m; j++) {
      if (oldLines[i] === newLines[j]) {
        dp[i + 1][j + 1] = dp[i][j] + 1;
      } else {
        dp[i + 1][j + 1] = Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
  }

  // Backtrack to construct diff
  const lines: DiffLine[] = [];
  let i = n;
  let j = m;

  const rawDiff: { type: DiffChangeType; value: string; oldNum?: number; newNum?: number }[] = [];

  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && oldLines[i - 1] === newLines[j - 1]) {
      rawDiff.push({
        type: 'unchanged',
        value: oldLines[i - 1],
        oldNum: i,
        newNum: j,
      });
      i--;
      j--;
    } else if (j > 0 && (i === 0 || dp[i][j - 1] >= dp[i - 1][j])) {
      rawDiff.push({
        type: 'added',
        value: newLines[j - 1],
        newNum: j,
      });
      j--;
    } else if (i > 0 && (j === 0 || dp[i][j - 1] < dp[i - 1][j])) {
      rawDiff.push({
        type: 'removed',
        value: oldLines[i - 1],
        oldNum: i,
      });
      i--;
    }
  }

  rawDiff.reverse();

  let additions = 0;
  let deletions = 0;

  for (const item of rawDiff) {
    if (item.type === 'added') additions++;
    if (item.type === 'removed') deletions++;
    lines.push({
      type: item.type,
      value: item.value,
      oldLineNumber: item.oldNum,
      newLineNumber: item.newNum,
    });
  }

  return {
    lines,
    summary: {
      additions,
      deletions,
      changes: additions + deletions,
    },
    hasChanges: additions > 0 || deletions > 0,
  };
}

/**
 * Fallback line differ for very large documents that avoids O(N*M) memory spikes.
 */
function computeSimpleChunkDiff(oldLines: string[], newLines: string[]): DiffResult {
  const lines: DiffLine[] = [];
  let additions = 0;
  let deletions = 0;

  let i = 0;
  let j = 0;

  while (i < oldLines.length && j < newLines.length) {
    if (oldLines[i] === newLines[j]) {
      lines.push({
        type: 'unchanged',
        value: oldLines[i],
        oldLineNumber: i + 1,
        newLineNumber: j + 1,
      });
      i++;
      j++;
    } else {
      // Lookahead window
      const matchInNew = newLines.indexOf(oldLines[i], j);
      const matchInOld = oldLines.indexOf(newLines[j], i);

      if (matchInNew !== -1 && (matchInOld === -1 || matchInNew - j <= matchInOld - i)) {
        while (j < matchInNew) {
          lines.push({
            type: 'added',
            value: newLines[j],
            newLineNumber: j + 1,
          });
          additions++;
          j++;
        }
      } else if (matchInOld !== -1) {
        while (i < matchInOld) {
          lines.push({
            type: 'removed',
            value: oldLines[i],
            oldLineNumber: i + 1,
          });
          deletions++;
          i++;
        }
      } else {
        lines.push({
          type: 'removed',
          value: oldLines[i],
          oldLineNumber: i + 1,
        });
        deletions++;
        i++;

        lines.push({
          type: 'added',
          value: newLines[j],
          newLineNumber: j + 1,
        });
        additions++;
        j++;
      }
    }
  }

  while (i < oldLines.length) {
    lines.push({
      type: 'removed',
      value: oldLines[i],
      oldLineNumber: i + 1,
    });
    deletions++;
    i++;
  }

  while (j < newLines.length) {
    lines.push({
      type: 'added',
      value: newLines[j],
      newLineNumber: j + 1,
    });
    additions++;
    j++;
  }

  return {
    lines,
    summary: {
      additions,
      deletions,
      changes: additions + deletions,
    },
    hasChanges: additions > 0 || deletions > 0,
  };
}
