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
  Link2,
  ExternalLink,
  RefreshCw,
  Loader2,
  AlertCircle,
  BookmarkPlus,
  BookmarkCheck,
  Wand2,
  FolderKanban,
} from 'lucide-react';
import { Session, Message, MessageType, Project } from '../types';
import { PROJECT_COLOR_META } from '../utils/projectUtils';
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
import { isPreviewableArtifact } from '../utils/sandboxUtils';
import Tooltip from './Tooltip';
import ArtifactCardPreview from './ArtifactCardPreview';
import WorkspaceViewShell from './WorkspaceViewShell';
import IconTabBar from './IconTabBar';
import { useDialogFocus } from '../hooks/useDialogFocus';
import PublishTemplateModal from './PublishTemplateModal';
import {
  USER_TEMPLATES_CHANGE_EVENT,
  getCachedUserTemplates,
  loadUserTemplates,
  updateUserTemplate,
  type TemplateArtifactKind,
  type UserTemplateRecord,
} from '../services/templateService';
import { hasPrivateArtifactTemplateDrift } from '../utils/templatePublishUtils';
import {
  LIBRARY_SORT_OPTIONS,
  loadLibraryFavorites,
  saveLibraryFavorites,
  sortLibraryItems,
  toggleFavoriteId,
  type LibrarySortMode,
} from '../utils/libraryPreferences';
import { computeLibraryInsights, formatByteSize } from '../utils/libraryInsights';
import {
  SHARED_ARTIFACTS_CHANGE_EVENT,
  listUserSharedArtifacts,
  revokeSharedArtifactById,
  type SharedArtifact,
} from '../services/sharedArtifactService';
import { buildShareUrl } from '../utils/sharedArtifactUtils';
import {
  downloadMultiFileAppZip,
  isMultiFileManifestArtifact,
} from '../utils/artifactZipUtils';
import {
  privateArtifactToArtifactItem,
  privateArtifactToLibraryItem,
  type LibraryDisplayArtifactItem,
  type PrivateArtifactKind,
  type PrivateArtifactRecord,
} from '../utils/privateArtifactUtils';
import {
  getCachedPrivateArtifacts,
  type SavePrivateArtifactInput,
} from '../services/privateArtifactService';
import { computeArtifactKey } from '../services/artifactVersionService';

interface ArtifactsLibraryProps {
  userId?: string;
  sessions: Session[];
  projects?: Project[];
  sessionActions: {
    setSessionMessages: (sessionId: string, messages: Message[]) => Promise<void>;
  };
  privateArtifacts?: PrivateArtifactRecord[];
  isPrivateArtifactsLoading?: boolean;
  onReloadPrivateArtifacts?: () => Promise<PrivateArtifactRecord[]>;
  onSavePrivateArtifact?: (input: SavePrivateArtifactInput) => Promise<PrivateArtifactRecord>;
  onAssignPrivateArtifactToProject?: (
    artifactId: string,
    projectId: string | null
  ) => Promise<PrivateArtifactRecord | null>;
  onDeletePrivateArtifact?: (artifactId: string) => Promise<void>;
  onUsePrivateArtifactInChat?: (record: PrivateArtifactRecord) => void;
  onJumpToSession: (sessionId: string) => void;
  onOpenProject?: (projectId: string) => void;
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
  projects = [],
  sessionActions,
  privateArtifacts,
  isPrivateArtifactsLoading = false,
  onReloadPrivateArtifacts,
  onSavePrivateArtifact,
  onAssignPrivateArtifactToProject,
  onDeletePrivateArtifact,
  onUsePrivateArtifactInChat,
  onJumpToSession,
  onOpenProject,
  onPreviewImage,
  onNewSession,
  onOpenTemplates,
  isSidebarCollapsed = false,
}) => {
  const { activeArtifact, openArtifact } = useArtifact();
  const { isCompact, isMedium, isWide } = useWorkspaceLayout();
  const confirm = useConfirm();
  const { addToast } = useToast();
  const [filter, setFilter] = useState<FilterKey>('all');
  const [projectFilter, setProjectFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [sortMode, setSortMode] = useState<LibrarySortMode>('newest');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [favoriteIds, setFavoriteIds] = useState<Set<string>>(() =>
    loadLibraryFavorites('artifacts', userId)
  );
  const [templateTarget, setTemplateTarget] = useState<LibraryDisplayArtifactItem | null>(null);
  const [savingPrivateId, setSavingPrivateId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'saved' | 'chats' | 'links'>(() => {
    const hasPrivate =
      (privateArtifacts?.length ?? 0) > 0 || getCachedPrivateArtifacts(userId).length > 0;
    const hasSessionArtifacts = extractArtifactsFromSessions(sessions).length > 0;
    if (hasPrivate || !hasSessionArtifacts) return 'saved';
    return 'chats';
  });
  const [sharedLinks, setSharedLinks] = useState<SharedArtifact[]>([]);
  const [sharedLinksLoaded, setSharedLinksLoaded] = useState(false);
  const [sharedLinksLoading, setSharedLinksLoading] = useState(false);
  const [sharedLinksError, setSharedLinksError] = useState<string | null>(null);
  const [sharedSearch, setSharedSearch] = useState('');
  const [copiedLinkId, setCopiedLinkId] = useState<string | null>(null);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [userTemplates, setUserTemplates] = useState<UserTemplateRecord[]>(() =>
    getCachedUserTemplates(userId)
  );
  const [updatingTemplateArtifactId, setUpdatingTemplateArtifactId] = useState<string | null>(null);
  const [isSynthesisOpen, setIsSynthesisOpen] = useState(false);
  const synthesisDialogRef = useRef<HTMLDivElement>(null);
  const synthesisCloseRef = useRef<HTMLButtonElement>(null);
  const closeSynthesis = useCallback(() => setIsSynthesisOpen(false), []);

  useDialogFocus(isSynthesisOpen, synthesisDialogRef, closeSynthesis, synthesisCloseRef);

  useEffect(() => {
    setFavoriteIds(loadLibraryFavorites('artifacts', userId));
    setSharedLinks([]);
    setSharedLinksLoaded(false);
    setSharedLinksError(null);
    const cached = getCachedUserTemplates(userId);
    setUserTemplates(cached);
    if (userId && cached.length === 0) {
      void loadUserTemplates(userId)
        .then((loaded) => setUserTemplates(loaded))
        .catch(() => {});
    }
    const handleTemplatesChanged = () => setUserTemplates(getCachedUserTemplates(userId));
    window.addEventListener(USER_TEMPLATES_CHANGE_EVENT, handleTemplatesChanged);
    return () => window.removeEventListener(USER_TEMPLATES_CHANGE_EVENT, handleTemplatesChanged);
  }, [userId]);

  const loadSharedLinks = useCallback(async () => {
    setSharedLinksLoading(true);
    setSharedLinksError(null);
    try {
      const items = await listUserSharedArtifacts(userId);
      setSharedLinks(items);
      setSharedLinksLoaded(true);
    } catch (err) {
      setSharedLinksError(
        err instanceof Error ? err.message : 'Could not load shared links right now.'
      );
    } finally {
      setSharedLinksLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    if (activeTab === 'links' && !sharedLinksLoaded && !sharedLinksLoading) {
      void loadSharedLinks();
    }
  }, [activeTab, sharedLinksLoaded, sharedLinksLoading, loadSharedLinks]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleSharedChanged = () => {
      if (activeTab === 'links') {
        void loadSharedLinks();
      } else {
        setSharedLinksLoaded(false);
      }
    };
    window.addEventListener(SHARED_ARTIFACTS_CHANGE_EVENT, handleSharedChanged);
    return () => window.removeEventListener(SHARED_ARTIFACTS_CHANGE_EVENT, handleSharedChanged);
  }, [activeTab, loadSharedLinks]);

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

  const privateRecords = useMemo(() => privateArtifacts ?? [], [privateArtifacts]);
  const privateRecordById = useMemo(
    () => new Map(privateRecords.map((record) => [record.id, record])),
    [privateRecords]
  );
  const privateByArtifactKey = useMemo(() => {
    const map = new Map<string, PrivateArtifactRecord>();
    for (const record of privateRecords) {
      if (record.artifactKey && !map.has(record.artifactKey)) {
        map.set(record.artifactKey, record);
      }
    }
    return map;
  }, [privateRecords]);
  const userTemplateById = useMemo(
    () => new Map(userTemplates.map((tpl) => [tpl.id, tpl])),
    [userTemplates]
  );
  const sessionIdSet = useMemo(() => new Set(sessions.map((s) => s.id)), [sessions]);
  const projectById = useMemo(
    () => new Map(projects.map((p) => [p.id, p])),
    [projects]
  );
  const sessionProjectById = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of sessions) {
      if (s.projectId) map.set(s.id, s.projectId);
    }
    return map;
  }, [sessions]);

  const savedItems = useMemo<LibraryDisplayArtifactItem[]>(
    () => privateRecords.map(privateArtifactToLibraryItem),
    [privateRecords]
  );
  const sessionItems = useMemo<LibraryDisplayArtifactItem[]>(
    () => extractArtifactsFromSessions(sessions),
    [sessions]
  );
  const activeCollection = useMemo(
    () => (activeTab === 'saved' ? savedItems : sessionItems),
    [activeTab, savedItems, sessionItems]
  );

  const insights = useMemo(
    () => computeLibraryInsights(activeCollection, favoriteIds),
    [activeCollection, favoriteIds]
  );

  const filteredSharedLinks = useMemo(() => {
    const q = sharedSearch.trim().toLowerCase();
    if (!q) return sharedLinks;
    return sharedLinks.filter(
      (link) =>
        link.title.toLowerCase().includes(q) ||
        link.kind.toLowerCase().includes(q) ||
        (link.fileName && link.fileName.toLowerCase().includes(q)) ||
        link.id.toLowerCase().includes(q)
    );
  }, [sharedLinks, sharedSearch]);

  const handleCopyShareLink = useCallback(
    async (shareId: string) => {
      try {
        const url = buildShareUrl(window.location.origin, shareId);
        await navigator.clipboard.writeText(url);
        setCopiedLinkId(shareId);
        setTimeout(() => setCopiedLinkId((prev) => (prev === shareId ? null : prev)), 1500);
        addToast('Copied share link.', 'success');
      } catch {
        addToast('Could not copy share link.', 'error');
      }
    },
    [addToast]
  );

  const handleOpenSharedPreview = useCallback(
    (link: SharedArtifact) => {
      openArtifact({
        id: `shared-${link.id}`,
        title: link.title,
        language: link.language,
        kind: link.kind,
        content: link.content,
        fileName: link.fileName,
        initialView: isPreviewableArtifact(link.content, link.language, link.fileName, link.kind) ? 'preview' : 'code',
        timestamp: link.updatedAt,
      });
    },
    [openArtifact]
  );

  const handleRevokeSharedLink = useCallback(
    (link: SharedArtifact) => {
      void confirm({
        title: 'Revoke Shared Link',
        message: `Anyone with the link to "${link.title}" will lose access immediately. This cannot be undone.`,
        confirmLabel: 'Revoke Link',
        variant: 'danger',
        onConfirm: async () => {
          setRevokingId(link.id);
          try {
            await revokeSharedArtifactById(userId, link.id);
            setSharedLinks((prev) => prev.filter((item) => item.id !== link.id));
            addToast(`Revoked share link for "${link.title}".`, 'success');
          } catch (err) {
            addToast(
              err instanceof Error ? err.message : 'Failed to revoke share link.',
              'error'
            );
          } finally {
            setRevokingId((prev) => (prev === link.id ? null : prev));
          }
        },
      });
    },
    [confirm, userId, addToast]
  );

  const handleDownloadManifest = useCallback(() => {
    try {
      const manifest = {
        exportedAt: new Date().toISOString(),
        collection: activeTab === 'saved' ? 'private_artifacts' : 'chat_artifacts',
        summary: {
          totalArtifacts: insights.totalCount,
          favorites: insights.favoriteCount,
          totalSizeBytes: insights.totalBytes,
          activeLast7Days: insights.recentActivity.last7d,
        },
        byKind: insights.kindBreakdown,
        topThreads: insights.topThreads,
        items: activeCollection.map((item) => ({
          id: item.id,
          privateArtifactId: item.privateArtifactId,
          title: item.title,
          kind: item.kind,
          language: item.language,
          fileName: item.fileName,
          sessionTitle: item.sessionTitle,
          favorite: favoriteIds.has(item.id),
          sizeBytes: item.kind === 'image' ? 0 : item.content.length,
          timestamp: item.timestamp,
        })),
      };
      const blob = new Blob([JSON.stringify(manifest, null, 2)], {
        type: 'application/json;charset=utf-8;',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `wesai_library_manifest_${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      addToast('Downloaded library manifest.', 'success');
    } catch {
      addToast('Could not export library manifest.', 'error');
    }
  }, [activeTab, insights, activeCollection, favoriteIds, addToast]);

  const counts = useMemo(() => {
    const map: Record<string, number> = { all: activeCollection.length };
    for (const item of activeCollection) {
      map[item.kind] = (map[item.kind] || 0) + 1;
    }
    return map;
  }, [activeCollection]);

  const favoritesCount = useMemo(
    () => activeCollection.reduce((acc, item) => acc + (favoriteIds.has(item.id) ? 1 : 0), 0),
    [activeCollection, favoriteIds]
  );

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    const matches = activeCollection.filter((item) => {
      if (filter !== 'all' && item.kind !== filter) return false;
      if (favoritesOnly && !favoriteIds.has(item.id)) return false;
      if (projectFilter !== 'all') {
        const itemProjectId =
          item.projectId || (item.sessionId ? sessionProjectById.get(item.sessionId) || '' : '');
        if (projectFilter === 'unassigned') {
          if (itemProjectId) return false;
        } else if (itemProjectId !== projectFilter) {
          return false;
        }
      }
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.sessionTitle.toLowerCase().includes(q) ||
        item.language.toLowerCase().includes(q) ||
        (item.note && item.note.toLowerCase().includes(q)) ||
        (item.kind !== 'image' && item.content.toLowerCase().includes(q))
      );
    });
    return sortLibraryItems(matches, sortMode, favoriteIds);
  }, [activeCollection, filter, projectFilter, sessionProjectById, favoritesOnly, favoriteIds, search, sortMode]);

  const handleOpenItem = useCallback(
    (item: LibraryDisplayArtifactItem) => {
      if (item.kind === 'image') {
        onPreviewImage(item.content);
        return;
      }
      if (item.isPrivateSaved && item.privateArtifactId) {
        const record = privateRecordById.get(item.privateArtifactId);
        if (record) {
          openArtifact(privateArtifactToArtifactItem(record));
          return;
        }
      }
      const fallbackProjectId =
        item.projectId || (item.sessionId ? sessionProjectById.get(item.sessionId) : undefined);
      openArtifact({
        id: item.id,
        artifactKey: computeArtifactKey({
          id: item.id,
          sessionId: item.sessionId,
          messageId: item.messageId,
          fileName: item.fileName,
          title: item.title,
        }),
        ...(fallbackProjectId ? { projectId: fallbackProjectId } : {}),
        title: item.title,
        language: item.language,
        kind: item.kind,
        content: item.content,
        fileName: item.fileName,
        initialView: isPreviewableArtifact(item.content, item.language, item.fileName, item.kind) ? 'preview' : 'code',
        sessionId: item.sessionId,
        sessionTitle: item.sessionTitle,
        messageId: item.messageId,
        timestamp: item.timestamp,
      });
    },
    [onPreviewImage, privateRecordById, sessionProjectById, openArtifact]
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
      if (item.kind !== 'image' && isMultiFileManifestArtifact(item.content, item.language, item.fileName)) {
        const exported = downloadMultiFileAppZip({
          title: item.title,
          content: item.content,
          language: item.language,
          fileName: item.fileName,
        });
        if (exported) {
          addToast(`Downloaded ${exported.zipFileName} (${exported.fileCount} files)`, 'success');
          return;
        }
      }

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
  }, [addToast]);

  const handleSaveSharedLinkToPrivate = useCallback(
    async (link: SharedArtifact) => {
      if (!onSavePrivateArtifact) return;
      const key = `shared_${link.id}`;
      const existingPrivate = privateByArtifactKey.get(key);
      setSavingPrivateId(link.id);
      try {
        const saved = await onSavePrivateArtifact({
          userId,
          existingId: existingPrivate?.id,
          artifactKey: key,
          title: link.title,
          fileName: link.fileName || `${link.title}.${link.language || 'txt'}`,
          kind: link.kind as PrivateArtifactKind,
          language: link.language,
          content: link.content,
          note: 'Saved from shared link',
        });
        addToast(
          existingPrivate
            ? `Updated "${saved.title}" in Private Artifacts.`
            : `Saved "${saved.title}" to Private Artifacts.`,
          'success',
          {
            action: {
              label: 'View Saved',
              onClick: () => setActiveTab('saved'),
            },
          }
        );
      } catch (err) {
        addToast(
          err instanceof Error ? err.message : 'Could not save to Private Artifacts.',
          'error'
        );
      } finally {
        setSavingPrivateId((prev) => (prev === link.id ? null : prev));
      }
    },
    [onSavePrivateArtifact, privateByArtifactKey, userId, addToast]
  );

  const handleSaveSessionItemToPrivate = useCallback(
    async (item: LibraryDisplayArtifactItem, e: React.MouseEvent) => {
      e.stopPropagation();
      if (!onSavePrivateArtifact || item.kind === 'image' || item.kind === 'pdf') return;
      const key = computeArtifactKey({
        id: item.id,
        sessionId: item.sessionId,
        messageId: item.messageId,
        fileName: item.fileName,
        title: item.title,
      });
      const existingPrivate = key ? privateByArtifactKey.get(key) : undefined;
      const inheritedProjectId = item.sessionId
        ? sessionProjectById.get(item.sessionId) ?? null
        : null;
      setSavingPrivateId(item.id);
      try {
        const saved = await onSavePrivateArtifact({
          userId,
          existingId: existingPrivate?.id,
          artifactKey: key,
          title: item.title,
          fileName: item.fileName || item.title,
          kind: item.kind as PrivateArtifactKind,
          language: item.language,
          content: item.content,
          sourceSessionId: item.sessionId,
          sourceSessionTitle: item.sessionTitle,
          ...(inheritedProjectId && !existingPrivate ? { projectId: inheritedProjectId } : {}),
        });
        addToast(
          existingPrivate
            ? `Updated "${saved.title}" in Private Artifacts.`
            : `Saved "${saved.title}" to Private Artifacts.`,
          'success',
          {
            action: {
              label: 'View Saved',
              onClick: () => setActiveTab('saved'),
            },
          }
        );
      } catch (err) {
        addToast(
          err instanceof Error ? err.message : 'Could not save to Private Artifacts.',
          'error'
        );
      } finally {
        setSavingPrivateId((prev) => (prev === item.id ? null : prev));
      }
    },
    [onSavePrivateArtifact, privateByArtifactKey, sessionProjectById, userId, addToast]
  );

  const handleAssignProjectOnCard = useCallback(
    async (record: PrivateArtifactRecord, nextProjectId: string | null) => {
      if (!onAssignPrivateArtifactToProject) return;
      try {
        await onAssignPrivateArtifactToProject(record.id, nextProjectId);
        const targetProj = nextProjectId ? projectById.get(nextProjectId) : undefined;
        addToast(
          targetProj
            ? `Assigned "${record.title}" to "${targetProj.name}"`
            : `Removed "${record.title}" from project folder`,
          targetProj ? 'success' : 'info'
        );
      } catch (err) {
        addToast(
          err instanceof Error ? err.message : 'Could not update project assignment.',
          'error'
        );
      }
    },
    [onAssignPrivateArtifactToProject, projectById, addToast]
  );

  const handleOneClickUpdateTemplate = useCallback(
    async (
      privateRecord: PrivateArtifactRecord,
      linkedTemplate: UserTemplateRecord,
      e: React.MouseEvent
    ) => {
      e.stopPropagation();
      setUpdatingTemplateArtifactId(privateRecord.id);
      try {
        const updated = await updateUserTemplate(linkedTemplate, {
          title: privateRecord.title,
          summary: linkedTemplate.summary,
          followUpHint: linkedTemplate.followUpHint,
          category: linkedTemplate.category,
          kind: privateRecord.kind,
          language: privateRecord.language,
          fileName: privateRecord.fileName,
          content: privateRecord.content,
          tags: linkedTemplate.tags,
        });
        addToast(
          `Updated linked template "${updated.title}".`,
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
      } catch (err) {
        addToast(
          err instanceof Error ? err.message : 'Could not update linked template.',
          'error'
        );
      } finally {
        setUpdatingTemplateArtifactId((prev) => (prev === privateRecord.id ? null : prev));
      }
    },
    [addToast, onOpenTemplates]
  );

  const handleDeleteArtifact = useCallback(
    (item: LibraryDisplayArtifactItem, e: React.MouseEvent) => {
      e.stopPropagation();

      if (item.isPrivateSaved && item.privateArtifactId) {
        if (!onDeletePrivateArtifact) return;
        const targetId = item.privateArtifactId;
        void confirm({
          title: 'Delete Saved Artifact',
          message: `Remove "${item.title}" from your Private Artifacts? Original chat messages will stay untouched.`,
          confirmLabel: 'Delete Copy',
          variant: 'danger',
          onConfirm: async () => {
            try {
              await onDeletePrivateArtifact(targetId);
              addToast(`Removed "${item.title}" from Private Artifacts.`, 'success');
            } catch (err) {
              addToast(
                err instanceof Error ? err.message : 'Failed to delete saved artifact.',
                'error'
              );
            }
          },
        });
        return;
      }

      void confirm({
        title: 'Delete Artifact from Chat',
        message: `Are you sure you want to delete "${item.title}"? This will remove the generated output from the chat thread.`,
        confirmLabel: 'Delete',
        variant: 'danger',
        onConfirm: async () => {
          const session = sessions.find((s) => s.id === item.sessionId);
          if (!session) return;

          const updatedMessages = session.messages
            .map((msg) => {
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
                const fencePattern = new RegExp(
                  `\`\`\`[a-zA-Z0-9_+\\-.:/]*\\n${escapedContent}\\n?.*?\`\`\``,
                  's'
                );
                if (fencePattern.test(newContent)) {
                  newContent = newContent.replace(fencePattern, '').trim();
                } else {
                  newContent = newContent.replace(item.content, '').trim();
                }
              }
              return { ...msg, content: newContent };
            })
            .filter(Boolean) as Message[];

          await sessionActions.setSessionMessages(session.id, updatedMessages);
          addToast(`Deleted artifact "${item.title}"`, 'success');
        },
      });
    },
    [onDeletePrivateArtifact, confirm, sessions, sessionActions, addToast]
  );

  return (
    <WorkspaceViewShell
      title="Artifacts Library"
      subtitle={
        activeTab === 'links'
          ? 'Review, copy, preview, or revoke published read-only snapshot links.'
          : activeTab === 'saved'
            ? savedItems.length === 0
              ? 'Save finished artifacts from chat into your own private library—preserved even if chats are deleted.'
              : `${savedItems.length} saved private ${savedItems.length === 1 ? 'artifact' : 'artifacts'} ready to edit, version, or reuse as templates.`
            : sessionItems.length === 0
              ? 'Every generated document, app, graphic, table, and image appears here.'
              : `${sessionItems.length} generated ${sessionItems.length === 1 ? 'output' : 'outputs'} collected across your chat threads.`
      }
      isSidebarCollapsed={isSidebarCollapsed}
      mobileActions={[
        ...(activeTab !== 'links'
          ? [
              ...(activeTab === 'saved' && onReloadPrivateArtifacts
                ? [
                    {
                      id: 'library-refresh-saved',
                      label: 'Refresh Saved Artifacts',
                      icon: RefreshCw,
                      disabled: isPrivateArtifactsLoading,
                      onSelect: () => void onReloadPrivateArtifacts(),
                    },
                  ]
                : []),
              {
                id: 'library-insights',
                label: 'Library Insights',
                icon: Sparkles,
                onSelect: () => setIsSynthesisOpen(true),
              },
            ]
          : [
              {
                id: 'library-refresh-links',
                label: 'Refresh Shared Links',
                icon: RefreshCw,
                disabled: sharedLinksLoading,
                onSelect: () => void loadSharedLinks(),
              },
            ]),
        {
          id: 'library-tab-saved',
          label: 'Saved Private',
          icon: BookmarkCheck,
          checked: activeTab === 'saved',
          statusText: savedItems.length > 0 ? String(savedItems.length) : undefined,
          dividerBefore: true,
          sectionLabel: 'Library View',
          onSelect: () => setActiveTab('saved'),
        },
        {
          id: 'library-tab-chats',
          label: 'From Chats',
          icon: MessageSquare,
          checked: activeTab === 'chats',
          statusText: sessionItems.length > 0 ? String(sessionItems.length) : undefined,
          onSelect: () => setActiveTab('chats'),
        },
        {
          id: 'library-tab-links',
          label: 'Shared Links',
          icon: Link2,
          checked: activeTab === 'links',
          statusText: sharedLinksLoaded && sharedLinks.length > 0 ? String(sharedLinks.length) : undefined,
          onSelect: () => setActiveTab('links'),
        },
      ]}
      headerActions={
        <div className="flex items-center gap-2 shrink-0">
          <div
            role="group"
            aria-label="Library view mode"
            className="inline-flex items-center bg-zinc-100 dark:bg-white/5 p-0.5 rounded-xl border border-zinc-200 dark:border-white/10"
          >
            <button
              type="button"
              onClick={() => setActiveTab('saved')}
              aria-pressed={activeTab === 'saved'}
              className={clsx(
                'inline-flex items-center gap-1.5 min-h-[36px] lg:min-h-0 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap',
                activeTab === 'saved'
                  ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white shadow-sm'
                  : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
              )}
            >
              <BookmarkCheck size={13} aria-hidden="true" />
              {!isCompact && <span>{isWide ? 'Saved Private' : 'Saved'}</span>}
              {savedItems.length > 0 && (
                <span className="tabular-nums text-[10px] opacity-75">{savedItems.length}</span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('chats')}
              aria-pressed={activeTab === 'chats'}
              className={clsx(
                'inline-flex items-center gap-1.5 min-h-[36px] lg:min-h-0 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap',
                activeTab === 'chats'
                  ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white shadow-sm'
                  : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
              )}
            >
              <MessageSquare size={13} aria-hidden="true" />
              {!isCompact && <span>{isWide ? 'From Chats' : 'Chats'}</span>}
              {sessionItems.length > 0 && (
                <span className="tabular-nums text-[10px] opacity-75">{sessionItems.length}</span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('links')}
              aria-pressed={activeTab === 'links'}
              className={clsx(
                'inline-flex items-center gap-1.5 min-h-[36px] lg:min-h-0 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap',
                activeTab === 'links'
                  ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white shadow-sm'
                  : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
              )}
            >
              <Link2 size={13} aria-hidden="true" />
              {!isCompact && <span>{isWide ? 'Shared Links' : 'Links'}</span>}
              {sharedLinksLoaded && sharedLinks.length > 0 && (
                <span className="tabular-nums text-[10px] opacity-75">{sharedLinks.length}</span>
              )}
            </button>
          </div>
          {activeTab !== 'links' && (
            <Tooltip content="Library Insights" side="bottom">
              <button
                type="button"
                onClick={() => setIsSynthesisOpen(true)}
                aria-label="Library Insights"
                className={clsx(
                  'inline-flex items-center justify-center gap-1.5 min-w-[44px] min-h-[44px] rounded-xl text-xs font-semibold bg-primary/10 text-accent-ink border border-primary/20 hover:bg-primary/20 transition-colors whitespace-nowrap shrink-0',
                  isWide ? 'sm:min-w-0 lg:min-h-0 px-3 py-1.5' : 'lg:min-h-0 lg:min-w-[36px] px-2.5 py-1.5'
                )}
              >
                <Sparkles size={14} aria-hidden="true" />
                {isWide && <span>Insights</span>}
              </button>
            </Tooltip>
          )}
        </div>
      }
      headerSubBar={
        activeTab === 'links' ? (
          <div
            className={clsx(
              'flex justify-between gap-2 min-w-0',
              isWide ? 'flex-row items-center gap-3' : 'flex-col'
            )}
          >
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              {sharedLinksLoading
                ? 'Loading published links…'
                : `${sharedLinks.length} active shared ${sharedLinks.length === 1 ? 'link' : 'links'}`}
            </p>
            <div className={clsx('flex items-center gap-2 min-w-0', isWide ? 'w-auto' : 'w-full')}>
              <button
                type="button"
                onClick={() => void loadSharedLinks()}
                disabled={sharedLinksLoading}
                className="inline-flex items-center gap-1.5 min-h-[40px] sm:min-h-0 px-3 py-2 sm:py-1.5 rounded-xl text-xs font-medium bg-zinc-100 dark:bg-white/5 border border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200/70 dark:hover:bg-white/10 transition-colors disabled:opacity-60 shrink-0"
              >
                <RefreshCw size={13} className={sharedLinksLoading ? 'animate-spin' : undefined} aria-hidden="true" />
                <span>Refresh</span>
              </button>
              <div className={clsx('relative flex-1 min-w-0', isWide && 'flex-initial w-60')}>
                <Search
                  size={14}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400 pointer-events-none"
                />
                <input
                  type="text"
                  value={sharedSearch}
                  onChange={(e) => setSharedSearch(e.target.value)}
                  placeholder="Search shared links..."
                  aria-label="Search shared links"
                  className="w-full bg-zinc-100 dark:bg-white/5 border border-zinc-200 dark:border-white/10 focus:bg-white dark:focus:bg-[#121215] focus:border-primary rounded-xl pl-9 pr-8 py-2 sm:py-1.5 text-sm text-zinc-900 dark:text-zinc-100 placeholder-zinc-500 dark:placeholder-zinc-400 focus:outline-none transition-colors"
                />
                {sharedSearch && (
                  <button
                    type="button"
                    onClick={() => setSharedSearch('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
                    aria-label="Clear shared links search"
                  >
                    <X size={14} />
                  </button>
                )}
              </div>
            </div>
          </div>
        ) : (
        <div
          className={clsx(
            'flex justify-between gap-2.5 min-w-0',
            isWide ? 'flex-row items-center gap-3' : 'flex-col'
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
              'flex items-center gap-2 min-w-0',
              isWide ? 'w-auto shrink-0 flex-nowrap' : 'w-full'
            )}
          >
            <div className={clsx('relative flex-1 min-w-0', isWide && 'flex-initial w-52')}>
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
                {isWide && <span>Favorites</span>}
                {favoritesCount > 0 && (
                  <span className="tabular-nums text-[11px] opacity-80">{favoritesCount}</span>
                )}
              </button>
            </Tooltip>
            {projects.length > 0 && (
              <select
                value={projectFilter}
                onChange={(e) => setProjectFilter(e.target.value)}
                aria-label="Filter artifacts by project"
                className="min-h-[40px] sm:min-h-0 max-w-[150px] bg-zinc-100 dark:bg-white/5 border border-zinc-200 dark:border-white/10 focus:bg-white dark:focus:bg-[#121215] focus:border-primary rounded-xl px-2.5 py-2 sm:py-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-200 focus:outline-none transition-colors shrink-0 truncate"
              >
                <option value="all">All projects</option>
                <option value="unassigned">No project</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            )}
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
          </div>
          <span role="status" aria-live="polite" aria-atomic="true" className="sr-only">
            {search.trim() || filter !== 'all' || projectFilter !== 'all' || favoritesOnly
              ? `Showing ${filteredItems.length} ${filteredItems.length === 1 ? 'artifact' : 'artifacts'}`
              : ''}
          </span>
        </div>
        )
      }
    >
          {activeTab === 'links' ? (
            sharedLinksLoading && !sharedLinksLoaded ? (
              <div className="flex flex-col items-center justify-center py-20 gap-3 text-zinc-500 dark:text-zinc-400">
                <Loader2 size={22} className="animate-spin text-accent-ink" />
                <p className="text-sm">Loading shared links…</p>
              </div>
            ) : sharedLinksError ? (
              <div className="flex flex-col items-center justify-center text-center py-16 px-4">
                <div className="w-12 h-12 rounded-2xl bg-red-500/10 border border-red-500/20 flex items-center justify-center mb-3 text-red-500">
                  <AlertCircle size={22} />
                </div>
                <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                  Could not load shared links
                </h2>
                <p className="text-sm text-zinc-500 dark:text-zinc-400 max-w-sm mt-1">
                  {sharedLinksError}
                </p>
                <button
                  type="button"
                  onClick={() => void loadSharedLinks()}
                  className="mt-4 px-4 py-2 rounded-lg text-xs font-semibold bg-zinc-900 dark:bg-white text-white dark:text-[#020202] hover:opacity-90 transition-opacity"
                >
                  Retry
                </button>
              </div>
            ) : filteredSharedLinks.length === 0 ? (
              <div className="flex flex-col items-center justify-center text-center py-20 px-4">
                <div className="w-14 h-14 rounded-2xl bg-accent-gradient-soft border border-primary/20 flex items-center justify-center mb-4">
                  <Link2 size={24} className="text-accent-ink" />
                </div>
                <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                  {sharedLinks.length === 0 ? 'No shared links yet' : 'No matching links'}
                </h2>
                <p className="text-sm text-zinc-500 dark:text-zinc-400 max-w-sm mt-1.5">
                  {sharedLinks.length === 0
                    ? 'Open any HTML, SVG, Markdown, CSV, or code artifact and click Share to publish a read-only snapshot link.'
                    : 'Try clearing your search query.'}
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredSharedLinks.map((link) => {
                  const meta = getKindMeta(link.kind);
                  const KindIcon = meta.icon;
                  const shareUrl =
                    typeof window !== 'undefined'
                      ? buildShareUrl(window.location.origin, link.id)
                      : `/share/${link.id}`;
                  return (
                    <div
                      key={link.id}
                      className={clsx(
                        'rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114] p-4 flex gap-3 hover:border-zinc-300 dark:hover:border-white/20 transition-colors',
                        isCompact ? 'flex-col' : 'flex-col sm:flex-row sm:items-center sm:justify-between'
                      )}
                    >
                      <div className="flex items-start gap-3 min-w-0 flex-1">
                        <div className="w-9 h-9 rounded-lg bg-zinc-100 dark:bg-white/5 border border-zinc-200 dark:border-white/10 flex items-center justify-center shrink-0 text-accent-ink">
                          <KindIcon size={16} aria-hidden="true" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2 min-w-0">
                            <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                              {link.title}
                            </h3>
                            <span
                              className={clsx(
                                'px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wide shrink-0',
                                meta.badge
                              )}
                            >
                              {meta.label}
                            </span>
                          </div>
                          <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate mt-0.5 tabular-nums">
                            Updated {formatRelativeDate(link.updatedAt)} · {formatByteSize(link.content.length)}
                            {link.fileName ? ` · ${link.fileName}` : ''}
                          </p>
                          <p className="text-[11px] font-mono text-zinc-400 dark:text-zinc-500 truncate mt-1">
                            {shareUrl}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                        {onSavePrivateArtifact && (() => {
                          const savedPrivate = privateByArtifactKey.get(`shared_${link.id}`);
                          return (
                            <Tooltip
                              content={
                                savedPrivate
                                  ? 'Update copy in Private Artifacts'
                                  : 'Save to Private Artifacts'
                              }
                              side="top"
                            >
                              <button
                                type="button"
                                disabled={savingPrivateId === link.id}
                                onClick={() => void handleSaveSharedLinkToPrivate(link)}
                                aria-label={
                                  savedPrivate
                                    ? `Update private copy of ${link.title}`
                                    : `Save ${link.title} to Private Artifacts`
                                }
                                className={clsx(
                                  'inline-flex items-center gap-1.5 min-h-[38px] sm:min-h-0 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors disabled:opacity-50',
                                  savedPrivate
                                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                                    : 'border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/10'
                                )}
                              >
                                {savingPrivateId === link.id ? (
                                  <Loader2 size={13} className="animate-spin" aria-hidden="true" />
                                ) : savedPrivate ? (
                                  <BookmarkCheck size={13} aria-hidden="true" />
                                ) : (
                                  <BookmarkPlus size={13} aria-hidden="true" />
                                )}
                                <span>{savedPrivate ? 'Saved' : 'Save'}</span>
                              </button>
                            </Tooltip>
                          );
                        })()}
                        <button
                          type="button"
                          onClick={() => void handleCopyShareLink(link.id)}
                          className="inline-flex items-center gap-1.5 min-h-[38px] sm:min-h-0 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors"
                        >
                          {copiedLinkId === link.id ? (
                            <Check size={13} className="text-emerald-500" aria-hidden="true" />
                          ) : (
                            <Copy size={13} aria-hidden="true" />
                          )}
                          <span>{copiedLinkId === link.id ? 'Copied' : 'Copy'}</span>
                        </button>
                        <Tooltip content="Preview inside workspace" side="top">
                          <button
                            type="button"
                            onClick={() => handleOpenSharedPreview(link)}
                            aria-label={`Preview ${link.title}`}
                            className="inline-flex items-center justify-center min-h-[38px] min-w-[38px] sm:min-h-[32px] sm:min-w-[32px] rounded-lg border border-zinc-200 dark:border-white/10 text-zinc-600 dark:text-zinc-300 hover:text-accent-ink hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors"
                          >
                            <PanelRightOpen size={13} aria-hidden="true" />
                          </button>
                        </Tooltip>
                        <Tooltip content="Open public link" side="top">
                          <a
                            href={shareUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={`Open public link for ${link.title}`}
                            className="inline-flex items-center justify-center min-h-[38px] min-w-[38px] sm:min-h-[32px] sm:min-w-[32px] rounded-lg border border-zinc-200 dark:border-white/10 text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors"
                          >
                            <ExternalLink size={13} aria-hidden="true" />
                          </a>
                        </Tooltip>
                        <Tooltip content="Revoke link" side="top">
                          <button
                            type="button"
                            onClick={() => handleRevokeSharedLink(link)}
                            disabled={revokingId === link.id}
                            aria-label={`Revoke link for ${link.title}`}
                            className="inline-flex items-center justify-center min-h-[38px] min-w-[38px] sm:min-h-[32px] sm:min-w-[32px] rounded-lg border border-zinc-200 dark:border-white/10 text-zinc-500 hover:text-red-500 hover:border-red-500/30 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors disabled:opacity-50"
                          >
                            {revokingId === link.id ? (
                              <Loader2 size={13} className="animate-spin" aria-hidden="true" />
                            ) : (
                              <Trash2 size={13} aria-hidden="true" />
                            )}
                          </button>
                        </Tooltip>
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          ) : activeTab === 'saved' && isPrivateArtifactsLoading && activeCollection.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20 gap-3 text-zinc-500 dark:text-zinc-400">
              <Loader2 size={22} className="animate-spin text-accent-ink" />
              <p className="text-sm">Loading saved private artifacts…</p>
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="flex flex-col items-center justify-center text-center py-20 px-4">
              <div className="w-14 h-14 rounded-2xl bg-accent-gradient-soft border border-primary/20 flex items-center justify-center mb-4">
                {activeTab === 'saved' ? (
                  <BookmarkCheck size={24} className="text-accent-ink" />
                ) : (
                  <FolderOpen size={24} className="text-accent-ink" />
                )}
              </div>
              <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                {activeCollection.length === 0
                  ? activeTab === 'saved'
                    ? 'No saved private artifacts yet'
                    : 'No chat artifacts yet'
                  : favoritesOnly && favoritesCount === 0
                    ? 'No favorite artifacts yet'
                    : 'No matching artifacts'}
              </h2>
              <p className="text-sm text-zinc-500 dark:text-zinc-400 max-w-md mt-1.5">
                {activeCollection.length === 0
                  ? activeTab === 'saved'
                    ? 'Save finished versions from chat or the artifact editor into your dedicated private library. Deleting a chat never removes saved copies, so you can reuse them anytime as your own templates.'
                    : 'Ask WesAI to build an HTML page, SVG graphic, CSV dataset, Markdown doc, code snippet, or image—everything collects here automatically.'
                  : favoritesOnly && favoritesCount === 0
                    ? 'Click the star icon on any artifact card to pin it to your favorites.'
                    : 'Try clearing your search or choosing a different category filter.'}
              </p>
              {activeCollection.length === 0 && (
                <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                  {activeTab === 'saved' && sessionItems.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setActiveTab('chats')}
                      className="px-4 py-2 rounded-lg text-sm font-medium bg-zinc-900 dark:bg-white text-white dark:text-[#020202] hover:opacity-90 transition-opacity"
                    >
                      Browse From Chats ({sessionItems.length})
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onNewSession}
                    className="px-4 py-2 rounded-lg text-sm font-medium bg-accent-gradient hover:opacity-90 transition-opacity"
                  >
                    Start a New Thread
                  </button>
                </div>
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
                const privateRecord =
                  item.isPrivateSaved && item.privateArtifactId
                    ? privateRecordById.get(item.privateArtifactId)
                    : undefined;
                const linkedPrivate =
                  !item.isPrivateSaved && item.kind !== 'image' && item.kind !== 'pdf'
                    ? privateByArtifactKey.get(
                        computeArtifactKey({
                          id: item.id,
                          sessionId: item.sessionId,
                          messageId: item.messageId,
                          fileName: item.fileName,
                          title: item.title,
                        })
                      )
                    : undefined;
                const isSelected =
                  activeArtifact?.id === item.id ||
                  (Boolean(privateRecord) && activeArtifact?.privateArtifactId === privateRecord?.id);
                const linkedTemplate =
                  privateRecord?.publishedTemplateId
                    ? userTemplateById.get(privateRecord.publishedTemplateId)
                    : undefined;
                const hasTemplateDrift = Boolean(
                  privateRecord &&
                    linkedTemplate &&
                    hasPrivateArtifactTemplateDrift(privateRecord, linkedTemplate)
                );
                const kindLabel = item.kind === 'code' ? (item.language || 'Code') : meta.label;
                const canJumpToSourceSession = Boolean(item.sessionId && sessionIdSet.has(item.sessionId));
                const cardProjectId = item.isPrivateSaved
                  ? privateRecord?.projectId
                  : item.sessionId
                    ? sessionProjectById.get(item.sessionId)
                    : undefined;
                const assignedProject = cardProjectId ? projectById.get(cardProjectId) : undefined;
                const projectColorMeta = assignedProject
                  ? PROJECT_COLOR_META[assignedProject.color] || PROJECT_COLOR_META.indigo
                  : null;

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
                            {linkedTemplate && (
                              <>
                                <span aria-hidden="true"> · </span>
                                <span className="text-accent-ink font-medium">
                                  Linked ({linkedTemplate.visibility === 'public' ? 'Public' : 'Private'})
                                </span>
                              </>
                            )}
                            {item.note && (
                              <>
                                <span aria-hidden="true"> · </span>
                                <span>{item.note}</span>
                              </>
                            )}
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

                      {projects.length > 0 && (item.isPrivateSaved && privateRecord && onAssignPrivateArtifactToProject ? (
                        <div
                          className="flex items-center justify-between gap-2 text-[11px] min-w-0"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="flex items-center gap-1.5 min-w-0">
                            {assignedProject && projectColorMeta ? (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onOpenProject?.(assignedProject.id);
                                }}
                                className="inline-flex items-center gap-1.5 font-medium text-zinc-700 dark:text-zinc-200 hover:text-accent-ink truncate"
                                title={`Open project "${assignedProject.name}"`}
                              >
                                <span
                                  className={clsx('w-2 h-2 rounded-full shrink-0', projectColorMeta.dotClass)}
                                  aria-hidden="true"
                                />
                                <span className="truncate">{assignedProject.name}</span>
                              </button>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-zinc-400 dark:text-zinc-500 truncate">
                                <FolderKanban size={11} aria-hidden="true" />
                                <span>No project</span>
                              </span>
                            )}
                          </div>
                          <select
                            value={privateRecord.projectId || ''}
                            onChange={(e) => {
                              e.stopPropagation();
                              void handleAssignProjectOnCard(privateRecord, e.target.value || null);
                            }}
                            aria-label={`Assign ${item.title} to a project`}
                            className="max-w-[130px] rounded-lg border border-zinc-200/80 dark:border-white/10 bg-zinc-50 dark:bg-[#0d0d10] px-2 py-0.5 text-[11px] text-zinc-700 dark:text-zinc-200 focus:outline-none focus:border-primary truncate"
                          >
                            <option value="">Move to folder…</option>
                            {projects.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name}
                              </option>
                            ))}
                          </select>
                        </div>
                      ) : assignedProject && projectColorMeta ? (
                        <div className="flex items-center gap-1.5 text-[11px] min-w-0">
                          <span
                            className={clsx('w-2 h-2 rounded-full shrink-0', projectColorMeta.dotClass)}
                            aria-hidden="true"
                          />
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenProject?.(assignedProject.id);
                            }}
                            className="font-medium text-zinc-600 dark:text-zinc-300 hover:text-accent-ink truncate"
                          >
                            {assignedProject.name}
                          </button>
                        </div>
                      ) : null)}

                      <div className="mt-auto pt-2.5 border-t border-zinc-100 dark:border-white/5 flex items-center justify-between gap-2">
                        {item.isPrivateSaved && privateRecord && onUsePrivateArtifactInChat ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onUsePrivateArtifactInChat(privateRecord);
                            }}
                            className="inline-flex items-center gap-1.5 min-h-[34px] sm:min-h-[28px] px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-primary/10 text-accent-ink border border-primary/20 hover:bg-primary/20 transition-colors shrink-0 whitespace-nowrap"
                            title="Load into chat as a reusable template without modifying your saved copy"
                          >
                            <Wand2 size={12} aria-hidden="true" />
                            <span>Use in Chat</span>
                          </button>
                        ) : canJumpToSourceSession ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onJumpToSession(item.sessionId);
                            }}
                            className="flex items-center gap-1.5 text-[11px] text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 truncate transition-colors"
                            title={`Open thread: ${item.sessionTitle}`}
                          >
                            <MessageSquare size={12} className="shrink-0" aria-hidden="true" />
                            <span className="truncate">{item.sessionTitle}</span>
                          </button>
                        ) : (
                          <span className="text-[11px] text-zinc-400 dark:text-zinc-500 truncate">
                            {item.sessionTitle || 'Saved Private Copy'}
                          </span>
                        )}

                        <div className="flex items-center gap-0.5 shrink-0">
                          {hasTemplateDrift && privateRecord && linkedTemplate && (
                            <Tooltip
                              content={`Push edits to linked template "${linkedTemplate.title}"`}
                              side="top"
                            >
                              <button
                                type="button"
                                disabled={updatingTemplateArtifactId === privateRecord.id}
                                onClick={(e) =>
                                  void handleOneClickUpdateTemplate(privateRecord, linkedTemplate, e)
                                }
                                className="inline-flex items-center gap-1 min-h-[34px] sm:min-h-[28px] px-2 py-1 mr-0.5 rounded-md text-[11px] font-semibold bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/30 hover:bg-amber-500/20 disabled:opacity-50 transition-colors whitespace-nowrap"
                                aria-label={`Update linked template ${linkedTemplate.title}`}
                              >
                                {updatingTemplateArtifactId === privateRecord.id ? (
                                  <Loader2 size={11} className="animate-spin" aria-hidden="true" />
                                ) : (
                                  <RefreshCw size={11} aria-hidden="true" />
                                )}
                                <span>Update Template</span>
                              </button>
                            </Tooltip>
                          )}
                          {!item.isPrivateSaved &&
                            item.kind !== 'image' &&
                            item.kind !== 'pdf' &&
                            onSavePrivateArtifact && (
                              <Tooltip
                                content={
                                  linkedPrivate
                                    ? 'Update Saved Private Copy'
                                    : 'Save to Private Artifacts'
                                }
                                side="top"
                              >
                                <button
                                  type="button"
                                  disabled={savingPrivateId === item.id}
                                  onClick={(e) => void handleSaveSessionItemToPrivate(item, e)}
                                  className={clsx(
                                    'min-h-[44px] min-w-[44px] sm:min-h-[32px] sm:min-w-[32px] flex items-center justify-center rounded-md transition-colors disabled:opacity-50',
                                    linkedPrivate
                                      ? 'text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10'
                                      : 'text-zinc-400 hover:text-accent-ink hover:bg-zinc-100 dark:hover:bg-white/10'
                                  )}
                                  aria-label={
                                    linkedPrivate
                                      ? `Update private copy of ${item.title}`
                                      : `Save ${item.title} to Private Artifacts`
                                  }
                                >
                                  {savingPrivateId === item.id ? (
                                    <Loader2 size={13} className="animate-spin" aria-hidden="true" />
                                  ) : linkedPrivate ? (
                                    <BookmarkCheck size={13} aria-hidden="true" />
                                  ) : (
                                    <BookmarkPlus size={13} aria-hidden="true" />
                                  )}
                                </button>
                              </Tooltip>
                            )}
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
                                <LayoutTemplate size={13} aria-hidden="true" />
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
                                  <Check size={13} className="text-emerald-500" aria-hidden="true" />
                                ) : (
                                  <Copy size={13} aria-hidden="true" />
                                )}
                              </button>
                            </Tooltip>
                          )}
                          <Tooltip
                            content={
                              item.kind !== 'image' &&
                              isMultiFileManifestArtifact(item.content, item.language, item.fileName)
                                ? 'Download ZIP'
                                : 'Download'
                            }
                            side="top"
                          >
                            <button
                              type="button"
                              onClick={(e) => handleDownload(item, e)}
                              className="min-h-[44px] min-w-[44px] sm:min-h-[32px] sm:min-w-[32px] flex items-center justify-center rounded-md text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors"
                              aria-label={
                                item.kind !== 'image' &&
                                isMultiFileManifestArtifact(item.content, item.language, item.fileName)
                                  ? 'Download ZIP project'
                                  : 'Download artifact'
                              }
                            >
                              <Download size={13} aria-hidden="true" />
                            </button>
                          </Tooltip>
                          <Tooltip
                            content={item.isPrivateSaved ? 'Delete Saved Copy' : 'Delete Artifact'}
                            side="top"
                          >
                            <button
                              type="button"
                              onClick={(e) => handleDeleteArtifact(item, e)}
                              className="min-h-[44px] min-w-[44px] sm:min-h-[32px] sm:min-w-[32px] flex items-center justify-center rounded-md text-zinc-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
                              aria-label={
                                item.isPrivateSaved
                                  ? `Delete saved artifact ${item.title}`
                                  : `Delete artifact ${item.title}`
                              }
                            >
                              <Trash2 size={13} aria-hidden="true" />
                            </button>
                          </Tooltip>
                          <Tooltip content={item.isPrivateSaved ? 'Open & Edit' : 'Open Preview'} side="top">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleOpenItem(item);
                              }}
                              className="min-h-[44px] min-w-[44px] sm:min-h-[32px] sm:min-w-[32px] flex items-center justify-center rounded-md text-zinc-400 hover:text-accent-ink hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors"
                              aria-label={
                                item.isPrivateSaved
                                  ? `Open and edit ${item.title}`
                                  : `Open preview for ${item.title}`
                              }
                            >
                              <PanelRightOpen size={13} aria-hidden="true" />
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
          <div className="modal-surface relative z-10 flex flex-col w-full max-w-xl max-h-[calc(100dvh-2rem)] overflow-hidden">
            <div className="shrink-0 flex items-center justify-between gap-3 px-5 sm:px-6 py-4 border-b border-zinc-200 dark:border-white/10">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="p-2 rounded-xl bg-primary/10 text-accent-ink shrink-0">
                  <Brain size={18} />
                </div>
                <div className="min-w-0">
                  <h2 id="synthesis-modal-title" className="text-base font-semibold text-zinc-950 dark:text-white truncate">
                    Library Insights
                  </h2>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                    Real-time breakdown across formats, threads, and output sizes.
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

            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-5 sm:px-6 py-4 space-y-5 custom-scrollbar">
              {/* Summary KPIs */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="p-3 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#15151a]">
                  <div className="text-[11px] text-zinc-500">Artifacts</div>
                  <div className="text-lg font-semibold font-mono tabular-nums text-zinc-900 dark:text-white mt-0.5">
                    {insights.totalCount}
                  </div>
                </div>
                <div className="p-3 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#15151a]">
                  <div className="text-[11px] text-zinc-500">Text Size</div>
                  <div className="text-lg font-semibold font-mono tabular-nums text-accent-ink mt-0.5">
                    {formatByteSize(insights.totalBytes)}
                  </div>
                </div>
                <div className="p-3 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#15151a]">
                  <div className="text-[11px] text-zinc-500">Favorites</div>
                  <div className="text-lg font-semibold font-mono tabular-nums text-amber-600 dark:text-amber-400 mt-0.5">
                    {insights.favoriteCount}
                  </div>
                </div>
                <div className="p-3 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#15151a]">
                  <div className="text-[11px] text-zinc-500">Last 7 Days</div>
                  <div className="text-lg font-semibold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 mt-0.5">
                    {insights.recentActivity.last7d}
                  </div>
                </div>
              </div>

              {/* By Type Bars */}
              <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                  Distribution by Format
                </h3>
                {insights.kindBreakdown.length === 0 ? (
                  <p className="text-xs text-zinc-500">No artifacts recorded yet.</p>
                ) : (
                  <div className="space-y-2">
                    {insights.kindBreakdown.map((row) => {
                      const meta = getKindMeta(row.kind);
                      return (
                        <div key={row.kind} className="space-y-1">
                          <div className="flex items-center justify-between text-xs gap-2">
                            <span className="font-medium text-zinc-800 dark:text-zinc-200">
                              {meta.label}
                            </span>
                            <span className="tabular-nums text-zinc-500 dark:text-zinc-400">
                              {row.count} ({row.percentage}%)
                              {row.bytes > 0 ? ` · ${formatByteSize(row.bytes)}` : ''}
                            </span>
                          </div>
                          <div className="h-2 rounded-full bg-zinc-200/80 dark:bg-white/10 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-primary transition-all"
                              style={{ width: `${Math.max(4, row.percentage)}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Most Productive Threads */}
              {insights.topThreads.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                    Top Source Threads
                  </h3>
                  <div className="rounded-xl border border-zinc-200 dark:border-white/10 divide-y divide-zinc-200 dark:divide-white/5 overflow-hidden">
                    {insights.topThreads.map((thread, idx) => {
                      const hasLiveThread = Boolean(thread.sessionId && sessionIdSet.has(thread.sessionId));
                      return (
                        <button
                          key={thread.sessionId || `${thread.sessionTitle}-${idx}`}
                          type="button"
                          disabled={!hasLiveThread}
                          onClick={() => {
                            if (!hasLiveThread) return;
                            closeSynthesis();
                            onJumpToSession(thread.sessionId);
                          }}
                          className="w-full px-3.5 py-2.5 flex items-center justify-between gap-3 text-left bg-zinc-50/70 dark:bg-[#141418] hover:bg-zinc-100 dark:hover:bg-white/[0.06] disabled:hover:bg-zinc-50/70 dark:disabled:hover:bg-[#141418] disabled:cursor-default transition-colors"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <MessageSquare size={13} className="text-accent-ink shrink-0" aria-hidden="true" />
                            <span className="text-xs font-medium text-zinc-900 dark:text-zinc-100 truncate">
                              {thread.sessionTitle}
                            </span>
                          </div>
                          <span className="text-[11px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400 shrink-0">
                            {thread.count} {thread.count === 1 ? 'item' : 'items'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Largest Outputs */}
              {insights.largestItems.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                    Largest Outputs
                  </h3>
                  <div className="rounded-xl border border-zinc-200 dark:border-white/10 divide-y divide-zinc-200 dark:divide-white/5 overflow-hidden">
                    {insights.largestItems.map((entry) => {
                      const targetItem = activeCollection.find((i) => i.id === entry.id);
                      return (
                        <button
                          key={entry.id}
                          type="button"
                          onClick={() => {
                            if (!targetItem) return;
                            closeSynthesis();
                            handleOpenItem(targetItem);
                          }}
                          className="w-full px-3.5 py-2.5 flex items-center justify-between gap-3 text-left bg-zinc-50/70 dark:bg-[#141418] hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-medium text-zinc-900 dark:text-zinc-100 truncate">
                              {entry.title}
                            </p>
                            <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                              {getKindMeta(entry.kind).label} · {entry.sessionTitle}
                            </p>
                          </div>
                          <span className="text-[11px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400 shrink-0">
                            {formatByteSize(entry.bytes)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            <div className="shrink-0 flex items-center justify-between gap-2 px-5 sm:px-6 py-3 border-t border-zinc-200 dark:border-white/10 bg-zinc-50/70 dark:bg-[#111114]">
              <button
                type="button"
                onClick={handleDownloadManifest}
                disabled={activeCollection.length === 0}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium border border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors disabled:opacity-50"
              >
                <Download size={13} aria-hidden="true" />
                <span>Export Manifest</span>
              </button>
              <button
                type="button"
                onClick={closeSynthesis}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-zinc-900 dark:bg-white text-white dark:text-[#020202] hover:opacity-90 transition-opacity"
              >
                Done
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
          initialSummary={templateTarget.note}
          kind={templateTarget.kind as TemplateArtifactKind}
          language={templateTarget.language}
          content={templateTarget.content}
          sourcePrivateArtifactId={templateTarget.privateArtifactId}
          linkedTemplate={
            templateTarget.publishedTemplateId
              ? (userTemplateById.get(templateTarget.publishedTemplateId) ?? null)
              : null
          }
          onPublished={(record) => {
            if (templateTarget.privateArtifactId) {
              void onReloadPrivateArtifacts?.();
            }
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
          onLinkedTemplateUpdated={(updated) => {
            if (templateTarget.privateArtifactId) {
              void onReloadPrivateArtifacts?.();
            }
            addToast(
              `Updated linked template "${updated.title}".`,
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
