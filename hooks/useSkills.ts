import { useState, useEffect, useCallback, useMemo } from 'react';
import { SKILL_TEMPLATES } from '../data/skills';
import { Skill } from '../types';
import {
  SKILLS_CHANGE_EVENT,
  createCustomSkill,
  deleteCustomSkill,
  getCachedCustomSkills,
  getCachedDefaultSkillId,
  loadSkillsState,
  setDefaultSkillId,
  updateCustomSkill,
} from '../services/skillsService';
import { SkillDraftInput, resolveSkillById } from '../utils/skillUtils';

export function useSkills(userId?: string | null) {
  const [customSkills, setCustomSkills] = useState<Skill[]>(() => getCachedCustomSkills(userId));
  const [defaultSkillId, setDefaultSkillIdState] = useState<string>(() =>
    getCachedDefaultSkillId(userId)
  );
  const [isLoading, setIsLoading] = useState(false);

  const syncFromCache = useCallback(() => {
    setCustomSkills(getCachedCustomSkills(userId));
    setDefaultSkillIdState(getCachedDefaultSkillId(userId));
  }, [userId]);

  useEffect(() => {
    syncFromCache();
    window.addEventListener(SKILLS_CHANGE_EVENT, syncFromCache);
    return () => {
      window.removeEventListener(SKILLS_CHANGE_EVENT, syncFromCache);
    };
  }, [syncFromCache]);

  const refreshSkills = useCallback(async () => {
    setIsLoading(true);
    try {
      const state = await loadSkillsState();
      setCustomSkills(state.customSkills);
      setDefaultSkillIdState(state.defaultSkillId);
    } catch (err) {
      console.warn('Could not sync skills state:', err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!userId) return;
    refreshSkills();
  }, [userId, refreshSkills]);

  const defaultSkill = useMemo(
    () => resolveSkillById(defaultSkillId, customSkills, SKILL_TEMPLATES),
    [defaultSkillId, customSkills]
  );

  const allSkills = useMemo(
    () => [...customSkills, ...SKILL_TEMPLATES],
    [customSkills]
  );

  const saveDefaultSkill = useCallback(async (skillId: string | null) => {
    const cleanId = await setDefaultSkillId(skillId);
    setDefaultSkillIdState(cleanId);
    return cleanId;
  }, []);

  const addSkill = useCallback(async (draft: SkillDraftInput) => {
    const created = await createCustomSkill(draft);
    setCustomSkills(getCachedCustomSkills(userId));
    return created;
  }, [userId]);

  const editSkill = useCallback(async (id: string, draft: SkillDraftInput) => {
    const updated = await updateCustomSkill(id, draft);
    setCustomSkills(getCachedCustomSkills(userId));
    return updated;
  }, [userId]);

  const removeSkill = useCallback(async (id: string) => {
    await deleteCustomSkill(id);
    setCustomSkills(getCachedCustomSkills(userId));
    setDefaultSkillIdState(getCachedDefaultSkillId(userId));
  }, [userId]);

  return {
    builtInSkills: SKILL_TEMPLATES,
    customSkills,
    allSkills,
    defaultSkillId,
    defaultSkill,
    isLoading,
    refreshSkills,
    saveDefaultSkill,
    addSkill,
    editSkill,
    removeSkill,
  };
}
