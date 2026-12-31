import type React from 'react';
import type { Project, Session, Skill } from '../../types';
import type { LibraryArtifactItem } from '../../utils/artifactExtractor';
import type { CommandActionEntry, TagSearchEntry } from '../../utils/globalSearchUtils';
import type { LoadableTemplate } from '../../utils/templateItemUtils';
import type { MemoryEntry } from '../../services/memoryService';

export type CommandPaletteView =
  | 'chat'
  | 'library'
  | 'projects'
  | 'tasks'
  | 'templates'
  | 'decisions'
  | 'memory'
  | 'skills'
  | 'admin';

export type PaletteTemplatePayload = LoadableTemplate;

export interface QuickActionItem extends CommandActionEntry {
  icon: React.ElementType;
  shortcut?: string;
  run: () => void;
}

export type FilterType =
  | 'all'
  | 'actions'
  | 'sessions'
  | 'artifacts'
  | 'templates'
  | 'skills'
  | 'projects'
  | 'memories';

export interface SkillSearchEntry {
  id: string;
  name: string;
  description: string;
  category: Skill['category'];
  instructions: string;
  recommendedMode?: Skill['recommendedMode'];
  skill: Skill;
  isCustom: boolean;
}

export interface SessionDisplayMatch {
  session: Session;
  visibleBadges: string[];
  overflowCount: number;
  matchedTagSet: Set<string>;
  snippet: string;
}

export interface MemoryDisplayMatch {
  entry: MemoryEntry;
  cleanTag: string;
  contextTags: string[];
}

export type SearchResultItem =
  | { kind: 'action'; id: string; action: QuickActionItem }
  | { kind: 'tag'; id: string; tag: string }
  | { kind: 'session'; id: string; session: Session }
  | { kind: 'artifact'; id: string; artifact: LibraryArtifactItem }
  | { kind: 'template'; id: string; template: PaletteTemplatePayload }
  | { kind: 'skill'; id: string; skill: Skill; isCustom: boolean }
  | { kind: 'project'; id: string; project: Project }
  | { kind: 'memory'; id: string; content: string; source: string; tag: string };

export interface SearchResultsSnapshot {
  actions: QuickActionItem[];
  totalMatchedActions: number;
  tags: TagSearchEntry[];
  sessions: SessionDisplayMatch[];
  artifacts: LibraryArtifactItem[];
  templates: PaletteTemplatePayload[];
  skills: SkillSearchEntry[];
  projects: Project[];
  memories: MemoryDisplayMatch[];
  totalMatchedSessions: number;
  totalMatchedArtifacts: number;
  totalMatchedTemplates: number;
  totalMatchedSkills: number;
  totalMatchedProjects: number;
  totalMatchedMemories: number;
}
