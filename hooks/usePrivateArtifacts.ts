import { useCallback, useEffect, useState } from 'react';
import {
  assignPrivateArtifactToProject,
  deletePrivateArtifact,
  detachProjectFromPrivateArtifacts,
  getCachedPrivateArtifacts,
  loadPrivateArtifacts,
  PRIVATE_ARTIFACTS_CHANGE_EVENT,
  savePrivateArtifact,
  type SavePrivateArtifactInput,
} from '../services/privateArtifactService';
import type { PrivateArtifactRecord } from '../utils/privateArtifactUtils';

export function usePrivateArtifacts(userId?: string) {
  const [privateArtifacts, setPrivateArtifacts] = useState<PrivateArtifactRecord[]>(() =>
    getCachedPrivateArtifacts(userId)
  );
  const [isLoading, setIsLoading] = useState(false);

  const reloadPrivateArtifacts = useCallback(async () => {
    if (!userId) {
      setPrivateArtifacts([]);
      return [];
    }
    setIsLoading(true);
    try {
      const loaded = await loadPrivateArtifacts(userId);
      setPrivateArtifacts(loaded);
      return loaded;
    } finally {
      setIsLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    setPrivateArtifacts(getCachedPrivateArtifacts(userId));
    void reloadPrivateArtifacts();
  }, [userId, reloadPrivateArtifacts]);

  useEffect(() => {
    const syncFromCache = () => {
      setPrivateArtifacts(getCachedPrivateArtifacts(userId));
    };
    window.addEventListener(PRIVATE_ARTIFACTS_CHANGE_EVENT, syncFromCache);
    return () => window.removeEventListener(PRIVATE_ARTIFACTS_CHANGE_EVENT, syncFromCache);
  }, [userId]);

  const savePrivateArtifactItem = useCallback(
    async (input: SavePrivateArtifactInput) => {
      const saved = await savePrivateArtifact({ ...input, userId: input.userId || userId });
      setPrivateArtifacts(getCachedPrivateArtifacts(userId));
      return saved;
    },
    [userId]
  );

  const assignPrivateArtifactProject = useCallback(
    async (artifactId: string, projectId: string | null) => {
      const updated = await assignPrivateArtifactToProject(userId, artifactId, projectId);
      setPrivateArtifacts(getCachedPrivateArtifacts(userId));
      return updated;
    },
    [userId]
  );

  const detachProjectFromPrivateArtifactList = useCallback(
    async (projectId: string) => {
      await detachProjectFromPrivateArtifacts(userId, projectId);
      setPrivateArtifacts(getCachedPrivateArtifacts(userId));
    },
    [userId]
  );

  const removePrivateArtifactItem = useCallback(
    async (artifactId: string) => {
      await deletePrivateArtifact(userId, artifactId);
      setPrivateArtifacts(getCachedPrivateArtifacts(userId));
    },
    [userId]
  );

  return {
    privateArtifacts,
    isLoading,
    reloadPrivateArtifacts,
    savePrivateArtifactItem,
    assignPrivateArtifactProject,
    detachProjectFromPrivateArtifacts: detachProjectFromPrivateArtifactList,
    removePrivateArtifactItem,
  };
}
