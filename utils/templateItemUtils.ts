import type { ArtifactTemplate } from '../data/artifactTemplates';
import {
  getTemplateCategoryLabel,
  type ExtendedTemplateCategory,
  type PublicTemplateRecord,
  type TemplateArtifactKind,
  type TemplateVisibility,
  type UserTemplateRecord,
} from '../services/templateService';
import { getEffectiveTemplateTags } from './templatePublishUtils';

export type TemplateScope = 'all' | 'favorites' | 'builtin' | 'mine' | 'community';

export interface LoadableTemplate {
  id: string;
  title: string;
  category: ExtendedTemplateCategory;
  categoryLabel: string;
  fileName: string;
  summary: string;
  followUpHint: string;
  kind: TemplateArtifactKind;
  language: string;
  content: string;
  tags?: string[];
  source: 'builtin' | 'mine' | 'community';
  visibility?: TemplateVisibility;
  publicTemplateId?: string;
  ownerId?: string;
  creatorName?: string;
  starCount?: number;
  forkCount?: number;
  forkedFromId?: string;
  isOwnedByCurrentUser?: boolean;
  userTemplateRecord?: UserTemplateRecord;
  updatedAt?: number;
}

export function buildPublicTemplateMap(
  publicTemplates: PublicTemplateRecord[]
): Map<string, PublicTemplateRecord> {
  const map = new Map<string, PublicTemplateRecord>();
  for (const pub of publicTemplates) {
    map.set(pub.id, pub);
  }
  return map;
}

export function buildUserByPublicIdMap(
  userTemplates: UserTemplateRecord[]
): Map<string, UserTemplateRecord> {
  const map = new Map<string, UserTemplateRecord>();
  for (const rec of userTemplates) {
    if (rec.publicTemplateId) {
      map.set(rec.publicTemplateId, rec);
    }
  }
  return map;
}

export function buildBuiltInTemplateItems(templates: ArtifactTemplate[]): LoadableTemplate[] {
  return templates.map((t) => {
    const kind = t.kind || 'html';
    const language = t.language || (t.kind === 'code' ? 'json' : 'html');
    return {
      id: t.id,
      title: t.title,
      category: t.category,
      categoryLabel: t.categoryLabel,
      fileName: t.fileName,
      summary: t.summary,
      followUpHint: t.followUpHint,
      kind,
      language,
      content: t.html,
      tags: getEffectiveTemplateTags({
        kind,
        language,
        fileName: t.fileName,
        title: t.title,
        content: t.html,
        category: t.category,
      }),
      source: 'builtin',
      isOwnedByCurrentUser: false,
    };
  });
}

export function buildUserTemplateItems(
  userTemplates: UserTemplateRecord[],
  publicById?: Map<string, PublicTemplateRecord>
): LoadableTemplate[] {
  return userTemplates.map((t) => {
    const pub = t.publicTemplateId && publicById ? publicById.get(t.publicTemplateId) : undefined;
    const isPublic = t.visibility === 'public';
    return {
      id: t.id,
      title: t.title,
      category: t.category,
      categoryLabel: getTemplateCategoryLabel(t.category),
      fileName: t.fileName,
      summary: t.summary || `Saved ${t.kind.toUpperCase()} template (${t.fileName}).`,
      followUpHint: t.followUpHint || `Customize ${t.fileName} to match your needs.`,
      kind: t.kind,
      language: t.language,
      content: t.content,
      tags: getEffectiveTemplateTags({
        tags: t.tags,
        kind: t.kind,
        language: t.language,
        fileName: t.fileName,
        title: t.title,
        content: t.content,
        category: t.category,
      }),
      source: 'mine',
      visibility: t.visibility,
      publicTemplateId: isPublic ? t.publicTemplateId : undefined,
      ownerId: isPublic ? (pub?.ownerId ?? t.userId) : t.userId,
      creatorName: isPublic ? pub?.creatorName : undefined,
      starCount: isPublic ? (pub?.starCount ?? 0) : undefined,
      forkCount: isPublic ? (pub?.forkCount ?? 0) : undefined,
      forkedFromId: t.forkedFromId,
      isOwnedByCurrentUser: true,
      userTemplateRecord: t,
      updatedAt: t.updatedAt,
    };
  });
}

export function buildCommunityTemplateItems(
  publicTemplates: PublicTemplateRecord[],
  options: {
    userByPublicId?: Map<string, UserTemplateRecord>;
    userId?: string;
    idPrefix?: string;
  } = {}
): LoadableTemplate[] {
  const { userByPublicId, userId, idPrefix = 'pub:' } = options;
  return publicTemplates.map((t) => {
    const ownedRecord = userByPublicId?.get(t.id);
    const isOwned = Boolean(ownedRecord) || (Boolean(userId) && t.ownerId === userId);
    return {
      id: `${idPrefix}${t.id}`,
      title: t.title,
      category: t.category,
      categoryLabel: getTemplateCategoryLabel(t.category),
      fileName: t.fileName,
      summary: t.summary || `Shared ${t.kind.toUpperCase()} community template.`,
      followUpHint: t.followUpHint || `Customize ${t.fileName} to match your needs.`,
      kind: t.kind,
      language: t.language,
      content: t.content,
      tags: getEffectiveTemplateTags({
        tags: t.tags,
        kind: t.kind,
        language: t.language,
        fileName: t.fileName,
        title: t.title,
        content: t.content,
        category: t.category,
      }),
      source: 'community',
      visibility: 'public',
      publicTemplateId: t.id,
      ownerId: t.ownerId,
      creatorName: t.creatorName,
      starCount: t.starCount,
      forkCount: t.forkCount,
      isOwnedByCurrentUser: isOwned,
      userTemplateRecord: ownedRecord,
      updatedAt: t.updatedAt,
    };
  });
}

export function buildUniqueTemplateCatalog(params: {
  builtInItems: LoadableTemplate[];
  userItems: LoadableTemplate[];
  communityItems: LoadableTemplate[];
  order?: 'library' | 'palette';
  excludeOwnedCommunity?: boolean;
}): LoadableTemplate[] {
  const {
    builtInItems,
    userItems,
    communityItems,
    order = 'library',
    excludeOwnedCommunity = false,
  } = params;

  const ownedPublicIds = new Set(
    userItems
      .map((t) => t.userTemplateRecord?.publicTemplateId)
      .filter((id): id is string => Boolean(id))
  );

  const nonDuplicateCommunity = communityItems.filter((item) => {
    const pubId = item.publicTemplateId ?? item.id.replace(/^pub:/, '');
    if (ownedPublicIds.has(pubId)) return false;
    if (excludeOwnedCommunity && item.isOwnedByCurrentUser) return false;
    return true;
  });

  if (order === 'palette') {
    return [...userItems, ...builtInItems, ...nonDuplicateCommunity];
  }
  return [...userItems, ...nonDuplicateCommunity, ...builtInItems];
}

export function getTemplateVisibilityLabel(template: Pick<LoadableTemplate, 'source' | 'visibility'>): string {
  if (template.source === 'builtin') return 'Built-in';
  return template.visibility === 'public' ? 'Public' : 'Private';
}
