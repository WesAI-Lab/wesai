import { Role, type Project, type Session } from '../types';
import { normalizeSessionTags } from './sessionUtils';

export function buildConversationExportFilename(
  title: string,
  ext: 'md' | 'json',
  date = new Date()
): string {
  const slug =
    (title || 'conversation')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'conversation';
  const isoDay = date.toISOString().slice(0, 10);
  return `${slug}_${isoDay}.${ext}`;
}

export function formatSessionAsMarkdown(
  session: Session,
  project?: Pick<Project, 'id' | 'name'> | null
): string {
  const lines: string[] = [];
  lines.push(`# ${session.title || 'WesAI Conversation'}`);
  lines.push('');

  const metaParts: string[] = [];
  if (session.mode) metaParts.push(`Mode: ${session.mode}`);
  if (project?.name) metaParts.push(`Project: ${project.name}`);
  const tags = normalizeSessionTags(session.tags);
  if (tags.length > 0) metaParts.push(`Tags: ${tags.map((t) => `#${t}`).join(' ')}`);
  metaParts.push(`Updated: ${new Date(session.updatedAt || Date.now()).toISOString()}`);

  lines.push(`> ${metaParts.join(' · ')}`);
  lines.push('');
  lines.push('---');
  lines.push('');

  for (const msg of session.messages) {
    const speaker = msg.role === Role.USER ? 'User' : 'WesAI';
    const timeStr = msg.timestamp ? ` (${new Date(msg.timestamp).toLocaleString()})` : '';
    lines.push(`## ${speaker}${timeStr}`);
    lines.push('');
    if (msg.attachments && msg.attachments.length > 0) {
      const names = msg.attachments.map((a) => a.fileName || a.mimeType).join(', ');
      lines.push(`*Attachments: ${names}*`);
      lines.push('');
    }
    lines.push((msg.content || '').trim() || '*(empty message)*');
    lines.push('');
  }

  return lines.join('\n').trimEnd() + '\n';
}

export function formatSessionAsJson(
  session: Session,
  project?: Pick<Project, 'id' | 'name'> | null
): string {
  const payload = {
    version: 1,
    exportedAt: new Date().toISOString(),
    id: session.id,
    title: session.title,
    mode: session.mode,
    tags: normalizeSessionTags(session.tags),
    ...(project ? { project: { id: project.id, name: project.name } } : {}),
    createdAt: session.createdAt,
    updatedAt: session.updatedAt,
    messages: session.messages.map((m) => ({
      id: m.id,
      role: m.role,
      type: m.type,
      content: m.content,
      timestamp: m.timestamp,
      ...(m.groundingMetadata && m.groundingMetadata.length > 0 ? { sources: m.groundingMetadata } : {}),
    })),
  };
  return JSON.stringify(payload, null, 2);
}

export function buildAllConversationsExportJson(
  sessions: readonly Session[],
  projects: readonly Pick<Project, 'id' | 'name'>[] = []
): string {
  const projectMap = new Map(projects.map((p) => [p.id, p.name]));
  const payload = {
    version: 2,
    exportedAt: new Date().toISOString(),
    app: 'WesAI',
    sessionCount: sessions.length,
    sessions: sessions.map((s) => ({
      id: s.id,
      title: s.title,
      mode: s.mode,
      ...(s.pinned ? { pinned: true } : {}),
      ...(s.archived ? { archived: true } : {}),
      ...(s.tags && s.tags.length > 0 ? { tags: normalizeSessionTags(s.tags) } : {}),
      ...(s.projectId
        ? {
            project: {
              id: s.projectId,
              ...(projectMap.has(s.projectId) ? { name: projectMap.get(s.projectId) } : {}),
            },
          }
        : {}),
      createdAt: s.createdAt,
      updatedAt: s.updatedAt,
      messages: s.messages.map((m) => ({
        id: m.id,
        role: m.role,
        type: m.type,
        content: m.content,
        timestamp: m.timestamp,
        ...(m.groundingMetadata && m.groundingMetadata.length > 0
          ? { sources: m.groundingMetadata }
          : {}),
      })),
    })),
  };
  return JSON.stringify(payload, null, 2);
}

export function downloadTextFile(
  filename: string,
  content: string,
  mimeType = 'text/plain;charset=utf-8;'
): void {
  if (typeof document === 'undefined') return;
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
