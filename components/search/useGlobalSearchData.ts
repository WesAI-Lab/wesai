import { useEffect, useMemo, useState } from 'react';
import {
  Brain,
  CalendarClock,
  Code2,
  FileJson,
  FileText,
  Folder,
  FolderOpen,
  LayoutTemplate,
  Moon,
  Plus,
  Scale,
  Settings,
  ShieldCheck,
  Sun,
  Wand2,
  Wrench,
} from 'lucide-react';
import { ARTIFACT_TEMPLATES } from '../../data/artifactTemplates';
import { SKILL_TEMPLATES } from '../../data/skills';
import { getCachedMemories, MEMORIES_CHANGE_EVENT } from '../../services/memoryService';
import {
  getCachedPublicTemplates,
  getCachedUserTemplates,
} from '../../services/templateService';
import type { Session, Skill } from '../../types';
import { extractArtifactsFromSessions } from '../../utils/artifactExtractor';
import { getCachedPrivateArtifacts, PRIVATE_ARTIFACTS_CHANGE_EVENT } from '../../services/privateArtifactService';
import { buildCombinedSearchArtifacts } from '../../utils/privateArtifactUtils';
import { navigateToLocalPath } from '../../utils/redirectUtils';
import {
  buildBuiltInTemplateItems,
  buildCommunityTemplateItems,
  buildPublicTemplateMap,
  buildUniqueTemplateCatalog,
  buildUserByPublicIdMap,
  buildUserTemplateItems,
} from '../../utils/templateItemUtils';
import type {
  CommandPaletteView,
  PaletteTemplatePayload,
  QuickActionItem,
  SkillSearchEntry,
} from './types';

interface UseGlobalSearchDataParams {
  isOpen: boolean;
  userId?: string;
  sessions: Session[];
  customSkills: Skill[];
  hasActiveMessages: boolean;
  isAdmin: boolean;
  theme: 'light' | 'dark';
  onNewSession?: () => void;
  onUseAutoSkillInChat?: () => void;
  onExportActiveSession?: (format: 'md' | 'json') => void;
  onNavigateView?: (view: CommandPaletteView) => void;
  onToggleTheme?: () => void;
  onOpenSettings?: () => void;
}

export function useGlobalSearchData({
  isOpen,
  userId,
  sessions,
  customSkills,
  hasActiveMessages,
  isAdmin,
  theme,
  onNewSession,
  onUseAutoSkillInChat,
  onExportActiveSession,
  onNavigateView,
  onToggleTheme,
  onOpenSettings,
}: UseGlobalSearchDataParams) {
  const [memoryVersion, setMemoryVersion] = useState(0);
  const [privateArtifactsVersion, setPrivateArtifactsVersion] = useState(0);

  useEffect(() => {
    const handleChange = () => setMemoryVersion((v) => v + 1);
    const handlePrivateChange = () => setPrivateArtifactsVersion((v) => v + 1);
    window.addEventListener(MEMORIES_CHANGE_EVENT, handleChange);
    window.addEventListener(PRIVATE_ARTIFACTS_CHANGE_EVENT, handlePrivateChange);
    return () => {
      window.removeEventListener(MEMORIES_CHANGE_EVENT, handleChange);
      window.removeEventListener(PRIVATE_ARTIFACTS_CHANGE_EVENT, handlePrivateChange);
    };
  }, []);

  const memories = useMemo(() => {
    if (!isOpen) return [];
    return getCachedMemories(userId);
    // memoryVersion intentionally invalidates cached memory reads after updates
  }, [isOpen, userId, memoryVersion]);

  const allArtifacts = useMemo(() => {
    if (!isOpen) return [];
    const sessionArtifacts = extractArtifactsFromSessions(sessions);
    const privateArtifacts = getCachedPrivateArtifacts(userId);
    return buildCombinedSearchArtifacts(sessionArtifacts, privateArtifacts);
  }, [isOpen, sessions, userId, privateArtifactsVersion]);

  const allTemplates = useMemo<PaletteTemplatePayload[]>(() => {
    if (!isOpen) return [];
    const rawUser = getCachedUserTemplates(userId);
    const rawPublic = getCachedPublicTemplates();
    const publicById = buildPublicTemplateMap(rawPublic);
    const userByPublicId = buildUserByPublicIdMap(rawUser);

    const builtInItems = buildBuiltInTemplateItems(ARTIFACT_TEMPLATES);
    const userItems = buildUserTemplateItems(rawUser, publicById);
    const communityItems = buildCommunityTemplateItems(rawPublic, {
      userByPublicId,
      userId,
      idPrefix: '',
    });

    return buildUniqueTemplateCatalog({
      builtInItems,
      userItems,
      communityItems,
      order: 'palette',
      excludeOwnedCommunity: true,
    });
  }, [isOpen, userId]);

  const allSkillEntries = useMemo<SkillSearchEntry[]>(() => {
    if (!isOpen) return [];
    const customIds = new Set(customSkills.map((s) => s.id));
    return [
      ...customSkills.map((skill) => ({
        id: skill.id,
        name: skill.name,
        description: skill.description,
        category: skill.category,
        instructions: skill.instructions,
        recommendedMode: skill.recommendedMode,
        skill,
        isCustom: true,
      })),
      ...SKILL_TEMPLATES.filter((s) => !customIds.has(s.id)).map((skill) => ({
        id: skill.id,
        name: skill.name,
        description: skill.description,
        category: skill.category,
        instructions: skill.instructions,
        recommendedMode: skill.recommendedMode,
        skill,
        isCustom: false,
      })),
    ];
  }, [isOpen, customSkills]);

  const quickActions = useMemo<QuickActionItem[]>(() => {
    const actions: QuickActionItem[] = [];
    if (onNewSession) {
      actions.push({
        id: 'new-chat',
        label: 'New Chat',
        description: 'Start a fresh conversation thread',
        keywords: ['create', 'thread', 'conversation', 'reset'],
        icon: Plus,
        run: onNewSession,
      });
    }
    if (onUseAutoSkillInChat) {
      actions.push({
        id: 'auto-skill',
        label: 'Enable Auto Skill Picking',
        description: 'Let WesAI choose the best skill per message in the active chat',
        keywords: ['auto', 'skill', 'routing', 'pick', 'intelligent'],
        icon: Wand2,
        run: onUseAutoSkillInChat,
      });
    }
    if (hasActiveMessages && onExportActiveSession) {
      actions.push(
        {
          id: 'export-chat-md',
          label: 'Export Active Chat as Markdown',
          description: 'Download the current conversation as a .md transcript',
          keywords: ['export', 'markdown', 'download', 'save', 'transcript'],
          icon: FileText,
          run: () => onExportActiveSession('md'),
        },
        {
          id: 'export-chat-json',
          label: 'Export Active Chat as JSON',
          description: 'Download structured messages and metadata as .json',
          keywords: ['export', 'json', 'download', 'backup'],
          icon: FileJson,
          run: () => onExportActiveSession('json'),
        }
      );
    }
    if (onNavigateView) {
      actions.push(
        {
          id: 'go-artifacts',
          label: 'Go to Artifacts Library',
          description: 'Browse outputs, favorites, insights, and shared links',
          keywords: ['library', 'artifacts', 'html', 'docs', 'shared', 'links'],
          icon: FolderOpen,
          run: () => onNavigateView('library'),
        },
        {
          id: 'go-templates',
          label: 'Go to Templates',
          description: 'Preview, edit, fork, and load reusable templates',
          keywords: ['templates', 'starter', 'reuse', 'fork'],
          icon: LayoutTemplate,
          run: () => onNavigateView('templates'),
        },
        {
          id: 'go-projects',
          label: 'Go to Projects',
          description: 'Organize threads, instructions, and context folders',
          keywords: ['projects', 'folders', 'context', 'workspace'],
          icon: Folder,
          run: () => onNavigateView('projects'),
        },
        {
          id: 'go-decisions',
          label: 'Go to Sort & Decide',
          description: 'Score, rank, and evaluate options with rubrics',
          keywords: ['decisions', 'score', 'rank', 'evaluate', 'rubric'],
          icon: Scale,
          run: () => onNavigateView('decisions'),
        },
        {
          id: 'go-memory',
          label: 'Go to Memory',
          description: 'Review saved context and personal intelligence',
          keywords: ['memory', 'memories', 'context', 'preferences'],
          icon: Brain,
          run: () => onNavigateView('memory'),
        },
        {
          id: 'go-skills',
          label: 'Go to Skills',
          description: 'Configure custom instructions and reusable skills',
          keywords: ['skills', 'prompts', 'instructions', 'tools'],
          icon: Wrench,
          run: () => onNavigateView('skills'),
        },
        {
          id: 'go-tasks',
          label: 'Go to Scheduled Tasks',
          description: 'Manage background and recurring tasks',
          keywords: ['tasks', 'schedule', 'background', 'jobs'],
          icon: CalendarClock,
          run: () => onNavigateView('tasks'),
        }
      );
      if (isAdmin) {
        actions.push({
          id: 'go-admin',
          label: 'Go to Admin & Quotas',
          description: 'Inspect usage metrics, quota probes, and alerts',
          keywords: ['admin', 'quotas', 'metrics', 'telemetry', 'alerts'],
          icon: ShieldCheck,
          run: () => onNavigateView('admin'),
        });
      }
    }
    if (onToggleTheme) {
      actions.push({
        id: 'toggle-theme',
        label: theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode',
        description: 'Toggle workspace appearance theme',
        keywords: ['theme', 'dark', 'light', 'appearance', 'color'],
        icon: theme === 'dark' ? Sun : Moon,
        run: onToggleTheme,
      });
    }
    if (onOpenSettings) {
      actions.push({
        id: 'open-settings',
        label: 'Open Settings',
        description: 'Account, avatar, tour, and workspace preferences',
        keywords: ['settings', 'preferences', 'account', 'profile'],
        icon: Settings,
        run: onOpenSettings,
      });
    }
    actions.push({
      id: 'open-vscode-extension',
      label: 'Download VS Code Extension',
      description: 'Open /vscode-extension to download and connect WesAI for VS Code',
      keywords: ['vscode', 'extension', 'ide', 'download', 'editor', 'zip', 'vsix'],
      icon: Code2,
      run: () => navigateToLocalPath('/vscode-extension'),
    });
    return actions;
  }, [
    hasActiveMessages,
    isAdmin,
    onExportActiveSession,
    onNavigateView,
    onNewSession,
    onOpenSettings,
    onToggleTheme,
    onUseAutoSkillInChat,
    theme,
  ]);

  return {
    memories,
    allArtifacts,
    allTemplates,
    allSkillEntries,
    quickActions,
  };
}
