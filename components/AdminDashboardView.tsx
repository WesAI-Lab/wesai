import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import clsx from 'clsx';
import {
  Activity,
  ShieldCheck,
  RefreshCw,
  Download,
  AlertTriangle,
  Cpu,
  BarChart3,
} from 'lucide-react';
import type { Session } from '../types';
import { getFirestoreSessionMetrics } from '../services/firebase';
import { getCachedMemories } from '../services/memoryService';
import {
  fetchAdminOverview,
  runGroqHealthProbe,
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
import type { AdminDailyMetricRecord } from '../utils/adminRollup';
import {
  evaluateQuotaAlert,
  type QuotaAlertSeverity,
} from '../utils/quotaAlerts';
import { isLocalInferenceOriginAllowed } from '../utils/localFallbackRouting';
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
  getStoredGeminiModelSelection,
  normalizeGeminiModelSelection,
  pickFirstAvailableGeminiModel,
  setStoredGeminiModelSelection,
  type GeminiAvailableModelStatus,
} from '../utils/geminiModelRouting';
import {
  computeWorkspaceInsights,
  formatDuration,
  validateAllowlistCandidate,
  type AdminTab,
} from '../utils/adminDashboardUtils';
import { useToast } from '../contexts/ToastContext';
import WorkspaceViewShell from './WorkspaceViewShell';
import Tooltip from './Tooltip';
import AdminQuotasTab from './admin/AdminQuotasTab';
import AdminInsightsTab from './admin/AdminInsightsTab';
import AdminAccessTab from './admin/AdminAccessTab';

interface AdminDashboardViewProps {
  userId: string;
  userEmail: string;
  sessions: Session[];
  onJumpToSession: (sessionId: string) => void;
  isSidebarCollapsed?: boolean;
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
  const [isProbingGroq, setIsProbingGroq] = useState(false);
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

  const handleToggleLocalPreference = useCallback(() => {
    if (!isLocalOrigin) {
      addToast('Local AI is available only when opened on localhost', 'info');
      return;
    }
    const next = !preferLocal;
    setPreferLocal(next);
    setLocalLlamaPreference(next);
    addToast(next ? 'Local AI preferred when available' : 'Automatic fallback restored', 'success');
  }, [isLocalOrigin, preferLocal, addToast]);

  const handleLocalModelChange = useCallback(
    (event: React.ChangeEvent<HTMLSelectElement>) => {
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
    },
    [localStatus?.models, addToast]
  );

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

  const handleGeminiModelChange = useCallback(
    async (rawModelId: string | null) => {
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
    },
    [selectedGeminiModel, addToast]
  );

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

  const handleRunLiveProbe = useCallback(async () => {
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
  }, [overview, addToast]);

  const handleProbeGroq = useCallback(async () => {
    setIsProbingGroq(true);
    try {
      const nextGroq = await runGroqHealthProbe();
      setOverview((prev) => (prev ? { ...prev, groq: nextGroq } : prev));
      const probeStatus = nextGroq.lastProbe?.status;
      if (probeStatus === 'available') {
        addToast(`Groq verified (${nextGroq.lastProbe?.latencyMs ?? 0}ms)`, 'success');
      } else if (probeStatus === 'quota_limited') {
        addToast('Groq rate limit reached — cooling down', 'error');
      } else if (probeStatus === 'unconfigured') {
        addToast('GROQ_API_KEY is not configured on the server', 'error');
      } else {
        addToast(nextGroq.lastProbe?.detail || 'Groq health check failed', 'error');
      }
    } catch (err: any) {
      addToast(err?.message || 'Groq health check failed', 'error');
    } finally {
      setIsProbingGroq(false);
    }
  }, [addToast]);

  const handleAddAllowlistEmail = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      setAllowlistError(null);
      const validation = validateAllowlistCandidate(newEmailInput, allowlistEmails);
      if (validation.valid === false) {
        setAllowlistError(validation.error);
        adminEmailInputRef.current?.focus();
        return;
      }

      setIsSavingAllowlist(true);
      try {
        const updated = await saveAdminAllowlistToFirestore([...allowlistEmails, validation.email]);
        setAllowlistEmails(updated);
        setNewEmailInput('');
        addToast(`Granted admin access to ${validation.email}`, 'success');
      } catch (err: any) {
        setAllowlistError(err?.message || 'Failed to save allowlist.');
      } finally {
        setIsSavingAllowlist(false);
      }
    },
    [newEmailInput, allowlistEmails, addToast]
  );

  const handleRemoveAllowlistEmail = useCallback(
    async (target: string) => {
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
    },
    [allowlistEmails, addToast]
  );

  const workspaceInsights = useMemo(
    () =>
      computeWorkspaceInsights({
        sessions,
        memories: getCachedMemories(userId),
        firestoreMetrics: getFirestoreSessionMetrics(),
      }),
    [sessions, userId]
  );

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

  return (
    <WorkspaceViewShell
      title="Operations & Quota Console"
      subtitle={`Admin & Quotas · Signed in as ${userEmail}`}
      isSidebarCollapsed={isSidebarCollapsed}
      headerActions={
        <>
          <Tooltip content="Refresh dashboard" side="bottom">
            <button
              type="button"
              onClick={loadDashboard}
              disabled={isLoading}
              aria-label={isLoading ? 'Refreshing dashboard' : 'Refresh dashboard'}
              className="inline-flex items-center justify-center gap-1.5 min-w-[44px] min-h-[44px] sm:min-w-0 lg:min-h-0 px-2.5 sm:px-3 py-2 sm:py-1.5 rounded-lg text-xs font-medium border border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors whitespace-nowrap shrink-0"
            >
              <RefreshCw size={14} className={clsx(isLoading && 'animate-spin')} aria-hidden="true" />
              <span className="hidden sm:inline">Refresh</span>
            </button>
          </Tooltip>
          <Tooltip content="Export JSON report" side="bottom">
            <button
              type="button"
              onClick={handleExportReport}
              aria-label="Export JSON report"
              className="inline-flex items-center justify-center gap-1.5 min-w-[44px] min-h-[44px] sm:min-w-0 lg:min-h-0 px-2.5 sm:px-3 py-2 sm:py-1.5 rounded-lg text-xs font-medium border border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors whitespace-nowrap shrink-0"
            >
              <Download size={14} aria-hidden="true" />
              <span className="hidden sm:inline">Export JSON</span>
            </button>
          </Tooltip>
          <Tooltip content={isProbing ? 'Probing live quotas' : 'Probe live quotas'} side="bottom">
            <button
              type="button"
              onClick={handleRunLiveProbe}
              disabled={isProbing}
              aria-label={isProbing ? 'Probing live quotas' : 'Probe live quotas'}
              className="inline-flex items-center justify-center gap-1.5 min-w-[44px] min-h-[44px] sm:min-w-0 lg:min-h-0 px-2.5 sm:px-3.5 py-2 sm:py-1.5 rounded-lg text-xs font-semibold bg-accent-solid hover:opacity-90 disabled:opacity-50 transition-opacity whitespace-nowrap shrink-0"
            >
              <Activity size={14} className={clsx(isProbing && 'animate-spin')} aria-hidden="true" />
              <span className="hidden sm:inline">
                {isProbing ? 'Probing Quotas…' : 'Probe Live Quotas'}
              </span>
            </button>
          </Tooltip>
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
              { id: 'quotas' as AdminTab, label: 'Quotas & Models', shortLabel: 'Quotas', icon: Cpu },
              { id: 'insights' as AdminTab, label: 'Workspace Insights', shortLabel: 'Insights', icon: BarChart3 },
              { id: 'access' as AdminTab, label: 'Admin Access', shortLabel: 'Access', icon: ShieldCheck },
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
                  <Icon size={13} aria-hidden="true" />
                  <span className="sm:hidden">{tab.shortLabel}</span>
                  <span className="hidden sm:inline">{tab.label}</span>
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
          <AdminQuotasTab
            overview={overview}
            probeSnapshot={probeSnapshot}
            quotaAlert={quotaAlert}
            dismissedAlertSeverity={dismissedAlertSeverity}
            onDismissAlert={setDismissedAlertSeverity}
            dailyMetrics={dailyMetrics}
            rollupMetric={rollupMetric}
            onChangeRollupMetric={setRollupMetric}
            lastSyncedAt={lastSyncedAt}
            workspaceInsights={workspaceInsights}
            geminiModels={geminiModels}
            verifiedAvailableGeminiCount={verifiedAvailableGeminiCount}
            bestAvailableGeminiModel={bestAvailableGeminiModel}
            selectedGeminiModel={selectedGeminiModel}
            isSavingGeminiModel={isSavingGeminiModel}
            onGeminiModelChange={handleGeminiModelChange}
            isProbing={isProbing}
            onRunLiveProbe={handleRunLiveProbe}
            isProbingGroq={isProbingGroq}
            onProbeGroq={handleProbeGroq}
            isLocalOrigin={isLocalOrigin}
            localStatus={localStatus}
            isCheckingLocal={isCheckingLocal}
            preferLocal={preferLocal}
            selectedLocalModel={selectedLocalModel}
            onCheckLocalAi={checkLocalAi}
            onLocalModelChange={handleLocalModelChange}
            onToggleLocalPreference={handleToggleLocalPreference}
          />
        ) : activeTab === 'insights' && overview ? (
          <AdminInsightsTab
            overview={overview}
            workspaceInsights={workspaceInsights}
            onJumpToSession={onJumpToSession}
          />
        ) : (
          <AdminAccessTab
            userEmail={userEmail}
            allowlistEmails={allowlistEmails}
            newEmailInput={newEmailInput}
            onNewEmailInputChange={setNewEmailInput}
            isSavingAllowlist={isSavingAllowlist}
            allowlistError={allowlistError}
            adminEmailInputRef={adminEmailInputRef}
            onAddAllowlistEmail={handleAddAllowlistEmail}
            onRemoveAllowlistEmail={handleRemoveAllowlistEmail}
          />
        )}
      </div>
    </WorkspaceViewShell>
  );
};

export default AdminDashboardView;
