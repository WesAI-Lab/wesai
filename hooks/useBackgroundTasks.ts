import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  BackgroundJobRecord,
  cancelBackgroundJob,
  createBackgroundJob,
  fetchBackgroundJob,
  getCachedBackgroundJobs,
  saveCachedBackgroundJobs,
} from '../services/backgroundJobService';
import type { BackgroundJobPreset } from '../utils/backgroundJobUtils';
import { useToast } from '../contexts/ToastContext';

const ACTIVE_STATUSES = new Set(['scheduled', 'queued', 'running']);

export function useBackgroundTasks(userId?: string | null) {
  const [jobs, setJobs] = useState<BackgroundJobRecord[]>(() => getCachedBackgroundJobs(userId));
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { addToast } = useToast();
  const notifiedIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const cached = getCachedBackgroundJobs(userId);
    setJobs(cached);
    for (const j of cached) {
      if (!ACTIVE_STATUSES.has(j.status)) {
        notifiedIdsRef.current.add(j.id);
      }
    }
  }, [userId]);

  useEffect(() => {
    saveCachedBackgroundJobs(jobs, userId);
  }, [jobs, userId]);

  const activeJobs = useMemo(
    () => jobs.filter((j) => ACTIVE_STATUSES.has(j.status)),
    [jobs]
  );

  // Adaptive polling ONLY while active background jobs exist (zero idle requests or Firestore ops)
  useEffect(() => {
    if (activeJobs.length === 0) return;

    let cancelled = false;
    const poll = async () => {
      const updates = await Promise.all(
        activeJobs.map(async (job) => {
          try {
            const latest = await fetchBackgroundJob(job.id);
            return latest ? { id: job.id, latest } : { id: job.id, missing: true as const };
          } catch {
            return null;
          }
        })
      );

      if (cancelled) return;

      setJobs((prev) => {
        let changed = false;
        const next = prev.map((item) => {
          const match = updates.find((u) => u && u.id === item.id);
          if (!match) return item;
          if ('missing' in match) {
            if (ACTIVE_STATUSES.has(item.status)) {
              changed = true;
              return {
                ...item,
                status: 'failed' as const,
                error: 'Task expired after server restart before completion.',
                completedAt: Date.now(),
              };
            }
            return item;
          }
          const latest = match.latest;
          if (
            latest.status !== item.status ||
            latest.result !== item.result ||
            latest.error !== item.error
          ) {
            changed = true;
            if (latest.status === 'completed' && !notifiedIdsRef.current.has(latest.id)) {
              notifiedIdsRef.current.add(latest.id);
              addToast(`Background task ready: "${latest.title}"`, 'success');
            } else if (latest.status === 'failed' && !notifiedIdsRef.current.has(latest.id)) {
              notifiedIdsRef.current.add(latest.id);
              addToast(`Background task failed: "${latest.title}"`, 'error');
            }
            return latest;
          }
          return item;
        });
        return changed ? next : prev;
      });
    };

    const intervalMs = activeJobs.some((j) => j.status === 'running' || j.status === 'queued')
      ? 2500
      : 5000;
    const timer = window.setInterval(poll, intervalMs);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [activeJobs, addToast]);

  const scheduleJob = useCallback(
    async (params: {
      title?: string;
      prompt: string;
      preset: BackgroundJobPreset;
      delayMs?: number;
      projectId?: string;
      projectName?: string;
      projectContext?: string;
    }) => {
      setIsSubmitting(true);
      try {
        const created = await createBackgroundJob(params);
        setJobs((prev) => [created, ...prev.filter((j) => j.id !== created.id)]);
        return created;
      } finally {
        setIsSubmitting(false);
      }
    },
    []
  );

  const cancelJob = useCallback(async (id: string) => {
    try {
      const updated = await cancelBackgroundJob(id);
      setJobs((prev) => prev.map((j) => (j.id === id ? updated : j)));
      return updated;
    } catch {
      // If server restarted or job evicted, mark cancelled locally
      setJobs((prev) =>
        prev.map((j) =>
          j.id === id ? { ...j, status: 'cancelled' as const, completedAt: Date.now() } : j
        )
      );
      return null;
    }
  }, []);

  const removeJob = useCallback((id: string) => {
    setJobs((prev) => prev.filter((j) => j.id !== id));
  }, []);

  const clearCompletedJobs = useCallback(() => {
    setJobs((prev) => prev.filter((j) => ACTIVE_STATUSES.has(j.status)));
  }, []);

  return {
    jobs,
    activeJobs,
    activeCount: activeJobs.length,
    isSubmitting,
    scheduleJob,
    cancelJob,
    removeJob,
    clearCompletedJobs,
  };
}
