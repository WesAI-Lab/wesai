import type { Project, Session } from '../types';
import { Role, MessageType } from '../types';
import { sanitizeProjectId } from './projectUtils';
import { normalizeSessionTags } from './sessionUtils';

export const LS_WORKSPACE_RECALL_KEY = 'wesai_workspace_recall_enabled';

const STOPWORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'but', 'if', 'then', 'else', 'when', 'while',
  'for', 'to', 'from', 'of', 'in', 'on', 'at', 'by', 'with', 'about', 'as',
  'is', 'am', 'are', 'was', 'were', 'be', 'been', 'being', 'have', 'has', 'had',
  'do', 'does', 'did', 'will', 'would', 'could', 'should', 'can', 'may', 'might',
  'this', 'that', 'these', 'those', 'i', 'me', 'my', 'you', 'your', 'we', 'our',
  'they', 'their', 'it', 'its', 'what', 'which', 'who', 'whom', 'how', 'why',
  'please', 'help', 'make', 'create', 'want', 'need', 'just', 'like', 'more',
]);

export interface WorkspaceRecallMatch {
  sessionId: string;
  title: string;
  projectName?: string;
  sameProject: boolean;
  updatedAt: number;
  score: number;
  excerpt: string;
}

export interface BuildWorkspaceRecallParams {
  currentSessionId?: string | null;
  currentProjectId?: string | null;
  currentTags?: readonly string[];
  query: string;
  sessions: readonly Session[];
  projects?: readonly Project[];
  maxMatches?: number;
  maxChars?: number;
}

export function getWorkspaceRecallEnabled(uid?: string | null): boolean {
  if (typeof window === 'undefined') return true;
  const scoped = uid ? localStorage.getItem(`${LS_WORKSPACE_RECALL_KEY}_${uid}`) : null;
  const raw = scoped ?? localStorage.getItem(LS_WORKSPACE_RECALL_KEY);
  if (raw === null) return true; // Enabled by default for ChatGPT-style workspace continuity
  return raw === 'true';
}

export function setWorkspaceRecallEnabled(enabled: boolean, uid?: string | null): void {
  if (typeof window === 'undefined') return;
  const value = String(Boolean(enabled));
  localStorage.setItem(LS_WORKSPACE_RECALL_KEY, value);
  if (uid) {
    localStorage.setItem(`${LS_WORKSPACE_RECALL_KEY}_${uid}`, value);
  }
}

export function extractQueryKeywords(query: string): string[] {
  const cleaned = query
    .toLowerCase()
    .replace(/[`*_#>\[\]()~]/g, ' ')
    .split(/[^a-z0-9_\-]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !STOPWORDS.has(t));

  return Array.from(new Set(cleaned)).slice(0, 16);
}

function buildSessionSnippet(session: Session, keywords: string[], maxSnippetChars = 420): string {
  const validMessages = (session.messages || []).filter(
    (m) =>
      m &&
      m.type !== MessageType.ERROR &&
      (m.role === Role.USER || m.role === Role.MODEL) &&
      typeof m.content === 'string' &&
      m.content.trim().length > 0
  );

  if (validMessages.length === 0) return '';

  // Drop lone initial assistant greeting if no user messages exist
  const hasUserMsg = validMessages.some((m) => m.role === Role.USER);
  if (!hasUserMsg) return '';

  // Score messages for keyword hit density so we surface the most relevant turn rather than generic intro
  let bestIdx = validMessages.length - 1;
  let bestHitScore = -1;
  for (let i = 0; i < validMessages.length; i++) {
    const lower = validMessages[i].content.toLowerCase();
    let hits = 0;
    for (const kw of keywords) {
      if (lower.includes(kw)) hits += 1;
    }
    if (hits > bestHitScore) {
      bestHitScore = hits;
      bestIdx = i;
    }
  }

  const chosen = validMessages[bestIdx];
  const compact = chosen.content.replace(/```[\s\S]*?```/g, '[code snippet]').replace(/\s+/g, ' ').trim();
  if (compact.length <= maxSnippetChars) return compact;
  return `${compact.slice(0, maxSnippetChars - 1).trimEnd()}…`;
}

export function findWorkspaceRecallMatches({
  currentSessionId,
  currentProjectId,
  currentTags,
  query,
  sessions,
  projects = [],
  maxMatches = 4,
  now = Date.now(),
}: Omit<BuildWorkspaceRecallParams, 'maxChars'> & { now?: number }): WorkspaceRecallMatch[] {
  const cleanProjectId = sanitizeProjectId(currentProjectId);
  const cleanCurrentTags = normalizeSessionTags(
    currentTags ? [...currentTags] : undefined
  );
  const activeTagSet = new Set(cleanCurrentTags);
  const keywords = extractQueryKeywords(query);
  const projectMap = new Map(projects.map((p) => [p.id, p]));

  if (keywords.length === 0 && !cleanProjectId && activeTagSet.size === 0) {
    return [];
  }

  const matches: WorkspaceRecallMatch[] = [];

  for (const session of sessions) {
    if (!session || session.id === currentSessionId || session.archived) continue;

    const sessionProjectId = sanitizeProjectId(session.projectId);
    const sameProject = Boolean(cleanProjectId && sessionProjectId === cleanProjectId);
    const sessionTags = normalizeSessionTags(session.tags);

    const excerpt = buildSessionSnippet(session, keywords);
    if (!excerpt) continue;

    const titleLower = (session.title || '').toLowerCase();
    const tagsLower = sessionTags.join(' ').toLowerCase();
    const corpusLower = (session.messages || [])
      .filter((m) => m.type !== MessageType.ERROR && typeof m.content === 'string')
      .map((m) => m.content)
      .join('\n')
      .toLowerCase();

    let score = 0;
    for (const kw of keywords) {
      if (titleLower.includes(kw)) score += 3.0;
      if (tagsLower.includes(kw)) score += 2.0;
      if (corpusLower.includes(kw)) score += 1.5;
    }

    let sharedTagCount = 0;
    if (activeTagSet.size > 0 && sessionTags.length > 0) {
      for (const tag of sessionTags) {
        if (activeTagSet.has(tag)) {
          sharedTagCount += 1;
        }
      }
      if (sharedTagCount > 0) {
        score += sharedTagCount * 3.5;
      }
    }

    if (sameProject) {
      // Strong boost for sibling chats inside the same project; also allow top sibling threads even on broad queries
      score = score > 0 ? score * 1.5 + 2.5 : 2.0;
    }

    if (score <= 0) continue;

    // Gentle recency tie-breaker (up to +0.5 for threads updated within the last 7 days)
    const ageDays = Math.max(0, (now - (session.updatedAt || 0)) / (1000 * 60 * 60 * 24));
    const recencyBoost = ageDays <= 7 ? 0.5 * (1 - ageDays / 7) : 0;

    const projectName = sessionProjectId ? projectMap.get(sessionProjectId)?.name : undefined;

    matches.push({
      sessionId: session.id,
      title: session.title,
      projectName,
      sameProject,
      updatedAt: session.updatedAt,
      score: Number((score + recencyBoost).toFixed(3)),
      excerpt,
    });
  }

  return matches
    .sort((a, b) => b.score - a.score || b.updatedAt - a.updatedAt)
    .slice(0, Math.max(1, maxMatches));
}

export function buildWorkspaceRecallContext(params: BuildWorkspaceRecallParams): string | undefined {
  const maxChars = params.maxChars ?? 2200;
  const matches = findWorkspaceRecallMatches(params);
  if (matches.length === 0) return undefined;

  const lines: string[] = [];
  let totalLen = 0;

  for (const m of matches) {
    const scopeLabel = m.sameProject
      ? `[Same Project${m.projectName ? `: ${m.projectName}` : ''}]`
      : m.projectName
      ? `[Project: ${m.projectName}]`
      : '[Workspace Chat]';
    const entry = `- ${scopeLabel} "${m.title}": ${m.excerpt}`;
    if (totalLen + entry.length + 1 > maxChars) {
      if (lines.length === 0) {
        lines.push(entry.slice(0, maxChars).trimEnd());
      }
      break;
    }
    lines.push(entry);
    totalLen += entry.length + 1;
  }

  return lines.length > 0 ? lines.join('\n') : undefined;
}
