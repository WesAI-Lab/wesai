import { useState, useEffect, useCallback } from 'react';
import { Project, ProjectDraftInput } from '../types';
import {
  PROJECTS_CHANGE_EVENT,
  createProject,
  deleteProject,
  getCachedProjects,
  loadProjects,
  updateProject,
} from '../services/projectService';

export function useProjects(userId?: string | null) {
  const [projects, setProjects] = useState<Project[]>(() => getCachedProjects(userId));
  const [isLoading, setIsLoading] = useState(false);

  const syncFromCache = useCallback(() => {
    setProjects(getCachedProjects(userId));
  }, [userId]);

  useEffect(() => {
    syncFromCache();
    window.addEventListener(PROJECTS_CHANGE_EVENT, syncFromCache);
    return () => {
      window.removeEventListener(PROJECTS_CHANGE_EVENT, syncFromCache);
    };
  }, [syncFromCache]);

  const refreshProjects = useCallback(async () => {
    setIsLoading(true);
    try {
      const loaded = await loadProjects();
      setProjects(loaded);
    } catch (err) {
      console.warn('Could not load projects:', err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!userId) return;
    refreshProjects();
  }, [userId, refreshProjects]);

  const addProject = useCallback(
    async (draft: ProjectDraftInput) => {
      const created = await createProject(draft);
      setProjects(getCachedProjects(userId));
      return created;
    },
    [userId]
  );

  const editProject = useCallback(
    async (id: string, draft: ProjectDraftInput) => {
      const updated = await updateProject(id, draft);
      setProjects(getCachedProjects(userId));
      return updated;
    },
    [userId]
  );

  const removeProject = useCallback(
    async (id: string) => {
      await deleteProject(id);
      setProjects(getCachedProjects(userId));
    },
    [userId]
  );

  return {
    projects,
    isLoading,
    refreshProjects,
    addProject,
    editProject,
    removeProject,
  };
}
