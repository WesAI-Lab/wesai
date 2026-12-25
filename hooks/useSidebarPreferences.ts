import { useState, useEffect, useCallback, useMemo } from 'react';
import type { SessionSortMode } from '../utils/sessionUtils';

export interface SidebarPreferences {
  showLibrary: boolean;
  showTemplates: boolean;
  showDecisions: boolean;
  showMemory: boolean;
  showAdmin: boolean;
  showSearch: boolean;
  showChats: boolean;
  sortMode: SessionSortMode;
  autoCollapseLargeLists: boolean;
  collapsedGroups: Record<string, boolean>;
}

export type SidebarVisibilityKey =
  | 'showLibrary'
  | 'showTemplates'
  | 'showDecisions'
  | 'showMemory'
  | 'showAdmin'
  | 'showSearch'
  | 'showChats';

export const DEFAULT_SIDEBAR_PREFERENCES: SidebarPreferences = {
  showLibrary: true,
  showTemplates: true,
  showDecisions: true,
  showMemory: true,
  showAdmin: true,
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
      parsed.sortMode === 'mode' || parsed.sortMode === 'alpha' || parsed.sortMode === 'date'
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
      showTemplates: typeof parsed.showTemplates === 'boolean' ? parsed.showTemplates : true,
      showDecisions: typeof parsed.showDecisions === 'boolean' ? parsed.showDecisions : true,
      showMemory: typeof parsed.showMemory === 'boolean' ? parsed.showMemory : true,
      showAdmin: typeof parsed.showAdmin === 'boolean' ? parsed.showAdmin : true,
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
      !prefs.showLibrary ||
      !prefs.showTemplates ||
      !prefs.showDecisions ||
      !prefs.showMemory ||
      !prefs.showAdmin ||
      !prefs.showSearch ||
      !prefs.showChats ||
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
