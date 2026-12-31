import { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import { ARTIFACT_TEMPLATES } from '../../data/artifactTemplates';
import {
  TEMPLATE_MAX_COUNTER,
  USER_TEMPLATES_CHANGE_EVENT,
  deleteUserTemplate,
  getCachedForkedTemplateIds,
  getCachedPublicTemplates,
  getCachedStarredTemplateIds,
  getCachedUserTemplates,
  getTemplateCategoryLabel,
  loadPublicTemplates,
  loadUserForkedTemplateIds,
  loadUserStarredTemplateIds,
  loadUserTemplates,
  togglePublicTemplateStar,
  toggleTemplateVisibility,
  type ExtendedTemplateCategory,
  type PublicTemplateRecord,
  type TemplateVisibility,
  type UserTemplateRecord,
} from '../../services/templateService';
import { auth } from '../../services/firebase';
import {
  loadLibraryFavorites,
  saveLibraryFavorites,
  sortLibraryItems,
  toggleFavoriteId,
  type LibrarySortMode,
} from '../../utils/libraryPreferences';
import { useToast } from '../../contexts/ToastContext';
import { useConfirm } from '../../contexts/ConfirmationContext';
import { parseArtifactManifest } from '../../utils/artifactManifestUtils';
import { downloadMultiFileAppZip, isMultiFileManifestArtifact } from '../../utils/artifactZipUtils';
import {
  getTemplateFormatLabel,
  isTemplatePreviewable,
  matchesTemplateFormatFilter,
  type TemplateFormatFilter,
} from '../../utils/templateFormatUtils';
import {
  buildBuiltInTemplateItems,
  buildCommunityTemplateItems,
  buildPublicTemplateMap,
  buildUniqueTemplateCatalog,
  buildUserByPublicIdMap,
  buildUserTemplateItems,
  type LoadableTemplate,
  type TemplateScope,
} from '../../utils/templateItemUtils';
import { getEffectiveTemplateTags } from '../../utils/templatePublishUtils';

export interface SelectedTemplateCreator {
  ownerId?: string;
  creatorName: string;
}

export interface CreatorSpotlightSummary {
  creatorName: string;
  templateCount: number;
  totalStars: number;
  totalForks: number;
}

function matchesTemplateCreator(
  item: LoadableTemplate,
  creator: SelectedTemplateCreator | null
): boolean {
  if (!creator) return true;
  if (item.source === 'builtin') return false;
  if (creator.ownerId && item.ownerId) {
    return item.ownerId === creator.ownerId;
  }
  return Boolean(
    item.creatorName &&
      item.creatorName.trim().toLowerCase() === creator.creatorName.trim().toLowerCase()
  );
}

export function useTemplateLibraryState(userId?: string) {
  const { addToast } = useToast();
  const confirm = useConfirm();

  const [scope, setScope] = useState<TemplateScope>('all');
  const [formatFilter, setFormatFilter] = useState<TemplateFormatFilter>('all');
  const [category, setCategory] = useState<'all' | ExtendedTemplateCategory>('all');
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [selectedCreator, setSelectedCreator] = useState<SelectedTemplateCreator | null>(null);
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
  const [starredPublicIds, setStarredPublicIds] = useState<Set<string>>(() =>
    getCachedStarredTemplateIds(userId)
  );
  const [forkedPublicIds, setForkedPublicIds] = useState<Set<string>>(() =>
    getCachedForkedTemplateIds(userId)
  );
  const [starringIds, setStarringIds] = useState<Set<string>>(() => new Set());
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [mutatingId, setMutatingId] = useState<string | null>(null);

  // Refs allow handleToggleStar to maintain a stable reference so toggling one card
  // never invalidates callbacks on sibling memoized cards.
  const starringIdsRef = useRef(starringIds);
  starringIdsRef.current = starringIds;
  const starredPublicIdsRef = useRef(starredPublicIds);
  starredPublicIdsRef.current = starredPublicIds;
  const previewTemplateRef = useRef(previewTemplate);
  previewTemplateRef.current = previewTemplate;

  useEffect(() => {
    setFavoriteIds(loadLibraryFavorites('templates', userId));
    setStarredPublicIds(getCachedStarredTemplateIds(userId));
    setForkedPublicIds(getCachedForkedTemplateIds(userId));
  }, [userId]);

  const openPreview = useCallback((template: LoadableTemplate) => {
    setPreviewTemplate(template);
    const parsed = parseArtifactManifest(template.content, template.language, template.fileName);
    setActiveManifestPath(parsed ? parsed.entry : null);
    setPreviewMode(isTemplatePreviewable(template) ? 'preview' : 'code');
  }, []);

  const closePreview = useCallback(() => {
    setPreviewTemplate(null);
  }, []);

  const handleOpenEdit = useCallback((record: UserTemplateRecord) => {
    setEditingTemplate(record);
  }, []);

  const handleOpenFork = useCallback((template: LoadableTemplate) => {
    setForkTemplate(template);
  }, []);

  const isTemplateStarred = useCallback(
    (tpl: LoadableTemplate): boolean => {
      if (tpl.publicTemplateId) {
        if (auth.currentUser && auth.currentUser.emailVerified) {
          return starredPublicIds.has(tpl.publicTemplateId);
        }
        return favoriteIds.has(`pub:${tpl.publicTemplateId}`) || favoriteIds.has(tpl.id);
      }
      return favoriteIds.has(tpl.id);
    },
    [starredPublicIds, favoriteIds]
  );

  const handleToggleStar = useCallback(
    (tpl: LoadableTemplate) => {
      const pubId = tpl.publicTemplateId;
      const canCloudStar = Boolean(pubId && auth.currentUser && auth.currentUser.emailVerified);

      if (!pubId || !canCloudStar) {
        const localKey = pubId ? `pub:${pubId}` : tpl.id;
        setFavoriteIds((prev) => {
          const next = toggleFavoriteId(prev, localKey);
          saveLibraryFavorites('templates', next, userId);
          return next;
        });
        if (pubId && !canCloudStar) {
          addToast('Saved locally. Sign in with a verified account to add a public star.', 'info');
        }
        return;
      }

      if (starringIdsRef.current.has(pubId)) return;

      const wasStarred = starredPublicIdsRef.current.has(pubId);
      const nextStarred = !wasStarred;
      const delta = nextStarred ? 1 : -1;

      setStarringIds((prev) => {
        const next = new Set(prev);
        next.add(pubId);
        return next;
      });
      setStarredPublicIds((prev) => {
        const next = new Set(prev);
        if (nextStarred) next.add(pubId);
        else next.delete(pubId);
        return next;
      });
      setPublicTemplates((prev) =>
        prev.map((p) =>
          p.id === pubId
            ? { ...p, starCount: Math.min(TEMPLATE_MAX_COUNTER, Math.max(0, p.starCount + delta)) }
            : p
        )
      );
      setPreviewTemplate((prev) =>
        prev && prev.publicTemplateId === pubId
          ? {
              ...prev,
              starCount: Math.min(TEMPLATE_MAX_COUNTER, Math.max(0, (prev.starCount ?? 0) + delta)),
            }
          : prev
      );

      void togglePublicTemplateStar(pubId, nextStarred, userId)
        .catch((err) => {
          setStarredPublicIds((prev) => {
            const next = new Set(prev);
            if (wasStarred) next.add(pubId);
            else next.delete(pubId);
            return next;
          });
          setPublicTemplates((prev) =>
            prev.map((p) =>
              p.id === pubId
                ? {
                    ...p,
                    starCount: Math.min(TEMPLATE_MAX_COUNTER, Math.max(0, p.starCount - delta)),
                  }
                : p
            )
          );
          setPreviewTemplate((prev) =>
            prev && prev.publicTemplateId === pubId
              ? {
                  ...prev,
                  starCount: Math.min(
                    TEMPLATE_MAX_COUNTER,
                    Math.max(0, (prev.starCount ?? 0) - delta)
                  ),
                }
              : prev
          );
          addToast(err instanceof Error ? err.message : 'Could not update star count.', 'error');
        })
        .finally(() => {
          setStarringIds((prev) => {
            const next = new Set(prev);
            next.delete(pubId);
            return next;
          });
        });
    },
    [userId, addToast]
  );

  const handleDownloadTemplate = useCallback(
    (tpl: LoadableTemplate) => {
      if (isMultiFileManifestArtifact(tpl.content, tpl.language, tpl.fileName)) {
        const exported = downloadMultiFileAppZip({
          title: tpl.title,
          content: tpl.content,
          language: tpl.language,
          fileName: tpl.fileName,
        });
        if (exported) {
          addToast(
            `Downloaded ${exported.zipFileName} (${exported.fileCount} files)`,
            'success'
          );
          return;
        }
      }
      const blob = new Blob([tpl.content], { type: 'text/plain;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = tpl.fileName || `${tpl.title}.txt`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    },
    [addToast]
  );

  const refreshTemplates = useCallback(async () => {
    setIsRefreshing(true);
    try {
      const [mine, pub, starred, forked] = await Promise.all([
        userId ? loadUserTemplates(userId) : Promise.resolve([]),
        loadPublicTemplates(),
        userId ? loadUserStarredTemplateIds(userId) : Promise.resolve(new Set<string>()),
        userId ? loadUserForkedTemplateIds(userId) : Promise.resolve(new Set<string>()),
      ]);
      setUserTemplates(mine);
      setPublicTemplates(pub);
      setStarredPublicIds(starred);
      setForkedPublicIds(forked);
    } finally {
      setIsRefreshing(false);
    }
  }, [userId]);

  useEffect(() => {
    setUserTemplates(getCachedUserTemplates(userId));
    setPublicTemplates(getCachedPublicTemplates());
    setStarredPublicIds(getCachedStarredTemplateIds(userId));
    setForkedPublicIds(getCachedForkedTemplateIds(userId));
    void refreshTemplates();
  }, [userId, refreshTemplates]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const syncFromCache = () => {
      setUserTemplates(getCachedUserTemplates(userId));
      setPublicTemplates(getCachedPublicTemplates());
    };
    window.addEventListener(USER_TEMPLATES_CHANGE_EVENT, syncFromCache);
    return () => window.removeEventListener(USER_TEMPLATES_CHANGE_EVENT, syncFromCache);
  }, [userId]);

  const builtInItems = useMemo<LoadableTemplate[]>(
    () => buildBuiltInTemplateItems(ARTIFACT_TEMPLATES),
    []
  );

  const publicById = useMemo(
    () => buildPublicTemplateMap(publicTemplates),
    [publicTemplates]
  );

  const userItems = useMemo<LoadableTemplate[]>(
    () => buildUserTemplateItems(userTemplates, publicById),
    [userTemplates, publicById]
  );

  const userByPublicId = useMemo(
    () => buildUserByPublicIdMap(userTemplates),
    [userTemplates]
  );

  const communityItems = useMemo<LoadableTemplate[]>(
    () =>
      buildCommunityTemplateItems(publicTemplates, {
        userByPublicId,
        userId,
        idPrefix: 'pub:',
      }),
    [publicTemplates, userByPublicId, userId]
  );

  const allUniqueItems = useMemo<LoadableTemplate[]>(
    () =>
      buildUniqueTemplateCatalog({
        builtInItems,
        userItems,
        communityItems,
        order: 'library',
      }),
    [userItems, communityItems, builtInItems]
  );

  const favoriteItems = useMemo(
    () => allUniqueItems.filter((item) => isTemplateStarred(item)),
    [allUniqueItems, isTemplateStarred]
  );

  const combinedFavoriteItemIds = useMemo(() => {
    const ids = new Set<string>();
    for (const item of favoriteItems) ids.add(item.id);
    return ids;
  }, [favoriteItems]);

  const scopedTemplates = useMemo(() => {
    if (scope === 'favorites') return favoriteItems;
    if (scope === 'builtin') return builtInItems;
    if (scope === 'mine') return userItems;
    if (scope === 'community') return communityItems;
    return allUniqueItems;
  }, [scope, favoriteItems, builtInItems, userItems, communityItems, allUniqueItems]);

  const formatCounts = useMemo(() => {
    const counts = new Map<TemplateFormatFilter, number>([
      ['all', scopedTemplates.length],
      ['html', 0],
      ['mini-app', 0],
    ]);
    for (const item of scopedTemplates) {
      if (matchesTemplateFormatFilter(item, 'html')) {
        counts.set('html', (counts.get('html') ?? 0) + 1);
      }
      if (matchesTemplateFormatFilter(item, 'mini-app')) {
        counts.set('mini-app', (counts.get('mini-app') ?? 0) + 1);
      }
    }
    return counts;
  }, [scopedTemplates]);

  const formatScopedTemplates = useMemo(
    () => scopedTemplates.filter((item) => matchesTemplateFormatFilter(item, formatFilter)),
    [scopedTemplates, formatFilter]
  );

  const creatorScopedTemplates = useMemo(() => {
    if (!selectedCreator) return formatScopedTemplates;
    return formatScopedTemplates.filter((item) => matchesTemplateCreator(item, selectedCreator));
  }, [formatScopedTemplates, selectedCreator]);

  const categoryCounts = useMemo(() => {
    const counts = new Map<string, number>();
    counts.set('all', creatorScopedTemplates.length);
    for (const item of creatorScopedTemplates) {
      counts.set(item.category, (counts.get(item.category) ?? 0) + 1);
    }
    return counts;
  }, [creatorScopedTemplates]);

  const creatorAndCategoryTemplates = useMemo(() => {
    if (category === 'all') return creatorScopedTemplates;
    return creatorScopedTemplates.filter((item) => item.category === category);
  }, [creatorScopedTemplates, category]);

  const availableTags = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of creatorAndCategoryTemplates) {
      for (const tag of item.tags ?? []) {
        counts.set(tag, (counts.get(tag) ?? 0) + 1);
      }
    }
    const sorted = Array.from(counts.entries())
      .sort((a, b) => (b[1] !== a[1] ? b[1] - a[1] : a[0].localeCompare(b[0])))
      .slice(0, 14)
      .map(([tag, count]) => ({ tag, count }));

    if (selectedTag && !sorted.some((entry) => entry.tag === selectedTag)) {
      sorted.push({ tag: selectedTag, count: counts.get(selectedTag) ?? 0 });
    }
    return sorted;
  }, [creatorAndCategoryTemplates, selectedTag]);

  const creatorSummary = useMemo<CreatorSpotlightSummary | null>(() => {
    if (!selectedCreator) return null;
    const creatorPublicItems = communityItems.filter((item) =>
      matchesTemplateCreator(item, selectedCreator)
    );
    const items = creatorPublicItems.length > 0 ? creatorPublicItems : creatorScopedTemplates;
    let totalStars = 0;
    let totalForks = 0;
    for (const item of items) {
      totalStars += item.starCount ?? 0;
      totalForks += item.forkCount ?? 0;
    }
    return {
      creatorName: items[0]?.creatorName || selectedCreator.creatorName,
      templateCount: items.length,
      totalStars,
      totalForks,
    };
  }, [selectedCreator, communityItems, creatorScopedTemplates]);

  const filteredTemplates = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const matched = creatorAndCategoryTemplates.filter((item) => {
      if (selectedTag && !(item.tags ?? []).includes(selectedTag)) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.summary.toLowerCase().includes(q) ||
        item.categoryLabel.toLowerCase().includes(q) ||
        item.fileName.toLowerCase().includes(q) ||
        item.language.toLowerCase().includes(q) ||
        item.kind.toLowerCase().includes(q) ||
        (item.tags ? item.tags.some((tag) => tag.toLowerCase().includes(q)) : false) ||
        (item.creatorName ? item.creatorName.toLowerCase().includes(q) : false) ||
        getTemplateFormatLabel(item).toLowerCase().includes(q)
      );
    });
    return sortLibraryItems(
      matched.map((item) => ({
        ...item,
        timestamp: item.updatedAt ?? 0,
        starCount: item.starCount ?? 0,
        forkCount: item.forkCount ?? 0,
      })),
      sortMode,
      combinedFavoriteItemIds
    );
  }, [creatorAndCategoryTemplates, selectedTag, searchQuery, sortMode, combinedFavoriteItemIds]);

  const handleToggleVisibility = useCallback(
    async (template: LoadableTemplate) => {
      const record = template.userTemplateRecord;
      if (!record) return;
      const nextVis: TemplateVisibility = record.visibility === 'public' ? 'private' : 'public';
      setMutatingId(template.id);
      try {
        const updated = await toggleTemplateVisibility(record, nextVis);
        setUserTemplates((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
        const cachedPub = getCachedPublicTemplates();
        setPublicTemplates(cachedPub);
        const currentPreview = previewTemplateRef.current;
        if (currentPreview && currentPreview.userTemplateRecord?.id === updated.id) {
          const pub = updated.publicTemplateId
            ? cachedPub.find((p) => p.id === updated.publicTemplateId)
            : undefined;
          setPreviewTemplate({
            ...currentPreview,
            visibility: updated.visibility,
            publicTemplateId: updated.visibility === 'public' ? updated.publicTemplateId : undefined,
            creatorName: updated.visibility === 'public' ? pub?.creatorName : undefined,
            starCount: updated.visibility === 'public' ? (pub?.starCount ?? 0) : undefined,
            forkCount: updated.visibility === 'public' ? (pub?.forkCount ?? 0) : undefined,
            tags: getEffectiveTemplateTags({
              tags: updated.tags,
              kind: updated.kind,
              language: updated.language,
              fileName: updated.fileName,
              title: updated.title,
              content: updated.content,
              category: updated.category,
            }),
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
    [addToast]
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
            if (previewTemplateRef.current?.userTemplateRecord?.id === record.id) {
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
    [confirm, addToast]
  );

  const handleTemplateUpdated = useCallback(
    (updated: UserTemplateRecord, nextCreatorName?: string | null) => {
      setUserTemplates((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
      setPublicTemplates(getCachedPublicTemplates());
      const currentPreview = previewTemplateRef.current;
      if (currentPreview && currentPreview.userTemplateRecord?.id === updated.id) {
        setPreviewTemplate({
          ...currentPreview,
          title: updated.title,
          summary: updated.summary || `Saved ${updated.kind.toUpperCase()} template (${updated.fileName}).`,
          followUpHint: updated.followUpHint,
          category: updated.category,
          categoryLabel: getTemplateCategoryLabel(updated.category),
          fileName: updated.fileName,
          kind: updated.kind,
          language: updated.language,
          content: updated.content,
          tags: getEffectiveTemplateTags({
            tags: updated.tags,
            kind: updated.kind,
            language: updated.language,
            fileName: updated.fileName,
            title: updated.title,
            content: updated.content,
            category: updated.category,
          }),
          creatorName:
            nextCreatorName !== undefined
              ? nextCreatorName || undefined
              : currentPreview.creatorName,
          updatedAt: updated.updatedAt,
          userTemplateRecord: updated,
        });
      }
      addToast(`Updated "${updated.title}"`, 'success');
    },
    [addToast]
  );

  const handleTemplateForked = useCallback(
    (record: UserTemplateRecord, sourcePublicId?: string) => {
      setUserTemplates((prev) => [record, ...prev.filter((t) => t.id !== record.id)]);
      const nextPublic = getCachedPublicTemplates();
      setPublicTemplates(nextPublic);
      setForkedPublicIds(getCachedForkedTemplateIds(userId));
      const currentPreview = previewTemplateRef.current;
      if (sourcePublicId && currentPreview?.publicTemplateId === sourcePublicId) {
        const refreshed = nextPublic.find((p) => p.id === sourcePublicId);
        if (refreshed) {
          setPreviewTemplate({ ...currentPreview, forkCount: refreshed.forkCount });
        }
      }
      addToast(
        sourcePublicId
          ? `Forked "${record.title}" to My Templates`
          : `Saved "${record.title}" to My Templates`,
        'success'
      );
    },
    [userId, addToast]
  );

  const handleToggleTag = useCallback((tag: string) => {
    setSelectedTag((prev) => (prev === tag ? null : tag));
  }, []);

  const handleSelectCreator = useCallback((template: LoadableTemplate) => {
    if (!template.creatorName && !template.ownerId) return;
    setSelectedCreator({
      ownerId: template.ownerId,
      creatorName: template.creatorName || 'Creator',
    });
    setScope((prev) => (prev === 'community' ? prev : 'community'));
    setCategory('all');
    setSelectedTag(null);
  }, []);

  const clearCreator = useCallback(() => {
    setSelectedCreator(null);
  }, []);

  const resetFilters = useCallback(() => {
    setScope('all');
    setFormatFilter('all');
    setCategory('all');
    setSelectedTag(null);
    setSelectedCreator(null);
    setSearchQuery('');
  }, []);

  return {
    scope,
    setScope,
    formatFilter,
    setFormatFilter,
    category,
    setCategory,
    selectedTag,
    setSelectedTag,
    selectedCreator,
    creatorSummary,
    searchQuery,
    setSearchQuery,
    sortMode,
    setSortMode,
    previewTemplate,
    previewMode,
    setPreviewMode,
    activeManifestPath,
    setActiveManifestPath,
    editingTemplate,
    setEditingTemplate,
    forkTemplate,
    setForkTemplate,
    publicById,
    forkedPublicIds,
    starringIds,
    isRefreshing,
    mutatingId,
    builtInItems,
    userItems,
    communityItems,
    allUniqueItems,
    favoriteItems,
    categoryCounts,
    formatCounts,
    availableTags,
    filteredTemplates,
    isTemplateStarred,
    openPreview,
    closePreview,
    handleOpenEdit,
    handleOpenFork,
    handleToggleStar,
    handleDownloadTemplate,
    handleToggleVisibility,
    handleDeleteTemplate,
    handleTemplateUpdated,
    handleTemplateForked,
    handleToggleTag,
    handleSelectCreator,
    clearCreator,
    refreshTemplates,
    resetFilters,
  };
}
