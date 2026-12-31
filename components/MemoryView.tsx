import React, { useCallback } from 'react';
import { Brain, LayoutGrid, SlidersHorizontal, Upload } from 'lucide-react';
import type { Project, Session } from '../types';
import IconTabBar from './IconTabBar';
import WorkspaceViewShell from './WorkspaceViewShell';
import MemoryHubPanel from './memory/MemoryHubPanel';
import MemoryImportPanel from './memory/MemoryImportPanel';
import MemoryManagePanel from './memory/MemoryManagePanel';
import MemoryInstructionsPanel from './memory/MemoryInstructionsPanel';
import { useMemoryViewState, type MemorySubView } from './memory/useMemoryViewState';

interface MemoryViewProps {
  userId?: string;
  userName?: string;
  projects?: Project[];
  onSessionsImported?: (sessions: Session[]) => void;
  isSidebarCollapsed?: boolean;
}

const SUB_VIEW_IDS: readonly MemorySubView[] = ['hub', 'manage', 'import', 'instructions'];

const MemoryView: React.FC<MemoryViewProps> = ({
  userId,
  userName,
  projects,
  onSessionsImported,
  isSidebarCollapsed = false,
}) => {
  const state = useMemoryViewState({
    userId,
    userName,
    projects,
    onSessionsImported,
  });

  const { setSubView, setNewMemoryText, setDismissedDraftTags, setCleanupNotice, setSelectedProposalIds, setCleanupProposals } = state;

  const handleBackToHub = useCallback(() => setSubView('hub'), [setSubView]);

  const handleNewMemoryTextChange = useCallback(
    (value: string) => {
      setNewMemoryText(value);
      if (!value.trim()) setDismissedDraftTags([]);
    },
    [setNewMemoryText, setDismissedDraftTags]
  );

  const handleDismissDraftTag = useCallback(
    (tag: string) => setDismissedDraftTags((prev) => [...prev, tag]),
    [setDismissedDraftTags]
  );

  const handleDismissNotice = useCallback(() => setCleanupNotice(null), [setCleanupNotice]);

  const handleToggleProposal = useCallback(
    (id: string, checked: boolean) => {
      setSelectedProposalIds((prev) => ({ ...prev, [id]: checked }));
    },
    [setSelectedProposalIds]
  );

  const handleUpdateProposalContent = useCallback(
    (id: string, mergedContent: string) => {
      setCleanupProposals((prev) =>
        prev.map((item) => (item.id === id ? { ...item, mergedContent } : item))
      );
    },
    [setCleanupProposals]
  );

  return (
    <WorkspaceViewShell
      title="Personal Intelligence"
      subtitle="Get more helpful responses and recommendations based on info about you and your world."
      isSidebarCollapsed={isSidebarCollapsed}
      mobileActions={[
        {
          id: 'memory-tab-hub',
          label: 'Overview',
          icon: LayoutGrid,
          checked: state.subView === 'hub',
          sectionLabel: 'Memory Sections',
          onSelect: () => state.setSubView('hub'),
        },
        {
          id: 'memory-tab-manage',
          label: 'Memories',
          icon: Brain,
          checked: state.subView === 'manage',
          statusText: String(state.memories.length),
          onSelect: () => state.setSubView('manage'),
        },
        {
          id: 'memory-tab-import',
          label: 'Import',
          icon: Upload,
          checked: state.subView === 'import',
          onSelect: () => state.setSubView('import'),
        },
        {
          id: 'memory-tab-instructions',
          label: 'Instructions',
          icon: SlidersHorizontal,
          checked: state.subView === 'instructions',
          onSelect: () => state.setSubView('instructions'),
        },
      ]}
      headerSubBar={
        <IconTabBar
          tabIdPrefix="memory-tab"
          ariaLabel="Memory sections"
          activeId={state.subView}
          onChange={state.setSubView}
          items={[
            { id: 'hub', label: 'Overview', icon: LayoutGrid, controlsId: 'memory-panel-hub' },
            {
              id: 'manage',
              label: 'Memories',
              icon: Brain,
              count: state.memories.length,
              controlsId: 'memory-panel-manage',
            },
            { id: 'import', label: 'Import', icon: Upload, controlsId: 'memory-panel-import' },
            {
              id: 'instructions',
              label: 'Instructions',
              shortLabel: 'Instruct',
              icon: SlidersHorizontal,
              controlsId: 'memory-panel-instructions',
            },
          ]}
        />
      }
    >
      <div className="max-w-4xl">
        {state.subView === 'hub' && (
          <MemoryHubPanel
            memoryCount={state.memories.length}
            enabled={state.enabled}
            autoExtract={state.autoExtract}
            summary={state.summary}
            customInstruction={state.customInstruction}
            isLoading={state.isLoading}
            isSummarizing={state.isSummarizing}
            isEditingSummary={state.isEditingSummary}
            summaryDraft={state.summaryDraft}
            isSavingSummary={state.isSavingSummary}
            summaryCopied={state.summaryCopied}
            onNavigate={state.setSubView}
            onToggleEnabled={state.handleToggleEnabled}
            onToggleAutoExtract={state.handleToggleAutoExtract}
            onCopyMemoryNotes={state.handleCopyMemoryNotes}
            onExportMemoryJson={state.handleExportMemoryJson}
            onCopySummary={state.handleCopySummary}
            onStartEditSummary={state.handleStartEditSummary}
            onCancelEditSummary={state.handleCancelEditSummary}
            onSaveSummaryEdit={state.handleSaveSummaryEdit}
            onSummaryDraftChange={state.setSummaryDraft}
            onGenerateSummary={state.handleGenerateSummary}
          />
        )}

        {state.subView === 'import' && (
          <MemoryImportPanel
            promptCopied={state.promptCopied}
            importText={state.importText}
            isImporting={state.isImporting}
            isImportingChats={state.isImportingChats}
            fileInputRef={state.fileInputRef}
            onBack={handleBackToHub}
            onCopyPrompt={state.handleCopyPrompt}
            onImportTextChange={state.setImportText}
            onImportMemories={state.handleImportMemories}
            onImportChatsFile={state.handleImportChatsFile}
          />
        )}

        {state.subView === 'manage' && (
          <MemoryManagePanel
            memories={state.memories}
            memoriesById={state.memoriesById}
            categoryTagCounts={state.categoryTagCounts}
            contextTagCounts={state.contextTagCounts}
            filteredMemories={state.filteredMemories}
            resolvedProjects={state.resolvedProjects}
            newMemoryText={state.newMemoryText}
            newMemoryTag={state.newMemoryTag}
            newMemoryAutoSuggestion={state.newMemoryAutoSuggestion}
            searchQuery={state.searchQuery}
            selectedMemoryTag={state.selectedMemoryTag}
            selectedContextTag={state.selectedContextTag}
            editingId={state.editingId}
            isSaving={state.isSaving}
            isAutoTagging={state.isAutoTagging}
            isScanningCleanup={state.isScanningCleanup}
            isApplyingCleanup={state.isApplyingCleanup}
            cleanupProposals={state.cleanupProposals}
            selectedProposalIds={state.selectedProposalIds}
            cleanupNotice={state.cleanupNotice}
            onBack={handleBackToHub}
            onNewMemoryTextChange={handleNewMemoryTextChange}
            onNewMemoryTagChange={state.setNewMemoryTag}
            onDismissDraftTag={handleDismissDraftTag}
            onAddSingleMemory={state.handleAddSingleMemory}
            onSearchQueryChange={state.setSearchQuery}
            onSelectMemoryTag={state.setSelectedMemoryTag}
            onSelectContextTag={state.setSelectedContextTag}
            onToggleContextTag={state.handleToggleContextTag}
            onAutoTagAllMemories={state.handleAutoTagAllMemories}
            onScanDuplicates={state.handleScanDuplicates}
            onExportMemoryJson={state.handleExportMemoryJson}
            onClearAll={state.handleClearAll}
            onDismissNotice={handleDismissNotice}
            onDismissProposals={state.handleDismissCleanupProposals}
            onApplySelectedMerges={state.handleApplySelectedMerges}
            onToggleProposal={handleToggleProposal}
            onUpdateProposalContent={handleUpdateProposalContent}
            onStartEdit={state.handleStartEdit}
            onCancelEdit={state.handleCancelEdit}
            onSaveEdit={state.handleSaveEdit}
            onDeleteMemory={state.handleDeleteMemory}
          />
        )}

        {state.subView === 'instructions' && (
          <MemoryInstructionsPanel
            customInstruction={state.customInstruction}
            isInstructionSaving={state.isInstructionSaving}
            onBack={handleBackToHub}
            onChange={state.setCustomInstruction}
            onClearRequest={state.handleRequestClearInstruction}
            onSave={state.handleSaveInstructions}
          />
        )}

        {SUB_VIEW_IDS.filter((id) => id !== state.subView).map((id) => (
          <div
            key={id}
            role="tabpanel"
            id={`memory-panel-${id}`}
            aria-labelledby={`memory-tab-${id}`}
            hidden
          />
        ))}
      </div>
    </WorkspaceViewShell>
  );
};

export default MemoryView;
