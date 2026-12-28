import React, { Component, ErrorInfo, ReactNode } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Home,
  RefreshCw,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import WesAILogo from './WesAILogo';

interface Props {
  children?: ReactNode;
  scope?: 'app' | 'workspace';
  onReset?: () => void;
  isDev?: boolean;
}

interface State {
  hasError: boolean;
  error: Error | null;
  componentStack: string | null;
  incidentId: string;
  copiedDiagnostics: boolean;
  isClearingCache: boolean;
  confirmingCacheReset: boolean;
}

function isChunkLoadError(error: Error | null): boolean {
  if (!error) return false;
  const text = `${error.name} ${error.message}`;
  return /ChunkLoadError|Failed to fetch dynamically imported module|Importing a module script failed|Loading chunk [\w-]+ failed|Unable to preload CSS/i.test(
    text
  );
}

function createIncidentId(): string {
  const suffix = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `WES-${suffix}`;
}

async function clearWesAICaches(): Promise<void> {
  if (typeof window === 'undefined' || !('caches' in window)) return;
  try {
    const keys = await window.caches.keys();
    await Promise.all(
      keys.filter((key) => key.startsWith('wesai-')).map((key) => window.caches.delete(key))
    );
  } catch {
    // Ignore cache storage cleanup errors
  }
}

class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null,
    componentStack: null,
    incidentId: '',
    copiedDiagnostics: false,
    isClearingCache: false,
    confirmingCacheReset: false,
  };

  static getDerivedStateFromError(error: Error): Partial<State> {
    return {
      hasError: true,
      error,
      incidentId: createIncidentId(),
      copiedDiagnostics: false,
      confirmingCacheReset: false,
    };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    const componentStack = errorInfo?.componentStack || null;
    this.setState({ componentStack });

    const isDev = this.props.isDev ?? import.meta.env.DEV;
    if (isDev) {
      console.error('WesAI ErrorBoundary caught an error:', error, errorInfo);
    } else {
      console.error(
        JSON.stringify({
          event: 'client_error_boundary',
          scope: this.props.scope || 'app',
          incidentId: this.state.incidentId || createIncidentId(),
          name: error?.name || 'Error',
          message: error?.message || 'Unexpected UI error',
          chunkError: isChunkLoadError(error),
        })
      );
    }
  }

  handleTryAgain = () => {
    this.setState({
      hasError: false,
      error: null,
      componentStack: null,
      copiedDiagnostics: false,
      confirmingCacheReset: false,
    });
    this.props.onReset?.();
  };

  handleReload = async () => {
    if (isChunkLoadError(this.state.error)) {
      this.setState({ isClearingCache: true });
      await Promise.race([
        clearWesAICaches(),
        new Promise((resolve) => setTimeout(resolve, 900)),
      ]);
    }
    window.location.reload();
  };

  handleClearCacheAndReload = async () => {
    this.setState({ isClearingCache: true });
    await Promise.race([
      clearWesAICaches(),
      new Promise((resolve) => setTimeout(resolve, 900)),
    ]);
    window.location.assign('/');
  };

  handleGoHome = () => {
    this.setState({ hasError: false, error: null, componentStack: null });
    window.location.assign('/');
  };

  handleCopyDiagnostics = async () => {
    const { error, componentStack, incidentId } = this.state;
    const isDev = this.props.isDev ?? import.meta.env.DEV;
    const payload = isDev
      ? [
          `Reference: ${incidentId}`,
          `Route: ${typeof window !== 'undefined' ? window.location.pathname : '/'}`,
          `Error: ${error?.name || 'Error'}: ${error?.message || ''}`,
          error?.stack ? `\nStack:\n${error.stack}` : '',
          componentStack ? `\nComponent Stack:${componentStack}` : '',
        ]
          .filter(Boolean)
          .join('\n')
      : [
          `Reference: ${incidentId}`,
          `Route: ${typeof window !== 'undefined' ? window.location.pathname : '/'}`,
          `Type: ${error?.name || 'Error'}`,
        ].join('\n');

    try {
      await navigator.clipboard.writeText(payload);
      this.setState({ copiedDiagnostics: true });
      setTimeout(() => this.setState({ copiedDiagnostics: false }), 2000);
    } catch {
      // Clipboard may be blocked in restricted contexts
    }
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const isDev = this.props.isDev ?? import.meta.env.DEV;
    const chunkError = isChunkLoadError(this.state.error);
    const showGoHome =
      typeof window !== 'undefined' && window.location.pathname !== '/';

    const heading = chunkError
      ? 'A newer version of WesAI is ready'
      : isDev
        ? 'Development render exception'
        : 'Something went wrong';

    const subtitle = chunkError
      ? 'This view tried to load an outdated app bundle after an update. Reload to fetch the latest release.'
      : isDev
        ? 'React caught an uncaught error while rendering this tree. Full stack details are visible below in development mode.'
        : 'WesAI paused this view safely after an unexpected error. Your saved conversations and artifacts remain intact.';

    return (
      <div
        role="alert"
        aria-live="assertive"
        className="fixed inset-0 z-[100] flex flex-col items-center justify-center overflow-y-auto bg-[#f4f5f8] px-5 py-10 font-sans text-zinc-900 dark:bg-[#050507] dark:text-zinc-100"
      >
        <div className="w-full max-w-xl rounded-2xl border border-zinc-200 bg-white p-6 shadow-xl dark:border-white/10 dark:bg-[#111114] sm:p-8">
          <div className="flex items-center justify-between gap-3 border-b border-zinc-200/80 pb-4 dark:border-white/10">
            <WesAILogo variant="full" size="small" />
            <span className="inline-flex items-center gap-1.5 rounded-md border border-zinc-200 bg-zinc-50 px-2.5 py-1 font-mono text-[11px] font-medium text-zinc-600 dark:border-white/10 dark:bg-white/5 dark:text-zinc-300">
              {isDev ? 'DEV' : this.state.incidentId}
            </span>
          </div>

          <div className="mt-6 flex items-start gap-4">
            <div
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border ${
                chunkError
                  ? 'border-primary/30 bg-primary/10 text-accent-ink'
                  : 'border-red-500/25 bg-red-500/10 text-red-600 dark:text-red-400'
              }`}
            >
              {chunkError ? (
                <RefreshCw size={20} aria-hidden="true" />
              ) : (
                <AlertTriangle size={20} aria-hidden="true" />
              )}
            </div>

            <div className="min-w-0 flex-1">
              <h1 className="text-lg font-semibold tracking-tight text-zinc-950 dark:text-white sm:text-xl">
                {heading}
              </h1>
              <p className="mt-1.5 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                {subtitle}
              </p>
            </div>
          </div>

          {/* Development-only detailed diagnostics vs Production concise summary */}
          {this.state.error && (
            <div className="mt-6 rounded-xl border border-zinc-200 bg-zinc-50 p-4 dark:border-white/10 dark:bg-[#09090b]">
              <div className="flex items-center justify-between gap-2 pb-2">
                <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  {isDev ? 'Stack & Component Trace' : 'Error Summary'}
                </span>
                <button
                  type="button"
                  onClick={this.handleCopyDiagnostics}
                  className="inline-flex items-center gap-1 rounded-md border border-zinc-200 bg-white px-2 py-1 text-[11px] font-medium text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:border-white/10 dark:bg-white/5 dark:text-zinc-300 dark:hover:bg-white/10"
                >
                  {this.state.copiedDiagnostics ? (
                    <>
                      <Check size={12} className="text-emerald-500" aria-hidden="true" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy size={12} aria-hidden="true" />
                      <span>{isDev ? 'Copy Trace' : 'Copy Ref'}</span>
                    </>
                  )}
                </button>
              </div>

              {isDev ? (
                <pre className="max-h-56 overflow-auto whitespace-pre-wrap break-words font-mono text-[12px] leading-relaxed text-red-700 dark:text-red-300 custom-scrollbar">
                  {`${this.state.error.name}: ${this.state.error.message}`}
                  {this.state.error.stack ? `\n\n${this.state.error.stack}` : ''}
                  {this.state.componentStack
                    ? `\n\nComponent Stack:${this.state.componentStack}`
                    : ''}
                </pre>
              ) : (
                <div className="font-mono text-xs text-zinc-700 dark:text-zinc-300">
                  {chunkError
                    ? 'Module chunk mismatch after deployment.'
                    : `${this.state.error.name || 'ApplicationError'} · ${this.state.incidentId}`}
                </div>
              )}
            </div>
          )}

          {/* Recovery Actions */}
          <div className="mt-6 flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={this.handleReload}
              disabled={this.state.isClearingCache}
              className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-2 rounded-xl bg-zinc-950 px-4 py-2 text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-60 dark:bg-white dark:text-[#020202]"
            >
              <RefreshCw
                size={15}
                className={this.state.isClearingCache ? 'animate-spin' : undefined}
                aria-hidden="true"
              />
              <span>{chunkError ? 'Update & Reload' : 'Reload Page'}</span>
            </button>

            {!chunkError && (
              <button
                type="button"
                onClick={this.handleTryAgain}
                className="inline-flex min-h-[40px] items-center justify-center gap-2 rounded-xl border border-zinc-200 bg-white px-4 py-2 text-sm font-medium text-zinc-800 transition-colors hover:bg-zinc-100 dark:border-white/10 dark:bg-white/5 dark:text-zinc-200 dark:hover:bg-white/10"
              >
                <RotateCcw size={15} aria-hidden="true" />
                <span>Try Again</span>
              </button>
            )}

            {showGoHome && (
              <button
                type="button"
                onClick={this.handleGoHome}
                className="inline-flex min-h-[40px] items-center justify-center gap-2 rounded-xl border border-zinc-200 bg-white px-4 py-2 text-sm font-medium text-zinc-800 transition-colors hover:bg-zinc-100 dark:border-white/10 dark:bg-white/5 dark:text-zinc-200 dark:hover:bg-white/10"
              >
                <Home size={15} aria-hidden="true" />
                <span>Home</span>
              </button>
            )}
          </div>

          {!chunkError && (
            <div className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-zinc-200/70 pt-3 dark:border-white/5">
              {this.state.confirmingCacheReset ? (
                <>
                  <span className="text-xs text-zinc-600 dark:text-zinc-300 mr-auto">
                    Reset cached app shell and reload?
                  </span>
                  <button
                    type="button"
                    onClick={() => this.setState({ confirmingCacheReset: false })}
                    disabled={this.state.isClearingCache}
                    className="min-h-[44px] sm:min-h-[34px] px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-white/10 text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/5 transition-colors disabled:opacity-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={this.handleClearCacheAndReload}
                    disabled={this.state.isClearingCache}
                    className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[34px] px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700 transition-colors disabled:opacity-60"
                  >
                    <Trash2 size={12} aria-hidden="true" />
                    <span>{this.state.isClearingCache ? 'Clearing…' : 'Confirm reset'}</span>
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => this.setState({ confirmingCacheReset: true })}
                  disabled={this.state.isClearingCache}
                  className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 px-2 py-1 text-xs font-medium text-zinc-500 transition-colors hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white"
                >
                  <Trash2 size={12} aria-hidden="true" />
                  <span>Clear cached app shell &amp; reset</span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }
}

export default ErrorBoundary;