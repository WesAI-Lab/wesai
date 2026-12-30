import { Role, type Session } from '../types';
import { extractArtifactsFromSessions } from './artifactExtractor';

export type AdminTab = 'quotas' | 'insights' | 'access' | 'apikeys';

export const ADMIN_EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0s';
  const whole = Math.floor(seconds);
  if (whole < 60) return `${whole}s`;
  const mins = Math.floor(whole / 60);
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  return `${hrs}h ${remMins}m`;
}

export function formatNumber(n: number): string {
  return new Intl.NumberFormat('en-US').format(n);
}

export interface AdminMemorySummaryInput {
  source?: string;
}

export interface AdminFirestoreMetrics {
  reads: number;
  writes: number;
}

export interface WorkspaceInsightsSummary {
  sessionCount: number;
  totalMessages: number;
  userMessages: number;
  modelMessages: number;
  estimatedKChars: number;
  modeDistribution: Array<{ mode: string; count: number; pct: number }>;
  artifactBreakdown: {
    htmlTools: number;
    codeFiles: number;
    images: number;
    total: number;
  };
  memoryBreakdown: {
    total: number;
    manual: number;
    chat: number;
    imported: number;
  };
  topThreads: Array<{
    id: string;
    title: string;
    mode: string;
    messageCount: number;
    updatedAt: number;
  }>;
  dailyActivity: Array<{ label: string; count: number }>;
  maxDaily: number;
  firestoreMetrics: AdminFirestoreMetrics;
}

export function computeWorkspaceInsights(params: {
  sessions: Session[];
  memories: AdminMemorySummaryInput[];
  firestoreMetrics: AdminFirestoreMetrics;
  now?: Date;
}): WorkspaceInsightsSummary {
  const { sessions, memories, firestoreMetrics, now = new Date() } = params;
  const artifacts = extractArtifactsFromSessions(sessions);

  let totalMessages = 0;
  let userMessages = 0;
  let modelMessages = 0;
  let totalCharacters = 0;
  const modeCounts = new Map<string, number>();

  // Last 14 calendar days
  const dayBuckets = new Map<string, { label: string; count: number }>();
  for (let i = 13; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(now.getDate() - i);
    const key = d.toISOString().slice(0, 10);
    const label = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    dayBuckets.set(key, { label, count: 0 });
  }

  const sessionRankings = sessions.map((s) => {
    const msgCount = s.messages.length;
    modeCounts.set(s.mode || 'chat', (modeCounts.get(s.mode || 'chat') ?? 0) + 1);
    for (const m of s.messages) {
      totalMessages += 1;
      if (m.role === Role.USER) userMessages += 1;
      else modelMessages += 1;
      totalCharacters += typeof m.content === 'string' ? m.content.length : 0;

      const ts = typeof m.timestamp === 'number' && m.timestamp > 0 ? m.timestamp : s.updatedAt;
      const dayKey = new Date(ts).toISOString().slice(0, 10);
      const existingBucket = dayBuckets.get(dayKey);
      if (existingBucket) {
        existingBucket.count += 1;
      }
    }
    return {
      id: s.id,
      title: s.title || 'Untitled chat',
      mode: s.mode || 'chat',
      messageCount: msgCount,
      updatedAt: s.updatedAt,
    };
  });

  sessionRankings.sort((a, b) => b.messageCount - a.messageCount);

  const modeDistribution = Array.from(modeCounts.entries())
    .map(([mode, count]) => ({
      mode,
      count,
      pct: sessions.length > 0 ? Math.round((count / sessions.length) * 100) : 0,
    }))
    .sort((a, b) => b.count - a.count);

  const artifactBreakdown = {
    htmlTools: artifacts.filter((a) => a.kind === 'html').length,
    codeFiles: artifacts.filter((a) => a.kind === 'code').length,
    images: artifacts.filter((a) => a.kind === 'image').length,
    total: artifacts.length,
  };

  const memoryBreakdown = {
    total: memories.length,
    manual: memories.filter((m) => m.source === 'manual').length,
    chat: memories.filter((m) => m.source === 'chat').length,
    imported: memories.filter((m) => m.source === 'import').length,
  };

  const dailyActivity = Array.from(dayBuckets.values());
  const maxDaily = Math.max(1, ...dailyActivity.map((d) => d.count));

  return {
    sessionCount: sessions.length,
    totalMessages,
    userMessages,
    modelMessages,
    estimatedKChars: Math.round(totalCharacters / 1000),
    modeDistribution,
    artifactBreakdown,
    memoryBreakdown,
    topThreads: sessionRankings.slice(0, 6),
    dailyActivity,
    maxDaily,
    firestoreMetrics,
  };
}

export function validateAllowlistCandidate(
  rawEmail: string,
  existingEmails: string[],
  maxEmails = 25
): { valid: true; email: string } | { valid: false; error: string } {
  const candidate = rawEmail.trim().toLowerCase();
  if (!ADMIN_EMAIL_PATTERN.test(candidate)) {
    return { valid: false, error: 'Enter a valid email address.' };
  }
  if (existingEmails.includes(candidate)) {
    return { valid: false, error: 'This email is already on the admin allowlist.' };
  }
  if (existingEmails.length >= maxEmails) {
    return { valid: false, error: `Maximum of ${maxEmails} admin emails reached.` };
  }
  return { valid: true, email: candidate };
}
