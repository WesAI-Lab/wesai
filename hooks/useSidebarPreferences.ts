import { useState, useEffect, useCallback, useMemo } from 'react';
import type { SessionSortMode } from '../utils/sessionUtils';

export interface SidebarPreferences {
  showLibrary: boolean;
  showProjects: boolean;
  showTasks: boolean;
  showTemplates: boolean;
  showDecisions: boolean;
  showMemory: boolean;
  showSkills: boolean;
  showAdmin: boolean;
  showSearch: boolean;
  showChats: boolean;
  sortMode: SessionSortMode;
  autoCollapseLargeLists: boolean;
  collapsedGroups: Record<string, boolean>;
}

export type SidebarVisibilityKey =
  | 'showLibrary'
  | 'showProjects'
  | 'showTasks'
  | 'showTemplates'
  | 'showDecisions'
  | 'showMemory'
  | 'showSkills'
  | 'showAdmin'
  | 'showSearch'
  | 'showChats';

export function getDefaultSidebarPreferences(isAdmin = false): SidebarPreferences {
  return {
    showLibrary: true, // Artifacts
    showProjects: true, // Projects
    showTasks: false,
    showTemplates: true, // Templates
    showDecisions: false,
    showMemory: false,
    showSkills: false,
    showAdmin: isAdmin, // Admin & Quotas (admins only by default)
    showSearch: true,
    showChats: true, // Chat history
    sortMode: 'date',
    autoCollapseLargeLists: true,
    collapsedGroups: {},
  };
}

export const DEFAULT_SIDEBAR_PREFERENCES: SidebarPreferences = getDefaultSidebarPreferences(false);

const PREFS_VERSION = 'v2';

function getStorageKey(userId?: string | null): string {
  return userId
    ? `wesai_sidebar_prefs_${PREFS_VERSION}_${userId}`
    : `wesai_sidebar_prefs_${PREFS_VERSION}_guest`;
}

function readStoredRaw(userId?: string | null): Partial<SidebarPreferences> | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(getStorageKey(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed as Partial<SidebarPreferences>;
  } catch {
    return null;
  }
}

function persistPreferences(userId: string | null | undefined, next: SidebarPreferences): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(getStorageKey(userId), JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
}

function loadPreferences(userId?: string | null, isAdmin = false): SidebarPreferences {
  const defaults = getDefaultSidebarPreferences(isAdmin);
  const parsed = readStoredRaw(userId);
  if (!parsed) return defaults;

  const sortMode: SessionSortMode =
    parsed.sortMode === 'mode' ||
    parsed.sortMode === 'alpha' ||
    parsed.sortMode === 'tag' ||
    parsed.sortMode === 'date'
      ? parsed.sortMode
      : defaults.sortMode;

  const collapsedGroups: Record<string, boolean> = {};
  if (parsed.collapsedGroups && typeof parsed.collapsedGroups === 'object') {
    for (const [k, v] of Object.entries(parsed.collapsedGroups)) {
      if (typeof v === 'boolean') collapsedGroups[k] = v;
    }
  }

  return {
    showLibrary: typeof parsed.showLibrary === 'boolean' ? parsed.showLibrary : defaults.showLibrary,
    showProjects: typeof parsed.showProjects === 'boolean' ? parsed.showProjects : defaults.showProjects,
    showTasks: typeof parsed.showTasks === 'boolean' ? parsed.showTasks : defaults.showTasks,
    showTemplates: typeof parsed.showTemplates === 'boolean' ? parsed.showTemplates : defaults.showTemplates,
    showDecisions: typeof parsed.showDecisions === 'boolean' ? parsed.showDecisions : defaults.showDecisions,
    showMemory: typeof parsed.showMemory === 'boolean' ? parsed.showMemory : defaults.showMemory,
    showSkills: typeof parsed.showSkills === 'boolean' ? parsed.showSkills : defaults.showSkills,
    showAdmin: typeof parsed.showAdmin === 'boolean' ? parsed.showAdmin : defaults.showAdmin,
    showSearch: typeof parsed.showSearch === 'boolean' ? parsed.showSearch : defaults.showSearch,
    showChats: typeof parsed.showChats === 'boolean' ? parsed.showChats : defaults.showChats,
    sortMode,
    autoCollapseLargeLists:
      typeof parsed.autoCollapseLargeLists === 'boolean'
        ? parsed.autoCollapseLargeLists
        : defaults.autoCollapseLargeLists,
    collapsedGroups,
  };
}

export function useSidebarPreferences(userId?: string | null, isAdmin = false) {
  const [prefs, setPrefs] = useState<SidebarPreferences>(() => loadPreferences(userId, isAdmin));

  // Reload whenever userId or resolved admin status changes without clobbering saved custom prefs
  useEffect(() => {
    setPrefs(loadPreferences(userId, isAdmin));
  }, [userId, isAdmin]);

  const updateAndPersist = useCallback(
    (updater: (prev: SidebarPreferences) => SidebarPreferences) => {
      setPrefs((prev) => {
        const next = updater(prev);
        persistPreferences(userId, next);
        return next;
      });
    },
    [userId]
  );

  const toggleVisibility = useCallback(
    (key: SidebarVisibilityKey) => {
      updateAndPersist((prev) => ({
        ...prev,
        [key]: !prev[key],
      }));
    },
    [updateAndPersist]
  );

  const setSortMode = useCallback(
    (sortMode: SessionSortMode) => {
      updateAndPersist((prev) => ({
        ...prev,
        sortMode,
        collapsedGroups: {},
      }));
    },
    [updateAndPersist]
  );

  const toggleAutoCollapse = useCallback(() => {
    updateAndPersist((prev) => ({
      ...prev,
      autoCollapseLargeLists: !prev.autoCollapseLargeLists,
    }));
  }, [updateAndPersist]);

  const toggleGroupCollapsed = useCallback(
    (groupName: string, currentlyCollapsed: boolean) => {
      updateAndPersist((prev) => ({
        ...prev,
        collapsedGroups: {
          ...prev.collapsedGroups,
          [groupName]: !currentlyCollapsed,
        },
      }));
    },
    [updateAndPersist]
  );

  const setAllGroupsCollapsed = useCallback(
    (groupNames: string[], collapsed: boolean) => {
      updateAndPersist((prev) => {
        const nextMap: Record<string, boolean> = {};
        for (const name of groupNames) {
          nextMap[name] = collapsed;
        }
        return {
          ...prev,
          collapsedGroups: nextMap,
        };
      });
    },
    [updateAndPersist]
  );

  const resetToDefault = useCallback(() => {
    const defaults = getDefaultSidebarPreferences(isAdmin);
    setPrefs(defaults);
    if (typeof window !== 'undefined') {
      try {
        localStorage.removeItem(getStorageKey(userId));
      } catch {
        // Ignore storage errors
      }
    }
  }, [isAdmin, userId]);

  const isCustomized = useMemo(() => {
    const defaults = getDefaultSidebarPreferences(isAdmin);
    return (
      prefs.showLibrary !== defaults.showLibrary ||
      prefs.showProjects !== defaults.showProjects ||
      prefs.showTasks !== defaults.showTasks ||
      prefs.showTemplates !== defaults.showTemplates ||
      prefs.showDecisions !== defaults.showDecisions ||
      prefs.showMemory !== defaults.showMemory ||
      prefs.showSkills !== defaults.showSkills ||
      prefs.showAdmin !== defaults.showAdmin ||
      prefs.showSearch !== defaults.showSearch ||
      prefs.showChats !== defaults.showChats ||
      prefs.sortMode !== defaults.sortMode ||
      prefs.autoCollapseLargeLists !== defaults.autoCollapseLargeLists ||
      Object.keys(prefs.collapsedGroups).length > 0
    );
  }, [prefs, isAdmin]);

  return {
    prefs,
    isCustomized,
    toggleVisibility,
    setSortMode,
    toggleAutoCollapse,
    toggleGroupCollapsed,
    setAllGroupsCollapsed,
    resetToDefault,
  };
}
