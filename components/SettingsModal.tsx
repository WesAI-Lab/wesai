import React, { useState, useEffect, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import clsx from 'clsx';
import {
  X,
  SlidersHorizontal,
  User,
  Brain,
  Keyboard,
  Database,
  Camera,
  Loader2,
  LogOut,
  ArrowLeftRight,
  Check,
  ArrowUpRight,
  Download,
  Trash2,
  RotateCcw,
  Sparkles,
  Link2,
  Copy,
  ExternalLink,
} from 'lucide-react';
import UserAvatar from './UserAvatar';
import { SettingsRow, ThemeOptionCard, ShortcutRow } from './SettingsComponents';
import { COMPACT_ICON_TILE_TOKENS } from './IconTabBar';
import { UserProfile, Session, Skill } from '../types';
import { useUserSettings } from '../hooks/useUserSettings';
import { useArtifact } from '../contexts/ArtifactContext';
import { useToast } from '../contexts/ToastContext';
import { useConfirm } from '../contexts/ConfirmationContext';
import { useDialogFocus } from '../hooks/useDialogFocus';
import { useSkills } from '../hooks/useSkills';
import { AUTO_SKILL_ID } from '../utils/skillUtils';
import { shouldConfirmClearInstruction } from '../utils/confirmationUtils';
import {
  getCachedMemories,
  getCachedMemoryEnabled,
  getCachedMemorySummary,
  getCachedAutoExtractEnabled,
  setAutoExtractEnabled,
} from '../services/memoryService';
import { getCachedCustomInstruction } from '../services/authService';
import {
  loadAllSessionsForExport,
  type ExportSessionsProgress,
} from '../services/storageService';
import { getCachedProjects } from '../services/projectService';
import { buildAllConversationsExportJson, downloadTextFile } from '../utils/conversationExport';
import { deleteAllUserAccountData } from '../services/accountDataService';
import { buildWesAiMemoryExport, downloadWesAiMemoryExport } from '../utils/memoryExportUtils';
import {
  ACCENT_PALETTES,
  ACCENT_PALETTE_EVENT,
  AccentPaletteId,
  applyAccentPalette,
  readStoredAccentPalette,
} from '../utils/accentPalette';
import {
  fetchCurrentUserQuota,
  QUOTA_UPDATED_EVENT,
  type ClientUserQuotaSnapshot,
} from '../services/quotaService';
import {
  SHARED_ARTIFACTS_CHANGE_EVENT,
  listUserSharedArtifacts,
  revokeSharedArtifactById,
  type SharedArtifact,
} from '../services/sharedArtifactService';
import { buildShareUrl } from '../utils/sharedArtifactUtils';

type SettingsTab = 'general' | 'account' | 'personalization' | 'shortcuts' | 'data';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: UserProfile | null;
  onSignOut: () => void | Promise<void>;
  onSwitchAccount?: () => Promise<UserProfile | void>;
  onClearAllHistory: () => void | Promise<void>;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  userAvatar: string | null;
  googleAvatar?: string | null;
  hasCustomAvatar?: boolean;
  onUpdateAvatar: (avatar: string | null) => void | Promise<void>;
  onRestartTour?: () => void;
  onOpenMemory?: () => void;
  onOpenSkills?: () => void;
  sessions?: Session[];
}

const NAV_ITEMS: { id: SettingsTab; label: string; shortLabel: string; icon: React.ElementType }[] = [
  { id: 'general', label: 'General', shortLabel: 'General', icon: SlidersHorizontal },
  { id: 'account', label: 'Account', shortLabel: 'Account', icon: User },
  { id: 'personalization', label: 'Personalization', shortLabel: 'Memory', icon: Brain },
  { id: 'shortcuts', label: 'Shortcuts', shortLabel: 'Keys', icon: Keyboard },
  { id: 'data', label: 'Data', shortLabel: 'Data', icon: Database },
];

const SHORTCUTS: { label: string; keys: string[] }[] = [
  { label: 'Focus message input', keys: ['Cmd', 'K'] },
  { label: 'New conversation', keys: ['Cmd', 'Shift', 'N'] },
  { label: 'Toggle sidebar', keys: ['Cmd', '/'] },
  { label: 'Open settings', keys: ['Cmd', 'Shift', 'S'] },
  { label: 'Switch mode', keys: ['Alt', '1–6'] },
  { label: 'Previous / next chat', keys: ['Alt', '↑ / ↓'] },
  { label: 'Play Ninja Jump', keys: ['Alt', 'G'] },
];

const MAX_INSTRUCTION_CHARS = 8000;

function formatMemberSince(iso?: string): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
}

const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  user,
  onSignOut,
  onSwitchAccount,
  onClearAllHistory,
  theme,
  onToggleTheme,
  userAvatar,
  googleAvatar = null,
  hasCustomAvatar = false,
  onUpdateAvatar,
  onRestartTour,
  onOpenMemory,
  onOpenSkills,
  sessions = [],
}) => {
  const [mounted, setMounted] = useState(false);
  const [activeTab, setActiveTab] = useState<SettingsTab>('general');
  const [isSwitchingAccount, setIsSwitchingAccount] = useState(false);
  const [switchAccountError, setSwitchAccountError] = useState<string | null>(null);
  const [isExportingSessions, setIsExportingSessions] = useState(false);
  const [exportProgress, setExportProgress] = useState<ExportSessionsProgress | null>(null);
  const [isDeletingAccountData, setIsDeletingAccountData] = useState(false);
  const [deletionStage, setDeletionStage] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const { autoOpenArtifacts, setAutoOpenArtifacts } = useArtifact();
  const { addToast } = useToast();
  const confirm = useConfirm();
  const [autoExtractMemories, setAutoExtractMemories] = useState<boolean>(() =>
    getCachedAutoExtractEnabled(user?.id)
  );
  const [activePalette, setActivePalette] = useState<AccentPaletteId>(() => readStoredAccentPalette());

  useEffect(() => {
    const handlePaletteChange = () => {
      setActivePalette(readStoredAccentPalette());
    };
    window.addEventListener(ACCENT_PALETTE_EVENT, handlePaletteChange);
    return () => window.removeEventListener(ACCENT_PALETTE_EVENT, handlePaletteChange);
  }, []);

  const {
    customInstruction,
    setCustomInstruction,
    isInstructionSaved,
    hasUnsavedInstructionChanges,
    isSavingInstruction,
    handleSaveInstruction,
    handleClearInstruction,
    isAvatarUploading,
    avatarError,
    handleAvatarSelect,
    handleResetAvatar,
    triggerAvatarUpload,
    fileInputRef,
  } = useUserSettings({ userId: user?.id, onUpdateAvatar, isOpen });

  const {
    customSkills,
    builtInSkills,
    defaultSkillId,
    saveDefaultSkill,
  } = useSkills(user?.id);

  useEffect(() => {
    setMounted(true);
    return () => setMounted(false);
  }, []);

  const [userQuota, setUserQuota] = useState<ClientUserQuotaSnapshot | null>(null);
  const [isQuotaLoading, setIsQuotaLoading] = useState(false);
  const [sharedLinks, setSharedLinks] = useState<SharedArtifact[]>([]);
  const [isSharedLinksLoading, setIsSharedLinksLoading] = useState(false);
  const [sharedLinksLoaded, setSharedLinksLoaded] = useState(false);
  const [sharedLinksError, setSharedLinksError] = useState<string | null>(null);
  const [revokingShareId, setRevokingShareId] = useState<string | null>(null);
  const [copiedShareId, setCopiedShareId] = useState<string | null>(null);

  const loadQuota = useCallback(async () => {
    setIsQuotaLoading(true);
    try {
      const snapshot = await fetchCurrentUserQuota();
      setUserQuota(snapshot);
    } catch {
      // Leave existing snapshot if offline or transient error
    } finally {
      setIsQuotaLoading(false);
    }
  }, []);

  const loadSharedLinks = useCallback(async () => {
    if (!user?.id) return;
    setIsSharedLinksLoading(true);
    setSharedLinksError(null);
    try {
      const items = await listUserSharedArtifacts(user.id);
      setSharedLinks(items);
      setSharedLinksLoaded(true);
    } catch (err) {
      setSharedLinksError(
        err instanceof Error ? err.message : 'Could not load shared links.'
      );
    } finally {
      setIsSharedLinksLoading(false);
    }
  }, [user?.id]);

  useEffect(() => {
    setSharedLinks([]);
    setSharedLinksLoaded(false);
    setSharedLinksError(null);
  }, [user?.id]);

  useEffect(() => {
    if (!isOpen || activeTab !== 'data' || !user?.id) return;
    if (!sharedLinksLoaded && !isSharedLinksLoading) {
      void loadSharedLinks();
    }
  }, [isOpen, activeTab, user?.id, sharedLinksLoaded, isSharedLinksLoading, loadSharedLinks]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleSharedChanged = () => {
      if (isOpen && activeTab === 'data' && user?.id) {
        void loadSharedLinks();
      } else {
        setSharedLinksLoaded(false);
      }
    };
    window.addEventListener(SHARED_ARTIFACTS_CHANGE_EVENT, handleSharedChanged);
    return () => window.removeEventListener(SHARED_ARTIFACTS_CHANGE_EVENT, handleSharedChanged);
  }, [isOpen, activeTab, user?.id, loadSharedLinks]);

  useEffect(() => {
    if (!isOpen || activeTab !== 'account') return;
    void loadQuota();
  }, [isOpen, activeTab, loadQuota]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleQuotaEvent = (evt: Event) => {
      const custom = evt as CustomEvent<ClientUserQuotaSnapshot | null>;
      if (custom.detail) {
        setUserQuota(custom.detail);
      } else if (isOpen && activeTab === 'account') {
        void loadQuota();
      }
    };
    window.addEventListener(QUOTA_UPDATED_EVENT, handleQuotaEvent);
    return () => window.removeEventListener(QUOTA_UPDATED_EVENT, handleQuotaEvent);
  }, [isOpen, activeTab, loadQuota]);

  const handleCopySharedLink = useCallback(
    async (shareId: string) => {
      if (typeof window === 'undefined') return;
      try {
        const url = buildShareUrl(window.location.origin, shareId);
        await navigator.clipboard.writeText(url);
        setCopiedShareId(shareId);
        setTimeout(() => setCopiedShareId((prev) => (prev === shareId ? null : prev)), 1500);
        addToast('Share link copied.', 'success');
      } catch {
        addToast('Could not copy share link.', 'error');
      }
    },
    [addToast]
  );

  const handleRevokeSharedLink = useCallback(
    (link: SharedArtifact) => {
      if (revokingShareId) return;
      void confirm({
        title: 'Revoke shared link?',
        message: `Anyone using the link for "${link.title}" will immediately lose access.`,
        confirmLabel: 'Revoke Link',
        variant: 'danger',
        onConfirm: async () => {
          setRevokingShareId(link.id);
          try {
            await revokeSharedArtifactById(user?.id, link.id);
            setSharedLinks((prev) => prev.filter((item) => item.id !== link.id));
            addToast(`Revoked share link for "${link.title}".`, 'success');
          } catch (err) {
            addToast(
              err instanceof Error ? err.message : 'Failed to revoke share link.',
              'error'
            );
          } finally {
            setRevokingShareId((prev) => (prev === link.id ? null : prev));
          }
        },
      });
    },
    [revokingShareId, confirm, user?.id, addToast]
  );

  useDialogFocus(isOpen, dialogRef, onClose);

  const handleRequestClearInstruction = useCallback(() => {
    if (!shouldConfirmClearInstruction(customInstruction)) return;
    void confirm({
      title: 'Clear custom instructions?',
      message: 'This permanently clears your custom instructions across your synced account.',
      confirmLabel: 'Clear Instructions',
      variant: 'warning',
      onConfirm: async () => {
        await handleClearInstruction();
        addToast('Custom instructions cleared', 'info');
      },
    });
  }, [customInstruction, confirm, handleClearInstruction, addToast]);

  const handleRequestClearAllHistory = useCallback(() => {
    void confirm({
      title: 'Delete all conversations?',
      message: 'This permanently removes all saved chat history from your account. This action cannot be undone.',
      confirmLabel: 'Delete all',
      cancelLabel: 'Cancel',
      variant: 'danger',
      onConfirm: async () => {
        await onClearAllHistory();
        onClose();
      },
    });
  }, [confirm, onClearAllHistory, onClose]);

  const handleSelectTheme = useCallback(
    (target: 'light' | 'dark') => {
      if (theme !== target) {
        onToggleTheme();
      }
    },
    [theme, onToggleTheme]
  );

  const handleExportSessions = useCallback(async () => {
    if (isExportingSessions) return;
    setIsExportingSessions(true);
    setExportProgress(null);
    try {
      const fullSessions = await loadAllSessionsForExport(sessions, (progress) => {
        setExportProgress(progress);
      });
      if (fullSessions.length === 0) {
        addToast('No conversations to export yet', 'info');
        return;
      }
      const projects = getCachedProjects(user?.id);
      const jsonContent = buildAllConversationsExportJson(fullSessions, projects);
      const fileName = `wesai-chats-${new Date().toISOString().slice(0, 10)}.json`;
      downloadTextFile(fileName, jsonContent, 'application/json;charset=utf-8;');
      const totalMessages = fullSessions.reduce((sum, s) => sum + s.messages.length, 0);
      addToast(
        `Exported ${fullSessions.length} conversation${fullSessions.length === 1 ? '' : 's'} (${totalMessages.toLocaleString()} message${totalMessages === 1 ? '' : 's'})`,
        'success'
      );
    } catch (err: any) {
      addToast(err?.message || 'Could not export all conversations.', 'error');
    } finally {
      setIsExportingSessions(false);
      setExportProgress(null);
    }
  }, [isExportingSessions, sessions, user?.id, addToast]);

  const handleRequestDeleteAccountData = useCallback(() => {
    if (isDeletingAccountData) return;
    void confirm({
      title: 'Delete all account data?',
      message:
        'This permanently deletes your profile, conversations, memories, projects, custom skills, artifact versions, saved/published templates, shared links, and browser storage for this account, then signs you out. This cannot be undone.',
      confirmLabel: 'Delete everything',
      cancelLabel: 'Cancel',
      variant: 'danger',
      onConfirm: async () => {
        setIsDeletingAccountData(true);
        setDeletionStage('Starting deletion...');
        try {
          await deleteAllUserAccountData((progress) => {
            setDeletionStage(progress.stage);
          });
          onClose();
          await onSignOut();
          addToast('All user data deleted and signed out', 'success');
        } catch (err: any) {
          addToast(err?.message || 'Failed to delete all account data.', 'error');
        } finally {
          setIsDeletingAccountData(false);
          setDeletionStage(null);
        }
      },
    });
  }, [isDeletingAccountData, confirm, onClose, onSignOut, addToast]);

  const handleExportMemory = useCallback(() => {
    const cachedMemories = getCachedMemories(user?.id);
    const cachedSummary = getCachedMemorySummary(user?.id);
    const cachedEnabled = getCachedMemoryEnabled(user?.id);
    const instruction = customInstruction.trim() || getCachedCustomInstruction(user?.id);

    if (cachedMemories.length === 0 && !cachedSummary.trim() && !instruction.trim()) {
      addToast('No memories or instructions to export yet', 'info');
      return;
    }

    const payload = buildWesAiMemoryExport({
      memories: cachedMemories,
      enabled: cachedEnabled,
      summary: cachedSummary,
      customInstruction: instruction,
    });
    downloadWesAiMemoryExport(payload);
    addToast(
      `Exported ${payload.memories.length} ${payload.memories.length === 1 ? 'memory' : 'memories'} (WesAI format)`,
      'success'
    );
  }, [user?.id, customInstruction, addToast]);

  const handleSwitchAccountClick = useCallback(async () => {
    if (!onSwitchAccount || isSwitchingAccount) return;
    setIsSwitchingAccount(true);
    setSwitchAccountError(null);
    try {
      const nextUser = await onSwitchAccount();
      onClose();
      if (nextUser && nextUser.email) {
        addToast(`Switched account to ${nextUser.email}`, 'success');
      } else {
        addToast('Account switched', 'success');
      }
    } catch (err: any) {
      const code = typeof err?.code === 'string' ? err.code : '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        return;
      }
      if (code === 'auth/popup-blocked') {
        setSwitchAccountError('Popup blocked by browser. Allow popups for this site and try again.');
      } else {
        setSwitchAccountError(err?.message || 'Could not switch accounts. Please try again.');
      }
    } finally {
      setIsSwitchingAccount(false);
    }
  }, [onSwitchAccount, isSwitchingAccount, onClose, addToast]);

  if (!isOpen || !mounted) return null;

  const displayName = user?.user_metadata?.full_name || user?.email?.split('@')[0] || 'Partner';
  const email = user?.email || 'Not available';
  const activeMeta = NAV_ITEMS.find((item) => item.id === activeTab)!;

  return createPortal(
    <>
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="fixed inset-0 z-[90] flex items-center justify-center overflow-hidden p-2 sm:p-4 outline-none"
        role="dialog"
        aria-modal="true"
        aria-label="Settings"
      >
        <div
          className="modal-backdrop fixed inset-0 transition-opacity duration-200"
          onClick={onClose}
          aria-hidden="true"
        />

        <div className="modal-surface relative z-10 my-auto w-full max-w-3xl h-[calc(100dvh-1rem)] sm:h-[min(620px,calc(100dvh-2rem))] max-h-[calc(100dvh-1rem)] sm:max-h-[calc(100dvh-2rem)] overflow-hidden flex flex-col md:flex-row animate-in fade-in zoom-in-95 duration-200">
          {/* Sidebar Navigation (desktop) / Compact 5-Column Icon Bar (mobile) */}
          <aside className="md:w-52 shrink-0 bg-[#f8f9fb] dark:bg-[#141416] border-b md:border-b-0 md:border-r border-zinc-200/80 dark:border-white/[0.08] flex flex-col">
            <div className="flex items-center justify-between px-3.5 pt-2.5 pb-1.5 md:px-5 md:pt-5 md:pb-4">
              <h2 className="text-base font-semibold tracking-tight text-zinc-950 dark:text-[#f3f4f7]">
                Settings
              </h2>
              <button
                type="button"
                onClick={onClose}
                className="md:hidden min-h-[44px] min-w-[44px] -mr-1.5 flex items-center justify-center rounded-lg text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
                aria-label="Close Settings"
              >
                <X size={18} />
              </button>
            </div>

            <nav
              className="grid grid-cols-5 md:flex md:flex-col gap-1 px-2 pb-2 md:px-3 md:pb-4"
              aria-label="Settings sections"
            >
              {NAV_ITEMS.map(({ id, label, shortLabel, icon: Icon }) => {
                const isActive = activeTab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setActiveTab(id)}
                    aria-current={isActive ? 'page' : undefined}
                    aria-label={label}
                    className={clsx(
                      COMPACT_ICON_TILE_TOKENS.tileBase,
                      'md:flex-row md:justify-start md:gap-2.5 md:min-h-0 md:px-3 md:py-2 md:rounded-lg md:text-sm',
                      isActive ? COMPACT_ICON_TILE_TOKENS.tileActive : COMPACT_ICON_TILE_TOKENS.tileIdle
                    )}
                  >
                    <Icon
                      size={COMPACT_ICON_TILE_TOKENS.iconSize}
                      aria-hidden="true"
                      className={clsx(
                        isActive
                          ? COMPACT_ICON_TILE_TOKENS.iconActive
                          : COMPACT_ICON_TILE_TOKENS.iconIdle
                      )}
                    />
                    <span className={clsx('md:hidden', COMPACT_ICON_TILE_TOKENS.label)}>{shortLabel}</span>
                    <span className="hidden md:inline">{label}</span>
                  </button>
                );
              })}
            </nav>
          </aside>

          {/* Main Content Pane */}
          <div className="flex-1 min-w-0 flex flex-col bg-white dark:bg-[#0e0e10]">
            {/* Pane Header (desktop only — avoids repeating the active tab on phones) */}
            <div className="hidden md:flex items-center justify-between px-6 py-4 border-b border-zinc-200/80 dark:border-white/[0.08] shrink-0">
              <h3 className="text-base font-semibold text-zinc-950 dark:text-[#f3f4f7]">
                {activeMeta.label}
              </h3>
              <button
                type="button"
                onClick={onClose}
                className="inline-flex p-1.5 rounded-lg text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/10 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                aria-label="Close Settings"
              >
                <X size={18} />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto px-4 py-3.5 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:px-6 sm:py-5 sm:pb-5 custom-scrollbar">
              {/* GENERAL TAB */}
              {activeTab === 'general' && (
                <div>
                  <SettingsRow
                    title="Appearance"
                    description="Choose how WesAI looks on this device."
                  >
                    <div className="grid grid-cols-2 gap-3 max-w-sm mb-4">
                      <ThemeOptionCard
                        mode="light"
                        selected={theme === 'light'}
                        onSelect={() => handleSelectTheme('light')}
                      />
                      <ThemeOptionCard
                        mode="dark"
                        selected={theme === 'dark'}
                        onSelect={() => handleSelectTheme('dark')}
                      />
                    </div>
                  </SettingsRow>

                  <SettingsRow
                    title="Brand Accent Palette"
                    description="Customize the primary interactive accent color across WesAI."
                  >
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 max-w-md">
                      {ACCENT_PALETTES.map((p) => {
                        const isSelected = activePalette === p.id;
                        return (
                          <button
                            key={p.id}
                            type="button"
                            aria-pressed={isSelected}
                            onClick={() => {
                              setActivePalette(p.id);
                              applyAccentPalette(p.id);
                            }}
                            className={clsx(
                              'flex items-center gap-2 min-h-[44px] md:min-h-0 p-2 rounded-xl border text-xs font-medium transition-all text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-primary',
                              isSelected
                                ? 'border-primary bg-primary/10 text-zinc-950 dark:text-white ring-1 ring-primary/40'
                                : 'border-zinc-200 dark:border-white/10 hover:bg-zinc-50 dark:hover:bg-white/[0.04] text-zinc-700 dark:text-zinc-300'
                            )}
                          >
                            <span
                              className="w-4 h-4 rounded-full shrink-0 shadow-sm"
                              style={{ background: `linear-gradient(135deg, ${p.hex}, ${p.secondaryHex})` }}
                              aria-hidden="true"
                            />
                            <span className="truncate flex-1">{p.name}</span>
                            {isSelected && <Check size={13} className="shrink-0 text-accent-ink" aria-hidden="true" />}
                          </button>
                        );
                      })}
                    </div>
                  </SettingsRow>

                  <SettingsRow
                    title="Auto-open HTML tools"
                    description="Automatically open interactive HTML previews in the side panel when WesAI finishes generating one."
                    action={
                      <button
                        type="button"
                        role="switch"
                        aria-checked={autoOpenArtifacts}
                        aria-label="Toggle auto-open HTML tools"
                        onClick={() => setAutoOpenArtifacts(!autoOpenArtifacts)}
                        className={clsx(
                          'relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#0e0e10]',
                          autoOpenArtifacts
                            ? 'bg-accent-solid'
                            : 'bg-zinc-300 dark:bg-zinc-700'
                        )}
                      >
                        <span
                          className={clsx(
                            'pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition duration-200',
                            autoOpenArtifacts ? 'translate-x-5' : 'translate-x-0'
                          )}
                        />
                      </button>
                    }
                  />

                  {onRestartTour && (
                    <SettingsRow
                      title="Guided walkthrough"
                      description="Take a quick tour of the workspace and chat modes."
                      action={
                        <button
                          type="button"
                          onClick={onRestartTour}
                          className="inline-flex items-center gap-1.5 min-h-[44px] md:min-h-0 px-3.5 py-2 rounded-lg text-sm font-medium text-zinc-800 dark:text-zinc-200 border border-zinc-200 dark:border-white/10 hover:bg-zinc-50 dark:hover:bg-white/[0.06] transition-colors whitespace-nowrap shrink-0"
                        >
                          <RotateCcw size={14} />
                          <span>Restart tour</span>
                        </button>
                      }
                    />
                  )}
                </div>
              )}

              {/* ACCOUNT TAB */}
              {activeTab === 'account' && (
                <div className="flex flex-col">
                  {/* Profile Photo Row */}
                  <div className="pb-6 border-b border-zinc-200/80 dark:border-white/10">
                    <div className="flex items-center gap-4">
                      <div className="relative shrink-0 group">
                        <input
                          type="file"
                          ref={fileInputRef}
                          onChange={handleAvatarSelect}
                          accept="image/png,image/jpeg,image/webp,image/gif"
                          aria-label="Upload profile photo"
                          aria-describedby={avatarError ? 'avatar-upload-error' : undefined}
                          className="hidden"
                          disabled={isAvatarUploading}
                        />
                        <UserAvatar
                          src={userAvatar}
                          name={displayName}
                          size="xl"
                          onClick={triggerAvatarUpload}
                        />
                        {isAvatarUploading ? (
                          <div className="absolute inset-0 flex items-center justify-center bg-black/50 rounded-full pointer-events-none">
                            <Loader2 size={20} className="text-white animate-spin" />
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={triggerAvatarUpload}
                            aria-label="Upload profile photo"
                            className="absolute bottom-0 right-0 w-9 h-9 md:w-7 md:h-7 rounded-full bg-white dark:bg-[#1e1e22] border border-zinc-200 dark:border-white/15 shadow-sm flex items-center justify-center text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-700 transition-colors"
                          >
                            <Camera size={13} />
                          </button>
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <p className="text-base font-semibold text-zinc-950 dark:text-[#f3f4f7] truncate">
                          {displayName}
                        </p>
                        <p className="text-sm text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
                          {email}
                        </p>
                        <div className="flex flex-wrap items-center gap-2 mt-3">
                          <button
                            type="button"
                            onClick={triggerAvatarUpload}
                            disabled={isAvatarUploading}
                            aria-describedby={avatarError ? 'avatar-upload-error' : undefined}
                            className="min-h-[44px] md:min-h-0 px-3 py-1.5 rounded-lg text-xs font-medium bg-zinc-900 dark:bg-white text-white dark:text-zinc-950 hover:opacity-90 transition-opacity disabled:opacity-50 whitespace-nowrap"
                          >
                            {isAvatarUploading ? 'Uploading…' : 'Upload photo'}
                          </button>
                          {hasCustomAvatar && (
                            <button
                              type="button"
                              onClick={handleResetAvatar}
                              disabled={isAvatarUploading}
                              className="min-h-[44px] md:min-h-0 px-3 py-1.5 rounded-lg text-xs font-medium text-zinc-600 dark:text-zinc-300 border border-zinc-200 dark:border-white/10 hover:bg-zinc-50 dark:hover:bg-white/[0.06] transition-colors disabled:opacity-50 whitespace-nowrap"
                            >
                              {googleAvatar ? 'Use Google photo' : 'Remove photo'}
                            </button>
                          )}
                        </div>
                        {avatarError && (
                          <p
                            id="avatar-upload-error"
                            role="alert"
                            aria-live="assertive"
                            className="text-xs text-red-600 dark:text-red-400 mt-2"
                          >
                            {avatarError}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Account Details */}
                  <div>
                    <SettingsRow
                      title="Name"
                      action={
                        <span className="text-sm text-zinc-600 dark:text-zinc-300 truncate max-w-[220px] block">
                          {displayName}
                        </span>
                      }
                    />
                    <SettingsRow
                      title="Email"
                      action={
                        <span className="text-sm text-zinc-600 dark:text-zinc-300 truncate max-w-[240px] block">
                          {email}
                        </span>
                      }
                    />
                    <SettingsRow
                      title="Sign-in provider"
                      action={
                        <span className="text-sm text-zinc-600 dark:text-zinc-300">Google</span>
                      }
                    />
                    <SettingsRow
                      title="Member since"
                      action={
                        <span className="text-sm text-zinc-600 dark:text-zinc-300 tabular-nums">
                          {formatMemberSince(user?.created_at)}
                        </span>
                      }
                    />
                  </div>

                  {/* Daily Usage Quota */}
                  <div className="py-5 border-t border-zinc-200/80 dark:border-white/10">
                    <div className="flex items-center justify-between gap-2 mb-3">
                      <div>
                        <h4 className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                          Daily usage quota
                        </h4>
                        <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 tabular-nums">
                          {userQuota
                            ? userQuota.unlimited
                              ? `Admin unlimited · Used ${userQuota.usage.chatRequests} requests today${userQuota.persisted ? ' · Persisted across sessions' : ''}`
                              : `Resets at 00:00 UTC (in ${Math.max(1, Math.ceil(userQuota.secondsUntilReset / 3600))}h)${userQuota.persisted ? ' · Persisted across sessions' : ''}`
                            : isQuotaLoading
                              ? 'Loading daily usage…'
                              : 'Quota resets daily at 00:00 UTC'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void loadQuota()}
                        disabled={isQuotaLoading}
                        aria-label="Refresh daily quota"
                        className="min-h-[36px] px-2.5 py-1 rounded-lg text-xs font-medium text-zinc-600 dark:text-zinc-300 border border-zinc-200 dark:border-white/10 hover:bg-zinc-50 dark:hover:bg-white/[0.06] transition-colors disabled:opacity-50"
                      >
                        {isQuotaLoading ? 'Refreshing…' : 'Refresh'}
                      </button>
                    </div>

                    {userQuota && (
                      <div className="space-y-3">
                        {[
                          {
                            label: 'AI Requests',
                            used: userQuota.usage.chatRequests,
                            limit: userQuota.limits.chatRequests,
                            pct: userQuota.percentUsed.chatRequests,
                          },
                          {
                            label: 'Images',
                            used: userQuota.usage.imageRequests,
                            limit: userQuota.limits.imageRequests,
                            pct: userQuota.percentUsed.imageRequests,
                          },
                          {
                            label: 'Tokens',
                            used: userQuota.usage.tokens,
                            limit: userQuota.limits.tokens,
                            pct: userQuota.percentUsed.tokens,
                          },
                        ].map((row) => (
                          <div key={row.label} className="space-y-1">
                            <div className="flex items-center justify-between text-xs">
                              <span className="text-zinc-700 dark:text-zinc-300">{row.label}</span>
                              <span className="text-zinc-600 dark:text-zinc-400 font-mono tabular-nums">
                                {userQuota.unlimited
                                  ? `${row.used.toLocaleString()} / Unlimited`
                                  : `${row.used.toLocaleString()} / ${row.limit.toLocaleString()} (${row.pct}%)`}
                              </span>
                            </div>
                            {!userQuota.unlimited && (
                              <div className="h-1.5 w-full rounded-full bg-zinc-200 dark:bg-white/10 overflow-hidden">
                                <div
                                  className={clsx(
                                    'h-full rounded-full transition-all duration-200',
                                    row.pct >= 100
                                      ? 'bg-red-500'
                                      : row.pct >= 80
                                        ? 'bg-amber-500'
                                        : 'bg-emerald-500'
                                  )}
                                  style={{ width: `${Math.min(100, Math.max(0, row.pct))}%` }}
                                />
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Switch Account & Sign Out */}
                  <div className="pt-5 mt-2 border-t border-zinc-200/80 dark:border-white/10">
                    <div className="flex flex-wrap items-center gap-2.5">
                      {onSwitchAccount && (
                        <button
                          type="button"
                          onClick={handleSwitchAccountClick}
                          disabled={isSwitchingAccount}
                          className="inline-flex items-center gap-2 min-h-[44px] md:min-h-0 px-4 py-2 rounded-lg text-sm font-medium bg-zinc-900 dark:bg-white text-white dark:text-zinc-950 hover:opacity-90 transition-opacity disabled:opacity-50"
                        >
                          {isSwitchingAccount ? (
                            <Loader2 size={15} className="animate-spin" aria-hidden="true" />
                          ) : (
                            <ArrowLeftRight size={15} aria-hidden="true" />
                          )}
                          <span>{isSwitchingAccount ? 'Switching…' : 'Switch account'}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onSignOut();
                        }}
                        disabled={isSwitchingAccount}
                        className="inline-flex items-center gap-2 min-h-[44px] md:min-h-0 px-4 py-2 rounded-lg text-sm font-medium text-zinc-800 dark:text-zinc-200 border border-zinc-200 dark:border-white/10 hover:bg-zinc-50 dark:hover:bg-white/[0.06] transition-colors disabled:opacity-50"
                      >
                        <LogOut size={15} aria-hidden="true" />
                        <span>Sign out</span>
                      </button>
                    </div>
                    {switchAccountError && (
                      <p role="alert" className="text-xs text-red-600 dark:text-red-400 mt-2.5">
                        {switchAccountError}
                      </p>
                    )}
                  </div>
                </div>
              )}

              {/* PERSONALIZATION TAB */}
              {activeTab === 'personalization' && (
                <div>
                  <SettingsRow
                    title="Custom instructions"
                    description="Share preferences, tone, or formatting rules you want WesAI to follow in every chat."
                  >
                    <textarea
                      id="custom-instructions"
                      value={customInstruction}
                      onChange={(e) => setCustomInstruction(e.target.value)}
                      maxLength={MAX_INSTRUCTION_CHARS}
                      placeholder="For example: Be concise, use bullet points for long answers, and prefer TypeScript examples."
                      aria-label="Custom instructions"
                      aria-describedby="custom-instructions-count"
                      className="w-full h-36 rounded-xl bg-[#f8f9fb] dark:bg-black/30 border border-zinc-200 dark:border-white/10 px-3.5 py-3 text-sm text-zinc-900 dark:text-[#f3f4f7] placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary resize-none custom-scrollbar transition-colors"
                    />
                    <div className="mt-2.5 flex items-center justify-between gap-3">
                      <div id="custom-instructions-count" className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
                        <span>
                          {customInstruction.length.toLocaleString()} / {MAX_INSTRUCTION_CHARS.toLocaleString()}
                        </span>
                        {isInstructionSaved && !hasUnsavedInstructionChanges && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span role="status" aria-live="polite" className="inline-flex items-center gap-1 text-emerald-600 dark:text-[#34d399] font-medium">
                              <Check size={12} />
                              Saved
                            </span>
                          </>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        {customInstruction.length > 0 && (
                          <button
                            type="button"
                            onClick={handleRequestClearInstruction}
                            disabled={isSavingInstruction}
                            className="min-h-[44px] md:min-h-0 px-3 py-1.5 rounded-lg text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors disabled:opacity-50"
                          >
                            Clear
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={handleSaveInstruction}
                          disabled={
                            isSavingInstruction ||
                            !customInstruction.trim() ||
                            !hasUnsavedInstructionChanges
                          }
                          className="inline-flex items-center gap-1.5 min-h-[44px] md:min-h-0 px-3.5 py-1.5 rounded-lg text-xs font-medium bg-accent-solid hover:opacity-90 transition-opacity disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          {isSavingInstruction && <Loader2 size={12} className="animate-spin" />}
                          <span>Save</span>
                        </button>
                      </div>
                    </div>
                  </SettingsRow>

                  <SettingsRow
                    title="Suggest memories from chats"
                    description="After a reply finishes, suggest helpful facts or preferences to save to Personal Intelligence."
                    action={
                      <button
                        type="button"
                        role="switch"
                        aria-checked={autoExtractMemories}
                        aria-label="Toggle memory suggestions from chats"
                        onClick={() => {
                          const next = !autoExtractMemories;
                          setAutoExtractMemories(next);
                          setAutoExtractEnabled(next);
                        }}
                        className={clsx(
                          'relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#0e0e10]',
                          autoExtractMemories
                            ? 'bg-accent-solid'
                            : 'bg-zinc-300 dark:bg-zinc-700'
                        )}
                      >
                        <span
                          className={clsx(
                            'pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition duration-200',
                            autoExtractMemories ? 'translate-x-5' : 'translate-x-0'
                          )}
                        />
                      </button>
                    }
                  />

                  {onOpenSkills && (
                    <SettingsRow
                      title="Skills &amp; templates"
                      description="Configure default skill applied automatically to new conversation threads."
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center gap-3 max-w-md">
                        <select
                          id="settings-default-skill-select"
                          value={defaultSkillId}
                          onChange={async (e) => {
                            const val = e.target.value;
                            await saveDefaultSkill(val ? val : null);
                          }}
                          aria-label="Default skill for new chats"
                          className="flex-1 bg-[#f8f9fb] dark:bg-black/30 border border-zinc-200 dark:border-white/10 rounded-xl px-3 py-2 text-xs text-zinc-900 dark:text-white focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary"
                        >
                          <option value="">None (Standard chat)</option>
                          <option value={AUTO_SKILL_ID}>Auto (WesAI picks per message)</option>
                          {customSkills.length > 0 && (
                            <optgroup label="Custom Skills">
                              {customSkills.map((s) => (
                                <option key={s.id} value={s.id}>
                                  {s.name}
                                </option>
                              ))}
                            </optgroup>
                          )}
                          <optgroup label="Ready-made Templates">
                            {builtInSkills.map((s) => (
                              <option key={s.id} value={s.id}>
                                {s.name}
                              </option>
                            ))}
                          </optgroup>
                        </select>
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onOpenSkills();
                          }}
                          className="inline-flex items-center justify-center gap-1 min-h-[44px] md:min-h-0 px-3.5 py-2 rounded-xl text-xs font-medium text-zinc-800 dark:text-zinc-200 border border-zinc-200 dark:border-white/10 hover:bg-zinc-50 dark:hover:bg-white/[0.06] transition-colors whitespace-nowrap shrink-0"
                        >
                          <span>Manage skills</span>
                          <ArrowUpRight size={14} />
                        </button>
                      </div>
                    </SettingsRow>
                  )}

                  {onOpenMemory && (
                    <SettingsRow
                      title="Personal Intelligence"
                      description="Manage saved memories, import context from another AI, or generate your summary."
                      action={
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onOpenMemory();
                          }}
                          className="inline-flex items-center gap-1 min-h-[44px] md:min-h-0 px-3.5 py-2 rounded-lg text-sm font-medium text-zinc-800 dark:text-zinc-200 border border-zinc-200 dark:border-white/10 hover:bg-zinc-50 dark:hover:bg-white/[0.06] transition-colors whitespace-nowrap shrink-0"
                        >
                          <span>Manage memory</span>
                          <ArrowUpRight size={14} />
                        </button>
                      }
                    />
                  )}
                </div>
              )}

              {/* SHORTCUTS TAB */}
              {activeTab === 'shortcuts' && (
                <div>
                  <p className="text-[13px] text-zinc-500 dark:text-zinc-400 mb-3">
                    Use <kbd className="font-mono text-[11px] px-1 py-0.5 rounded bg-zinc-100 dark:bg-white/10 border border-zinc-200 dark:border-white/10">Ctrl</kbd> instead of <kbd className="font-mono text-[11px] px-1 py-0.5 rounded bg-zinc-100 dark:bg-white/10 border border-zinc-200 dark:border-white/10">Cmd</kbd> on Windows and Linux.
                  </p>
                  <div className="divide-y divide-zinc-200/70 dark:divide-white/[0.06]">
                    {SHORTCUTS.map((shortcut) => (
                      <ShortcutRow
                        key={shortcut.label}
                        label={shortcut.label}
                        keys={shortcut.keys}
                      />
                    ))}
                  </div>
                </div>
              )}

              {/* DATA TAB */}
              {activeTab === 'data' && (
                <div>
                  <SettingsRow
                    title="Export conversations"
                    description={
                      isExportingSessions && exportProgress
                        ? `Preparing complete archive (${exportProgress.hydratedSessions}/${exportProgress.totalToHydrate} threads hydrated)…`
                        : sessions.length > 0
                          ? `Download your complete chat history (all synced threads & messages) as a JSON archive.`
                          : 'No conversations to export yet.'
                    }
                    action={
                      <button
                        type="button"
                        onClick={handleExportSessions}
                        disabled={sessions.length === 0 || isExportingSessions}
                        className="inline-flex items-center gap-1.5 min-h-[44px] md:min-h-0 px-3.5 py-2 rounded-lg text-sm font-medium text-zinc-800 dark:text-zinc-200 border border-zinc-200 dark:border-white/10 hover:bg-zinc-50 dark:hover:bg-white/[0.06] transition-colors disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
                      >
                        {isExportingSessions ? (
                          <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                        ) : (
                          <Download size={14} aria-hidden="true" />
                        )}
                        <span>{isExportingSessions ? 'Exporting…' : 'Export JSON'}</span>
                      </button>
                    }
                  />

                  <SettingsRow
                    title="Export memory"
                    description="Download saved memories, summary, and instructions as a portable WesAI JSON backup."
                    action={
                      <button
                        type="button"
                        onClick={handleExportMemory}
                        className="inline-flex items-center gap-1.5 min-h-[44px] md:min-h-0 px-3.5 py-2 rounded-lg text-sm font-medium text-zinc-800 dark:text-zinc-200 border border-zinc-200 dark:border-white/10 hover:bg-zinc-50 dark:hover:bg-white/[0.06] transition-colors whitespace-nowrap shrink-0"
                      >
                        <Download size={14} aria-hidden="true" />
                        <span>Export JSON</span>
                      </button>
                    }
                  />

                  <SettingsRow
                    title="Shared artifact links"
                    description={
                      sharedLinksLoaded
                        ? sharedLinks.length === 0
                          ? 'No active read-only shared links on this account.'
                          : `${sharedLinks.length} active ${sharedLinks.length === 1 ? 'link' : 'links'} — copy URLs or revoke public access anytime.`
                        : 'Manage all active read-only artifact links created from this account.'
                    }
                    action={
                      <button
                        type="button"
                        onClick={() => void loadSharedLinks()}
                        disabled={isSharedLinksLoading || !user?.id}
                        className="inline-flex items-center gap-1.5 min-h-[44px] md:min-h-0 px-3.5 py-2 rounded-lg text-sm font-medium text-zinc-800 dark:text-zinc-200 border border-zinc-200 dark:border-white/10 hover:bg-zinc-50 dark:hover:bg-white/[0.06] transition-colors disabled:opacity-40 whitespace-nowrap shrink-0"
                      >
                        {isSharedLinksLoading ? (
                          <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                        ) : (
                          <RotateCcw size={14} aria-hidden="true" />
                        )}
                        <span>{isSharedLinksLoading ? 'Loading…' : 'Refresh'}</span>
                      </button>
                    }
                  >
                    {sharedLinksError ? (
                      <p role="alert" className="text-xs text-red-600 dark:text-red-400">
                        {sharedLinksError}
                      </p>
                    ) : sharedLinks.length > 0 ? (
                      <div className="rounded-xl border border-zinc-200 dark:border-white/10 bg-[#f8f9fb] dark:bg-black/25 divide-y divide-zinc-200/70 dark:divide-white/[0.06] max-h-56 overflow-y-auto custom-scrollbar">
                        {sharedLinks.map((link) => {
                          const shareUrl =
                            typeof window !== 'undefined'
                              ? buildShareUrl(window.location.origin, link.id)
                              : `/share/${link.id}`;
                          return (
                            <div
                              key={link.id}
                              className="px-3 py-2.5 flex items-center justify-between gap-2.5"
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <Link2 size={14} className="text-zinc-400 shrink-0" aria-hidden="true" />
                                <div className="min-w-0">
                                  <p className="text-xs font-medium text-zinc-900 dark:text-zinc-100 truncate">
                                    {link.title}
                                  </p>
                                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate tabular-nums">
                                    {link.kind.toUpperCase()}
                                    {link.fileName ? ` · ${link.fileName}` : ''}
                                    {` · ${new Date(link.updatedAt).toLocaleDateString()}`}
                                  </p>
                                </div>
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => void handleCopySharedLink(link.id)}
                                  aria-label={`Copy share link for ${link.title}`}
                                  className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg border border-zinc-200 dark:border-white/10 text-zinc-600 dark:text-zinc-300 hover:bg-white dark:hover:bg-white/10 transition-colors"
                                >
                                  {copiedShareId === link.id ? (
                                    <Check size={13} className="text-emerald-500" aria-hidden="true" />
                                  ) : (
                                    <Copy size={13} aria-hidden="true" />
                                  )}
                                </button>
                                <a
                                  href={shareUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  aria-label={`Open share link for ${link.title}`}
                                  className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg border border-zinc-200 dark:border-white/10 text-zinc-600 dark:text-zinc-300 hover:bg-white dark:hover:bg-white/10 transition-colors"
                                >
                                  <ExternalLink size={13} aria-hidden="true" />
                                </a>
                                <button
                                  type="button"
                                  disabled={revokingShareId === link.id}
                                  onClick={() => handleRevokeSharedLink(link)}
                                  aria-label={`Revoke share link for ${link.title}`}
                                  className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg border border-zinc-200 dark:border-white/10 text-zinc-500 hover:text-red-600 dark:hover:text-red-400 hover:border-red-300 dark:hover:border-red-500/30 transition-colors disabled:opacity-40"
                                >
                                  {revokingShareId === link.id ? (
                                    <Loader2 size={13} className="animate-spin" aria-hidden="true" />
                                  ) : (
                                    <Trash2 size={13} aria-hidden="true" />
                                  )}
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ) : null}
                  </SettingsRow>

                  <SettingsRow
                    title="Delete all conversations"
                    description="Permanently remove your entire chat history from this account. Memories, projects, and templates are kept."
                    action={
                      <button
                        type="button"
                        onClick={handleRequestClearAllHistory}
                        disabled={sessions.length === 0 || isDeletingAccountData}
                        className="inline-flex items-center gap-1.5 min-h-[44px] md:min-h-0 px-3.5 py-2 rounded-lg text-sm font-medium text-red-600 dark:text-red-400 border border-red-200 dark:border-red-500/30 hover:bg-red-50 dark:hover:bg-red-500/10 transition-colors disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
                      >
                        <Trash2 size={14} aria-hidden="true" />
                        <span>Delete chats</span>
                      </button>
                    }
                  />

                  <SettingsRow
                    title="Delete account data"
                    description={
                      deletionStage ||
                      'Permanently delete your profile, conversations, memories, projects, skills, saved/published templates, shared links, and local browser data, then sign out.'
                    }
                    action={
                      <button
                        type="button"
                        onClick={handleRequestDeleteAccountData}
                        disabled={isDeletingAccountData}
                        className="inline-flex items-center gap-1.5 min-h-[44px] md:min-h-0 px-3.5 py-2 rounded-lg text-sm font-medium text-white bg-red-600 hover:bg-red-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
                      >
                        {isDeletingAccountData ? (
                          <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                        ) : (
                          <Trash2 size={14} aria-hidden="true" />
                        )}
                        <span>{isDeletingAccountData ? 'Deleting…' : 'Delete all data'}</span>
                      </button>
                    }
                  />
                </div>
              )}

              <footer className="mt-8 border-t border-zinc-200/80 pt-5 text-xs text-zinc-500 dark:border-white/10 dark:text-zinc-500">
                <p className="mb-2 font-medium text-zinc-700 dark:text-zinc-300">Legal</p>
                <nav aria-label="Legal information" className="flex flex-wrap gap-x-3 gap-y-1">
                  <a href="/privacy" target="_blank" rel="noreferrer" className="underline-offset-4 hover:text-zinc-950 hover:underline dark:hover:text-white">
                    Privacy Policy
                    <span className="sr-only"> (opens in a new tab)</span>
                  </a>
                  <a href="/terms" target="_blank" rel="noreferrer" className="underline-offset-4 hover:text-zinc-950 hover:underline dark:hover:text-white">
                    Terms of Service
                    <span className="sr-only"> (opens in a new tab)</span>
                  </a>
                </nav>
              </footer>
            </div>
          </div>
        </div>
      </div>
    </>,
    document.body
  );
};

export default SettingsModal;
