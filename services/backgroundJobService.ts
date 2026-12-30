import type {
  BackgroundJobPreset,
  BackgroundJobStatus,
} from '../utils/backgroundJobUtils';
import { MAX_STORED_JOBS } from '../utils/backgroundJobUtils';
import { getStoredGeminiModelSelection } from '../utils/geminiModelRouting';
import { getCurrentUserIdToken } from './authService';

export interface BackgroundJobRecord {
  id: string;
  title: string;
  prompt: string;
  preset: BackgroundJobPreset;
  artifactKind: 'html' | 'markdown';
  suggestedFileName: string;
  status: BackgroundJobStatus;
  createdAt: number;
  runAt: number;
  startedAt?: number;
  completedAt?: number;
  projectId?: string;
  projectName?: string;
  result?: string;
  model?: string;
  error?: string;
}

const LS_JOBS_KEY = 'wesai_background_jobs';

function getJobsStorageKey(uid?: string | null): string {
  return uid ? `${LS_JOBS_KEY}_${uid}` : `${LS_JOBS_KEY}_guest`;
}

export function getCachedBackgroundJobs(uid?: string | null): BackgroundJobRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(getJobsStorageKey(uid));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, MAX_STORED_JOBS) : [];
  } catch {
    return [];
  }
}

export function saveCachedBackgroundJobs(
  jobs: BackgroundJobRecord[],
  uid?: string | null
): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(
      getJobsStorageKey(uid),
      JSON.stringify(jobs.slice(0, MAX_STORED_JOBS))
    );
  } catch {
    // Ignore storage quota errors
  }
}

export async function createBackgroundJob(params: {
  title?: string;
  prompt: string;
  preset: BackgroundJobPreset;
  delayMs?: number;
  projectId?: string;
  projectName?: string;
  projectContext?: string;
}): Promise<BackgroundJobRecord> {
  const preferredModel = getStoredGeminiModelSelection() ?? undefined;
  const idToken = await getCurrentUserIdToken();
  const response = await fetch('/api/jobs', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
    },
    body: JSON.stringify({
      ...params,
      preferredModel,
    }),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data?.job) {
    throw new Error(data?.error || 'Could not schedule background task.');
  }
  return data.job as BackgroundJobRecord;
}

export async function fetchBackgroundJob(id: string): Promise<BackgroundJobRecord | null> {
  const response = await fetch(`/api/jobs/${encodeURIComponent(id)}`, {
    method: 'GET',
    cache: 'no-store',
  });
  if (response.status === 404) return null;
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data?.job) {
    throw new Error(data?.error || 'Failed to check background task status.');
  }
  return data.job as BackgroundJobRecord;
}

export async function cancelBackgroundJob(id: string): Promise<BackgroundJobRecord> {
  const response = await fetch(`/api/jobs/${encodeURIComponent(id)}/cancel`, {
    method: 'POST',
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data?.job) {
    throw new Error(data?.error || 'Could not cancel background task.');
  }
  return data.job as BackgroundJobRecord;
}
