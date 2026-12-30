import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import clsx from 'clsx';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  Search,
  X,
  Eye,
  ArrowLeft,
  ArrowUpRight,
  BarChart3,
  Braces,
  FileSpreadsheet,
  FileText,
  FileCode2,
  TerminalSquare,
  TrendingUp,
  CheckSquare,
  LayoutGrid,
  Globe,
  Lock,
  Trash2,
  Shapes,
  Sparkles,
  Folder,
  RefreshCw,
  Code2,
  Copy,
  Check,
  Download,
  Pencil,
  Star,
  CopyPlus,
} from 'lucide-react';
import { ARTIFACT_TEMPLATES } from '../data/artifactTemplates';
import {
  EXTENDED_TEMPLATE_CATEGORIES,
  deleteUserTemplate,
  getCachedPublicTemplates,
  getCachedUserTemplates,
  getTemplateCategoryLabel,
  loadPublicTemplates,
  loadUserTemplates,
  toggleTemplateVisibility,
  type ExtendedTemplateCategory,
  type PublicTemplateRecord,
  type TemplateArtifactKind,
  type TemplateVisibility,
  type UserTemplateRecord,
} from '../services/templateService';
import { parseCSV } from '../utils/textUtils';
import {
  LIBRARY_SORT_OPTIONS,
  loadLibraryFavorites,
  saveLibraryFavorites,
  sortLibraryItems,
  toggleFavoriteId,
  type LibrarySortMode,
} from '../utils/libraryPreferences';
import { useToast } from '../contexts/ToastContext';
import { useConfirm } from '../contexts/ConfirmationContext';
import { useClipboard } from '../hooks/useClipboard';
import ArtifactPreview from './ArtifactPreview';
import ArtifactCardPreview from './ArtifactCardPreview';
import WorkspaceViewShell from './WorkspaceViewShell';
import Tooltip from './Tooltip';
import IconTabBar from './IconTabBar';
import PublishTemplateModal from './PublishTemplateModal';
import { MarkdownRenderers } from './MarkdownRenderers';
import { useWorkspaceLayout } from '../contexts/WorkspaceLayoutContext';
import { useIsMobile, useIsShortViewport } from '../hooks/useIsMobile';
import { parseArtifactManifest } from '../utils/artifactManifestUtils';
import {
  getTemplateFormatLabel,
  isTemplatePreviewable,
  isTemplateRunnablePreview,
  matchesTemplateFormatFilter,
  type TemplateFormatFilter,
} from '../utils/templateFormatUtils';

export type TemplateScope = 'all' | 'favorites' | 'builtin' | 'mine' | 'community';

const FORMAT_FILTER_OPTIONS: { id: TemplateFormatFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'html', label: 'HTML' },
  { id: 'mini-app', label: 'Mini-App' },
];

export interface LoadableTemplate {
  id: string;
  title: string;
  category: ExtendedTemplateCategory;
  categoryLabel: string;
  fileName: string;
  summary: string;
  followUpHint: string;
  kind: TemplateArtifactKind;
  language: string;
  content: string;
  source: 'builtin' | 'mine' | 'community';
  visibility?: TemplateVisibility;
  isOwnedByCurrentUser?: boolean;
  userTemplateRecord?: UserTemplateRecord;
  updatedAt?: number;
}

interface TemplateLibraryViewProps {
  userId?: string;
  onLoadTemplate: (template: LoadableTemplate) => void;
  isSidebarCollapsed?: boolean;
}

const TEMPLATE_ICONS: Record<string, React.ElementType> = {
  'kpi-revenue-dashboard': BarChart3,
  'json-explorer': Braces,
  'csv-cleaner-pivot': FileSpreadsheet,
  'api-workbench': TerminalSquare,
  'unit-economics-calc': TrendingUp,
  'sprint-planner': CheckSquare,
};

function iconForKind(kind: TemplateArtifactKind, id: string): React.ElementType {
  if (TEMPLATE_ICONS[id]) return TEMPLATE_ICONS[id];
  switch (kind) {
    case 'html':
      return BarChart3;
    case 'svg':
      return Shapes;
    case 'csv':
      return FileSpreadsheet;
    case 'markdown':
      return FileText;
    case 'code':
    default:
      return FileCode2;
  }
}

const TemplateLibraryView: React.FC<TemplateLibraryViewProps> = ({
  userId,
  onLoadTemplate,
  isSidebarCollapsed = false,
}) => {
  const { addToast } = useToast();
  const confirm = useConfirm();
  const { isCompact, isMedium, isWide } = useWorkspaceLayout();
  const isMobile = useIsMobile();
  const isShortViewport = useIsShortViewport();
  const { isCopied, copyToClipboard } = useClipboard();
  const codeRef = useRef<HTMLElement>(null);

  const [scope, setScope] = useState<TemplateScope>('all');
  const [formatFilter, setFormatFilter] = useState<TemplateFormatFilter>('all');
  const [category, setCategory] = useState<'all' | ExtendedTemplateCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortMode, setSortMode] = useState<LibrarySortMode>('newest');
  const [favoriteIds, setFavoriteIds] = useState<Set<string>>(() =>
    loadLibraryFavorites('templates', userId)
  );
  const [previewTemplate, setPreviewTemplate] = useState<LoadableTemplate | null>(null);
  const [previewMode, setPreviewMode] = useState<'preview' | 'code'>('preview');
  const [activeManifestPath, setActiveManifestPath] = useState<string | null>(null);
  const [editingTemplate, setEditingTemplate] = useState<UserTemplateRecord | null>(null);
  const [forkTemplate, setForkTemplate] = useState<LoadableTemplate | null>(null);

  const [userTemplates, setUserTemplates] = useState<UserTemplateRecord[]>(() =>
    getCachedUserTemplates(userId)
  );
  const [publicTemplates, setPublicTemplates] = useState<PublicTemplateRecord[]>(() =>
    getCachedPublicTemplates()
  );
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [mutatingId, setMutatingId] = useState<string | null>(null);

  useEffect(() => {
    setFavoriteIds(loadLibraryFavorites('templates', userId));
  }, [userId]);

  const previewManifest = useMemo(() => {
    if (!previewTemplate) return null;
    return parseArtifactManifest(
      previewTemplate.content,
      previewTemplate.language,
      previewTemplate.fileName
    );
  }, [previewTemplate]);

  const resolvedPreviewManifestPath = useMemo(() => {
    if (!previewManifest) return null;
    if (activeManifestPath === '__raw__') return '__raw__';
    if (activeManifestPath && previewManifest.files.some((f) => f.path === activeManifestPath)) {
      return activeManifestPath;
    }
    return previewManifest.entry;
  }, [previewManifest, activeManifestPath]);

  const activePreviewManifestFile = useMemo(() => {
    if (!previewManifest || !resolvedPreviewManifestPath || resolvedPreviewManifestPath === '__raw__') {
      return null;
    }
    return previewManifest.files.find((f) => f.path === resolvedPreviewManifestPath) || null;
  }, [previewManifest, resolvedPreviewManifestPath]);

  useEffect(() => {
    if (previewTemplate && previewMode === 'code' && codeRef.current && (window as any).Prism) {
      (window as any).Prism.highlightElement(codeRef.current);
    }
  }, [previewTemplate, previewMode, resolvedPreviewManifestPath, activePreviewManifestFile]);

  const openPreview = useCallback((template: LoadableTemplate) => {
    setPreviewTemplate(template);
    const parsed = parseArtifactManifest(template.content, template.language, template.fileName);
    setActiveManifestPath(parsed ? parsed.entry : null);
    setPreviewMode(isTemplatePreviewable(template) ? 'preview' : 'code');
  }, []);

  const handleToggleFavorite = useCallback(
    (id: string) => {
      setFavoriteIds((prev) => {
        const next = toggleFavoriteId(prev, id);
        saveLibraryFavorites('templates', next, userId);
        return next;
      });
    },
    [userId]
  );

  const handleDownloadTemplate = useCallback((tpl: LoadableTemplate) => {
    const blob = new Blob([tpl.content], { type: 'text/plain;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = tpl.fileName || `${tpl.title}.txt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }, []);

  const refreshTemplates = useCallback(async () => {
    setIsRefreshing(true);
    try {
      const [mine, pub] = await Promise.all([
        userId ? loadUserTemplates(userId) : Promise.resolve([]),
        loadPublicTemplates(),
      ]);
      setUserTemplates(mine);
      setPublicTemplates(pub);
    } finally {
      setIsRefreshing(false);
    }
  }, [userId]);

  useEffect(() => {
    setUserTemplates(getCachedUserTemplates(userId));
    setPublicTemplates(getCachedPublicTemplates());
    void refreshTemplates();
  }, [userId, refreshTemplates]);

  const builtInItems = useMemo<LoadableTemplate[]>(
    () =>
      ARTIFACT_TEMPLATES.map((t) => ({
        id: t.id,
        title: t.title,
        category: t.category,
        categoryLabel: t.categoryLabel,
        fileName: t.fileName,
        summary: t.summary,
        followUpHint: t.followUpHint,
        kind: t.kind || 'html',
        language: t.language || (t.kind === 'code' ? 'json' : 'html'),
        content: t.html,
        source: 'builtin',
        isOwnedByCurrentUser: false,
      })),
    []
  );

  const userItems = useMemo<LoadableTemplate[]>(
    () =>
      userTemplates.map((t) => ({
        id: t.id,
        title: t.title,
        category: t.category,
        categoryLabel: getTemplateCategoryLabel(t.category),
        fileName: t.fileName,
        summary: t.summary || `Saved ${t.kind.toUpperCase()} template (${t.fileName}).`,
        followUpHint: t.followUpHint || `Customize ${t.fileName} to match your needs.`,
        kind: t.kind,
        language: t.language,
        content: t.content,
        source: 'mine',
        visibility: t.visibility,
        isOwnedByCurrentUser: true,
        userTemplateRecord: t,
        updatedAt: t.updatedAt,
      })),
    [userTemplates]
  );

  const userByPublicId = useMemo(() => {
    const map = new Map<string, UserTemplateRecord>();
    for (const rec of userTemplates) {
      if (rec.publicTemplateId) map.set(rec.publicTemplateId, rec);
    }
    return map;
  }, [userTemplates]);

  const communityItems = useMemo<LoadableTemplate[]>(
    () =>
      publicTemplates.map((t) => {
        const ownedRecord = userByPublicId.get(t.id);
        const isOwned = Boolean(ownedRecord) || (Boolean(userId) && t.ownerId === userId);
        return {
          id: `pub:${t.id}`,
          title: t.title,
          category: t.category,
          categoryLabel: getTemplateCategoryLabel(t.category),
          fileName: t.fileName,
          summary: t.summary || `Shared ${t.kind.toUpperCase()} community template.`,
          followUpHint: t.followUpHint || `Customize ${t.fileName} to match your needs.`,
          kind: t.kind,
          language: t.language,
          content: t.content,
          source: 'community',
          visibility: 'public',
          isOwnedByCurrentUser: isOwned,
          userTemplateRecord: ownedRecord,
          updatedAt: t.updatedAt,
        };
      }),
    [publicTemplates, userByPublicId, userId]
  );

  const allUniqueItems = useMemo<LoadableTemplate[]>(() => {
    const ownedPublicIds = new Set(
      userTemplates.map((t) => t.publicTemplateId).filter((id): id is string => Boolean(id))
    );
    const nonDuplicateCommunity = communityItems.filter(
      (item) => !ownedPublicIds.has(item.id.replace(/^pub:/, ''))
    );
    return [...userItems, ...nonDuplicateCommunity, ...builtInItems];
  }, [userItems, communityItems, builtInItems, userTemplates]);

  const favoriteItems = useMemo(
    () => allUniqueItems.filter((item) => favoriteIds.has(item.id)),
    [allUniqueItems, favoriteIds]
  );

  const scopedTemplates = useMemo(() => {
    if (scope === 'favorites') return favoriteItems;
    if (scope === 'builtin') return builtInItems;
    if (scope === 'mine') return userItems;
    if (scope === 'community') return communityItems;
    return allUniqueItems;
  }, [scope, favoriteItems, builtInItems, userItems, communityItems, allUniqueItems]);

  const formatScopedTemplates = useMemo(
    () => scopedTemplates.filter((item) => matchesTemplateFormatFilter(item, formatFilter)),
    [scopedTemplates, formatFilter]
  );

  const filteredTemplates = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const matched = formatScopedTemplates.filter((item) => {
      if (category !== 'all' && item.category !== category) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.summary.toLowerCase().includes(q) ||
        item.categoryLabel.toLowerCase().includes(q) ||
        item.fileName.toLowerCase().includes(q) ||
        item.language.toLowerCase().includes(q) ||
        item.kind.toLowerCase().includes(q) ||
        getTemplateFormatLabel(item).toLowerCase().includes(q)
      );
    });
    return sortLibraryItems(
      matched.map((item) => ({ ...item, timestamp: item.updatedAt ?? 0 })),
      sortMode,
      favoriteIds
    );
  }, [formatScopedTemplates, category, searchQuery, sortMode, favoriteIds]);

  const handleToggleVisibility = useCallback(
    async (template: LoadableTemplate) => {
      const record = template.userTemplateRecord;
      if (!record) return;
      const nextVis: TemplateVisibility = record.visibility === 'public' ? 'private' : 'public';
      setMutatingId(template.id);
      try {
        const updated = await toggleTemplateVisibility(record, nextVis);
        setUserTemplates((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
        setPublicTemplates(getCachedPublicTemplates());
        if (previewTemplate && previewTemplate.userTemplateRecord?.id === updated.id) {
          setPreviewTemplate({
            ...previewTemplate,
            visibility: updated.visibility,
            userTemplateRecord: updated,
          });
        }
        addToast(
          nextVis === 'public'
            ? `"${record.title}" is now shared with the community.`
            : `"${record.title}" is now private.`,
          'success'
        );
      } catch (err) {
        addToast(err instanceof Error ? err.message : 'Could not update visibility.', 'error');
      } finally {
        setMutatingId(null);
      }
    },
    [addToast, previewTemplate]
  );

  const handleDeleteTemplate = useCallback(
    (template: LoadableTemplate) => {
      const record = template.userTemplateRecord;
      if (!record) return;
      void confirm({
        title: 'Delete template?',
        message:
          record.visibility === 'public'
            ? `This deletes "${record.title}" from your personal library and removes it from the public community catalog.`
            : `This permanently deletes "${record.title}" from your personal templates.`,
        confirmLabel: 'Delete',
        variant: 'danger',
        onConfirm: async () => {
          setMutatingId(template.id);
          try {
            await deleteUserTemplate(record);
            setUserTemplates((prev) => prev.filter((t) => t.id !== record.id));
            setPublicTemplates(getCachedPublicTemplates());
            if (previewTemplate?.userTemplateRecord?.id === record.id) {
              setPreviewTemplate(null);
            }
            addToast(`Deleted "${record.title}"`, 'success');
          } catch (err) {
            addToast(err instanceof Error ? err.message : 'Could not delete template.', 'error');
          } finally {
            setMutatingId(null);
          }
        },
      });
    },
    [confirm, addToast, previewTemplate]
  );

  const renderCodeBody = (tpl: LoadableTemplate) => {
    const manifest = parseArtifactManifest(tpl.content, tpl.language, tpl.fileName);
    const activePath = manifest
      ? resolvedPreviewManifestPath === '__raw__'
        ? '__raw__'
        : resolvedPreviewManifestPath && manifest.files.some((f) => f.path === resolvedPreviewManifestPath)
          ? resolvedPreviewManifestPath
          : manifest.entry
      : null;
    const activeFile = manifest && activePath && activePath !== '__raw__'
      ? manifest.files.find((f) => f.path === activePath) || null
      : null;
    const codeText = activeFile ? activeFile.content : tpl.content;
    const codeLang = activeFile
      ? activeFile.language
      : activePath === '__raw__'
        ? 'json'
        : tpl.language || 'text';

    return (
      <div className="h-full flex flex-col dark-code-surface bg-[#111114] text-zinc-100 overflow-hidden">
        {manifest && (
          <div
            role="tablist"
            aria-label="Template manifest files"
            className="shrink-0 flex items-center gap-0.5 overflow-x-auto bg-[#1b1b1f] border-b border-white/10 px-2 custom-scrollbar"
          >
            {manifest.files.map((file) => {
              const isActive = activePath === file.path;
              const isEntry = file.path === manifest.entry;
              return (
                <button
                  key={file.path}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setActiveManifestPath(file.path)}
                  title={isEntry ? `${file.path} (entry)` : file.path}
                  className={clsx(
                    'min-h-[44px] sm:min-h-[36px] px-3 inline-flex items-center gap-1.5 text-xs font-mono whitespace-nowrap shrink-0 border-b-2 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary',
                    isActive
                      ? 'border-primary bg-primary/15 text-white font-medium'
                      : 'border-transparent text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.05]'
                  )}
                >
                  <span>{file.path}</span>
                  {isEntry && <span className="sr-only"> (entry)</span>}
                </button>
              );
            })}
            <button
              type="button"
              role="tab"
              aria-selected={activePath === '__raw__'}
              onClick={() => setActiveManifestPath('__raw__')}
              className={clsx(
                'min-h-[44px] sm:min-h-[36px] px-3 inline-flex items-center gap-1.5 text-xs font-mono whitespace-nowrap shrink-0 border-b-2 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary',
                activePath === '__raw__'
                  ? 'border-primary bg-primary/15 text-white font-medium'
                  : 'border-transparent text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.05]'
              )}
            >
              Raw JSON
            </button>
          </div>
        )}
        <div className="flex-1 min-h-0 overflow-auto custom-scrollbar p-5 sm:p-6">
          <pre className="!bg-transparent !m-0 font-mono text-xs sm:text-[13px] leading-relaxed whitespace-pre-wrap break-words">
            <code ref={codeRef} className={`language-${codeLang}`}>
              {codeText}
            </code>
          </pre>
        </div>
      </div>
    );
  };

  const renderPreviewBody = (tpl: LoadableTemplate) => {
    if (previewMode === 'code' || !isTemplatePreviewable(tpl)) {
      return renderCodeBody(tpl);
    }

    if (isTemplateRunnablePreview(tpl)) {
      return (
        <ArtifactPreview
          code={tpl.content}
          language={tpl.language || (tpl.kind === 'svg' ? 'svg' : 'html')}
          fileName={tpl.fileName}
          fullHeight
        />
      );
    }

    if (tpl.kind === 'markdown') {
      return (
        <div
          className="h-full overflow-y-auto custom-scrollbar"
          role="region"
          aria-label="Scrollable Markdown template preview"
          tabIndex={0}
        >
          <article className="max-w-3xl mx-auto px-6 sm:px-8 py-7 text-[15px] leading-7 text-zinc-800 dark:text-zinc-200 [&>*:first-child]:mt-0">
            <ReactMarkdown remarkPlugins={[remarkGfm]} components={MarkdownRenderers}>
              {tpl.content}
            </ReactMarkdown>
          </article>
        </div>
      );
    }

    if (tpl.kind === 'csv') {
      const rows = parseCSV(tpl.content);
      const headers = rows.length > 0 ? rows[0] : [];
      const body = rows.length > 1 ? rows.slice(1) : [];
      return (
        <div className="h-full overflow-auto custom-scrollbar" role="region" aria-label="Template CSV preview" tabIndex={0}>
          <table className="min-w-full text-left text-sm whitespace-nowrap">
            <thead className="bg-zinc-50 dark:bg-white/5 sticky top-0 z-10">
              <tr>
                {headers.map((header, i) => (
                  <th
                    key={i}
                    scope="col"
                    className="px-4 py-2 font-semibold text-zinc-900 dark:text-zinc-100 text-xs uppercase tracking-wide border-b border-zinc-200 dark:border-white/10"
                  >
                    {header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-white/5 font-mono text-[13px]">
              {body.map((row, rIdx) => (
                <tr key={rIdx} className="hover:bg-zinc-50/50 dark:hover:bg-white/5">
                  {row.map((cell, cIdx) => (
                    <td
                      key={cIdx}
                      className="px-4 py-2 text-zinc-600 dark:text-zinc-300 border-r border-zinc-100 dark:border-white/5 last:border-0"
                    >
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }

    return renderCodeBody(tpl);
  };

  const renderModals = () => (
    <>
      {editingTemplate && (
        <PublishTemplateModal
          isOpen={Boolean(editingTemplate)}
          onClose={() => setEditingTemplate(null)}
          userId={userId}
          editingTemplate={editingTemplate}
          initialTitle={editingTemplate.title}
          initialFileName={editingTemplate.fileName}
          kind={editingTemplate.kind}
          language={editingTemplate.language}
          content={editingTemplate.content}
          onUpdated={(updated) => {
            setUserTemplates((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
            setPublicTemplates(getCachedPublicTemplates());
            if (previewTemplate && previewTemplate.userTemplateRecord?.id === updated.id) {
              setPreviewTemplate({
                ...previewTemplate,
                title: updated.title,
                summary: updated.summary || `Saved ${updated.kind.toUpperCase()} template (${updated.fileName}).`,
                followUpHint: updated.followUpHint,
                category: updated.category,
                categoryLabel: getTemplateCategoryLabel(updated.category),
                fileName: updated.fileName,
                kind: updated.kind,
                language: updated.language,
                content: updated.content,
                updatedAt: updated.updatedAt,
                userTemplateRecord: updated,
              });
            }
            addToast(`Updated "${updated.title}"`, 'success');
          }}
        />
      )}
      {forkTemplate && (
        <PublishTemplateModal
          isOpen={Boolean(forkTemplate)}
          onClose={() => setForkTemplate(null)}
          userId={userId}
          modeLabel="Duplicate to My Templates"
          initialTitle={`${forkTemplate.title} Copy`}
          initialFileName={forkTemplate.fileName}
          initialSummary={forkTemplate.summary}
          initialFollowUpHint={forkTemplate.followUpHint}
          initialCategory={forkTemplate.category}
          kind={forkTemplate.kind}
          language={forkTemplate.language}
          content={forkTemplate.content}
          onPublished={(record) => {
            setUserTemplates((prev) => [record, ...prev.filter((t) => t.id !== record.id)]);
            setPublicTemplates(getCachedPublicTemplates());
            addToast(`Saved "${record.title}" to My Templates`, 'success');
          }}
        />
      )}
    </>
  );

  if (previewTemplate) {
    const canManage = Boolean(previewTemplate.isOwnedByCurrentUser && previewTemplate.userTemplateRecord);
    const isPublic = previewTemplate.visibility === 'public';
    const isBusy = mutatingId === previewTemplate.id;
    const isFav = favoriteIds.has(previewTemplate.id);
    const hasPreviewTab = isTemplatePreviewable(previewTemplate);
    const formatLabel = getTemplateFormatLabel(previewTemplate);

    return (
      <>
      <WorkspaceViewShell
        title={previewTemplate.title}
        subtitle={`${previewTemplate.categoryLabel} · ${formatLabel} · ${previewTemplate.fileName}`}
        isSidebarCollapsed={isSidebarCollapsed}
        fullBleedBody
        fixedHeightBodyOnMobile
        mobileActions={[
          {
            id: 'tpl-back',
            label: 'All templates',
            icon: ArrowLeft,
            onSelect: () => setPreviewTemplate(null),
          },
          {
            id: 'tpl-load',
            label: 'Load into chat',
            icon: ArrowUpRight,
            onSelect: () => onLoadTemplate(previewTemplate),
          },
          ...(hasPreviewTab
            ? [
                {
                  id: 'tpl-view-preview',
                  label: 'Preview',
                  icon: Eye,
                  checked: previewMode === 'preview',
                  dividerBefore: true,
                  sectionLabel: 'View Mode',
                  onSelect: () => setPreviewMode('preview'),
                },
                {
                  id: 'tpl-view-code',
                  label: 'Code',
                  icon: Code2,
                  checked: previewMode === 'code',
                  onSelect: () => setPreviewMode('code'),
                },
              ]
            : []),
          {
            id: 'tpl-copy',
            label: isCopied ? 'Copied' : 'Copy source',
            icon: isCopied ? Check : Copy,
            dividerBefore: true,
            onSelect: () => copyToClipboard(previewTemplate.content),
          },
          {
            id: 'tpl-download',
            label: 'Download file',
            icon: Download,
            onSelect: () => handleDownloadTemplate(previewTemplate),
          },
          {
            id: 'tpl-fav',
            label: isFav ? 'Remove favorite' : 'Favorite template',
            icon: Star,
            checked: isFav,
            onSelect: () => handleToggleFavorite(previewTemplate.id),
          },
          ...(canManage
            ? [
                {
                  id: 'tpl-edit',
                  label: 'Edit template',
                  icon: Pencil,
                  dividerBefore: true,
                  onSelect: () => setEditingTemplate(previewTemplate.userTemplateRecord!),
                },
                {
                  id: 'tpl-visibility',
                  label: isPublic ? 'Make private' : 'Share publicly',
                  icon: isPublic ? Lock : Globe,
                  disabled: isBusy,
                  onSelect: () => void handleToggleVisibility(previewTemplate),
                },
                {
                  id: 'tpl-delete',
                  label: 'Delete template',
                  icon: Trash2,
                  destructive: true,
                  disabled: isBusy,
                  onSelect: () => handleDeleteTemplate(previewTemplate),
                },
              ]
            : [
                {
                  id: 'tpl-duplicate',
                  label: 'Duplicate to My Templates',
                  icon: CopyPlus,
                  dividerBefore: true,
                  onSelect: () => setForkTemplate(previewTemplate),
                },
              ]),
        ]}
        headerSubBar={
          isMobile ? undefined : (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center p-0.5 rounded-lg bg-zinc-100 dark:bg-white/[0.06] border border-zinc-200/80 dark:border-white/10">
              {hasPreviewTab && (
                <button
                  type="button"
                  onClick={() => setPreviewMode('preview')}
                  className={clsx(
                    'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors',
                    previewMode === 'preview'
                      ? 'bg-white dark:bg-[#27272c] text-zinc-950 dark:text-white shadow-sm'
                      : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                  )}
                >
                  <Eye size={13} aria-hidden="true" />
                  <span>Preview</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setPreviewMode('code')}
                className={clsx(
                  'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors',
                  previewMode === 'code' || !hasPreviewTab
                    ? 'bg-white dark:bg-[#27272c] text-zinc-950 dark:text-white shadow-sm'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                )}
              >
                <Code2 size={13} aria-hidden="true" />
                <span>Code</span>
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <Tooltip content={isCopied ? 'Copied' : 'Copy source'} side="bottom">
                <button
                  type="button"
                  onClick={() => copyToClipboard(previewTemplate.content)}
                  aria-label="Copy template source"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-white/10 hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors"
                >
                  {isCopied ? <Check size={13} className="text-emerald-500" /> : <Copy size={13} />}
                  {!isCompact && <span>{isCopied ? 'Copied' : 'Copy'}</span>}
                </button>
              </Tooltip>
              <Tooltip content="Download file" side="bottom">
                <button
                  type="button"
                  onClick={() => handleDownloadTemplate(previewTemplate)}
                  aria-label="Download template"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-white/10 hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors"
                >
                  <Download size={13} />
                  {!isCompact && <span>Download</span>}
                </button>
              </Tooltip>
            </div>
          </div>
          )
        }
        headerActions={
          <>
            <Tooltip content="All templates" side="bottom">
              <button
                type="button"
                onClick={() => setPreviewTemplate(null)}
                aria-label="All templates"
                className={clsx(
                  'inline-flex items-center justify-center gap-1.5 min-w-[44px] min-h-[44px] rounded-lg text-xs font-medium text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-white/10 hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors whitespace-nowrap shrink-0',
                  isCompact ? 'px-2.5 py-1.5' : 'lg:min-w-0 lg:min-h-0 px-2.5 sm:px-3 py-1.5'
                )}
              >
                <ArrowLeft size={14} aria-hidden="true" />
                {!isCompact && <span>{isWide ? 'All templates' : 'Back'}</span>}
              </button>
            </Tooltip>
            <Tooltip content={isFav ? 'Remove favorite' : 'Favorite template'} side="bottom">
              <button
                type="button"
                onClick={() => handleToggleFavorite(previewTemplate.id)}
                aria-label={isFav ? 'Remove template from favorites' : 'Add template to favorites'}
                aria-pressed={isFav}
                className={clsx(
                  'inline-flex items-center justify-center min-w-[44px] min-h-[44px] px-2.5 py-1.5 rounded-lg border transition-colors shrink-0',
                  !isCompact && 'lg:min-w-0 lg:min-h-0',
                  isFav
                    ? 'border-amber-400/40 bg-amber-500/10 text-amber-500'
                    : 'border-zinc-200 dark:border-white/10 text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-white/[0.06]'
                )}
              >
                <Star size={14} className={clsx(isFav && 'fill-current')} aria-hidden="true" />
              </button>
            </Tooltip>
            {canManage ? (
              <>
                <Tooltip content="Edit template" side="bottom">
                  <button
                    type="button"
                    onClick={() => setEditingTemplate(previewTemplate.userTemplateRecord!)}
                    aria-label="Edit template"
                    className={clsx(
                      'inline-flex items-center justify-center gap-1.5 min-w-[44px] min-h-[44px] rounded-lg text-xs font-medium text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-white/10 hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors whitespace-nowrap shrink-0',
                      isWide ? 'lg:min-w-0 lg:min-h-0 px-3 py-1.5' : 'lg:min-w-0 lg:min-h-0 px-2.5 py-1.5'
                    )}
                  >
                    <Pencil size={14} aria-hidden="true" />
                    {isWide && <span>Edit</span>}
                  </button>
                </Tooltip>
                <Tooltip content={isPublic ? 'Make private' : 'Share publicly'} side="bottom">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleToggleVisibility(previewTemplate)}
                    aria-label={isPublic ? 'Make template private' : 'Share template publicly'}
                    className={clsx(
                      'inline-flex items-center justify-center gap-1.5 min-w-[44px] min-h-[44px] rounded-lg text-xs font-medium text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-white/10 hover:bg-zinc-100 dark:hover:bg-white/[0.06] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0',
                      isWide ? 'lg:min-w-0 lg:min-h-0 px-3 py-1.5' : 'lg:min-w-0 lg:min-h-0 px-2.5 py-1.5'
                    )}
                  >
                    {isPublic ? <Lock size={14} aria-hidden="true" /> : <Globe size={14} aria-hidden="true" />}
                    {isWide && <span>{isPublic ? 'Make Private' : 'Make Public'}</span>}
                  </button>
                </Tooltip>
                <Tooltip content="Delete template" side="bottom">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleDeleteTemplate(previewTemplate)}
                    aria-label="Delete template"
                    className={clsx(
                      'inline-flex items-center justify-center min-w-[44px] min-h-[44px] px-2.5 py-1.5 rounded-lg text-xs font-medium text-red-600 dark:text-red-400 border border-red-200 dark:border-red-500/20 hover:bg-red-50 dark:hover:bg-red-500/10 disabled:opacity-50 transition-colors shrink-0',
                      !isCompact && 'lg:min-w-0 lg:min-h-0'
                    )}
                  >
                    <Trash2 size={14} aria-hidden="true" />
                  </button>
                </Tooltip>
              </>
            ) : (
              <Tooltip content="Duplicate to My Templates" side="bottom">
                <button
                  type="button"
                  onClick={() => setForkTemplate(previewTemplate)}
                  aria-label="Duplicate template to My Templates"
                  className={clsx(
                    'inline-flex items-center justify-center gap-1.5 min-w-[44px] min-h-[44px] rounded-lg text-xs font-medium text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-white/10 hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors whitespace-nowrap shrink-0',
                    isWide ? 'lg:min-w-0 lg:min-h-0 px-3 py-1.5' : 'lg:min-w-0 lg:min-h-0 px-2.5 py-1.5'
                  )}
                >
                  <CopyPlus size={14} aria-hidden="true" />
                  {isWide && <span>Duplicate</span>}
                </button>
              </Tooltip>
            )}
            <Tooltip content="Load into chat" side="bottom">
              <button
                type="button"
                onClick={() => onLoadTemplate(previewTemplate)}
                aria-label="Load into chat"
                className={clsx(
                  'inline-flex items-center justify-center gap-1.5 min-w-[44px] min-h-[44px] rounded-lg text-xs font-semibold bg-accent-solid hover:opacity-90 transition-opacity whitespace-nowrap shrink-0',
                  isCompact ? 'px-2.5 py-1.5' : 'lg:min-w-0 lg:min-h-0 px-3 py-1.5'
                )}
              >
                {!isCompact && <span>{isWide ? 'Load into chat' : 'Use'}</span>}
                <ArrowUpRight size={14} aria-hidden="true" />
              </button>
            </Tooltip>
          </>
        }
      >
        <div
          className={clsx(
            'flex-1 min-h-0 rounded-xl overflow-hidden border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114]',
            isShortViewport ? 'my-2 mx-3 sm:mx-5 lg:mx-6' : 'my-3 sm:my-4 mx-3.5 sm:mx-6 lg:mx-8'
          )}
        >
          {renderPreviewBody(previewTemplate)}
        </div>
      </WorkspaceViewShell>
      {renderModals()}
      </>
    );
  }

  const scopeOptions: Array<{
    id: TemplateScope;
    label: string;
    shortLabel: string;
    count: number;
    icon: React.ElementType;
  }> = [
    { id: 'all', label: 'All', shortLabel: 'All', count: allUniqueItems.length, icon: LayoutGrid },
    { id: 'favorites', label: 'Favorites', shortLabel: 'Favs', count: favoriteItems.length, icon: Star },
    { id: 'builtin', label: 'Built-in', shortLabel: 'Built-in', count: builtInItems.length, icon: Sparkles },
    { id: 'mine', label: 'My Templates', shortLabel: 'Mine', count: userItems.length, icon: Lock },
    { id: 'community', label: 'Community', shortLabel: 'Public', count: communityItems.length, icon: Globe },
  ];

  const categoryIconMap: Record<'all' | ExtendedTemplateCategory, React.ElementType> = {
    all: LayoutGrid,
    dashboards: BarChart3,
    'data-tools': FileSpreadsheet,
    documents: FileText,
    code: FileCode2,
    productivity: CheckSquare,
    finance: TrendingUp,
    other: Folder,
  };

  return (
    <WorkspaceViewShell
      title="Template Library"
      subtitle="Load built-in starters, your private templates, or community-shared artifacts directly into chat."
      isSidebarCollapsed={isSidebarCollapsed}
      mobileActions={[
        {
          id: 'templates-refresh',
          label: isRefreshing ? 'Refreshing…' : 'Refresh templates',
          icon: RefreshCw,
          disabled: isRefreshing,
          onSelect: () => void refreshTemplates(),
        },
      ]}
      headerActions={
        <Tooltip content="Refresh templates" side="bottom">
          <button
            type="button"
            onClick={() => void refreshTemplates()}
            disabled={isRefreshing}
            aria-label="Refresh templates"
            className={clsx(
              'inline-flex items-center justify-center gap-1.5 min-w-[44px] min-h-[44px] rounded-lg text-xs font-medium text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-white/10 hover:bg-zinc-100 dark:hover:bg-white/[0.06] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0',
              isCompact ? 'px-2.5 py-1.5' : 'sm:min-w-0 lg:min-h-0 px-2.5 sm:px-3 py-1.5'
            )}
          >
            <RefreshCw size={14} className={clsx(isRefreshing && 'animate-spin')} aria-hidden="true" />
            {!isCompact && <span className="hidden sm:inline">Refresh</span>}
          </button>
        </Tooltip>
      }
      headerSubBar={
        <div className={isShortViewport ? 'flex flex-col gap-2 min-w-0' : 'flex flex-col gap-2.5 min-w-0'}>
          <div
            className={clsx(
              'flex justify-between gap-2.5 min-w-0',
              isWide ? 'flex-row items-center' : 'flex-col'
            )}
          >
            <IconTabBar
              tabIdPrefix="template-scope"
              ariaLabel="Template sources"
              activeId={scope}
              onChange={setScope}
              items={scopeOptions}
            />

            <div className={clsx('flex items-center gap-2 min-w-0', isWide ? 'w-auto shrink-0' : 'w-full')}>
              <div className={clsx('relative flex-1 min-w-0', isWide && 'w-52 flex-initial')}>
                <Search
                  size={14}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400 pointer-events-none"
                />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search templates..."
                  aria-label="Search templates"
                  className="w-full bg-zinc-100 dark:bg-white/5 border border-zinc-200 dark:border-white/10 focus:bg-white dark:focus:bg-[#121215] focus:border-primary rounded-xl pl-9 pr-8 py-2 sm:py-1.5 text-sm text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 focus:outline-none transition-colors"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
                    aria-label="Clear search"
                  >
                    <X size={14} />
                  </button>
                )}
              </div>

              <select
                value={sortMode}
                onChange={(e) => setSortMode(e.target.value as LibrarySortMode)}
                aria-label="Sort templates"
                className="min-h-[40px] sm:min-h-0 bg-zinc-100 dark:bg-white/5 border border-zinc-200 dark:border-white/10 rounded-xl px-2.5 py-2 sm:py-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-200 focus:outline-none focus:border-primary shrink-0"
              >
                {LIBRARY_SORT_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
            <IconTabBar
              tabIdPrefix="template-tab"
              ariaLabel="Template categories"
              activeId={category}
              onChange={setCategory}
              items={EXTENDED_TEMPLATE_CATEGORIES.map((cat) => {
                const count =
                  cat.id === 'all'
                    ? formatScopedTemplates.length
                    : formatScopedTemplates.filter((t) => t.category === cat.id).length;
                return {
                  id: cat.id,
                  label: cat.label,
                  shortLabel: cat.shortLabel,
                  icon: categoryIconMap[cat.id],
                  count,
                  controlsId: `template-panel-${cat.id}`,
                };
              })}
            />

            <div
              role="group"
              aria-label="Filter templates by format"
              className="inline-flex items-center gap-0.5 p-1 rounded-lg bg-zinc-100 dark:bg-white/[0.06] border border-zinc-200/80 dark:border-white/10 shrink-0"
            >
              {FORMAT_FILTER_OPTIONS.map((opt) => {
                const isActive = formatFilter === opt.id;
                const count =
                  opt.id === 'all'
                    ? scopedTemplates.length
                    : scopedTemplates.filter((t) => matchesTemplateFormatFilter(t, opt.id)).length;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => setFormatFilter(opt.id)}
                    className={clsx(
                      'min-h-[36px] sm:min-h-0 px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary',
                      isActive
                        ? 'bg-white dark:bg-[#27272c] text-zinc-950 dark:text-white shadow-sm'
                        : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                    )}
                  >
                    <span>{opt.label}</span>
                    <span className="font-mono tabular-nums text-[11px] opacity-70">{count}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      }
    >
      <div
        role="tabpanel"
        id={`template-panel-${category}`}
        aria-labelledby={`template-tab-${category}`}
        tabIndex={0}
        className="outline-none"
      >
        <span role="status" aria-live="polite" aria-atomic="true" className="sr-only">
          {`Showing ${filteredTemplates.length} ${filteredTemplates.length === 1 ? 'template' : 'templates'}${searchQuery.trim() ? ` for ${searchQuery.trim()}` : ''}`}
        </span>
        {filteredTemplates.length === 0 ? (
          <div className="flex flex-col items-center justify-center text-center py-20 px-4">
            <p className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
              {searchQuery.trim()
                ? `No templates match "${searchQuery.trim()}"`
                : scope === 'mine'
                  ? 'You have not published any personal templates yet.'
                  : scope === 'community'
                    ? 'No community templates have been shared yet.'
                    : 'No templates in this category.'}
            </p>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1.5 max-w-sm">
              {scope === 'mine' && !searchQuery.trim()
                ? 'Open any editable artifact in chat and click Template to save it privately or share it publicly.'
                : 'Try adjusting your source filter, category, or search term.'}
            </p>
            {(category !== 'all' || formatFilter !== 'all' || searchQuery.trim() || scope !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  setScope('all');
                  setFormatFilter('all');
                  setCategory('all');
                  setSearchQuery('');
                }}
                className="mt-3 px-3.5 py-1.5 rounded-lg text-xs font-medium border border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors"
              >
                Reset filters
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
            {filteredTemplates.map((template) => {
              const canManage = Boolean(template.isOwnedByCurrentUser && template.userTemplateRecord);
              const isPublic = template.visibility === 'public';
              const isBusy = mutatingId === template.id;
              const visibilityLabel =
                template.source === 'builtin'
                  ? 'Built-in'
                  : isPublic
                    ? 'Public'
                    : 'Private';

              const isFav = favoriteIds.has(template.id);
              return (
                <article
                  key={template.id}
                  className="group min-w-0 flex flex-col rounded-xl bg-white dark:bg-[#111114] border border-zinc-200 dark:border-white/10 hover:border-zinc-300 dark:hover:border-white/20 overflow-hidden transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => openPreview(template)}
                    aria-label={`Preview ${template.title}`}
                    className="w-full text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
                  >
                    <ArtifactCardPreview
                      kind={template.kind}
                      content={template.content}
                      language={template.language}
                      fileName={template.fileName}
                      title={template.title}
                    />
                  </button>

                  <div className="p-4 flex flex-col flex-1 gap-2">
                    <div className="flex items-start justify-between gap-2 min-w-0">
                      <div className="min-w-0">
                        <h2 className="text-sm font-semibold text-zinc-950 dark:text-[#f3f4f7] truncate">
                          {template.title}
                        </h2>
                        <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate mt-0.5 tabular-nums">
                          {template.categoryLabel}
                          <span aria-hidden="true"> · </span>
                          <span className="font-medium text-zinc-700 dark:text-zinc-300">
                            {getTemplateFormatLabel(template)}
                          </span>
                          <span aria-hidden="true"> · </span>
                          <span
                            className={clsx(
                              template.source !== 'builtin' &&
                                (isPublic
                                  ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                                  : 'text-amber-700 dark:text-amber-400 font-medium')
                            )}
                          >
                            {visibilityLabel}
                          </span>
                        </p>
                      </div>
                      <Tooltip content={isFav ? 'Remove favorite' : 'Favorite'} side="top">
                        <button
                          type="button"
                          onClick={() => handleToggleFavorite(template.id)}
                          aria-label={isFav ? `Remove ${template.title} from favorites` : `Favorite ${template.title}`}
                          aria-pressed={isFav}
                          className={clsx(
                            'inline-flex items-center justify-center min-w-[30px] min-h-[30px] rounded-lg transition-colors shrink-0',
                            isFav
                              ? 'text-amber-500 hover:bg-amber-500/10'
                              : 'text-zinc-400 hover:text-amber-500 hover:bg-zinc-100 dark:hover:bg-white/[0.06]'
                          )}
                        >
                          <Star size={14} className={clsx(isFav && 'fill-current')} />
                        </button>
                      </Tooltip>
                    </div>

                    <p className="text-[13px] text-zinc-600 dark:text-zinc-300 leading-relaxed line-clamp-2">
                      {template.summary}
                    </p>

                    <div className="mt-auto pt-3 border-t border-zinc-200/70 dark:border-white/[0.06] flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-0.5">
                        {canManage ? (
                          <>
                            <Tooltip content="Edit template" side="top">
                              <button
                                type="button"
                                onClick={() => setEditingTemplate(template.userTemplateRecord!)}
                                aria-label={`Edit ${template.title}`}
                                className="inline-flex items-center justify-center min-w-[32px] min-h-[32px] rounded-lg text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors"
                              >
                                <Pencil size={14} />
                              </button>
                            </Tooltip>
                            <Tooltip content={isPublic ? 'Make private' : 'Share publicly'} side="top">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleToggleVisibility(template)}
                                aria-label={isPublic ? `Make ${template.title} private` : `Share ${template.title} publicly`}
                                className="inline-flex items-center justify-center min-w-[32px] min-h-[32px] rounded-lg text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-white/[0.06] disabled:opacity-40 transition-colors"
                              >
                                {isPublic ? <Lock size={14} /> : <Globe size={14} />}
                              </button>
                            </Tooltip>
                            <Tooltip content="Delete template" side="top">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleDeleteTemplate(template)}
                                aria-label={`Delete ${template.title}`}
                                className="inline-flex items-center justify-center min-w-[32px] min-h-[32px] rounded-lg text-zinc-500 dark:text-zinc-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10 disabled:opacity-40 transition-colors"
                              >
                                <Trash2 size={14} />
                              </button>
                            </Tooltip>
                          </>
                        ) : (
                          <Tooltip content="Duplicate to My Templates" side="top">
                            <button
                              type="button"
                              onClick={() => setForkTemplate(template)}
                              aria-label={`Duplicate ${template.title} to My Templates`}
                              className="inline-flex items-center justify-center min-w-[32px] min-h-[32px] rounded-lg text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors"
                            >
                              <CopyPlus size={14} />
                            </button>
                          </Tooltip>
                        )}
                      </div>
                      <div className="flex items-center gap-2 ml-auto">
                        <button
                          type="button"
                          onClick={() => openPreview(template)}
                          className="inline-flex items-center gap-1.5 min-h-[44px] lg:min-h-0 px-3 py-2 sm:py-1.5 rounded-lg text-xs font-medium text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-white/10 hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors whitespace-nowrap shrink-0"
                        >
                          <Eye size={13} />
                          <span>Preview</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onLoadTemplate(template)}
                          className="inline-flex items-center gap-1.5 min-h-[44px] lg:min-h-0 px-3.5 py-2 sm:py-1.5 rounded-lg text-xs font-semibold bg-accent-solid hover:opacity-90 transition-opacity whitespace-nowrap shrink-0"
                        >
                          <span>Load into chat</span>
                          <ArrowUpRight size={13} />
                        </button>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
      {EXTENDED_TEMPLATE_CATEGORIES.filter((cat) => cat.id !== category).map((cat) => (
        <div
          key={cat.id}
          role="tabpanel"
          id={`template-panel-${cat.id}`}
          aria-labelledby={`template-tab-${cat.id}`}
          hidden
        />
      ))}
      {renderModals()}
    </WorkspaceViewShell>
  );
};

export default TemplateLibraryView;
