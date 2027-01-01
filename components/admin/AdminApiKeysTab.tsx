import React, { memo, useCallback, useEffect, useMemo, useState } from 'react';
import clsx from 'clsx';
import {
  AlertTriangle,
  Ban,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  KeyRound,
  Plus,
  RefreshCw,
  Terminal,
  X,
} from 'lucide-react';
import {
  createAdminApiKey,
  fetchAdminApiKeyStatus,
  loadAdminApiKeysFromFirestore,
  revokeAdminApiKey,
  syncRevokedAdminApiKeys,
  type AdminApiKeyRevocationStatus,
} from '../../services/adminService';
import {
  ADMIN_API_KEY_EXPIRY_OPTIONS,
  ADMIN_API_KEY_SCOPES,
  MAX_ADMIN_API_KEYS,
  deriveApiKeyStatus,
  formatScopeLabel,
  sanitizeBaseServerUrl,
  validateApiKeyLabel,
  type AdminApiKeyExpiry,
  type AdminApiKeyRecord,
  type AdminApiKeyScope,
} from '../../utils/adminApiKeyUtils';
import { useToast } from '../../contexts/ToastContext';
import { useConfirm } from '../../contexts/ConfirmationContext';

type SnippetTab = 'vscode' | 'openai' | 'mcp';

function formatShortDate(ts: number | null): string {
  if (!ts || !Number.isFinite(ts)) return 'Never';
  return new Date(ts).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function formatRelativeTime(ts: number | null): string {
  if (!ts || !Number.isFinite(ts)) return 'Unused';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return formatShortDate(ts);
}

const AdminApiKeysTab: React.FC = () => {
  const { addToast } = useToast();
  const confirm = useConfirm();

  const [keys, setKeys] = useState<AdminApiKeyRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [secretConfigured, setSecretConfigured] = useState(true);
  const [staticEnvKeysConfigured, setStaticEnvKeysConfigured] = useState(false);
  const [revocationStatus, setRevocationStatus] = useState<AdminApiKeyRevocationStatus | null>(null);

  // Create form state
  const [label, setLabel] = useState('');
  const [expiry, setExpiry] = useState<AdminApiKeyExpiry>('90d');
  const [selectedScopes, setSelectedScopes] = useState<AdminApiKeyScope[]>([
    'chat',
    'openai',
    'mcp',
  ]);
  const [formError, setFormError] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);

  // One-time revealed key (cleared from memory on dismiss)
  const [revealedKey, setRevealedKey] = useState<{ label: string; value: string } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [snippetTab, setSnippetTab] = useState<SnippetTab>('vscode');

  const serverUrl = useMemo(() => {
    if (typeof window === 'undefined') return 'https://your-wesai-server.example.com';
    return sanitizeBaseServerUrl(window.location.origin);
  }, []);

  const refreshKeys = useCallback(async (isManual = false) => {
    if (isManual) setIsRefreshing(true);
    else setIsLoading(true);
    setLoadError(null);
    try {
      const [statusRes, records] = await Promise.all([
        fetchAdminApiKeyStatus(),
        loadAdminApiKeysFromFirestore(),
      ]);
      setSecretConfigured(statusRes.secretConfigured);
      setStaticEnvKeysConfigured(statusRes.staticEnvKeysConfigured);
      if (statusRes.revocationStatus) {
        setRevocationStatus(statusRes.revocationStatus);
      }

      // Sync any revoked IDs loaded from Firestore so server blocks them immediately
      const revokedIds = records.filter((r) => r.revokedAt !== null).map((r) => r.id);
      const syncedLastUsed =
        revokedIds.length > 0 || statusRes.revocationStatus?.source === 'unsynced'
          ? await syncRevokedAdminApiKeys(revokedIds)
          : statusRes.lastUsedByKeyId;
      if (revokedIds.length > 0 || statusRes.revocationStatus?.source === 'unsynced') {
        setRevocationStatus((prev) =>
          prev
            ? {
                ...prev,
                source: 'admin_sync',
                syncedAt: Date.now(),
                revokedCount: Math.max(prev.revokedCount, revokedIds.length),
                failClosedActive: false,
              }
            : null
        );
      }

      const merged = records.map((rec) => {
        const liveUsed = syncedLastUsed[rec.id];
        return typeof liveUsed === 'number' && liveUsed > (rec.lastUsedAt || 0)
          ? { ...rec, lastUsedAt: liveUsed }
          : rec;
      });
      setKeys(merged);
    } catch (err: any) {
      setLoadError(err?.message || 'Unable to load admin API keys.');
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void refreshKeys(false);
  }, [refreshKeys]);

  const handleCopy = useCallback(
    async (text: string, id: string, successMessage = 'Copied to clipboard') => {
      try {
        await navigator.clipboard.writeText(text);
        setCopiedId(id);
        addToast(successMessage, 'success');
        setTimeout(() => {
          setCopiedId((prev) => (prev === id ? null : prev));
        }, 1800);
      } catch {
        addToast('Copy failed. Select and copy manually.', 'error');
      }
    },
    [addToast]
  );

  const toggleScope = (scope: AdminApiKeyScope) => {
    setSelectedScopes((prev) =>
      prev.includes(scope) ? prev.filter((s) => s !== scope) : [...prev, scope]
    );
  };

  const handleCreateKey = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const labelCheck = validateApiKeyLabel(label);
    if (!labelCheck.valid) {
      setFormError(labelCheck.error);
      return;
    }
    if (selectedScopes.length === 0) {
      setFormError('Select at least one scope.');
      return;
    }
    if (keys.length >= MAX_ADMIN_API_KEYS) {
      setFormError(`Maximum of ${MAX_ADMIN_API_KEYS} stored keys reached.`);
      return;
    }

    setIsCreating(true);
    try {
      const issued = await createAdminApiKey({
        label: labelCheck.label,
        scopes: selectedScopes,
        expiry,
      });
      setSecretConfigured(issued.secretConfigured);
      setRevealedKey({ label: issued.record.label, value: issued.key });
      setKeys((prev) => [issued.record, ...prev]);
      setLabel('');
      addToast(`Created API key "${issued.record.label}"`, 'success');
    } catch (err: any) {
      setFormError(err?.message || 'Failed to create API key.');
    } finally {
      setIsCreating(false);
    }
  };

  const handleRequestRevoke = (rec: AdminApiKeyRecord) => {
    void confirm({
      title: `Revoke "${rec.label}"?`,
      message:
        'Any VS Code extension, curl script, or MCP client using this key will immediately stop working. This action cannot be undone.',
      confirmLabel: 'Revoke Key',
      variant: 'danger',
      onConfirm: async () => {
        setRevokingId(rec.id);
        try {
          const revokedAt = await revokeAdminApiKey(rec.id);
          setKeys((prev) =>
            prev.map((k) => (k.id === rec.id ? { ...k, revokedAt } : k))
          );
          addToast(`Revoked "${rec.label}"`, 'info');
        } catch (err: any) {
          addToast(err?.message || 'Failed to revoke key.', 'error');
        } finally {
          setRevokingId(null);
        }
      },
    });
  };

  const activeSnippet = useMemo(() => {
    if (snippetTab === 'vscode') {
      return `1. In VS Code, run:  WesAI: Set Server URL\n   -> ${serverUrl}\n\n2. In VS Code, run:  WesAI: Set or Clear Auth Token\n   -> Paste your wesai_sk_... key (stored in VS Code SecretStorage)\n\nNative streaming endpoint:  POST ${serverUrl}/api/gemini/chat/stream`;
    }
    if (snippetTab === 'openai') {
      return `curl -X POST "${serverUrl}/v1/chat/completions" \\\n  -H "Authorization: Bearer wesai_sk_YOUR_KEY" \\\n  -H "Content-Type: application/json" \\\n  -d '{\n    "model": "wesai-chat",\n    "messages": [{ "role": "user", "content": "Say hello in one line" }]\n  }'\n\nAvailable models: wesai-chat · wesai-thinking · wesai-fast`;
    }
    return JSON.stringify(
      {
        mcpServers: {
          wesai: {
            url: `${serverUrl}/api/mcp`,
            headers: {
              Authorization: 'Bearer wesai_sk_YOUR_KEY',
            },
          },
        },
      },
      null,
      2
    );
  }, [snippetTab, serverUrl]);

  return (
    <div
      role="tabpanel"
      id="admin-panel-apikeys"
      aria-labelledby="admin-tab-apikeys"
      tabIndex={0}
      className="space-y-5"
    >
      {!secretConfigured && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2.5">
          <AlertTriangle size={15} className="shrink-0 mt-0.5" aria-hidden="true" />
          <div className="space-y-1">
            <p className="font-semibold">
              Set <code className="font-mono">WESAI_API_KEY_SECRET</code> before deploying
            </p>
            <p className="leading-relaxed opacity-90">
              No persistent signing secret is set in the server environment yet, so keys created right now will reset after a server restart. Add a long random value (16+ chars) to <code className="font-mono">WESAI_API_KEY_SECRET</code> in your host environment variables to keep keys valid permanently; rotating it revokes all previously issued keys.
              {staticEnvKeysConfigured && (
                <span> Static keys from <code className="font-mono">WESAI_ADMIN_API_KEYS</code> are also active.</span>
              )}
            </p>
          </div>
        </div>
      )}

      {revocationStatus?.failClosedActive && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-800 dark:text-amber-200 flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <AlertTriangle size={15} className="shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-1">
              <p className="font-semibold">Revocation sync required after server restart</p>
              <p className="leading-relaxed opacity-90">
                Signed API keys are paused (<code className="font-mono">503</code>) until revoked key IDs finish syncing. Set <code className="font-mono">WESAI_FIRESTORE_SYNC_TOKEN</code> or mount a persistent <code className="font-mono">WESAI_REVOKED_KEYS_FILE</code> for automatic boot sync.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void refreshKeys(true)}
            className="px-3 py-1.5 rounded-lg border border-amber-500/40 text-xs font-medium hover:bg-amber-500/10 whitespace-nowrap shrink-0"
          >
            Sync Now
          </button>
        </div>
      )}

      {revealedKey && (
        <section
          aria-live="polite"
          className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4 space-y-3"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0">
              <CheckCircle2
                size={16}
                className="text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <div className="min-w-0">
                <h3 className="text-sm font-semibold text-zinc-950 dark:text-white">
                  Copy your new key for &ldquo;{revealedKey.label}&rdquo;
                </h3>
                <p className="text-xs text-zinc-600 dark:text-zinc-300 mt-0.5">
                  This is the only time the full secret will be shown. Store it in VS Code SecretStorage or your password manager.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setRevealedKey(null)}
              aria-label="Dismiss revealed API key"
              className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
            >
              <X size={15} aria-hidden="true" />
            </button>
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <code className="flex-1 min-w-0 overflow-x-auto px-3 py-2.5 rounded-lg bg-white dark:bg-[#0d0d10] border border-emerald-500/30 text-xs font-mono text-zinc-900 dark:text-zinc-100 select-all">
              {revealedKey.value}
            </code>
            <button
              type="button"
              onClick={() => void handleCopy(revealedKey.value, 'revealed', 'API key copied')}
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] lg:min-h-0 px-4 py-2 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white transition-colors whitespace-nowrap shrink-0"
            >
              {copiedId === 'revealed' ? <Check size={14} /> : <Copy size={14} />}
              <span>{copiedId === 'revealed' ? 'Copied' : 'Copy Key'}</span>
            </button>
          </div>
        </section>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section className="lg:col-span-5 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114] p-5 space-y-4">
          <div>
            <h2 className="text-sm font-semibold text-zinc-950 dark:text-white">
              Create Admin API Key
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1 leading-relaxed">
              Generate long-lived keys for your VS Code extension, OpenAI-compatible tools, and MCP clients. Only a SHA-256 hash and masked suffix are saved.
            </p>
          </div>

          <form onSubmit={handleCreateKey} className="space-y-4">
            <div className="space-y-1.5">
              <label
                htmlFor="admin-api-key-label"
                className="block text-xs font-semibold text-zinc-900 dark:text-zinc-100"
              >
                Key label
              </label>
              <input
                id="admin-api-key-label"
                type="text"
                maxLength={64}
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="e.g. VS Code Laptop"
                className="w-full px-3.5 py-2 rounded-lg bg-zinc-50 dark:bg-[#1a1a1f] border border-zinc-200 dark:border-white/10 text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:border-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              />
            </div>

            <div className="space-y-1.5">
              <span className="block text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                Expiration
              </span>
              <div
                role="group"
                aria-label="Key expiration"
                className="inline-flex items-center gap-1 p-1 rounded-lg bg-zinc-100 dark:bg-white/[0.05] w-full"
              >
                {ADMIN_API_KEY_EXPIRY_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={expiry === opt.id}
                    onClick={() => setExpiry(opt.id)}
                    className={clsx(
                      'flex-1 min-h-[36px] lg:min-h-0 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap',
                      expiry === opt.id
                        ? 'bg-white dark:bg-zinc-900 text-zinc-950 dark:text-white shadow-sm'
                        : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <span className="block text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                Allowed scopes
              </span>
              <div className="space-y-1.5">
                {ADMIN_API_KEY_SCOPES.map((scope) => {
                  const checked = selectedScopes.includes(scope.id);
                  return (
                    <label
                      key={scope.id}
                      className="flex items-start gap-2.5 p-2 rounded-lg hover:bg-zinc-50 dark:hover:bg-white/[0.03] cursor-pointer transition-colors"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleScope(scope.id)}
                        className="mt-0.5 h-4 w-4 rounded border-zinc-300 dark:border-zinc-600 accent-primary"
                      />
                      <span className="min-w-0">
                        <span className="block text-xs font-medium text-zinc-900 dark:text-zinc-100">
                          {scope.label}
                        </span>
                        <span className="block text-[11px] text-zinc-500 dark:text-zinc-400">
                          {scope.description}
                        </span>
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>

            {formError && (
              <p role="alert" className="text-xs text-red-600 dark:text-red-400">
                {formError}
              </p>
            )}

            <button
              type="submit"
              disabled={isCreating}
              className="w-full inline-flex items-center justify-center gap-1.5 min-h-[44px] lg:min-h-0 px-4 py-2 rounded-lg text-xs font-semibold bg-accent-solid hover:opacity-90 disabled:opacity-50 transition-opacity"
            >
              <Plus size={14} aria-hidden="true" />
              <span>{isCreating ? 'Creating…' : 'Create API Key'}</span>
            </button>
          </form>
        </section>

        <section className="lg:col-span-7 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114] p-5 flex flex-col gap-4 min-w-0">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-zinc-950 dark:text-white">
                Issued Keys
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 tabular-nums">
                {keys.filter((k) => deriveApiKeyStatus(k) === 'active').length} active · {keys.length} total
              </p>
            </div>
            <button
              type="button"
              onClick={() => void refreshKeys(true)}
              disabled={isRefreshing || isLoading}
              aria-label="Refresh API keys"
              className="inline-flex items-center gap-1.5 min-h-[38px] lg:min-h-0 px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-white/10 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/10 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              <RefreshCw size={13} className={clsx(isRefreshing && 'animate-spin')} aria-hidden="true" />
              <span>Refresh</span>
            </button>
          </div>

          {loadError && (
            <div role="alert" className="p-3 rounded-lg border border-red-500/30 bg-red-500/10 text-xs text-red-700 dark:text-red-300">
              {loadError}
            </div>
          )}

          {isLoading ? (
            <div className="space-y-2">
              {[1, 2, 3].map((n) => (
                <div
                  key={n}
                  className="h-12 rounded-lg bg-zinc-100 dark:bg-white/[0.04] animate-pulse"
                />
              ))}
            </div>
          ) : keys.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-10 text-center space-y-2">
              <KeyRound size={20} className="text-zinc-400" aria-hidden="true" />
              <p className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
                No admin API keys yet
              </p>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 max-w-xs">
                Create your first key on the left to connect the WesAI VS Code extension, OpenAI-style tools, or an MCP client.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto -mx-5 px-5">
              <table className="w-full text-left border-collapse min-w-[520px]">
                <thead>
                  <tr className="border-b border-zinc-200 dark:border-white/10 text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                    <th className="py-2 pr-3 font-medium">Label</th>
                    <th className="py-2 pr-3 font-medium">Key</th>
                    <th className="py-2 pr-3 font-medium">Expires</th>
                    <th className="py-2 pr-3 font-medium">Last used</th>
                    <th className="py-2 pr-3 font-medium">Status</th>
                    <th className="py-2 text-right font-medium">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-white/[0.06] text-xs">
                  {keys.map((rec) => {
                    const status = deriveApiKeyStatus(rec);
                    return (
                      <tr key={rec.id} className="hover:bg-zinc-50/70 dark:hover:bg-white/[0.02]">
                        <td className="py-2.5 pr-3 align-top">
                          <div className="font-medium text-zinc-900 dark:text-zinc-100 truncate max-w-[160px]">
                            {rec.label}
                          </div>
                          <div className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5 truncate max-w-[190px]">
                            {rec.scopes.map(formatScopeLabel).join(' · ')}
                          </div>
                        </td>
                        <td className="py-2.5 pr-3 font-mono text-[11px] text-zinc-600 dark:text-zinc-300 whitespace-nowrap align-top">
                          {rec.prefix}
                        </td>
                        <td className="py-2.5 pr-3 text-zinc-600 dark:text-zinc-300 tabular-nums whitespace-nowrap align-top">
                          {formatShortDate(rec.expiresAt)}
                        </td>
                        <td className="py-2.5 pr-3 text-zinc-500 dark:text-zinc-400 tabular-nums whitespace-nowrap align-top">
                          {formatRelativeTime(rec.lastUsedAt)}
                        </td>
                        <td className="py-2.5 pr-3 whitespace-nowrap align-top">
                          {status === 'active' && (
                            <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-medium">
                              <CheckCircle2 size={12} aria-hidden="true" />
                              Active
                            </span>
                          )}
                          {status === 'expired' && (
                            <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400 font-medium">
                              <Clock size={12} aria-hidden="true" />
                              Expired
                            </span>
                          )}
                          {status === 'revoked' && (
                            <span className="inline-flex items-center gap-1 text-zinc-500 dark:text-zinc-400 font-medium">
                              <Ban size={12} aria-hidden="true" />
                              Revoked
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 text-right whitespace-nowrap align-top">
                          {status === 'active' ? (
                            <button
                              type="button"
                              disabled={revokingId === rec.id}
                              onClick={() => handleRequestRevoke(rec)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium text-red-600 dark:text-red-400 hover:bg-red-500/10 disabled:opacity-50 transition-colors"
                            >
                              {revokingId === rec.id ? 'Revoking…' : 'Revoke'}
                            </button>
                          ) : (
                            <span className="text-[11px] text-zinc-400">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      <section className="rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114] p-5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-2">
            <Terminal size={15} className="text-zinc-500 dark:text-zinc-400" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-zinc-950 dark:text-white">
              Endpoints &amp; Setup Snippets
            </h2>
          </div>
          <div
            role="tablist"
            aria-label="Integration snippet type"
            className="inline-flex items-center gap-1 p-1 rounded-lg bg-zinc-100 dark:bg-white/[0.05]"
          >
            {(
              [
                { id: 'vscode', label: 'VS Code' },
                { id: 'openai', label: 'OpenAI /v1' },
                { id: 'mcp', label: 'MCP JSON' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={snippetTab === tab.id}
                onClick={() => setSnippetTab(tab.id)}
                className={clsx(
                  'px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors',
                  snippetTab === tab.id
                    ? 'bg-white dark:bg-zinc-900 text-zinc-950 dark:text-white shadow-sm'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="relative">
          <pre className="overflow-x-auto rounded-lg border border-zinc-200/80 dark:border-white/10 bg-zinc-50 dark:bg-[#0b0b0e] p-4 pr-20 text-[11px] leading-relaxed font-mono text-zinc-800 dark:text-zinc-200">
            <code>{activeSnippet}</code>
          </pre>
          <button
            type="button"
            onClick={() => void handleCopy(activeSnippet, `snippet-${snippetTab}`, 'Snippet copied')}
            className="absolute top-2.5 right-2.5 inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-900 text-[11px] font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors"
          >
            {copiedId === `snippet-${snippetTab}` ? <Check size={12} /> : <Copy size={12} />}
            <span>{copiedId === `snippet-${snippetTab}` ? 'Copied' : 'Copy'}</span>
          </button>
        </div>

        <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
          Endpoints: <code className="font-mono">POST /api/gemini/chat/stream</code> · <code className="font-mono">GET /v1/models</code> · <code className="font-mono">POST /v1/chat/completions</code> · <code className="font-mono">POST /api/mcp</code> (tools: <code className="font-mono">wesai_chat</code>, <code className="font-mono">wesai_explain_code</code>, <code className="font-mono">wesai_fix_errors</code>)
        </p>
      </section>
    </div>
  );
};

export default memo(AdminApiKeysTab);
