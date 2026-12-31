export type LibrarySortMode = 'newest' | 'oldest' | 'name' | 'kind' | 'most-starred' | 'most-forked';

export const LIBRARY_SORT_OPTIONS: ReadonlyArray<{ id: LibrarySortMode; label: string }> = [
  { id: 'newest', label: 'Newest' },
  { id: 'oldest', label: 'Oldest' },
  { id: 'name', label: 'Name A–Z' },
  { id: 'kind', label: 'Type' },
];

export const TEMPLATE_SORT_OPTIONS: ReadonlyArray<{ id: LibrarySortMode; label: string }> = [
  { id: 'newest', label: 'Newest' },
  { id: 'most-starred', label: 'Most Starred' },
  { id: 'most-forked', label: 'Most Forked' },
  { id: 'oldest', label: 'Oldest' },
  { id: 'name', label: 'Name A–Z' },
  { id: 'kind', label: 'Type' },
];

export interface SortableLibraryEntry {
  id: string;
  title: string;
  kind: string;
  timestamp?: number;
  starCount?: number;
  forkCount?: number;
}

export function sortLibraryItems<T extends SortableLibraryEntry>(
  items: readonly T[],
  mode: LibrarySortMode,
  favoriteIds?: ReadonlySet<string>
): T[] {
  const copy = [...items];
  const pinFavorites = mode !== 'most-starred' && mode !== 'most-forked';
  copy.sort((a, b) => {
    if (pinFavorites && favoriteIds && favoriteIds.size > 0) {
      const aFav = favoriteIds.has(a.id) ? 1 : 0;
      const bFav = favoriteIds.has(b.id) ? 1 : 0;
      if (aFav !== bFav) return bFav - aFav;
    }

    switch (mode) {
      case 'most-starred':
        return (
          (b.starCount ?? 0) - (a.starCount ?? 0) ||
          (b.forkCount ?? 0) - (a.forkCount ?? 0) ||
          (b.timestamp ?? 0) - (a.timestamp ?? 0) ||
          a.title.localeCompare(b.title)
        );
      case 'most-forked':
        return (
          (b.forkCount ?? 0) - (a.forkCount ?? 0) ||
          (b.starCount ?? 0) - (a.starCount ?? 0) ||
          (b.timestamp ?? 0) - (a.timestamp ?? 0) ||
          a.title.localeCompare(b.title)
        );
      case 'oldest':
        return (a.timestamp ?? 0) - (b.timestamp ?? 0) || a.title.localeCompare(b.title);
      case 'name':
        return a.title.localeCompare(b.title, undefined, { sensitivity: 'base' });
      case 'kind':
        return (
          a.kind.localeCompare(b.kind, undefined, { sensitivity: 'base' }) ||
          a.title.localeCompare(b.title, undefined, { sensitivity: 'base' })
        );
      case 'newest':
      default:
        return (b.timestamp ?? 0) - (a.timestamp ?? 0) || a.title.localeCompare(b.title);
    }
  });
  return copy;
}

export function toggleFavoriteId(current: ReadonlySet<string>, id: string): Set<string> {
  const next = new Set(current);
  if (next.has(id)) {
    next.delete(id);
  } else {
    next.add(id);
  }
  return next;
}

function getStorageKey(scope: 'templates' | 'artifacts', userId?: string | null): string {
  const suffix = userId && userId.trim() ? userId.trim() : 'guest';
  return `wesai_${scope}_favorites_v1_${suffix}`;
}

export function loadLibraryFavorites(
  scope: 'templates' | 'artifacts',
  userId?: string | null
): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = localStorage.getItem(getStorageKey(scope, userId));
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((v): v is string => typeof v === 'string' && v.length > 0));
  } catch {
    return new Set();
  }
}

export function saveLibraryFavorites(
  scope: 'templates' | 'artifacts',
  ids: ReadonlySet<string>,
  userId?: string | null
): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(getStorageKey(scope, userId), JSON.stringify(Array.from(ids).slice(0, 500)));
  } catch {
    // Ignore storage quota errors
  }
}
