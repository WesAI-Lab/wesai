import type { LibraryArtifactItem, LibraryItemKind } from './artifactExtractor';

export interface KindInsightRow {
  kind: LibraryItemKind;
  count: number;
  percentage: number;
  bytes: number;
}

export interface ThreadInsightRow {
  sessionId: string;
  sessionTitle: string;
  count: number;
  latestTimestamp: number;
}

export interface LargestArtifactRow {
  id: string;
  title: string;
  kind: LibraryItemKind;
  bytes: number;
  sessionId: string;
  sessionTitle: string;
}

export interface LibraryInsights {
  totalCount: number;
  favoriteCount: number;
  totalBytes: number;
  kindBreakdown: KindInsightRow[];
  topThreads: ThreadInsightRow[];
  largestItems: LargestArtifactRow[];
  recentActivity: {
    last24h: number;
    last7d: number;
    older: number;
  };
}

const DAY_MS = 24 * 60 * 60 * 1000;

function estimateBytes(item: LibraryArtifactItem): number {
  if (item.kind === 'image') return 0;
  return item.content ? item.content.length : 0;
}

export function formatByteSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb >= 10 ? Math.round(kb) : kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(mb >= 10 ? 0 : 1)} MB`;
}

export function computeLibraryInsights(
  items: readonly LibraryArtifactItem[],
  favoriteIds: ReadonlySet<string> = new Set(),
  now = Date.now()
): LibraryInsights {
  const kindMap = new Map<LibraryItemKind, { count: number; bytes: number }>();
  const threadMap = new Map<string, ThreadInsightRow>();
  const largestCandidates: LargestArtifactRow[] = [];

  let totalBytes = 0;
  let favoriteCount = 0;
  let last24h = 0;
  let last7d = 0;
  let older = 0;

  for (const item of items) {
    const bytes = estimateBytes(item);
    totalBytes += bytes;

    if (favoriteIds.has(item.id)) {
      favoriteCount += 1;
    }

    const age = Math.max(0, now - (item.timestamp || 0));
    if (age <= DAY_MS) {
      last24h += 1;
      last7d += 1;
    } else if (age <= 7 * DAY_MS) {
      last7d += 1;
    } else {
      older += 1;
    }

    const kindEntry = kindMap.get(item.kind) ?? { count: 0, bytes: 0 };
    kindEntry.count += 1;
    kindEntry.bytes += bytes;
    kindMap.set(item.kind, kindEntry);

    const existingThread = threadMap.get(item.sessionId);
    if (existingThread) {
      existingThread.count += 1;
      if (item.timestamp > existingThread.latestTimestamp) {
        existingThread.latestTimestamp = item.timestamp;
      }
    } else {
      threadMap.set(item.sessionId, {
        sessionId: item.sessionId,
        sessionTitle: item.sessionTitle || 'Untitled Thread',
        count: 1,
        latestTimestamp: item.timestamp || 0,
      });
    }

    if (item.kind !== 'image' && bytes > 0) {
      largestCandidates.push({
        id: item.id,
        title: item.title,
        kind: item.kind,
        bytes,
        sessionId: item.sessionId,
        sessionTitle: item.sessionTitle || 'Untitled Thread',
      });
    }
  }

  const totalCount = items.length;

  const kindBreakdown: KindInsightRow[] = Array.from(kindMap.entries())
    .map(([kind, stats]) => ({
      kind,
      count: stats.count,
      percentage: totalCount > 0 ? Math.round((stats.count / totalCount) * 100) : 0,
      bytes: stats.bytes,
    }))
    .sort((a, b) => b.count - a.count || b.bytes - a.bytes || a.kind.localeCompare(b.kind));

  const topThreads = Array.from(threadMap.values())
    .sort((a, b) => b.count - a.count || b.latestTimestamp - a.latestTimestamp)
    .slice(0, 5);

  const largestItems = largestCandidates
    .sort((a, b) => b.bytes - a.bytes || a.title.localeCompare(b.title))
    .slice(0, 5);

  return {
    totalCount,
    favoriteCount,
    totalBytes,
    kindBreakdown,
    topThreads,
    largestItems,
    recentActivity: {
      last24h,
      last7d,
      older,
    },
  };
}
