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

export const DEFAULT_SIDEBAR_PREFERENCES: SidebarPreferences = {
  showLibrary: true,
  showProjects: true,
  showTasks: true,
  showTemplates: false,
  showDecisions: false,
  showMemory: false,
  showSkills: false,
  showAdmin: false,
  showSearch: true,
  showChats: true,
  sortMode: 'date',
  autoCollapseLargeLists: true,
  collapsedGroups: {},
};

function getStorageKey(userId?: string | null): string {
  return userId ? `wesai_sidebar_prefs_${userId}` : 'wesai_sidebar_prefs_guest';
}

function loadPreferences(userId?: string | null): SidebarPreferences {
  if (typeof window === 'undefined') return DEFAULT_SIDEBAR_PREFERENCES;
  try {
    const raw = localStorage.getItem(getStorageKey(userId));
    if (!raw) return DEFAULT_SIDEBAR_PREFERENCES;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return DEFAULT_SIDEBAR_PREFERENCES;

    const sortMode: SessionSortMode =
      parsed.sortMode === 'mode' ||
      parsed.sortMode === 'alpha' ||
      parsed.sortMode === 'tag' ||
      parsed.sortMode === 'date'
        ? parsed.sortMode
        : DEFAULT_SIDEBAR_PREFERENCES.sortMode;

    const collapsedGroups: Record<string, boolean> = {};
    if (parsed.collapsedGroups && typeof parsed.collapsedGroups === 'object') {
      for (const [k, v] of Object.entries(parsed.collapsedGroups)) {
        if (typeof v === 'boolean') collapsedGroups[k] = v;
      }
    }

    return {
      showLibrary: typeof parsed.showLibrary === 'boolean' ? parsed.showLibrary : true,
      showProjects: typeof parsed.showProjects === 'boolean' ? parsed.showProjects : true,
      showTasks: typeof parsed.showTasks === 'boolean' ? parsed.showTasks : true,
      showTemplates: typeof parsed.showTemplates === 'boolean' ? parsed.showTemplates : false,
      showDecisions: typeof parsed.showDecisions === 'boolean' ? parsed.showDecisions : false,
      showMemory: typeof parsed.showMemory === 'boolean' ? parsed.showMemory : false,
      showSkills: typeof parsed.showSkills === 'boolean' ? parsed.showSkills : false,
      showAdmin: typeof parsed.showAdmin === 'boolean' ? parsed.showAdmin : false,
      showSearch: typeof parsed.showSearch === 'boolean' ? parsed.showSearch : true,
      showChats: typeof parsed.showChats === 'boolean' ? parsed.showChats : true,
      sortMode,
      autoCollapseLargeLists:
        typeof parsed.autoCollapseLargeLists === 'boolean'
          ? parsed.autoCollapseLargeLists
          : true,
      collapsedGroups,
    };
  } catch {
    return DEFAULT_SIDEBAR_PREFERENCES;
  }
}

export function useSidebarPreferences(userId?: string | null) {
  const [prefs, setPrefs] = useState<SidebarPreferences>(() => loadPreferences(userId));

  useEffect(() => {
    setPrefs(loadPreferences(userId));
  }, [userId]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      localStorage.setItem(getStorageKey(userId), JSON.stringify(prefs));
    } catch {
      // Ignore storage quota errors
    }
  }, [prefs, userId]);

  const toggleVisibility = useCallback((key: SidebarVisibilityKey) => {
    setPrefs((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  }, []);

  const setSortMode = useCallback((sortMode: SessionSortMode) => {
    setPrefs((prev) => ({
      ...prev,
      sortMode,
      collapsedGroups: {},
    }));
  }, []);

  const toggleAutoCollapse = useCallback(() => {
    setPrefs((prev) => ({
      ...prev,
      autoCollapseLargeLists: !prev.autoCollapseLargeLists,
    }));
  }, []);

  const toggleGroupCollapsed = useCallback((groupName: string, currentlyCollapsed: boolean) => {
    setPrefs((prev) => ({
      ...prev,
      collapsedGroups: {
        ...prev.collapsedGroups,
        [groupName]: !currentlyCollapsed,
      },
    }));
  }, []);

  const setAllGroupsCollapsed = useCallback((groupNames: string[], collapsed: boolean) => {
    setPrefs((prev) => {
      const nextMap: Record<string, boolean> = {};
      for (const name of groupNames) {
        nextMap[name] = collapsed;
      }
      return {
        ...prev,
        collapsedGroups: nextMap,
      };
    });
  }, []);

  const resetToDefault = useCallback(() => {
    setPrefs({ ...DEFAULT_SIDEBAR_PREFERENCES, collapsedGroups: {} });
  }, []);

  const isCustomized = useMemo(() => {
    return (
      prefs.showLibrary !== DEFAULT_SIDEBAR_PREFERENCES.showLibrary ||
      prefs.showProjects !== DEFAULT_SIDEBAR_PREFERENCES.showProjects ||
      prefs.showTasks !== DEFAULT_SIDEBAR_PREFERENCES.showTasks ||
      prefs.showTemplates !== DEFAULT_SIDEBAR_PREFERENCES.showTemplates ||
      prefs.showDecisions !== DEFAULT_SIDEBAR_PREFERENCES.showDecisions ||
      prefs.showMemory !== DEFAULT_SIDEBAR_PREFERENCES.showMemory ||
      prefs.showSkills !== DEFAULT_SIDEBAR_PREFERENCES.showSkills ||
      prefs.showAdmin !== DEFAULT_SIDEBAR_PREFERENCES.showAdmin ||
      prefs.showSearch !== DEFAULT_SIDEBAR_PREFERENCES.showSearch ||
      prefs.showChats !== DEFAULT_SIDEBAR_PREFERENCES.showChats ||
      prefs.sortMode !== DEFAULT_SIDEBAR_PREFERENCES.sortMode ||
      prefs.autoCollapseLargeLists !== DEFAULT_SIDEBAR_PREFERENCES.autoCollapseLargeLists ||
      Object.keys(prefs.collapsedGroups).length > 0
    );
  }, [prefs]);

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
