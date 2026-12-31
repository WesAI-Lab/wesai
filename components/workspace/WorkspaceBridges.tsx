import React, { Suspense, useCallback, useEffect, useState } from 'react';
import LoadingScreen from '../LoadingScreen';
import { useArtifact, type ArtifactItem } from '../../contexts/ArtifactContext';
import type { LoadableTemplate } from '../TemplateLibraryView';
import type { Project, ProjectDraftInput, Session, Skill } from '../../types';
import type { BackgroundJobRecord } from '../../services/backgroundJobService';
import type { BackgroundJobPreset } from '../../utils/backgroundJobUtils';
import type { LibraryArtifactItem } from '../../utils/artifactExtractor';
import { isPreviewableArtifact } from '../../utils/sandboxUtils';
import {
  privateArtifactToArtifactItem,
  type PrivateArtifactRecord,
} from '../../utils/privateArtifactUtils';

const ArtifactPanel = React.lazy(() => import('../ArtifactPanel'));
const TemplateLibraryView = React.lazy(() => import('../TemplateLibraryView'));
const ProjectsView = React.lazy(() => import('../ProjectsView'));
const GlobalSearchModal = React.lazy(() => import('../GlobalSearchModal'));
const BackgroundTasksView = React.lazy(() => import('../BackgroundTasksView'));

export const ArtifactSessionSync: React.FC<{ sessionId: string | null }> = ({ sessionId }) => {
  const { closeArtifact } = useArtifact();
  useEffect(() => {
    closeArtifact();
  }, [sessionId, closeArtifact]);
  return null;
};

export const LazyArtifactPanel: React.FC<{
  userId: string;
  reservedSidebarWidth: number;
  projects?: Project[];
  currentProjectId?: string | null;
  onSaveToLibrary?: (
    artifact: ArtifactItem,
    newContent: string,
    options?: {
      newFileName?: string;
      newLanguage?: string;
      newKind?: Exclude<ArtifactItem['kind'], 'pdf'>;
      versionNote?: string;
      projectId?: string | null;
    }
  ) => Promise<void>;
  onTemplatePublished?: () => void;
}> = ({ userId, reservedSidebarWidth, projects, currentProjectId, onSaveToLibrary, onTemplatePublished }) => {
  const { activeArtifact } = useArtifact();
  const [hasEverOpened, setHasEverOpened] = useState(() => Boolean(activeArtifact));

  useEffect(() => {
    if (activeArtifact && !hasEverOpened) {
      setHasEverOpened(true);
    }
  }, [activeArtifact, hasEverOpened]);

  if (!hasEverOpened && !activeArtifact) {
    return null;
  }

  return (
    <Suspense fallback={null}>
      <ArtifactPanel
        userId={userId}
        reservedSidebarWidth={reservedSidebarWidth}
        projects={projects}
        currentProjectId={currentProjectId}
        onSaveToLibrary={onSaveToLibrary}
        onTemplatePublished={onTemplatePublished}
      />
    </Suspense>
  );
};

export const TemplateLibraryBridge: React.FC<{
  userId: string;
  isSidebarCollapsed: boolean;
  onLoadTemplate: (template: LoadableTemplate, openArtifact: (item: ArtifactItem) => void) => void;
}> = ({ userId, isSidebarCollapsed, onLoadTemplate }) => {
  const { openArtifact } = useArtifact();
  return (
    <Suspense fallback={<LoadingScreen status="Loading Templates..." />}>
      <TemplateLibraryView
        userId={userId}
        isSidebarCollapsed={isSidebarCollapsed}
        onLoadTemplate={(template) => onLoadTemplate(template, openArtifact)}
      />
    </Suspense>
  );
};

export const ProjectsBridge: React.FC<{
  userId: string;
  projects: Project[];
  sessions: Session[];
  privateArtifacts?: PrivateArtifactRecord[];
  isLoading: boolean;
  initialProjectId: string | null;
  workspaceRecallEnabled: boolean;
  onToggleWorkspaceRecall: () => void;
  onAddProject: (draft: ProjectDraftInput) => Promise<Project>;
  onEditProject: (id: string, draft: ProjectDraftInput) => Promise<Project>;
  onRemoveProject: (id: string) => Promise<void>;
  onDetachProjectFromSessions: (projectId: string) => Promise<void>;
  onDetachProjectFromPrivateArtifacts?: (projectId: string) => Promise<void>;
  onAssignPrivateArtifactToProject?: (
    artifactId: string,
    projectId: string | null
  ) => Promise<PrivateArtifactRecord | null>;
  onUsePrivateArtifactInChat?: (record: PrivateArtifactRecord, projectId?: string) => void;
  onStartChatInProject: (projectId: string) => void;
  onOpenSession: (sessionId: string) => void;
  onAssignSessionToProject: (sessionId: string, projectId: string | null) => Promise<string>;
  onUpdateSessionTags: (sessionId: string, tags: string[]) => Promise<string[]>;
  onScheduleTaskInProject?: (project: Project) => void;
  onPreviewImage: (src: string) => void;
  onOpenMemory: () => void;
  isSidebarCollapsed: boolean;
}> = ({
  userId,
  projects,
  sessions,
  privateArtifacts = [],
  isLoading,
  initialProjectId,
  workspaceRecallEnabled,
  onToggleWorkspaceRecall,
  onAddProject,
  onEditProject,
  onRemoveProject,
  onDetachProjectFromSessions,
  onDetachProjectFromPrivateArtifacts,
  onAssignPrivateArtifactToProject,
  onUsePrivateArtifactInChat,
  onStartChatInProject,
  onOpenSession,
  onAssignSessionToProject,
  onUpdateSessionTags,
  onScheduleTaskInProject,
  onPreviewImage,
  onOpenMemory,
  isSidebarCollapsed,
}) => {
  const { openArtifact } = useArtifact();
  const handleOpenArtifact = useCallback(
    (item: LibraryArtifactItem) => {
      if (item.kind === 'image') {
        onPreviewImage(item.content);
        return;
      }
      openArtifact({
        id: item.id,
        title: item.title,
        language: item.language,
        kind: item.kind,
        content: item.content,
        fileName: item.fileName,
        initialView: isPreviewableArtifact(item.content, item.language, item.fileName, item.kind) ? 'preview' : 'code',
        sessionId: item.sessionId,
        sessionTitle: item.sessionTitle,
        messageId: item.messageId,
        timestamp: item.timestamp,
      });
    },
    [onPreviewImage, openArtifact]
  );
  const handleOpenPrivateArtifact = useCallback(
    (record: PrivateArtifactRecord) => {
      openArtifact(privateArtifactToArtifactItem(record));
    },
    [openArtifact]
  );
  return (
    <Suspense fallback={<LoadingScreen status="Loading Projects Workspace..." />}>
      <ProjectsView
        userId={userId}
        projects={projects}
        sessions={sessions}
        privateArtifacts={privateArtifacts}
        isLoading={isLoading}
        initialProjectId={initialProjectId}
        workspaceRecallEnabled={workspaceRecallEnabled}
        onToggleWorkspaceRecall={onToggleWorkspaceRecall}
        onAddProject={onAddProject}
        onEditProject={onEditProject}
        onRemoveProject={onRemoveProject}
        onDetachProjectFromSessions={onDetachProjectFromSessions}
        onDetachProjectFromPrivateArtifacts={onDetachProjectFromPrivateArtifacts}
        onAssignPrivateArtifactToProject={onAssignPrivateArtifactToProject}
        onUsePrivateArtifactInChat={onUsePrivateArtifactInChat}
        onOpenPrivateArtifact={handleOpenPrivateArtifact}
        onStartChatInProject={onStartChatInProject}
        onOpenSession={onOpenSession}
        onAssignSessionToProject={onAssignSessionToProject}
        onUpdateSessionTags={onUpdateSessionTags}
        onScheduleTaskInProject={onScheduleTaskInProject}
        onOpenArtifact={handleOpenArtifact}
        onOpenMemory={onOpenMemory}
        isSidebarCollapsed={isSidebarCollapsed}
      />
    </Suspense>
  );
};

export const CommandPaletteBridge: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  sessions: Session[];
  projects: Project[];
  customSkills: Skill[];
  hasActiveMessages: boolean;
  isAdmin: boolean;
  theme: 'light' | 'dark';
  userId: string;
  onSelectSession: (sessionId: string) => void;
  onPreviewImage: (src: string) => void;
  onNavigateView: (
    view: 'chat' | 'library' | 'projects' | 'tasks' | 'templates' | 'decisions' | 'memory' | 'skills' | 'admin'
  ) => void;
  onNewSession: () => void;
  onLoadTemplate: (template: LoadableTemplate, openArtifact: (item: ArtifactItem) => void) => void;
  onSelectSkill: (skill: Skill) => void;
  onUseAutoSkillInChat: () => void;
  onStartChatInProject: (projectId: string) => void;
  onOpenProject: (projectId: string) => void;
  onExportActiveSession: (format: 'md' | 'json') => void;
  onToggleTheme: () => void;
  onOpenSettings: () => void;
}> = ({
  isOpen,
  onClose,
  sessions,
  projects,
  customSkills,
  hasActiveMessages,
  isAdmin,
  theme,
  userId,
  onSelectSession,
  onPreviewImage,
  onNavigateView,
  onNewSession,
  onLoadTemplate,
  onSelectSkill,
  onUseAutoSkillInChat,
  onStartChatInProject,
  onOpenProject,
  onExportActiveSession,
  onToggleTheme,
  onOpenSettings,
}) => {
  const { openArtifact } = useArtifact();
  return (
    <Suspense fallback={null}>
      <GlobalSearchModal
        isOpen={isOpen}
        onClose={onClose}
        sessions={sessions}
        projects={projects}
        customSkills={customSkills}
        hasActiveMessages={hasActiveMessages}
        isAdmin={isAdmin}
        theme={theme}
        userId={userId}
        onSelectSession={onSelectSession}
        onOpenMemory={() => onNavigateView('memory')}
        onNavigateView={onNavigateView}
        onNewSession={onNewSession}
        onOpenArtifact={(item) => {
          if (item.kind === 'image') {
            onPreviewImage(item.content);
            return;
          }
          const displayItem = item as typeof item & {
            privateArtifactId?: string;
            publishedTemplateId?: string;
            projectId?: string;
            artifactKey?: string;
          };
          openArtifact({
            id: item.id,
            privateArtifactId: displayItem.privateArtifactId,
            publishedTemplateId: displayItem.publishedTemplateId,
            projectId: displayItem.projectId,
            artifactKey: displayItem.artifactKey,
            title: item.title,
            language: item.language,
            kind: item.kind,
            content: item.content,
            fileName: item.fileName,
            initialView: isPreviewableArtifact(item.content, item.language, item.fileName, item.kind) ? 'preview' : 'code',
            sessionId: displayItem.privateArtifactId ? undefined : item.sessionId,
            sessionTitle: item.sessionTitle,
            messageId: item.messageId,
            timestamp: item.timestamp,
          });
        }}
        onLoadTemplate={(template) => onLoadTemplate(template as LoadableTemplate, openArtifact)}
        onSelectSkill={onSelectSkill}
        onUseAutoSkillInChat={onUseAutoSkillInChat}
        onStartChatInProject={onStartChatInProject}
        onOpenProject={onOpenProject}
        onExportActiveSession={onExportActiveSession}
        onToggleTheme={onToggleTheme}
        onOpenSettings={onOpenSettings}
      />
    </Suspense>
  );
};

export const BackgroundTasksBridge: React.FC<{
  jobs: BackgroundJobRecord[];
  projects: Project[];
  initialProjectId: string | null;
  isSubmitting: boolean;
  onScheduleJob: (params: {
    title?: string;
    prompt: string;
    preset: BackgroundJobPreset;
    delayMs?: number;
    projectId?: string;
    projectName?: string;
    projectContext?: string;
  }) => Promise<BackgroundJobRecord>;
  onCancelJob: (id: string) => Promise<BackgroundJobRecord | null>;
  onRemoveJob: (id: string) => void;
  onClearCompleted: () => void;
  onInsertIntoChat: (job: BackgroundJobRecord) => void;
  isSidebarCollapsed: boolean;
}> = ({
  jobs,
  projects,
  initialProjectId,
  isSubmitting,
  onScheduleJob,
  onCancelJob,
  onRemoveJob,
  onClearCompleted,
  onInsertIntoChat,
  isSidebarCollapsed,
}) => {
  const { openArtifact } = useArtifact();
  return (
    <Suspense fallback={<LoadingScreen status="Loading Background Tasks..." />}>
      <BackgroundTasksView
        jobs={jobs}
        projects={projects}
        initialProjectId={initialProjectId}
        isSubmitting={isSubmitting}
        onScheduleJob={onScheduleJob}
        onCancelJob={onCancelJob}
        onRemoveJob={onRemoveJob}
        onClearCompleted={onClearCompleted}
        onOpenArtifact={openArtifact}
        onInsertIntoChat={onInsertIntoChat}
        isSidebarCollapsed={isSidebarCollapsed}
      />
    </Suspense>
  );
};
