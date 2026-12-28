import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import clsx from 'clsx';
import {
  Activity,
  ShieldCheck,
  RefreshCw,
  Download,
  CheckCircle2,
  AlertTriangle,
  Lock,
  ExternalLink,
  Plus,
  Trash2,
  Database,
  Cpu,
  BarChart3,
  Clock,
  ArrowUpRight,
  X,
  Sparkles,
} from 'lucide-react';
import type { Session } from '../types';
import { Role } from '../types';
import { extractArtifactsFromSessions } from '../utils/artifactExtractor';
import { getFirestoreSessionMetrics } from '../services/firebase';
import { getCachedMemories } from '../services/memoryService';
import {
  fetchAdminOverview,
  runLiveQuotaProbe,
  updateAdminGeminiModel,
  loadAdminAllowlistFromFirestore,
  saveAdminAllowlistToFirestore,
  getCachedAdminDailyMetrics,
  loadAdminDailyMetrics,
  syncAdminDailyMetric,
  PRIMARY_OWNER_EMAIL,
  type AdminOverviewResponse,
  type AdminQuotaProbeSnapshot,
} from '../services/adminService';
import {
  buildDailyRollupSeries,
  summarizeLifetimeRollup,
  type AdminDailyMetricRecord,
} from '../utils/adminRollup';
import {
  evaluateQuotaAlert,
  shouldShowAlertBanner,
  type QuotaAlertSeverity,
} from '../utils/quotaAlerts';
import {
  isLocalInferenceOriginAllowed,
} from '../utils/localFallbackRouting';
import {
  checkLocalLlamaStatus,
  getLocalLlamaDefaultModel,
  getLocalLlamaPreference,
  getLocalLlamaModelSelection,
  setLocalLlamaModelSelection,
  setLocalLlamaPreference,
  type LocalLlamaStatus,
} from '../services/localLlamaService';
import {
  GEMINI_MODEL_CHANGE_EVENT,
  buildGeminiModelAvailabilityList,
  formatGeminiAvailabilityLabel,
  getStoredGeminiModelSelection,
  normalizeGeminiModelSelection,
  pickFirstAvailableGeminiModel,
  setStoredGeminiModelSelection,
  supportsThinkingForGeminiModel,
  type GeminiAvailableModelStatus,
} from '../utils/geminiModelRouting';
import { useToast } from '../contexts/ToastContext';
import WorkspaceViewShell from './WorkspaceViewShell';

interface AdminDashboardViewProps {
  userId: string;
  userEmail: string;
  sessions: Session[];
  onJumpToSession: (sessionId: string) => void;
  isSidebarCollapsed?: boolean;
}

type AdminTab = 'quotas' | 'insights' | 'access';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function formatDuration(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  const mins = Math.floor(seconds / 60);
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  return `${hrs}h ${remMins}m`;
}

function formatNumber(n: number): string {
  return new Intl.NumberFormat('en-US').format(n);
}

const AdminDashboardView: React.FC<AdminDashboardViewProps> = ({
  userId,
  userEmail,
  sessions,
  onJumpToSession,
  isSidebarCollapsed = false,
}) => {
  const { addToast } = useToast();
  const [activeTab, setActiveTab] = useState<AdminTab>('quotas');
  const [overview, setOverview] = useState<AdminOverviewResponse | null>(null);
  const [probeSnapshot, setProbeSnapshot] = useState<AdminQuotaProbeSnapshot | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isProbing, setIsProbing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [localStatus, setLocalStatus] = useState<LocalLlamaStatus | null>(null);
  const [isCheckingLocal, setIsCheckingLocal] = useState(false);
  const isLocalOrigin = isLocalInferenceOriginAllowed();
  const [preferLocal, setPreferLocal] = useState(() => getLocalLlamaPreference());
  const [selectedLocalModel, setSelectedLocalModel] = useState(() => getLocalLlamaModelSelection() || '');
  const [localAnnouncement, setLocalAnnouncement] = useState('');
  const [selectedGeminiModel, setSelectedGeminiModel] = useState(() => getStoredGeminiModelSelection() || '');
  const [isSavingGeminiModel, setIsSavingGeminiModel] = useState(false);
  const [geminiAnnouncement, setGeminiAnnouncement] = useState('');

  // Allowlist management state
  const [allowlistEmails, setAllowlistEmails] = useState<string[]>([PRIMARY_OWNER_EMAIL]);
  const [newEmailInput, setNewEmailInput] = useState('');
  const [isSavingAllowlist, setIsSavingAllowlist] = useState(false);
  const [allowlistError, setAllowlistError] = useState<string | null>(null);
  const adminEmailInputRef = useRef<HTMLInputElement>(null);

  // Persisted daily telemetry rollup state
  const [dailyMetrics, setDailyMetrics] = useState<AdminDailyMetricRecord[]>(() =>
    getCachedAdminDailyMetrics()
  );
  const [rollupMetric, setRollupMetric] = useState<'calls' | 'tokens' | 'quotaErrors'>('calls');
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  const [dismissedAlertSeverity, setDismissedAlertSeverity] =
    useState<QuotaAlertSeverity>('none');

  const quotaAlert = useMemo(
    () =>
      evaluateQuotaAlert({
        uptimeTotals: overview?.usage.totals ?? null,
        uptimeByModel: overview?.usage.byModel ?? [],
        dailyMetrics,
      }),
    [overview, dailyMetrics]
  );

  const loadDashboard = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const [ov, firestoreEmails] = await Promise.all([
        fetchAdminOverview(),
        loadAdminAllowlistFromFirestore().catch(() => null),
      ]);
      setOverview(ov);
      if (ov.usage.lastQuotaProbe) {
        setProbeSnapshot(ov.usage.lastQuotaProbe);
      }

      const browserSelection = getStoredGeminiModelSelection();
      if (browserSelection && ov.geminiModelSelection !== browserSelection) {
        // Re-hydrate server default after cold restart or refresh
        updateAdminGeminiModel(browserSelection)
          .then(() => fetchAdminOverview())
          .then((syncedOv) => setOverview(syncedOv))
          .catch(() => null);
      } else if (!browserSelection && ov.geminiModelSelection) {
        setStoredGeminiModelSelection(ov.geminiModelSelection);
        setSelectedGeminiModel(ov.geminiModelSelection);
      }

      if (firestoreEmails && firestoreEmails.length > 0) {
        setAllowlistEmails(firestoreEmails);
      } else {
        setAllowlistEmails(ov.admin.allowlistEmails);
      }

      // Idempotently persist today's uptime snapshot into Firestore daily rollup (local cache fallback)
      const fsOps = getFirestoreSessionMetrics();
      const synced = await syncAdminDailyMetric(ov, {
        reads: fsOps.reads,
        writes: fsOps.writes,
      }).catch(() => loadAdminDailyMetrics(14).catch(() => getCachedAdminDailyMetrics()));
      setDailyMetrics(synced);
      setLastSyncedAt(Date.now());
    } catch (err: any) {
      setLoadError(err?.message || 'Unable to load admin overview.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const checkLocalAi = useCallback(async () => {
    if (!isLocalOrigin) {
      setLocalStatus({
        available: false,
        endpoint: 'http://localhost:9931',
        models: [],
        activeModel: null,
        latencyMs: 0,
        checkedAt: Date.now(),
        detail: 'Local llama.cpp probing is disabled on remote origins (localhost development only).',
      });
      return;
    }
    setIsCheckingLocal(true);
    setLocalAnnouncement('Checking local AI…');
    try {
      const status = await checkLocalLlamaStatus();
      setLocalStatus(status);
      const configuredModel = getLocalLlamaModelSelection();
      const staleConfiguredModel = Boolean(
        status.available && configuredModel && !status.models.includes(configuredModel)
      );
      if (staleConfiguredModel) {
        setLocalLlamaModelSelection(null);
      }
      setSelectedLocalModel(
        staleConfiguredModel ? '' : configuredModel || ''
      );
      setLocalAnnouncement(
        staleConfiguredModel
          ? `Selected local model ${configuredModel} is unavailable; using ${status.activeModel || 'automatic selection'}.`
          : status.available
            ? `Connected. ${status.models.length} local models available. Active model ${status.activeModel || 'automatic selection'}.`
            : status.detail
      );
    } finally {
      setIsCheckingLocal(false);
    }
  }, [isLocalOrigin]);

  useEffect(() => {
    checkLocalAi();
  }, [checkLocalAi]);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const handlePreferenceChange = () => setPreferLocal(getLocalLlamaPreference());
    const handleModelChange = (event: Event) => {
      const modelId = (event as CustomEvent<{ modelId?: string | null }>).detail?.modelId || '';
      setSelectedLocalModel(modelId);
      setLocalStatus((current) => {
        if (!current) return current;
        return {
          ...current,
          activeModel: modelId || getLocalLlamaDefaultModel(current.models),
        };
      });
      setLocalAnnouncement(
        modelId ? `Local AI model changed to ${modelId}.` : 'Local AI returned to automatic model selection.'
      );
    };

    const handleGeminiModelChangeEvent = (event: Event) => {
      const modelId = (event as CustomEvent<{ modelId?: string | null }>).detail?.modelId || '';
      setSelectedGeminiModel(modelId);
      setGeminiAnnouncement(
        modelId
          ? `Gemini model changed to ${modelId}.`
          : 'Gemini routing returned to Auto mode.'
      );
    };

    window.addEventListener('wesai-local-preference-change', handlePreferenceChange);
    window.addEventListener('wesai-local-model-change', handleModelChange);
    window.addEventListener(GEMINI_MODEL_CHANGE_EVENT, handleGeminiModelChangeEvent);
    return () => {
      window.removeEventListener('wesai-local-preference-change', handlePreferenceChange);
      window.removeEventListener('wesai-local-model-change', handleModelChange);
      window.removeEventListener(GEMINI_MODEL_CHANGE_EVENT, handleGeminiModelChangeEvent);
    };
  }, []);

  const handleToggleLocalPreference = () => {
    if (!isLocalOrigin) {
      addToast('Local AI is available only when opened on localhost', 'info');
      return;
    }
    const next = !preferLocal;
    setPreferLocal(next);
    setLocalLlamaPreference(next);
    addToast(next ? 'Local AI preferred when available' : 'Automatic fallback restored', 'success');
  };

  const handleLocalModelChange = (event: React.ChangeEvent<HTMLSelectElement>) => {
    const modelId = event.target.value || null;
    setSelectedLocalModel(modelId || '');
    setLocalLlamaModelSelection(modelId);
    const activeModel = modelId || getLocalLlamaDefaultModel(localStatus?.models || []);
    setLocalStatus((current) => (current ? { ...current, activeModel } : current));
    setLocalAnnouncement(
      modelId
        ? `Local AI model changed to ${modelId}.`
        : `Local AI returned to automatic model selection${activeModel ? ` using ${activeModel}` : ''}.`
    );
    addToast(modelId ? 'Local AI model changed' : 'Automatic local model selection restored', 'success');
  };

  const geminiModels = useMemo<GeminiAvailableModelStatus[]>(() => {
    if (probeSnapshot) {
      return buildGeminiModelAvailabilityList(probeSnapshot);
    }
    return overview?.availableGeminiModels ?? buildGeminiModelAvailabilityList(null);
  }, [overview?.availableGeminiModels, probeSnapshot]);

  const verifiedAvailableGeminiCount = useMemo(() => {
    if (!probeSnapshot) return null;
    return geminiModels.filter((m) => m.availability === 'available').length;
  }, [geminiModels, probeSnapshot]);

  const bestAvailableGeminiModel = useMemo(
    () => pickFirstAvailableGeminiModel(geminiModels),
    [geminiModels]
  );

  const handleGeminiModelChange = async (rawModelId: string | null) => {
    const previous = selectedGeminiModel || null;
    const normalized = normalizeGeminiModelSelection(rawModelId);
    setSelectedGeminiModel(normalized || '');
    setStoredGeminiModelSelection(normalized);
    setIsSavingGeminiModel(true);
    setGeminiAnnouncement(
      normalized
        ? `Gemini model changed to ${normalized}.`
        : 'Gemini routing returned to Auto mode.'
    );
    try {
      await updateAdminGeminiModel(normalized);
      const updatedOverview = await fetchAdminOverview().catch(() => null);
      if (updatedOverview) {
        setOverview(updatedOverview);
      }
      addToast(
        normalized ? `Gemini routed to ${normalized}` : 'Gemini Auto routing restored',
        'success'
      );
    } catch (err: any) {
      setSelectedGeminiModel(previous || '');
      setStoredGeminiModelSelection(previous);
      addToast(err?.message || 'Failed to update Gemini model selection', 'error');
    } finally {
      setIsSavingGeminiModel(false);
    }
  };

  const handleAdminTabKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    const tabIds: AdminTab[] = ['quotas', 'insights', 'access'];
    const currentTab = event.currentTarget.dataset.tab as AdminTab;
    const currentIndex = tabIds.indexOf(currentTab);
    let nextIndex = currentIndex;
    if (event.key === 'ArrowRight') nextIndex = (currentIndex + 1) % tabIds.length;
    if (event.key === 'ArrowLeft') nextIndex = (currentIndex - 1 + tabIds.length) % tabIds.length;
    if (event.key === 'Home') nextIndex = 0;
    if (event.key === 'End') nextIndex = tabIds.length - 1;
    if (nextIndex === currentIndex) return;
    event.preventDefault();
    const nextTab = tabIds[nextIndex];
    setActiveTab(nextTab);
    requestAnimationFrame(() => document.getElementById(`admin-tab-${nextTab}`)?.focus());
  };

  const handleRunLiveProbe = async () => {
    setIsProbing(true);
    try {
      const snap = await runLiveQuotaProbe();
      setProbeSnapshot(snap);
      const updatedOverview = await fetchAdminOverview().catch(() => overview);
      if (updatedOverview) {
        setOverview(updatedOverview);
        const fsOps = getFirestoreSessionMetrics();
        const synced = await syncAdminDailyMetric(updatedOverview, {
          reads: fsOps.reads,
          writes: fsOps.writes,
        }).catch(() => null);
        if (synced) {
          setDailyMetrics(synced);
          setLastSyncedAt(Date.now());
        }
      }
      addToast('Live model quota check complete', 'success');
    } catch (err: any) {
      addToast(err?.message || 'Live quota check failed', 'error');
    } finally {
      setIsProbing(false);
    }
  };

  const handleAddAllowlistEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setAllowlistError(null);
    const candidate = newEmailInput.trim().toLowerCase();
    if (!EMAIL_PATTERN.test(candidate)) {
      setAllowlistError('Enter a valid email address.');
      adminEmailInputRef.current?.focus();
      return;
    }
    if (allowlistEmails.includes(candidate)) {
      setAllowlistError('This email is already on the admin allowlist.');
      adminEmailInputRef.current?.focus();
      return;
    }
    if (allowlistEmails.length >= 25) {
      setAllowlistError('Maximum of 25 admin emails reached.');
      adminEmailInputRef.current?.focus();
      return;
    }

    setIsSavingAllowlist(true);
    try {
      const updated = await saveAdminAllowlistToFirestore([...allowlistEmails, candidate]);
      setAllowlistEmails(updated);
      setNewEmailInput('');
      addToast(`Granted admin access to ${candidate}`, 'success');
    } catch (err: any) {
      setAllowlistError(err?.message || 'Failed to save allowlist.');
    } finally {
      setIsSavingAllowlist(false);
    }
  };

  const handleRemoveAllowlistEmail = async (target: string) => {
    if (target === PRIMARY_OWNER_EMAIL) return;
    setAllowlistError(null);
    setIsSavingAllowlist(true);
    try {
      const updated = await saveAdminAllowlistToFirestore(
        allowlistEmails.filter((email) => email !== target)
      );
      setAllowlistEmails(updated);
      addToast(`Removed ${target} from admin access`, 'success');
    } catch (err: any) {
      setAllowlistError(err?.message || 'Failed to update allowlist.');
    } finally {
      setIsSavingAllowlist(false);
    }
  };

  // --- Computed Workspace Insights from Live User Data ---
  const workspaceInsights = useMemo(() => {
    const artifacts = extractArtifactsFromSessions(sessions);
    const memories = getCachedMemories(userId);
    const firestoreMetrics = getFirestoreSessionMetrics();

    let totalMessages = 0;
    let userMessages = 0;
    let modelMessages = 0;
    let totalCharacters = 0;
    const modeCounts = new Map<string, number>();

    // Last 14 calendar days
    const dayBuckets = new Map<string, { label: string; count: number }>();
    const now = new Date();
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
  }, [sessions, userId]);

  const handleExportReport = () => {
    const report = {
      exportedAt: new Date().toISOString(),
      signedInAdmin: userEmail,
      allowlistEmails,
      overview,
      workspaceInsights,
      probeSnapshot,
      dailyMetrics,
      geminiAi: {
        selectedModel: selectedGeminiModel || 'auto',
        availableModels: geminiModels,
        keyPool: overview?.keyPool ?? null,
      },
      localAi: { status: localStatus, preferLocal },
    };
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `wesai-admin-report-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    addToast('Admin report exported', 'success');
  };

  const renderProbeStatus = (status: AdminQuotaProbeSnapshot['results'][number]['status']) => {
    switch (status) {
      case 'available':
        return (
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-[#34d399]">
            <CheckCircle2 size={14} />
            <span>Available</span>
          </span>
        );
      case 'quota_limited':
        return (
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-400">
            <AlertTriangle size={14} />
            <span>Quota / Limit 0</span>
          </span>
        );
      case 'billing_required':
        return (
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-600 dark:text-zinc-300">
            <Lock size={14} />
            <span>Paid Key Required</span>
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-600 dark:text-red-400">
            <AlertTriangle size={14} />
            <span>Unavailable</span>
          </span>
        );
    }
  };

  return (
    <WorkspaceViewShell
      title="Operations & Quota Console"
      subtitle={`Admin & Quotas · Signed in as ${userEmail}`}
      isSidebarCollapsed={isSidebarCollapsed}
      headerActions={
        <>
          <button
            type="button"
            onClick={loadDashboard}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 min-h-[44px] lg:min-h-0 px-3 py-2 sm:py-1.5 rounded-lg text-xs font-medium border border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors whitespace-nowrap shrink-0"
          >
            <RefreshCw size={13} className={clsx(isLoading && 'animate-spin')} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={handleExportReport}
            className="inline-flex items-center gap-1.5 min-h-[44px] lg:min-h-0 px-3 py-2 sm:py-1.5 rounded-lg text-xs font-medium border border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors whitespace-nowrap shrink-0"
          >
            <Download size={13} />
            <span>Export JSON</span>
          </button>
          <button
            type="button"
            onClick={handleRunLiveProbe}
            disabled={isProbing}
            className="inline-flex items-center gap-1.5 min-h-[44px] lg:min-h-0 px-3.5 py-2 sm:py-1.5 rounded-lg text-xs font-semibold bg-accent-solid hover:opacity-90 disabled:opacity-50 transition-opacity whitespace-nowrap shrink-0"
          >
            <Activity size={13} className={clsx(isProbing && 'animate-spin')} />
            <span>{isProbing ? 'Probing Quotas…' : 'Probe Live Quotas'}</span>
          </button>
        </>
      }
      headerSubBar={
        <div className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-3">
          <div
            className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar max-w-full"
            role="tablist"
            aria-label="Admin sections"
          >
            {[
              { id: 'quotas' as AdminTab, label: 'Quotas & Models', icon: Cpu },
              { id: 'insights' as AdminTab, label: 'Workspace Insights', icon: BarChart3 },
              { id: 'access' as AdminTab, label: 'Admin Access', icon: ShieldCheck },
            ].map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  id={`admin-tab-${tab.id}`}
                  data-tab={tab.id}
                  aria-selected={isActive}
                  aria-controls={isActive ? `admin-panel-${tab.id}` : undefined}
                  tabIndex={isActive ? 0 : -1}
                  onClick={() => setActiveTab(tab.id)}
                  onKeyDown={handleAdminTabKeyDown}
                  className={clsx(
                    'inline-flex items-center gap-1.5 min-h-[44px] lg:min-h-0 px-3 py-2 sm:py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors border shrink-0',
                    isActive
                      ? 'bg-zinc-900 dark:bg-white text-white dark:text-[#020202] border-transparent'
                      : 'bg-transparent text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-white/10 hover:bg-zinc-100 dark:hover:bg-white/5'
                  )}
                >
                  <Icon size={13} />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {overview && (
            <div className="hidden sm:flex items-center gap-2.5 text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
              <span>Server uptime {formatDuration(overview.environment.uptimeSeconds)}</span>
              <span aria-hidden="true">·</span>
              <span>
                {allowlistEmails.length} authorized email{allowlistEmails.length === 1 ? '' : 's'}
              </span>
            </div>
          )}
        </div>
      }
    >
      <div className="space-y-6">
          <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">
            {localAnnouncement || (!localStatus || isCheckingLocal
              ? 'Checking local AI…'
              : localStatus?.available
                ? `Connected. Active model ${localStatus.activeModel || 'automatic selection'}.`
                : localStatus?.detail || 'Local model server unavailable.')}
          </p>
          <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">
            {geminiAnnouncement}
          </p>
          {loadError && (
            <div className="p-4 rounded-xl border border-red-500/30 bg-red-500/10 text-xs text-red-700 dark:text-red-300 flex items-center gap-2.5">
              <AlertTriangle size={15} className="shrink-0" />
              <span>{loadError}</span>
            </div>
          )}

          {isLoading && !overview ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {[1, 2, 3, 4].map((idx) => (
                <div
                  key={idx}
                  className="h-24 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#111114] animate-pulse"
                />
              ))}
            </div>
           ) : activeTab === 'quotas' && overview ? (
            <div role="tabpanel" id="admin-panel-quotas" aria-labelledby="admin-tab-quotas" tabIndex={0} className="space-y-6">
              {shouldShowAlertBanner(quotaAlert, dismissedAlertSeverity) && (
                <div
                  role="alert"
                  aria-live="polite"
                  className={clsx(
                    'rounded-xl border px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4',
                    quotaAlert.severity === 'critical'
                      ? 'border-red-500/35 bg-red-500/10 text-red-900 dark:text-red-100'
                      : 'border-amber-500/35 bg-amber-500/10 text-amber-950 dark:text-amber-100'
                  )}
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <AlertTriangle
                      size={18}
                      aria-hidden="true"
                      className={clsx(
                        'shrink-0 mt-0.5',
                        quotaAlert.severity === 'critical'
                          ? 'text-red-600 dark:text-red-400'
                          : 'text-amber-600 dark:text-amber-400'
                      )}
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold leading-snug">
                        {quotaAlert.severity === 'critical'
                          ? 'Critical 429 rate-limit spike detected'
                          : 'Elevated 429 rate-limit errors'}
                      </p>
                      <p className="text-xs opacity-90 mt-1 tabular-nums">
                        <span className="font-mono font-medium">
                          {formatNumber(quotaAlert.quotaErrors429)} / {formatNumber(quotaAlert.calls)}
                        </span>{' '}
                        calls ({quotaAlert.ratePercent}%)
                        {quotaAlert.topAffectedModel ? (
                          <>
                            <span aria-hidden="true"> · </span>
                            <span>
                              Top model: <span className="font-mono">{quotaAlert.topAffectedModel}</span>
                            </span>
                          </>
                        ) : null}
                        <span aria-hidden="true"> · </span>
                        <span>
                          Source: {quotaAlert.source === 'uptime' ? 'Current session' : 'Today UTC rollup'}
                        </span>
                      </p>
                      <p className="text-xs opacity-80 mt-1">{quotaAlert.recommendation}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 sm:self-center">
                    <button
                      type="button"
                      onClick={handleRunLiveProbe}
                      disabled={isProbing}
                      className={clsx(
                        'inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-opacity hover:opacity-90 disabled:opacity-50 whitespace-nowrap focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2',
                        quotaAlert.severity === 'critical'
                          ? 'bg-red-600 text-white focus-visible:outline-red-500'
                          : 'bg-amber-600 text-white focus-visible:outline-amber-500'
                      )}
                    >
                      <Activity size={13} className={clsx(isProbing && 'animate-spin')} aria-hidden="true" />
                      <span>{isProbing ? 'Probing…' : 'Probe Live Quotas'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDismissedAlertSeverity(quotaAlert.severity)}
                      aria-label="Dismiss quota alert for this session"
                      className="p-2 rounded-lg opacity-75 hover:opacity-100 hover:bg-black/5 dark:hover:bg-white/10 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current"
                    >
                      <X size={15} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              )}

              {/* Top KPI Strip */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-5" role="list" aria-label="System usage key metrics">
                <div role="listitem" className="p-4 sm:p-5 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114]">
                  <div className="text-xs text-zinc-500 dark:text-zinc-400">
                    Gemini API Calls (Uptime)
                  </div>
                  <div className="text-2xl font-semibold tabular-nums font-mono mt-2 text-zinc-950 dark:text-white">
                    {formatNumber(overview.usage.totals.calls)}
                  </div>
                  <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-1.5 tabular-nums">
                    {formatNumber(overview.usage.totals.successes)} succeeded
                  </div>
                </div>

                <div role="listitem" className="p-5 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114]">
                  <div className="text-xs text-zinc-500 dark:text-zinc-400">
                    Tokens Processed (Uptime)
                  </div>
                  <div className="text-2xl font-semibold tabular-nums font-mono mt-2 text-zinc-950 dark:text-white">
                    {formatNumber(overview.usage.totals.totalTokens)}
                  </div>
                  <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-1.5 tabular-nums">
                    {formatNumber(overview.usage.totals.inputTokens)} in ·{' '}
                    {formatNumber(overview.usage.totals.outputTokens)} out
                  </div>
                </div>

                <div role="listitem" className="p-5 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114]">
                  <div className="text-xs text-zinc-500 dark:text-zinc-400">
                    Quota / 429 Errors
                  </div>
                  <div
                    className={clsx(
                      'text-2xl font-semibold tabular-nums font-mono mt-2',
                      overview.usage.totals.quotaErrors429 > 0
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-zinc-950 dark:text-white'
                    )}
                  >
                    {formatNumber(overview.usage.totals.quotaErrors429)}
                  </div>
                  <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-1.5 tabular-nums">
                    {formatNumber(overview.usage.totals.otherErrors)} other API errors
                  </div>
                </div>

                <div role="listitem" className="p-5 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114]">
                  <div className="text-xs text-zinc-500 dark:text-zinc-400">
                    Browser Firestore Ops
                  </div>
                  <div className="text-2xl font-semibold tabular-nums font-mono mt-2 text-zinc-950 dark:text-white">
                    {formatNumber(
                      workspaceInsights.firestoreMetrics.reads +
                        workspaceInsights.firestoreMetrics.writes
                    )}
                  </div>
                  <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-1.5 tabular-nums">
                    {workspaceInsights.firestoreMetrics.reads} reads ·{' '}
                    {workspaceInsights.firestoreMetrics.writes} writes
                  </div>
                </div>
              </div>

              {/* Persisted 14-Day Usage Rollup Chart */}
              {(() => {
                const series = buildDailyRollupSeries(dailyMetrics, 14);
                const lifetime = summarizeLifetimeRollup(dailyMetrics);
                const metricValues = series.map((p) =>
                  rollupMetric === 'tokens'
                    ? p.tokens
                    : rollupMetric === 'quotaErrors'
                      ? p.quotaErrors
                      : p.calls
                );
                const maxVal = Math.max(1, ...metricValues);
                const hasAnyData = metricValues.some((v) => v > 0);
                const barClass =
                  rollupMetric === 'tokens'
                    ? 'bg-cyan-500 dark:bg-[#22d3ee]'
                    : rollupMetric === 'quotaErrors'
                      ? 'bg-amber-500 dark:bg-amber-400'
                      : 'bg-emerald-500 dark:bg-[#34d399]';
                const metricLabel =
                  rollupMetric === 'tokens'
                    ? 'tokens'
                    : rollupMetric === 'quotaErrors'
                      ? '429 errors'
                      : 'calls';

                return (
                  <section
                    className="rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114] overflow-hidden"
                    aria-labelledby="persisted-rollup-heading"
                  >
                    <div className="px-4 sm:px-6 py-4 sm:py-4.5 border-b border-zinc-200 dark:border-white/10 flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0">
                        <h2
                          id="persisted-rollup-heading"
                          className="text-sm font-semibold text-zinc-950 dark:text-white flex items-center gap-2"
                        >
                          <BarChart3 size={15} className="text-accent-ink shrink-0" aria-hidden="true" />
                          <span>Persisted 14-Day Usage Rollup</span>
                        </h2>
                        <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 tabular-nums">
                          Synced to Firestore across server restarts
                          {lastSyncedAt ? ` · Last synced ${new Date(lastSyncedAt).toLocaleTimeString()}` : ''}
                        </p>
                      </div>
                      <div
                        className="inline-flex items-center rounded-lg border border-zinc-200 dark:border-white/10 p-0.5 bg-zinc-50 dark:bg-white/[0.03]"
                        role="group"
                        aria-label="Rollup chart metric"
                      >
                        {(
                          [
                            { id: 'calls', label: 'Calls' },
                            { id: 'tokens', label: 'Tokens' },
                            { id: 'quotaErrors', label: '429 Errors' },
                          ] as const
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setRollupMetric(opt.id)}
                            aria-pressed={rollupMetric === opt.id}
                            className={clsx(
                              'px-2.5 py-1.5 sm:py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap',
                              rollupMetric === opt.id
                                ? 'bg-white dark:bg-[#1c1c21] text-zinc-950 dark:text-white shadow-sm'
                                : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                            )}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="px-4 sm:px-6 py-4 sm:py-5 space-y-5">
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4" role="list" aria-label="Persisted 14-day usage totals">
                        <div role="listitem" className="rounded-lg bg-zinc-50 dark:bg-white/[0.03] border border-zinc-200/70 dark:border-white/[0.06] px-3.5 py-2.5">
                          <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Persisted Calls</div>
                          <div className="text-base font-semibold font-mono tabular-nums text-zinc-950 dark:text-white mt-0.5">
                            {formatNumber(lifetime.calls)}
                          </div>
                        </div>
                        <div role="listitem" className="rounded-lg bg-zinc-50 dark:bg-white/[0.03] border border-zinc-200/70 dark:border-white/[0.06] px-3.5 py-2.5">
                          <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Persisted Tokens</div>
                          <div className="text-base font-semibold font-mono tabular-nums text-zinc-950 dark:text-white mt-0.5">
                            {formatNumber(lifetime.totalTokens)}
                          </div>
                        </div>
                        <div role="listitem" className="rounded-lg bg-zinc-50 dark:bg-white/[0.03] border border-zinc-200/70 dark:border-white/[0.06] px-3.5 py-2.5">
                          <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Persisted 429s</div>
                          <div
                            className={clsx(
                              'text-base font-semibold font-mono tabular-nums mt-0.5',
                              lifetime.quotaErrors429 > 0
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-zinc-950 dark:text-white'
                            )}
                          >
                            {formatNumber(lifetime.quotaErrors429)}
                          </div>
                        </div>
                        <div role="listitem" className="rounded-lg bg-zinc-50 dark:bg-white/[0.03] border border-zinc-200/70 dark:border-white/[0.06] px-3.5 py-2.5">
                          <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Days Tracked</div>
                          <div className="text-base font-semibold font-mono tabular-nums text-zinc-950 dark:text-white mt-0.5">
                            {lifetime.daysTracked}
                          </div>
                        </div>
                      </div>

                      <div>
                        <div
                          className="h-32 flex items-end gap-1.5 sm:gap-2 pt-2 border-b border-zinc-200 dark:border-white/10 pb-2"
                          role="img"
                          aria-label={`14-day persisted ${metricLabel} bar chart`}
                        >
                          {series.map((point, idx) => {
                            const val = metricValues[idx];
                            const heightPct = val > 0 ? Math.max(8, Math.round((val / maxVal) * 100)) : 3;
                            return (
                              <div
                                key={point.dateKey}
                                className="flex-1 h-full flex flex-col justify-end items-center group relative"
                                title={`${point.label} (UTC): ${formatNumber(val)} ${metricLabel}`}
                              >
                                <div
                                  className={clsx(
                                    'w-full max-w-[28px] rounded-t transition-all duration-200',
                                    val > 0
                                      ? `${barClass} opacity-85 group-hover:opacity-100`
                                      : 'bg-zinc-200/70 dark:bg-white/[0.07]'
                                  )}
                                  style={{ height: `${heightPct}%` }}
                                />
                              </div>
                            );
                          })}
                        </div>
                        <div className="flex items-center justify-between gap-1 pt-2 text-[10px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                          {series.map((point, idx) => (
                            <span
                              key={point.dateKey}
                              className={clsx(
                                'flex-1 text-center truncate',
                                idx % 2 === 1 && idx !== series.length - 1 ? 'hidden sm:inline' : ''
                              )}
                            >
                              {point.shortDay}
                            </span>
                          ))}
                        </div>
                        {!hasAnyData && (
                          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-3 text-center">
                            No persisted {metricLabel} recorded in the last 14 days yet. Send a chat or run a live quota probe to start accumulating daily history.
                          </p>
                        )}
                      </div>
                    </div>
                  </section>
                );
              })()}

              {/* Gemini AI Status & Model Selection */}
              <section
                className="rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114] overflow-hidden"
                aria-labelledby="gemini-ai-heading"
              >
                <div className="px-4 sm:px-6 py-4 sm:py-4.5 border-b border-zinc-200 dark:border-white/10 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 id="gemini-ai-heading" className="text-sm font-semibold text-zinc-950 dark:text-white flex items-center gap-2">
                      <Sparkles size={15} className="text-accent-ink" aria-hidden="true" />
                      <span>Gemini AI</span>
                    </h2>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                      Choose Auto mode-based routing or pin an available Gemini model.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleRunLiveProbe}
                    disabled={isProbing}
                    className="inline-flex items-center gap-1.5 px-3 py-2 sm:py-1.5 rounded-lg text-xs font-medium border border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/[0.06] disabled:opacity-50 transition-colors"
                  >
                    <RefreshCw size={13} className={clsx(isProbing && 'animate-spin')} aria-hidden="true" />
                    <span>{isProbing ? 'Checking…' : 'Check available models'}</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 sm:gap-6 px-4 sm:px-6 py-4 sm:py-5">
                  <div className="lg:col-span-2 space-y-4 min-w-0">
                    <div className="flex items-center gap-2 text-sm font-medium text-zinc-900 dark:text-zinc-100">
                      {overview.environment.geminiConfigured ? (
                        <CheckCircle2 size={16} className="text-emerald-600 dark:text-[#34d399]" aria-hidden="true" />
                      ) : (
                        <AlertTriangle size={16} className="text-amber-600 dark:text-amber-400" aria-hidden="true" />
                      )}
                      <span>{overview.environment.geminiConfigured ? 'Configured' : 'API key missing'}</span>
                      <span className="text-xs font-normal text-zinc-500 dark:text-zinc-400">
                        {selectedGeminiModel ? '· Pinned override' : '· Auto routing'}
                      </span>
                    </div>
                    <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 text-xs">
                      <div>
                        <dt className="text-zinc-500 dark:text-zinc-400">Routing mode</dt>
                        <dd className="text-zinc-800 dark:text-zinc-200 mt-0.5">
                          {selectedGeminiModel ? 'Pinned model + fallback' : 'Auto (Mode-based + fallback)'}
                          {localStatus?.available
                            ? preferLocal
                              ? ' · Local AI first'
                              : ' · Local AI fallback ready'
                            : ''}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-zinc-500 dark:text-zinc-400">Active primary</dt>
                        <dd className="font-mono text-zinc-800 dark:text-zinc-200 truncate mt-0.5">
                          {selectedGeminiModel || 'gemini-helium / flash-lite'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-zinc-500 dark:text-zinc-400">Available models</dt>
                        <dd className="font-mono tabular-nums text-zinc-800 dark:text-zinc-200 mt-0.5">
                          {verifiedAvailableGeminiCount !== null
                            ? `${verifiedAvailableGeminiCount} / ${geminiModels.length} verified available`
                            : `${geminiModels.length} supported (unprobed)`}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-zinc-500 dark:text-zinc-400">API key pool</dt>
                        <dd className="font-mono tabular-nums text-zinc-800 dark:text-zinc-200 mt-0.5">
                          {overview.keyPool.configuredCount}{' '}
                          {overview.keyPool.configuredCount === 1 ? 'key' : 'keys'}
                          {overview.keyPool.rotationEnabled ? ' · Rotating' : ' · Single key'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-zinc-500 dark:text-zinc-400">Last checked</dt>
                        <dd className="text-zinc-800 dark:text-zinc-200 mt-0.5">
                          {probeSnapshot ? new Date(probeSnapshot.probedAt).toLocaleTimeString() : '—'}
                        </dd>
                      </div>
                    </dl>
                    {overview.keyPool.slots.length > 0 && (
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="font-medium text-zinc-700 dark:text-zinc-300">
                            Configured API Key Rotation ({overview.keyPool.readyCount}/{overview.keyPool.configuredCount} ready)
                          </span>
                          <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                            Set <code className="font-mono">GEMINI_API_KEY</code>, <code className="font-mono">GEMINI_API_KEY_2</code>, <code className="font-mono">GEMINI_API_KEY_3</code> in Render ENV
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {overview.keyPool.slots.map((slot) => (
                            <div
                              key={slot.slotId}
                              className="inline-flex items-center gap-2 rounded-md border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-white/[0.03] px-2.5 py-1.5 text-[11px] font-mono tabular-nums"
                            >
                              <span
                                aria-hidden="true"
                                className={clsx(
                                  'w-1.5 h-1.5 rounded-full',
                                  slot.status === 'ready'
                                    ? 'bg-emerald-500'
                                    : slot.status === 'cooldown'
                                      ? 'bg-amber-500'
                                      : 'bg-red-500'
                                )}
                              />
                              <span className="text-zinc-800 dark:text-zinc-200">
                                {slot.label} ({slot.envVar})
                              </span>
                              <span className="text-zinc-500 dark:text-zinc-400">
                                {slot.status === 'ready'
                                  ? 'Ready'
                                  : slot.status === 'cooldown'
                                    ? `Cooldown ${slot.cooldownRemainingSec}s`
                                    : 'Auth/Billing'}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                    {overview.keyPool.activeModelCooldowns.length > 0 && (
                      <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-900 dark:text-amber-200">
                        Quota cooldown active:{' '}
                        {overview.keyPool.activeModelCooldowns
                          .map((c) => `${c.model} (${c.cooldownRemainingSec}s)`)
                          .join(', ')}{' '}
                        — Auto routing switches back automatically after reset.
                      </div>
                    )}
                    <div className="space-y-2">
                      <label htmlFor="gemini-ai-model" className="block text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                        Gemini model
                      </label>
                      <select
                        id="gemini-ai-model"
                        value={selectedGeminiModel}
                        onChange={(e) => handleGeminiModelChange(e.target.value || null)}
                        disabled={!overview.environment.geminiConfigured || isSavingGeminiModel}
                        aria-describedby="gemini-ai-model-help"
                        className="w-full rounded-lg border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114] px-3 py-2 text-xs font-mono text-zinc-800 dark:text-zinc-200 focus:border-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <option value="">Auto (Mode-based routing &amp; fallback)</option>
                        {geminiModels.map((model) => {
                          const statusLabel =
                            model.availability === 'untested'
                              ? ''
                              : ` — ${formatGeminiAvailabilityLabel(model)}`;
                          const isBlocked =
                            model.availability === 'unavailable' ||
                            model.availability === 'billing_required';
                          return (
                            <option key={model.id} value={model.id} disabled={isBlocked}>
                              {model.id}
                              {statusLabel}
                            </option>
                          );
                        })}
                      </select>
                      <p id="gemini-ai-model-help" className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                        Used for Gemini Chat, Fast, Thinking, Search, Title, and Memory calls.
                        {selectedGeminiModel && !supportsThinkingForGeminiModel(selectedGeminiModel)
                          ? ' Deep thinking budget is omitted while this lightweight model is pinned.'
                          : ''}
                      </p>
                    </div>
                  </div>

                  <div className="rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-white/[0.03] p-4 flex flex-col justify-between gap-4">
                    <div>
                      <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                        {selectedGeminiModel ? 'Pinned Model Active' : 'Auto Routing & Recovery'}
                      </p>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1.5 leading-relaxed">
                        {selectedGeminiModel
                          ? `Tries ${selectedGeminiModel} first across ready API keys, falling back automatically if rate-limited.`
                          : `Routes by mode across ${overview.keyPool.configuredCount} key${overview.keyPool.configuredCount === 1 ? '' : 's'}, skips 429 cooldowns (${overview.keyPool.defaultCooldownSec}s), and auto-recovers once quota resets.`}
                      </p>
                    </div>
                    {selectedGeminiModel ? (
                      <button
                        type="button"
                        onClick={() => handleGeminiModelChange(null)}
                        disabled={isSavingGeminiModel}
                        className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium bg-primary/10 text-accent-ink hover:opacity-90 disabled:opacity-50 transition-opacity focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                      >
                        <span>Use Auto Routing</span>
                      </button>
                    ) : bestAvailableGeminiModel && probeSnapshot ? (
                      <button
                        type="button"
                        onClick={() => handleGeminiModelChange(bestAvailableGeminiModel.id)}
                        disabled={isSavingGeminiModel}
                        className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114] text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.06] disabled:opacity-50 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                      >
                        <span>Pin {bestAvailableGeminiModel.id}</span>
                      </button>
                    ) : (
                      <div className="w-full rounded-lg px-3.5 py-2 text-xs font-medium bg-primary/10 text-accent-ink text-center">
                        Auto mode active
                      </div>
                    )}
                  </div>
                </div>
              </section>

              {/* Local AI Status & Routing Preference */}
              <section
                className="rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114] overflow-hidden"
                aria-labelledby="local-ai-heading"
              >
                <div className="px-4 sm:px-6 py-4 sm:py-4.5 border-b border-zinc-200 dark:border-white/10 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 id="local-ai-heading" className="text-sm font-semibold text-zinc-950 dark:text-white flex items-center gap-2">
                      <Cpu size={15} className="text-accent-ink" aria-hidden="true" />
                      <span>Local AI</span>
                    </h2>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                      llama.cpp status and local routing preference for this browser.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={checkLocalAi}
                    disabled={isCheckingLocal || !isLocalOrigin}
                    className="min-h-[44px] lg:min-h-0 inline-flex items-center gap-1.5 px-3 py-2 sm:py-1.5 rounded-lg text-xs font-medium border border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/[0.06] disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                  >
                    <RefreshCw size={13} className={clsx(isCheckingLocal && 'animate-spin')} aria-hidden="true" />
                    <span>{isLocalOrigin ? 'Check local server' : 'Localhost only'}</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 sm:gap-6 px-4 sm:px-6 py-4 sm:py-5">
                  <div className="lg:col-span-2 space-y-4 min-w-0">
                    <div className="flex items-center gap-2 text-sm font-medium text-zinc-900 dark:text-zinc-100">
                      {localStatus?.available ? (
                        <CheckCircle2 size={16} className="text-emerald-600 dark:text-[#34d399]" aria-hidden="true" />
                      ) : (
                        <AlertTriangle size={16} className="text-amber-600 dark:text-amber-400" aria-hidden="true" />
                      )}
                      <span>{isCheckingLocal ? 'Checking…' : localStatus?.available ? 'Connected' : 'Unavailable'}</span>
                      {localStatus && (
                        <span className="text-xs font-normal text-zinc-500 dark:text-zinc-400 tabular-nums">
                          {localStatus.latencyMs}ms
                        </span>
                      )}
                    </div>
                    <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 text-xs">
                      <div>
                        <dt className="text-zinc-500 dark:text-zinc-400">Endpoint</dt>
                        <dd className="font-mono text-zinc-800 dark:text-zinc-200 truncate mt-0.5">{localStatus?.endpoint || 'http://localhost:9931'}</dd>
                      </div>
                      <div>
                        <dt className="text-zinc-500 dark:text-zinc-400">Active model</dt>
                        <dd className="font-mono text-zinc-800 dark:text-zinc-200 truncate mt-0.5">{localStatus?.activeModel || '—'}</dd>
                      </div>
                      <div>
                        <dt className="text-zinc-500 dark:text-zinc-400">Available models</dt>
                        <dd className="font-mono tabular-nums text-zinc-800 dark:text-zinc-200 mt-0.5">{localStatus?.models.length ?? 0}</dd>
                      </div>
                      <div>
                        <dt className="text-zinc-500 dark:text-zinc-400">Last checked</dt>
                        <dd className="text-zinc-800 dark:text-zinc-200 mt-0.5">{localStatus ? new Date(localStatus.checkedAt).toLocaleTimeString() : '—'}</dd>
                      </div>
                    </dl>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">
                      {localStatus?.detail || 'Checking the local llama.cpp router…'}
                    </p>
                    <div className="space-y-2">
                      <label htmlFor="local-ai-model" className="block text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                        Local model
                      </label>
                      <select
                        id="local-ai-model"
                        value={selectedLocalModel}
                        onChange={handleLocalModelChange}
                        disabled={!localStatus?.available || isCheckingLocal || localStatus.models.length === 0}
                        aria-describedby="local-ai-model-help"
                        className="w-full rounded-lg border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114] px-3 py-2 text-xs font-mono text-zinc-800 dark:text-zinc-200 focus:border-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <option value="">Automatic (preferred available model)</option>
                        {localStatus?.models.length ? (
                          localStatus.models.map((model) => (
                            <option key={model} value={model}>{model}</option>
                          ))
                        ) : (
                          <option value="">No local models discovered</option>
                        )}
                      </select>
                      <p id="local-ai-model-help" className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                        Used when local AI is preferred or automatically as fallback for Chat, Fast, Think, Search, titles, and memory if Gemini fails.
                      </p>
                    </div>
                  </div>

                  <div className="rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-white/[0.03] p-4 flex flex-col justify-between gap-4">
                    <div>
                      <p id="local-ai-preference-label" className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">Prefer local AI</p>
                      <p id="local-ai-preference-help" className="text-xs text-zinc-500 dark:text-zinc-400 mt-1.5 leading-relaxed">
                        {!isLocalOrigin
                          ? 'Disabled on hosted domains. Browsers cannot reach localhost:9931 from remote origins, so production requests always route through Gemini.'
                          : preferLocal
                            ? 'Try llama.cpp first for Chat, Fast, Think, titles, and memory. Gemini remains the fallback.'
                            : 'Gemini runs first. Connected llama.cpp models are still used automatically as fallback when Gemini is unavailable.'}
                      </p>
                      {isLocalOrigin && localStatus && !localStatus.available && (
                        <p className="mt-2 rounded-md border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-800 dark:text-amber-300 leading-relaxed">
                          Local server probe failed on {localStatus.endpoint}. Start your local llama.cpp server or keep fallback mode active.
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={isLocalOrigin && preferLocal}
                      aria-disabled={!isLocalOrigin}
                      disabled={!isLocalOrigin}
                      aria-labelledby="local-ai-preference-label"
                      aria-describedby="local-ai-preference-help"
                      onClick={handleToggleLocalPreference}
                      className={clsx(
                        'min-h-[44px] lg:min-h-0 w-full inline-flex items-center justify-between gap-3 rounded-lg px-3.5 py-2.5 text-xs font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-55 disabled:cursor-not-allowed',
                        isLocalOrigin && preferLocal
                          ? 'bg-primary/10 text-accent-ink'
                          : 'bg-zinc-200/70 text-zinc-600 dark:bg-white/10 dark:text-zinc-300'
                      )}
                    >
                      <span>{!isLocalOrigin ? 'Localhost only' : preferLocal ? 'Enabled' : 'Fallback only'}</span>
                      <span aria-hidden="true" className={clsx('w-8 h-4 rounded-full p-0.5 transition-colors', isLocalOrigin && preferLocal ? 'bg-primary' : 'bg-zinc-400 dark:bg-zinc-600')}>
                        <span className={clsx('block w-3 h-3 rounded-full bg-white shadow-sm transition-transform', isLocalOrigin && preferLocal && 'translate-x-4')} />
                      </span>
                    </button>
                  </div>
                </div>
              </section>

              {/* Live Quota Probe Section */}
              <section className="rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114] overflow-hidden">
                <div className="px-4 sm:px-6 py-4 sm:py-4.5 border-b border-zinc-200 dark:border-white/10 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-semibold text-zinc-950 dark:text-white">
                      Live Gemini Model &amp; Feature Quota Check
                    </h2>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                      Runs minimal 1-token checks on demand to see which endpoints have active quota on your server key.
                    </p>
                  </div>
                  {probeSnapshot && (
                    <span className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums flex items-center gap-1.5">
                      <Clock size={12} />
                      <span>
                        Last checked {new Date(probeSnapshot.probedAt).toLocaleTimeString()}
                      </span>
                    </span>
                  )}
                </div>

                {!probeSnapshot ? (
                  <div className="px-6 py-12 text-center">
                    <p className="text-sm text-zinc-700 dark:text-zinc-300">
                      No live quota probe has been run during this server session.
                    </p>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1.5">
                      Click <strong>Probe Live Quotas</strong> in the top bar whenever you want to verify free-tier availability without burning background quota.
                    </p>
                  </div>
                ) : (
                  <div className="overflow-x-auto" role="region" aria-label="Live Gemini quota check results" tabIndex={0}>
                    <table className="w-full text-left border-collapse text-xs">
                      <caption className="sr-only">Live Gemini model and feature quota check results</caption>
                      <thead>
                        <tr className="border-b border-zinc-200 dark:border-white/10 text-zinc-500 dark:text-zinc-400">
                          <th scope="col" className="py-3 px-6 font-medium">Capability</th>
                          <th scope="col" className="py-3 px-4 font-medium">Model</th>
                          <th scope="col" className="py-3 px-4 font-medium">Status</th>
                          <th scope="col" className="py-3 px-4 font-medium text-right">Latency</th>
                          <th scope="col" className="py-3 px-6 font-medium">Detail</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-200/70 dark:divide-white/[0.06]">
                        {probeSnapshot.results.map((row) => (
                          <tr
                            key={row.id}
                            className="hover:bg-zinc-50 dark:hover:bg-white/[0.03] transition-colors"
                          >
                            <td className="py-3 px-6 font-medium text-zinc-900 dark:text-zinc-100 whitespace-nowrap">
                              {row.label}
                            </td>
                            <td className="py-3 px-4 font-mono text-zinc-600 dark:text-zinc-300 whitespace-nowrap">
                              {row.model}
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap">
                              {renderProbeStatus(row.status)}
                            </td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums text-zinc-600 dark:text-zinc-300 whitespace-nowrap">
                              {row.latencyMs}ms
                            </td>
                            <td className="py-3 px-6 text-zinc-500 dark:text-zinc-400">
                              {row.detail}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              {/* Active Model Usage & Routing */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
                <section className="lg:col-span-7 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114] overflow-hidden flex flex-col justify-between">
                  <div>
                    <div className="px-4 sm:px-6 py-4 sm:py-4.5 border-b border-zinc-200 dark:border-white/10">
                      <h2 className="text-sm font-semibold text-zinc-950 dark:text-white">
                        Runtime Token &amp; Call Ledger by Model
                      </h2>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                        Accumulated since server start ({new Date(overview.usage.startedAt).toLocaleString()}).
                      </p>
                    </div>

                    {overview.usage.byModel.length === 0 ? (
                      <div className="px-6 py-10 text-center text-xs text-zinc-500 dark:text-zinc-400">
                        Send a chat message or run an evaluation to see live token and latency stats per model.
                      </div>
                    ) : (
                      <div className="overflow-x-auto" role="region" aria-label="Runtime token and call ledger by model" tabIndex={0}>
                        <table className="w-full text-left border-collapse text-xs">
                          <caption className="sr-only">Runtime token and call ledger grouped by model</caption>
                          <thead>
                            <tr className="border-b border-zinc-200 dark:border-white/10 text-zinc-500 dark:text-zinc-400">
                              <th scope="col" className="py-3 px-6 font-medium">Model</th>
                              <th scope="col" className="py-3 px-3 font-medium text-right">Calls</th>
                              <th scope="col" className="py-3 px-3 font-medium text-right">Tokens</th>
                              <th scope="col" className="py-3 px-3 font-medium text-right">429s</th>
                              <th scope="col" className="py-3 px-6 font-medium text-right">Avg Latency</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-zinc-200/70 dark:divide-white/[0.06]">
                            {overview.usage.byModel.map((m) => (
                              <tr key={m.model} className="hover:bg-zinc-50 dark:hover:bg-white/[0.03]">
                                <td className="py-3 px-6 font-mono text-zinc-900 dark:text-zinc-100">
                                  {m.model}
                                </td>
                                <td className="py-3 px-3 text-right font-mono tabular-nums">
                                  {formatNumber(m.calls)}
                                </td>
                                <td className="py-3 px-3 text-right font-mono tabular-nums">
                                  {formatNumber(m.totalTokens)}
                                </td>
                                <td className="py-3 px-3 text-right font-mono tabular-nums">
                                  {formatNumber(m.quotaErrors429)}
                                </td>
                                <td className="py-3 px-6 text-right font-mono tabular-nums">
                                  {m.avgLatencyMs}ms
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </section>

                {/* Firestore Enterprise Daily Limits */}
                <section className="lg:col-span-5 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114] p-4 sm:p-6 flex flex-col justify-between space-y-5">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="text-sm font-semibold text-zinc-950 dark:text-white flex items-center gap-2">
                        <Database size={15} className="text-accent-ink" />
                        <span>Firestore Free-Tier Quotas</span>
                      </h2>
                      {overview.firebase.consoleUsageUrl && (
                        <a
                          href={overview.firebase.consoleUsageUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-medium text-accent-ink hover:underline"
                        >
                          <span>Console</span>
                          <span className="sr-only"> (opens in a new tab)</span>
                          <ExternalLink size={12} aria-hidden="true" />
                        </a>
                      )}
                    </div>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
                      Database <code className="font-mono text-[11px]">{overview.firebase.firestoreDatabaseId}</code> · Resets {overview.firebase.enterpriseFreeDailyLimits.resetSchedule}
                    </p>

                    <div className="mt-5 space-y-4">
                      <div>
                        <div className="flex items-center justify-between text-xs mb-1.5">
                          <span className="text-zinc-600 dark:text-zinc-300">Session Reads vs Daily Cap</span>
                          <span className="font-mono tabular-nums text-zinc-800 dark:text-zinc-200">
                            {formatNumber(workspaceInsights.firestoreMetrics.reads)} /{' '}
                            {formatNumber(overview.firebase.enterpriseFreeDailyLimits.readUnitsPerDay)}
                          </span>
                        </div>
                        <div className="h-1.5 rounded-full bg-zinc-100 dark:bg-white/[0.06] overflow-hidden">
                          <div
                            className="h-full rounded-full bg-primary"
                            style={{
                              width: `${Math.min(
                                100,
                                Math.max(
                                  1,
                                  (workspaceInsights.firestoreMetrics.reads /
                                    overview.firebase.enterpriseFreeDailyLimits.readUnitsPerDay) *
                                    100
                                )
                              )}%`,
                            }}
                          />
                        </div>
                      </div>

                      <div>
                        <div className="flex items-center justify-between text-xs mb-1.5">
                          <span className="text-zinc-600 dark:text-zinc-300">Session Writes vs Daily Cap</span>
                          <span className="font-mono tabular-nums text-zinc-800 dark:text-zinc-200">
                            {formatNumber(workspaceInsights.firestoreMetrics.writes)} /{' '}
                            {formatNumber(overview.firebase.enterpriseFreeDailyLimits.writeUnitsPerDay)}
                          </span>
                        </div>
                        <div className="h-1.5 rounded-full bg-zinc-100 dark:bg-white/[0.06] overflow-hidden">
                          <div
                            className="h-full rounded-full bg-cyan-500"
                            style={{
                              width: `${Math.min(
                                100,
                                Math.max(
                                  1,
                                  (workspaceInsights.firestoreMetrics.writes /
                                    overview.firebase.enterpriseFreeDailyLimits.writeUnitsPerDay) *
                                    100
                                )
                              )}%`,
                            }}
                          />
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="pt-4 border-t border-zinc-200/70 dark:border-white/[0.06] text-xs text-zinc-500 dark:text-zinc-400">
                    Real-time update cap: <span className="font-mono tabular-nums text-zinc-800 dark:text-zinc-200">50,000 / day</span>
                  </div>
                </section>
              </div>

              {/* Active Routing Table */}
              <section className="rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114] overflow-hidden">
                <div className="px-4 sm:px-6 py-4 sm:py-4.5 border-b border-zinc-200 dark:border-white/10">
                  <h2 className="text-sm font-semibold text-zinc-950 dark:text-white">
                    Configured Model Routing Policy
                  </h2>
                </div>
                <div className="overflow-x-auto" role="region" aria-label="Configured model routing policy" tabIndex={0}>
                  <table className="w-full text-left border-collapse text-xs">
                    <caption className="sr-only">Configured model routing policy</caption>
                    <thead>
                      <tr className="border-b border-zinc-200 dark:border-white/10 text-zinc-500 dark:text-zinc-400">
                        <th scope="col" className="py-3 px-6 font-medium">Feature</th>
                        <th scope="col" className="py-3 px-4 font-medium">Assigned Model(s)</th>
                        <th scope="col" className="py-3 px-4 font-medium">Tier</th>
                        <th scope="col" className="py-3 px-6 font-medium">Notes</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-200/70 dark:divide-white/[0.06]">
                      {overview.routingTable.map((r) => (
                        <tr key={r.feature} className="hover:bg-zinc-50 dark:hover:bg-white/[0.03]">
                          <td className="py-3 px-6 font-medium text-zinc-900 dark:text-zinc-100 whitespace-nowrap">
                            {r.feature}
                          </td>
                          <td className="py-3 px-4 font-mono text-zinc-700 dark:text-zinc-300">
                            {r.model}
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap text-zinc-600 dark:text-zinc-300">
                            {r.tier === 'free'
                              ? 'Free Tier'
                              : r.tier === 'restricted'
                                ? 'Restricted / Key-Dependent'
                                : 'Paid API Required'}
                          </td>
                          <td className="py-3 px-6 text-zinc-500 dark:text-zinc-400">
                            {r.notes}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          ) : activeTab === 'insights' && overview ? (
            <div role="tabpanel" id="admin-panel-insights" aria-labelledby="admin-tab-insights" tabIndex={0} className="space-y-6">
              {/* Workspace Insights KPI Row */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-5" role="list" aria-label="Workspace insights key metrics">
                <div role="listitem" className="p-4 sm:p-5 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114]">
                  <div className="text-xs text-zinc-500 dark:text-zinc-400">Conversations</div>
                  <div className="text-2xl font-semibold tabular-nums font-mono mt-2 text-zinc-950 dark:text-white">
                    {formatNumber(workspaceInsights.sessionCount)}
                  </div>
                  <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-1.5 tabular-nums">
                    {formatNumber(workspaceInsights.totalMessages)} total messages
                  </div>
                </div>

                <div role="listitem" className="p-5 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114]">
                  <div className="text-xs text-zinc-500 dark:text-zinc-400">
                    Interactive Artifacts
                  </div>
                  <div className="text-2xl font-semibold tabular-nums font-mono mt-2 text-zinc-950 dark:text-white">
                    {formatNumber(workspaceInsights.artifactBreakdown.total)}
                  </div>
                  <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-1.5 tabular-nums">
                    {workspaceInsights.artifactBreakdown.htmlTools} HTML tools ·{' '}
                    {workspaceInsights.artifactBreakdown.codeFiles} code files
                  </div>
                </div>

                <div role="listitem" className="p-5 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114]">
                  <div className="text-xs text-zinc-500 dark:text-zinc-400">
                    Personal Intelligence Memories
                  </div>
                  <div className="text-2xl font-semibold tabular-nums font-mono mt-2 text-zinc-950 dark:text-white">
                    {formatNumber(workspaceInsights.memoryBreakdown.total)}
                  </div>
                  <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-1.5 tabular-nums">
                    {workspaceInsights.memoryBreakdown.chat} from chat ·{' '}
                    {workspaceInsights.memoryBreakdown.manual} manual
                  </div>
                </div>

                <div role="listitem" className="p-5 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114]">
                  <div className="text-xs text-zinc-500 dark:text-zinc-400">
                    Prompt / Reply Volume
                  </div>
                  <div className="text-2xl font-semibold tabular-nums font-mono mt-2 text-zinc-950 dark:text-white">
                    {formatNumber(workspaceInsights.estimatedKChars)}k chars
                  </div>
                  <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-1.5 tabular-nums">
                    {workspaceInsights.userMessages} prompts · {workspaceInsights.modelMessages} replies
                  </div>
                </div>
              </div>

              {/* 14-Day Activity Chart + Mode Breakdown */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
                <section className="lg:col-span-8 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114] p-5 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-4">
                      <div>
                        <h2 className="text-sm font-semibold text-zinc-950 dark:text-white">
                          14-Day Message Activity
                        </h2>
                        <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                          Daily prompts and responses across your saved sessions
                        </p>
                      </div>
                    </div>

                    <div className="h-44 flex items-end gap-1 sm:gap-2 pt-4">
                      {workspaceInsights.dailyActivity.map((day, idx) => {
                        const heightPct =
                          day.count === 0
                            ? 4
                            : Math.max(10, Math.round((day.count / workspaceInsights.maxDaily) * 100));
                        return (
                          <div
                            key={day.label}
                            className="flex-1 flex flex-col items-center justify-end gap-1.5 h-full min-w-0"
                            title={`${day.label}: ${day.count} messages`}
                          >
                            <span className="text-[10px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                              {day.count > 0 ? day.count : ''}
                            </span>
                            <div className="w-full flex-1 flex items-end">
                              <div
                                className={clsx(
                                  'w-full rounded-t-md transition-all',
                                  day.count > 0
                                    ? 'bg-emerald-500 dark:bg-[#34d399]'
                                    : 'bg-zinc-200 dark:bg-white/[0.06]'
                                )}
                                style={{ height: `${heightPct}%` }}
                              />
                            </div>
                            <span
                              className={clsx(
                                'text-[10px] text-zinc-400 truncate max-w-full',
                                idx % 2 === 1 && idx !== workspaceInsights.dailyActivity.length - 1
                                  ? 'hidden sm:inline'
                                  : ''
                              )}
                            >
                              {day.label.split(' ')[1]}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </section>

                <section className="lg:col-span-4 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114] p-5 flex flex-col justify-between">
                  <div>
                    <h2 className="text-sm font-semibold text-zinc-950 dark:text-white mb-1">
                      Mode Mix
                    </h2>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 mb-4">
                      Share of chats by protocol mode
                    </p>

                    {workspaceInsights.modeDistribution.length === 0 ? (
                      <p className="text-xs text-zinc-500 dark:text-zinc-400">No threads yet.</p>
                    ) : (
                      <div className="space-y-3">
                        {workspaceInsights.modeDistribution.map((item) => (
                          <div key={item.mode} className="space-y-1">
                            <div className="flex items-center justify-between text-xs">
                              <span className="capitalize font-medium text-zinc-800 dark:text-zinc-200">
                                {item.mode}
                              </span>
                              <span className="font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                                {item.count} ({item.pct}%)
                              </span>
                            </div>
                            <div className="h-1.5 rounded-full bg-zinc-100 dark:bg-white/[0.06] overflow-hidden">
                              <div
                                className="h-full rounded-full bg-accent"
                                style={{ width: `${Math.max(4, item.pct)}%` }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </section>
              </div>

              {/* Top Active Threads & Recent Server API Calls */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
                <section className="lg:col-span-6 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114] flex flex-col overflow-hidden">
                  <div className="px-5 py-4 border-b border-zinc-200 dark:border-white/10">
                    <h2 className="text-sm font-semibold text-zinc-950 dark:text-white">
                      Most Active Threads
                    </h2>
                  </div>
                  <div className="flex-1">
                    {workspaceInsights.topThreads.length === 0 ? (
                      <div className="px-5 py-8 text-center text-xs text-zinc-500">
                        No conversations recorded yet.
                      </div>
                    ) : (
                      <div className="divide-y divide-zinc-200/70 dark:divide-white/[0.06]">
                        {workspaceInsights.topThreads.map((t) => (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() => onJumpToSession(t.id)}
                            className="w-full px-5 py-3 flex items-center justify-between gap-3 text-left hover:bg-zinc-50 dark:hover:bg-white/[0.03] transition-colors"
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-medium text-zinc-900 dark:text-zinc-100 truncate">
                                {t.title}
                              </div>
                              <div className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                                {t.mode} · {new Date(t.updatedAt).toLocaleDateString()}
                              </div>
                            </div>
                            <div className="flex items-center gap-2 shrink-0 text-xs font-mono tabular-nums text-zinc-600 dark:text-zinc-300">
                              <span>{t.messageCount} msgs</span>
                              <ArrowUpRight size={13} className="text-zinc-400" />
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </section>

                <section className="lg:col-span-6 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114] flex flex-col overflow-hidden">
                  <div className="px-5 py-4 border-b border-zinc-200 dark:border-white/10">
                    <h2 className="text-sm font-semibold text-zinc-950 dark:text-white">
                      Recent API Events (Metadata Only)
                    </h2>
                  </div>
                  <div className="flex-1 flex flex-col">
                    {overview.usage.recentEvents.length === 0 ? (
                      <div className="px-5 py-8 text-center text-xs text-zinc-500 flex-1 flex items-center justify-center">
                        No API calls logged during this server uptime.
                      </div>
                    ) : (
                      <div className="divide-y divide-zinc-200/70 dark:divide-white/[0.06] max-h-72 overflow-y-auto custom-scrollbar flex-1" tabIndex={0} role="region" aria-label="Recent API event list">
                        {overview.usage.recentEvents.slice(0, 15).map((evt) => (
                          <div
                            key={evt.id}
                            className="px-4 sm:px-5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 sm:gap-3 text-xs"
                          >
                            <div className="min-w-0">
                              <div className="font-mono text-zinc-900 dark:text-zinc-100 truncate">
                                {evt.endpoint} · {evt.model}
                              </div>
                              {evt.errorSummary && (
                                <div className="text-[11px] text-amber-600 dark:text-amber-400 truncate mt-0.5">
                                  {evt.errorSummary}
                                </div>
                              )}
                            </div>
                            <div className="flex items-center gap-3 shrink-0 font-mono tabular-nums text-[11px] text-zinc-500 dark:text-zinc-400">
                              {evt.totalTokens ? <span>{evt.totalTokens}t</span> : null}
                              <span>{evt.latencyMs}ms</span>
                              <span
                                className={clsx(
                                  'font-medium',
                                  evt.ok
                                    ? 'text-emerald-600 dark:text-[#34d399]'
                                    : 'text-amber-600 dark:text-amber-400'
                                )}
                              >
                                {evt.statusCode || (evt.ok ? 200 : 500)}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </section>
              </div>
            </div>
          ) : (
            /* Admin Access Allowlist Manager */
            <div role="tabpanel" id="admin-panel-access" aria-labelledby="admin-tab-access" tabIndex={0} className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <section className="lg:col-span-7 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114] p-5 space-y-5">
                <div>
                  <h2 className="text-sm font-semibold text-zinc-950 dark:text-white">
                    Authorized Admin Emails
                  </h2>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1 leading-relaxed">
                    Only signed-in Google accounts with verified emails in this list can open this panel, view quota telemetry, or invoke <code className="font-mono text-[11px]">/api/admin/*</code>. Stored and enforced directly in Firestore rules (<code className="font-mono text-[11px]">adminConfig/allowlist</code>).
                  </p>
                </div>

                <form onSubmit={handleAddAllowlistEmail} className="flex flex-col sm:flex-row gap-2 sm:items-end">
                  <div className="flex-1 space-y-1.5">
                    <label htmlFor="admin-email" className="block text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                      Admin email address
                    </label>
                    <input
                      ref={adminEmailInputRef}
                      id="admin-email"
                      type="email"
                      required
                      aria-required="true"
                      value={newEmailInput}
                      onChange={(e) => setNewEmailInput(e.target.value)}
                      placeholder="Add another email (e.g. your.backup@gmail.com)"
                      autoComplete="email"
                      aria-invalid={Boolean(allowlistError)}
                      aria-describedby={allowlistError ? 'admin-email-error' : undefined}
                      className="w-full px-3.5 py-2 rounded-lg bg-zinc-50 dark:bg-[#1a1a1f] border border-zinc-200 dark:border-white/10 text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:border-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={isSavingAllowlist}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[44px] lg:min-h-0 px-4 py-2 rounded-lg text-xs font-semibold bg-accent-solid hover:opacity-90 disabled:opacity-50 transition-opacity whitespace-nowrap shrink-0"
                  >
                    <Plus size={14} />
                    <span>{isSavingAllowlist ? 'Saving…' : 'Add Email'}</span>
                  </button>
                </form>

                {allowlistError && (
                  <p id="admin-email-error" role="alert" className="text-xs text-red-600 dark:text-red-400">{allowlistError}</p>
                )}

                <div className="divide-y divide-zinc-200/70 dark:divide-white/[0.06] border-t border-zinc-200/70 dark:border-white/[0.06]">
                  {allowlistEmails.map((email) => {
                    const isPrimary = email === PRIMARY_OWNER_EMAIL;
                    const isCurrentUser = email === userEmail.toLowerCase();
                    return (
                      <div
                        key={email}
                        className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-mono text-zinc-900 dark:text-zinc-100 truncate">
                            {email}
                          </div>
                          <div className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                            {isPrimary ? 'Primary Owner (Locked)' : 'Secondary Admin'}
                            {isCurrentUser ? ' · Current session' : ''}
                          </div>
                        </div>

                        {!isPrimary ? (
                          <button
                            type="button"
                            onClick={() => handleRemoveAllowlistEmail(email)}
                            disabled={isSavingAllowlist}
                            aria-label={`Remove ${email}`}
                            className="inline-flex items-center self-start sm:self-auto gap-1 min-h-[44px] lg:min-h-0 px-2.5 py-1.5 rounded-lg text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-500/10 transition-colors shrink-0"
                          >
                            <Trash2 size={13} />
                            <span>Remove</span>
                          </button>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs text-zinc-400 shrink-0">
                            <Lock size={12} />
                            <span>Protected</span>
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>

              <section className="lg:col-span-5 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114] p-5 space-y-3 h-fit">
                <h2 className="text-sm font-semibold text-zinc-950 dark:text-white">
                  How Admin Protection Works
                </h2>
                <ul className="space-y-2.5 text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed">
                  <li>
                    <strong>Verified Google Sign-In Required:</strong> Unverified accounts or unauthenticated sessions are rejected before any dashboard or API data loads.
                  </li>
                  <li>
                    <strong>Cryptographic Token Verification:</strong> Every admin request validates your Firebase ID token against Google&apos;s public signing certificates on the server.
                  </li>
                  <li>
                    <strong>Database Rules Lockout:</strong> Your allowlist in Firestore restricts reads and updates solely to verified admins and permanently retains <code className="font-mono text-[11px]">{PRIMARY_OWNER_EMAIL}</code>.
                  </li>
                  <li>
                    <strong>Hidden from Non-Admins:</strong> Other users never see the Admin Panel in the sidebar and receive <code className="font-mono text-[11px]">403 Forbidden</code> on direct API requests.
                  </li>
                </ul>
              </section>
            </div>
          )}
      </div>
    </WorkspaceViewShell>
  );
};

export default AdminDashboardView;
