import React, { useMemo, useState, useCallback } from 'react';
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
} from 'lucide-react';
import { Session } from '../types';
import { useArtifact } from '../contexts/ArtifactContext';
import {
  extractArtifactsFromSessions,
  LibraryArtifactItem,
  LibraryItemKind,
} from '../utils/artifactExtractor';
import { getFileExtensionForLanguage } from '../utils/fileUtils';
import Tooltip from './Tooltip';

interface ArtifactsLibraryProps {
  sessions: Session[];
  onJumpToSession: (sessionId: string) => void;
  onPreviewImage: (src: string) => void;
  onNewSession: () => void;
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
  sessions,
  onJumpToSession,
  onPreviewImage,
  onNewSession,
}) => {
  const { activeArtifact, openArtifact } = useArtifact();
  const [filter, setFilter] = useState<FilterKey>('all');
  const [search, setSearch] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const allItems = useMemo(() => extractArtifactsFromSessions(sessions), [sessions]);

  const counts = useMemo(() => {
    const map: Record<string, number> = { all: allItems.length };
    for (const item of allItems) {
      map[item.kind] = (map[item.kind] || 0) + 1;
    }
    return map;
  }, [allItems]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allItems.filter((item) => {
      if (filter !== 'all' && item.kind !== filter) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.sessionTitle.toLowerCase().includes(q) ||
        item.language.toLowerCase().includes(q) ||
        (item.kind !== 'image' && item.content.toLowerCase().includes(q))
      );
    });
  }, [allItems, filter, search]);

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

  return (
    <div className="flex-1 flex flex-col h-full bg-[#f3f4f7] dark:bg-[#020202] overflow-hidden">
      {/* Header */}
      <header className="shrink-0 px-5 sm:px-8 pt-14 md:pt-7 pb-5 border-b border-zinc-200 dark:border-white/5 bg-white/80 dark:bg-[#0a0a0a]/90 backdrop-blur-sm">
        <div className="max-w-6xl mx-auto">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-zinc-950 dark:text-[#f3f4f7]">
                Artifacts Library
              </h1>
              <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1">
                {allItems.length === 0
                  ? 'Every generated document, app, graphic, table, and image appears here.'
                  : `${allItems.length} generated ${allItems.length === 1 ? 'output' : 'outputs'} collected across your threads.`}
              </p>
            </div>

            <div className="relative w-full sm:w-64">
              <Search
                size={14}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400"
              />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search artifacts..."
                className="w-full bg-zinc-100 dark:bg-white/5 border border-zinc-200 dark:border-white/10 focus:bg-white dark:focus:bg-[#121212] focus:border-[#34d399] rounded-xl pl-9 pr-8 py-2 text-sm text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 focus:outline-none transition-colors"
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

          {/* Filter Bar */}
          <div className="flex items-center gap-1.5 mt-5 overflow-x-auto pb-1">
            {FILTERS.map((f) => {
              const count = counts[f.key] || 0;
              const isActive = filter === f.key;
              return (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => setFilter(f.key)}
                  className={clsx(
                    'flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors border',
                    isActive
                      ? 'bg-zinc-900 dark:bg-white text-white dark:text-[#020202] border-transparent'
                      : 'bg-transparent text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-white/10 hover:bg-zinc-100 dark:hover:bg-white/5'
                  )}
                >
                  <span>{f.label}</span>
                  <span
                    className={clsx(
                      'text-[10px] font-semibold',
                      isActive ? 'opacity-70' : 'text-zinc-400 dark:text-zinc-500'
                    )}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </header>

      {/* Content Grid */}
      <div className="flex-1 overflow-y-auto px-5 sm:px-8 py-6 custom-scrollbar">
        <div className="max-w-6xl mx-auto">
          {filteredItems.length === 0 ? (
            <div className="flex flex-col items-center justify-center text-center py-20 px-4">
              <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-[#34d399]/15 to-[#22d3ee]/15 border border-[#34d399]/20 flex items-center justify-center mb-4">
                <FolderOpen size={24} className="text-[#34d399]" />
              </div>
              <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                {allItems.length === 0 ? 'No artifacts yet' : 'No matching artifacts'}
              </h2>
              <p className="text-sm text-zinc-500 dark:text-zinc-400 max-w-sm mt-1.5">
                {allItems.length === 0
                  ? 'Ask WesAI to build an HTML page, SVG graphic, CSV dataset, Markdown doc, code snippet, or image—everything collects here automatically.'
                  : 'Try clearing your search or choosing a different category filter.'}
              </p>
              {allItems.length === 0 && (
                <button
                  type="button"
                  onClick={onNewSession}
                  className="mt-5 px-4 py-2 rounded-xl text-sm font-medium bg-gradient-to-r from-[#34d399] to-[#22d3ee] text-[#020202] hover:opacity-90 transition-opacity"
                >
                  Start a New Thread
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredItems.map((item) => {
                const meta = getKindMeta(item.kind);
                const Icon = meta.icon;
                const isSelected = activeArtifact?.id === item.id;
                const previewSnippet =
                  item.kind === 'image' ? '' : item.content.trim().slice(0, 220);

                return (
                  <article
                    key={item.id}
                    onClick={() => handleOpenItem(item)}
                    className={clsx(
                      'group flex flex-col rounded-2xl border bg-white dark:bg-[#0d0d0d] overflow-hidden cursor-pointer transition-all hover:shadow-md',
                      isSelected
                        ? 'border-[#34d399] ring-1 ring-[#34d399]/30'
                        : 'border-zinc-200 dark:border-white/10 hover:border-zinc-300 dark:hover:border-white/20'
                    )}
                  >
                    {/* Preview Area */}
                    <div className="h-36 w-full bg-zinc-50 dark:bg-[#141414] border-b border-zinc-200/80 dark:border-white/5 overflow-hidden relative">
                      {item.kind === 'image' ? (
                        <img
                          src={item.content}
                          alt={item.title}
                          loading="lazy"
                          className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                        />
                      ) : (
                        <pre className="p-3.5 text-[11px] leading-relaxed font-mono text-zinc-600 dark:text-zinc-400 whitespace-pre-wrap break-words overflow-hidden h-full">
                          {previewSnippet}
                        </pre>
                      )}
                      <span
                        className={clsx(
                          'absolute top-2.5 right-2.5 px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase tracking-wider backdrop-blur-sm',
                          meta.badge
                        )}
                      >
                        {item.kind === 'code' ? item.language : meta.label}
                      </span>
                    </div>

                    {/* Details */}
                    <div className="p-3.5 flex flex-col gap-2.5 flex-1">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <div className={clsx('p-1.5 rounded-lg shrink-0 mt-0.5', meta.badge)}>
                          <Icon size={14} />
                        </div>
                        <div className="min-w-0 flex-1">
                          <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                            {item.title}
                          </h3>
                          <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
                            {formatRelativeDate(item.timestamp)}
                          </p>
                        </div>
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
                          {item.kind !== 'image' && (
                            <Tooltip content={copiedId === item.id ? 'Copied' : 'Copy'} side="top">
                              <button
                                type="button"
                                onClick={(e) => handleCopy(item, e)}
                                className="p-1.5 rounded-md text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors"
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
                              className="p-1.5 rounded-md text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors"
                              aria-label="Download artifact"
                            >
                              <Download size={13} />
                            </button>
                          </Tooltip>
                          <Tooltip content="Open Preview" side="top">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleOpenItem(item);
                              }}
                              className="p-1.5 rounded-md text-zinc-400 hover:text-emerald-600 dark:hover:text-[#34d399] hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors"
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
        </div>
      </div>
    </div>
  );
};

export default ArtifactsLibrary;
