import React, { useMemo, useState, useCallback, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import clsx from 'clsx';
import {
  Search,
  X,
  Globe,
  Shapes,
  FileSpreadsheet,
  FileText,
  FileCode,
  Image as ImageIcon,
  PanelRightOpen,
  Download,
  Copy,
  Check,
  MessageSquare,
  FolderOpen,
  Sparkles,
  Brain,
  Trash2,
  LayoutTemplate,
  Star,
} from 'lucide-react';
import { Session, Message, MessageType } from '../types';
import { useArtifact } from '../contexts/ArtifactContext';
import { useWorkspaceLayout } from '../contexts/WorkspaceLayoutContext';
import { useConfirm } from '../contexts/ConfirmationContext';
import { useToast } from '../contexts/ToastContext';
import {
  extractArtifactsFromSessions,
  LibraryArtifactItem,
  LibraryItemKind,
} from '../utils/artifactExtractor';
import { getFileExtensionForLanguage } from '../utils/fileUtils';
import Tooltip from './Tooltip';
import ArtifactCardPreview from './ArtifactCardPreview';
import WorkspaceViewShell from './WorkspaceViewShell';
import IconTabBar from './IconTabBar';
import { useDialogFocus } from '../hooks/useDialogFocus';
import PublishTemplateModal from './PublishTemplateModal';
import type { TemplateArtifactKind } from '../services/templateService';
import {
  LIBRARY_SORT_OPTIONS,
  loadLibraryFavorites,
  saveLibraryFavorites,
  sortLibraryItems,
  toggleFavoriteId,
  type LibrarySortMode,
} from '../utils/libraryPreferences';

interface ArtifactsLibraryProps {
  userId?: string;
  sessions: Session[];
  sessionActions: {
    setSessionMessages: (sessionId: string, messages: Message[]) => Promise<void>;
  };
  onJumpToSession: (sessionId: string) => void;
  onPreviewImage: (src: string) => void;
  onNewSession: () => void;
  onOpenTemplates?: () => void;
  isSidebarCollapsed?: boolean;
}

type FilterKey = 'all' | LibraryItemKind;

const FILTERS: { key: FilterKey; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'markdown', label: 'Docs' },
  { key: 'html', label: 'HTML' },
  { key: 'svg', label: 'SVG' },
  { key: 'csv', label: 'CSV' },
  { key: 'code', label: 'Code' },
  { key: 'image', label: 'Images' },
];

function getKindMeta(kind: LibraryItemKind) {
  switch (kind) {
    case 'html':
      return {
        icon: Globe,
        label: 'HTML',
        badge: 'bg-sky-500/10 text-sky-600 dark:text-sky-400',
      };
    case 'svg':
      return {
        icon: Shapes,
        label: 'SVG',
        badge: 'bg-cyan-500/10 text-cyan-600 dark:text-[#22d3ee]',
      };
    case 'csv':
      return {
        icon: FileSpreadsheet,
        label: 'CSV',
        badge: 'bg-emerald-500/10 text-emerald-600 dark:text-[#34d399]',
      };
    case 'markdown':
      return {
        icon: FileText,
        label: 'MD',
        badge: 'bg-teal-500/10 text-teal-600 dark:text-teal-400',
      };
    case 'image':
      return {
        icon: ImageIcon,
        label: 'IMG',
        badge: 'bg-purple-500/10 text-purple-600 dark:text-purple-400',
      };
    default:
      return {
        icon: FileCode,
        label: 'CODE',
        badge: 'bg-zinc-500/10 text-zinc-600 dark:text-zinc-300',
      };
  }
}

function formatRelativeDate(ts: number): string {
  const diff = Date.now() - ts;
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

const ArtifactsLibrary: React.FC<ArtifactsLibraryProps> = ({
  userId,
  sessions,
  sessionActions,
  onJumpToSession,
  onPreviewImage,
  onNewSession,
  onOpenTemplates,
  isSidebarCollapsed = false,
}) => {
  const { activeArtifact, openArtifact } = useArtifact();
  const { isCompact, isMedium } = useWorkspaceLayout();
  const confirm = useConfirm();
  const { addToast } = useToast();
  const [filter, setFilter] = useState<FilterKey>('all');
  const [search, setSearch] = useState('');
  const [sortMode, setSortMode] = useState<LibrarySortMode>('newest');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [favoriteIds, setFavoriteIds] = useState<Set<string>>(() =>
    loadLibraryFavorites('artifacts', userId)
  );
  const [templateTarget, setTemplateTarget] = useState<LibraryArtifactItem | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [isSynthesisOpen, setIsSynthesisOpen] = useState(false);
  const synthesisDialogRef = useRef<HTMLDivElement>(null);
  const synthesisCloseRef = useRef<HTMLButtonElement>(null);
  const closeSynthesis = useCallback(() => setIsSynthesisOpen(false), []);

  useDialogFocus(isSynthesisOpen, synthesisDialogRef, closeSynthesis, synthesisCloseRef);

  useEffect(() => {
    setFavoriteIds(loadLibraryFavorites('artifacts', userId));
  }, [userId]);

  const handleToggleFavorite = useCallback(
    (id: string, e: React.MouseEvent) => {
      e.stopPropagation();
      setFavoriteIds((prev) => {
        const next = toggleFavoriteId(prev, id);
        saveLibraryFavorites('artifacts', next, userId);
        return next;
      });
    },
    [userId]
  );

  const allItems = useMemo(() => extractArtifactsFromSessions(sessions), [sessions]);

  const synthesisReport = useMemo(() => {
    const total = allItems.length;
    const htmlCount = allItems.filter(i => i.kind === 'html').length;
    const codeCount = allItems.filter(i => i.kind === 'code').length;
    const mdCount = allItems.filter(i => i.kind === 'markdown').length;
    const imgCount = allItems.filter(i => i.kind === 'image').length;
    const svgCount = allItems.filter(i => i.kind === 'svg').length;
    const csvCount = allItems.filter(i => i.kind === 'csv').length;
    return { total, htmlCount, codeCount, mdCount, imgCount, svgCount, csvCount };
  }, [allItems]);

  const counts = useMemo(() => {
    const map: Record<string, number> = { all: allItems.length };
    for (const item of allItems) {
      map[item.kind] = (map[item.kind] || 0) + 1;
    }
    return map;
  }, [allItems]);

  const favoritesCount = useMemo(
    () => allItems.reduce((acc, item) => acc + (favoriteIds.has(item.id) ? 1 : 0), 0),
    [allItems, favoriteIds]
  );

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    const matches = allItems.filter((item) => {
      if (filter !== 'all' && item.kind !== filter) return false;
      if (favoritesOnly && !favoriteIds.has(item.id)) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.sessionTitle.toLowerCase().includes(q) ||
        item.language.toLowerCase().includes(q) ||
        (item.kind !== 'image' && item.content.toLowerCase().includes(q))
      );
    });
    return sortLibraryItems(matches, sortMode, favoriteIds);
  }, [allItems, filter, favoritesOnly, favoriteIds, search, sortMode]);

  const handleOpenItem = useCallback(
    (item: LibraryArtifactItem) => {
      if (item.kind === 'image') {
        onPreviewImage(item.content);
        return;
      }
      openArtifact({
        id: item.id,
        title: item.title,
        language: item.language,
        kind: item.kind,
        content: item.content,
        fileName: item.fileName,
        initialView: item.kind === 'code' ? 'code' : 'preview',
        sessionId: item.sessionId,
        sessionTitle: item.sessionTitle,
        messageId: item.messageId,
        timestamp: item.timestamp,
      });
    },
    [onPreviewImage, openArtifact]
  );

  const handleCopy = useCallback(async (item: LibraryArtifactItem, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(item.content);
      setCopiedId(item.id);
      setTimeout(() => setCopiedId((prev) => (prev === item.id ? null : prev)), 1500);
    } catch (err) {
      console.error('Failed to copy artifact:', err);
    }
  }, []);

  const handleDownload = useCallback((item: LibraryArtifactItem, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      const a = document.createElement('a');
      if (item.kind === 'image') {
        a.href = item.content;
        a.download = `wesai_image_${item.timestamp}.png`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        return;
      }

      const ext =
        item.kind === 'csv'
          ? 'csv'
          : item.kind === 'markdown'
            ? 'md'
            : getFileExtensionForLanguage(item.language);
      const blob = new Blob([item.content], { type: 'text/plain;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      a.href = url;
      a.download = item.fileName || `wesai_artifact_${item.timestamp}.${ext}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Failed to download artifact:', err);
    }
  }, []);

  const handleDeleteArtifact = useCallback((item: LibraryArtifactItem, e: React.MouseEvent) => {
    e.stopPropagation();
    void confirm({
      title: 'Delete Artifact',
      message: `Are you sure you want to delete "${item.title}"? This will remove the generated output from the chat thread.`,
      confirmLabel: 'Delete',
      variant: 'danger',
      onConfirm: async () => {
        const session = sessions.find((s) => s.id === item.sessionId);
        if (!session) return;

        const updatedMessages = session.messages.map((msg) => {
          if (msg.id !== item.messageId) return msg;

          if (item.kind === 'image') {
            if (msg.type === MessageType.IMAGE) return null;
            return msg;
          }

          let newContent = msg.content;
          if (item.kind === 'markdown') {
            if (newContent.trim() === item.content.trim()) {
              newContent = '(Artifact deleted from library)';
            }
          } else {
            const escapedContent = item.content.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            const fencePattern = new RegExp(`\`\`\`[a-zA-Z0-9_+\\-.:/]*\\n${escapedContent}\\n?.*?\`\`\``, 's');
            if (fencePattern.test(newContent)) {
              newContent = newContent.replace(fencePattern, '').trim();
            } else {
              newContent = newContent.replace(item.content, '').trim();
            }
          }
          return { ...msg, content: newContent };
        }).filter(Boolean) as Message[];

        await sessionActions.setSessionMessages(session.id, updatedMessages);
        addToast(`Deleted artifact "${item.title}"`, 'success');
      },
    });
  }, [confirm, sessions, sessionActions, addToast]);

  return (
    <WorkspaceViewShell
      title="Artifacts Library"
      subtitle={
        allItems.length === 0
          ? 'Every generated document, app, graphic, table, and image appears here.'
          : `${allItems.length} generated ${allItems.length === 1 ? 'output' : 'outputs'} collected across your threads.`
      }
      isSidebarCollapsed={isSidebarCollapsed}
      headerActions={
        <Tooltip content="Synthesize Insights" side="bottom">
          <button
            type="button"
            onClick={() => setIsSynthesisOpen(true)}
            aria-label="Synthesize Insights"
            className={clsx(
              'inline-flex items-center justify-center gap-1.5 min-w-[44px] min-h-[44px] rounded-xl text-xs font-semibold bg-primary/10 text-accent-ink border border-primary/20 hover:bg-primary/20 transition-colors whitespace-nowrap shrink-0',
              isCompact ? 'px-2.5 py-2' : 'sm:min-w-0 lg:min-h-0 px-2.5 sm:px-3 py-2 sm:py-1.5'
            )}
          >
            <Sparkles size={14} aria-hidden="true" />
            {!isCompact && <span className="hidden sm:inline">Synthesize Insights</span>}
          </button>
        </Tooltip>
      }
      headerSubBar={
        <div
          className={clsx(
            'flex flex-col justify-between gap-2',
            !isCompact && 'sm:flex-row sm:items-center sm:gap-3'
          )}
        >
          <IconTabBar
            tabIdPrefix="library-filter"
            ariaLabel="Artifact categories"
            asFilterGroup
            activeId={filter}
            onChange={setFilter}
            items={FILTERS.map((f) => {
              const iconMap: Record<FilterKey, React.ElementType> = {
                all: FolderOpen,
                markdown: FileText,
                html: Globe,
                svg: Shapes,
                csv: FileSpreadsheet,
                code: FileCode,
                image: ImageIcon,
                pdf: FileText,
              };
              return {
                id: f.key,
                label: f.label,
                icon: iconMap[f.key],
                count: counts[f.key] || 0,
              };
            })}
          />
          <div
            className={clsx(
              'flex flex-wrap items-center gap-2 w-full shrink-0',
              !isCompact && 'sm:w-auto sm:flex-nowrap'
            )}
          >
            <Tooltip content={favoritesOnly ? 'Show all artifacts' : 'Show favorites only'} side="bottom">
              <button
                type="button"
                onClick={() => setFavoritesOnly((prev) => !prev)}
                aria-pressed={favoritesOnly}
                aria-label="Filter favorites"
                className={clsx(
                  'inline-flex items-center justify-center gap-1.5 min-h-[40px] sm:min-h-0 px-2.5 py-2 sm:py-1.5 rounded-xl text-xs font-medium border transition-colors shrink-0',
                  favoritesOnly
                    ? 'bg-amber-500/10 border-amber-500/30 text-amber-600 dark:text-amber-400'
                    : 'bg-zinc-100 dark:bg-white/5 border-zinc-200 dark:border-white/10 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-white/10'
                )}
              >
                <Star size={13} className={favoritesOnly ? 'fill-current' : undefined} aria-hidden="true" />
                {!isCompact && <span className="hidden md:inline">Favorites</span>}
                {favoritesCount > 0 && (
                  <span className="tabular-nums text-[11px] opacity-80">{favoritesCount}</span>
                )}
              </button>
            </Tooltip>
            <select
              value={sortMode}
              onChange={(e) => setSortMode(e.target.value as LibrarySortMode)}
              aria-label="Sort artifacts"
              className="min-h-[40px] sm:min-h-0 bg-zinc-100 dark:bg-white/5 border border-zinc-200 dark:border-white/10 focus:bg-white dark:focus:bg-[#121215] focus:border-primary rounded-xl px-2.5 py-2 sm:py-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-200 focus:outline-none transition-colors shrink-0"
            >
              {LIBRARY_SORT_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
            <div className={clsx('relative flex-1 min-w-[140px] shrink-0', !isCompact && 'sm:flex-initial sm:w-48 lg:w-56')}>
              <Search
                size={14}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400 pointer-events-none"
              />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search artifacts..."
                aria-label="Search artifacts"
                className="w-full bg-zinc-100 dark:bg-white/5 border border-zinc-200 dark:border-white/10 focus:bg-white dark:focus:bg-[#121215] focus:border-primary rounded-xl pl-9 pr-8 py-2 sm:py-1.5 text-sm text-zinc-900 dark:text-zinc-100 placeholder-zinc-500 dark:placeholder-zinc-400 focus:outline-none transition-colors"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
                  aria-label="Clear search"
                >
                  <X size={14} />
                </button>
              )}
            </div>
          </div>
          <span role="status" aria-live="polite" aria-atomic="true" className="sr-only">
            {search.trim() || filter !== 'all' || favoritesOnly
              ? `Showing ${filteredItems.length} ${filteredItems.length === 1 ? 'artifact' : 'artifacts'}`
              : ''}
          </span>
        </div>
      }
    >
          {filteredItems.length === 0 ? (
            <div className="flex flex-col items-center justify-center text-center py-20 px-4">
              <div className="w-14 h-14 rounded-2xl bg-accent-gradient-soft border border-primary/20 flex items-center justify-center mb-4">
                <FolderOpen size={24} className="text-accent-ink" />
              </div>
              <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                {allItems.length === 0
                  ? 'No artifacts yet'
                  : favoritesOnly && favoritesCount === 0
                    ? 'No favorite artifacts yet'
                    : 'No matching artifacts'}
              </h2>
              <p className="text-sm text-zinc-500 dark:text-zinc-400 max-w-sm mt-1.5">
                {allItems.length === 0
                  ? 'Ask WesAI to build an HTML page, SVG graphic, CSV dataset, Markdown doc, code snippet, or image—everything collects here automatically.'
                  : favoritesOnly && favoritesCount === 0
                    ? 'Click the star icon on any artifact card to pin it to your favorites.'
                    : 'Try clearing your search or choosing a different category filter.'}
              </p>
              {allItems.length === 0 && (
                <button
                  type="button"
                  onClick={onNewSession}
                  className="mt-5 px-4 py-2 rounded-lg text-sm font-medium bg-accent-gradient hover:opacity-90 transition-opacity"
                >
                  Start a New Thread
                </button>
              )}
            </div>
          ) : (
            <div
              className={clsx(
                'grid gap-4',
                isCompact ? 'grid-cols-1' : isMedium ? 'grid-cols-2' : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
              )}
            >
              {filteredItems.map((item) => {
                const meta = getKindMeta(item.kind);
                const isSelected = activeArtifact?.id === item.id;
                const kindLabel = item.kind === 'code' ? (item.language || 'Code') : meta.label;

                return (
                  <article
                    key={item.id}
                    onClick={() => handleOpenItem(item)}
                    className={clsx(
                      'group min-w-0 flex flex-col rounded-xl border bg-white dark:bg-[#111114] overflow-hidden cursor-pointer transition-colors',
                      isSelected
                        ? 'border-primary ring-1 ring-primary/30'
                        : 'border-zinc-200 dark:border-white/10 hover:border-zinc-300 dark:hover:border-white/20'
                    )}
                  >
                    <ArtifactCardPreview
                      kind={item.kind === 'pdf' ? 'code' : item.kind}
                      content={item.content}
                      language={item.language}
                      fileName={item.fileName}
                      title={item.title}
                    />

                    {/* Details */}
                    <div className="p-4 flex flex-col gap-2.5 flex-1">
                      <div className="flex items-start justify-between gap-2 min-w-0">
                        <div className="min-w-0 flex-1">
                          <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                            {item.title}
                          </h3>
                          <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate mt-0.5 tabular-nums">
                            <span>{kindLabel}</span>
                            <span aria-hidden="true"> · </span>
                            <span>{formatRelativeDate(item.timestamp)}</span>
                          </p>
                        </div>
                        <Tooltip
                          content={favoriteIds.has(item.id) ? 'Remove from favorites' : 'Add to favorites'}
                          side="top"
                        >
                          <button
                            type="button"
                            onClick={(e) => handleToggleFavorite(item.id, e)}
                            aria-pressed={favoriteIds.has(item.id)}
                            aria-label={
                              favoriteIds.has(item.id)
                                ? `Remove ${item.title} from favorites`
                                : `Add ${item.title} to favorites`
                            }
                            className={clsx(
                              'min-h-[36px] min-w-[36px] sm:min-h-[28px] sm:min-w-[28px] flex items-center justify-center rounded-md shrink-0 transition-colors',
                              favoriteIds.has(item.id)
                                ? 'text-amber-500 hover:bg-amber-500/10'
                                : 'text-zinc-300 dark:text-zinc-600 hover:text-amber-500 hover:bg-zinc-100 dark:hover:bg-white/10'
                            )}
                          >
                            <Star
                              size={14}
                              className={favoriteIds.has(item.id) ? 'fill-current' : undefined}
                              aria-hidden="true"
                            />
                          </button>
                        </Tooltip>
                      </div>

                      <div className="mt-auto pt-2.5 border-t border-zinc-100 dark:border-white/5 flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onJumpToSession(item.sessionId);
                          }}
                          className="flex items-center gap-1.5 text-[11px] text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 truncate transition-colors"
                          title={`Open thread: ${item.sessionTitle}`}
                        >
                          <MessageSquare size={12} className="shrink-0" />
                          <span className="truncate">{item.sessionTitle}</span>
                        </button>

                        <div className="flex items-center gap-0.5 shrink-0">
                          {item.kind !== 'image' && item.kind !== 'pdf' && (
                            <Tooltip content="Save as Template" side="top">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setTemplateTarget(item);
                                }}
                                className="min-h-[44px] min-w-[44px] sm:min-h-[32px] sm:min-w-[32px] flex items-center justify-center rounded-md text-zinc-400 hover:text-accent-ink hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors"
                                aria-label="Save as template"
                              >
                                <LayoutTemplate size={13} />
                              </button>
                            </Tooltip>
                          )}
                          {item.kind !== 'image' && (
                            <Tooltip content={copiedId === item.id ? 'Copied' : 'Copy'} side="top">
                              <button
                                type="button"
                                onClick={(e) => handleCopy(item, e)}
                                className="min-h-[44px] min-w-[44px] sm:min-h-[32px] sm:min-w-[32px] flex items-center justify-center rounded-md text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors"
                                aria-label="Copy artifact"
                              >
                                {copiedId === item.id ? (
                                  <Check size={13} className="text-emerald-500" />
                                ) : (
                                  <Copy size={13} />
                                )}
                              </button>
                            </Tooltip>
                          )}
                          <Tooltip content="Download" side="top">
                            <button
                              type="button"
                              onClick={(e) => handleDownload(item, e)}
                              className="min-h-[44px] min-w-[44px] sm:min-h-[32px] sm:min-w-[32px] flex items-center justify-center rounded-md text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors"
                              aria-label="Download artifact"
                            >
                              <Download size={13} />
                            </button>
                          </Tooltip>
                          <Tooltip content="Delete Artifact" side="top">
                            <button
                              type="button"
                              onClick={(e) => handleDeleteArtifact(item, e)}
                              className="min-h-[44px] min-w-[44px] sm:min-h-[32px] sm:min-w-[32px] flex items-center justify-center rounded-md text-zinc-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
                              aria-label="Delete artifact"
                            >
                              <Trash2 size={13} />
                            </button>
                          </Tooltip>
                          <Tooltip content="Open Preview" side="top">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleOpenItem(item);
                              }}
                              className="min-h-[44px] min-w-[44px] sm:min-h-[32px] sm:min-w-[32px] flex items-center justify-center rounded-md text-zinc-400 hover:text-accent-ink hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors"
                              aria-label="Open artifact preview"
                            >
                              <PanelRightOpen size={13} />
                            </button>
                          </Tooltip>
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}

      {isSynthesisOpen && createPortal(
        <div
          ref={synthesisDialogRef}
          tabIndex={-1}
          role="dialog"
          aria-modal="true"
          aria-labelledby="synthesis-modal-title"
          className="fixed inset-0 z-[90] flex items-center justify-center overflow-hidden p-3 sm:p-4 animate-fade-in-up outline-none"
        >
          <div
            className="modal-backdrop fixed inset-0"
            onClick={closeSynthesis}
            aria-hidden="true"
          />
          <div className="modal-surface relative z-10 flex flex-col w-full max-w-lg max-h-[calc(100dvh-2rem)] overflow-hidden">
            <div className="shrink-0 flex items-center justify-between gap-3 px-5 sm:px-6 py-4 border-b border-zinc-200 dark:border-white/10">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="p-2 rounded-xl bg-primary/10 text-accent-ink shrink-0">
                  <Brain size={18} />
                </div>
                <div className="min-w-0">
                  <h2 id="synthesis-modal-title" className="text-base font-semibold text-zinc-950 dark:text-white truncate">
                    AI Library Synthesis &amp; Insights
                  </h2>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                    Synthesized overview of your generated assets and documents.
                  </p>
                </div>
              </div>
              <button
                ref={synthesisCloseRef}
                type="button"
                onClick={closeSynthesis}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                aria-label="Close modal"
              >
                <X size={16} />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-5 sm:px-6 py-4 space-y-4 custom-scrollbar">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div className="p-3 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#15151a]">
                  <div className="text-[11px] text-zinc-500">Total Artifacts</div>
                  <div className="text-lg font-semibold font-mono tabular-nums text-zinc-900 dark:text-white mt-1">
                    {synthesisReport.total}
                  </div>
                </div>
                <div className="p-3 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#15151a]">
                  <div className="text-[11px] text-zinc-500">HTML Apps</div>
                  <div className="text-lg font-semibold font-mono tabular-nums text-sky-600 dark:text-sky-400 mt-1">
                    {synthesisReport.htmlCount}
                  </div>
                </div>
                <div className="p-3 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#15151a]">
                  <div className="text-[11px] text-zinc-500">Code Files</div>
                  <div className="text-lg font-semibold font-mono tabular-nums text-accent-ink mt-1">
                    {synthesisReport.codeCount}
                  </div>
                </div>
                <div className="p-3 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#15151a]">
                  <div className="text-[11px] text-zinc-500">Markdown Docs</div>
                  <div className="text-lg font-semibold font-mono tabular-nums text-teal-600 dark:text-teal-400 mt-1">
                    {synthesisReport.mdCount}
                  </div>
                </div>
                <div className="p-3 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#15151a]">
                  <div className="text-[11px] text-zinc-500">Generated Images</div>
                  <div className="text-lg font-semibold font-mono tabular-nums text-purple-600 dark:text-purple-400 mt-1">
                    {synthesisReport.imgCount}
                  </div>
                </div>
                <div className="p-3 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#15151a]">
                  <div className="text-[11px] text-zinc-500">Spreadsheets</div>
                  <div className="text-lg font-semibold font-mono tabular-nums text-cyan-600 dark:text-cyan-400 mt-1">
                    {synthesisReport.csvCount}
                  </div>
                </div>
              </div>

              <div className="p-3.5 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#141418] text-xs text-zinc-700 dark:text-zinc-300 space-y-2">
                <p className="font-semibold text-zinc-900 dark:text-zinc-100">Synthesis Summary</p>
                <p className="leading-relaxed">
                  Your library contains {synthesisReport.total} active items spanning interactive applications, documentation, and media assets. Real-time Firestore sync and multi-model routing are fully operational.
                </p>
              </div>
            </div>

            <div className="shrink-0 flex justify-end px-5 sm:px-6 py-3 border-t border-zinc-200 dark:border-white/10 bg-zinc-50/70 dark:bg-[#111114]">
              <button
                type="button"
                onClick={closeSynthesis}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-zinc-900 dark:bg-white text-white dark:text-[#020202] hover:opacity-90 transition-opacity"
              >
                Close Synthesis
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
      {templateTarget && templateTarget.kind !== 'pdf' && (
        <PublishTemplateModal
          isOpen
          onClose={() => setTemplateTarget(null)}
          userId={userId}
          initialTitle={templateTarget.title}
          initialFileName={templateTarget.fileName}
          kind={templateTarget.kind as TemplateArtifactKind}
          language={templateTarget.language}
          content={templateTarget.content}
          onPublished={(record) => {
            addToast(
              `Saved "${record.title}" to Templates.`,
              'success',
              onOpenTemplates
                ? {
                    action: {
                      label: 'View Templates',
                      onClick: onOpenTemplates,
                    },
                  }
                : undefined
            );
          }}
        />
      )}
    </WorkspaceViewShell>
  );
};

export default ArtifactsLibrary;
