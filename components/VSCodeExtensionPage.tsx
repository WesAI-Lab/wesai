import React, { useEffect, useMemo, useState } from 'react';
import clsx from 'clsx';
import {
  ArrowLeft,
  Check,
  Copy,
  Download,
  FileCode2,
  FolderArchive,
  Keyboard,
  Loader2,
  RotateCcw,
  Terminal,
} from 'lucide-react';
import PublicHeader from './PublicHeader';
import PublicFooter from './PublicFooter';
import { navigateToLocalPath } from '../utils/redirectUtils';
import { sanitizeExtensionServerUrl } from '../utils/zipBuilder';

interface ExtensionBundleFile {
  relativePath: string;
  content: string;
  bytes: number;
}

interface ExtensionBundlePayload {
  name: string;
  version: string;
  archiveName: string;
  serverUrl: string;
  files: ExtensionBundleFile[];
}

interface VSCodeExtensionPageProps {
  isSignedIn?: boolean;
}

interface CommandRow {
  command: string;
  title: string;
  trigger: string;
  purpose: string;
}

const INCLUDED_COMMANDS: CommandRow[] = [
  {
    command: 'wesai.openChat',
    title: 'Open Chat Sidebar',
    trigger: 'Alt+Shift+W / Option+Shift+W',
    purpose: 'Focus the WesAI Activity Bar chat panel in any workspace.',
  },
  {
    command: 'wesai.askSelection',
    title: 'Ask About Selection or File',
    trigger: 'Alt+Shift+L / Option+Shift+L',
    purpose: 'Prompt WesAI with your highlighted code or active file excerpt.',
  },
  {
    command: 'wesai.explainSelection',
    title: 'Explain Selection',
    trigger: 'Editor Context Menu',
    purpose: 'Summarize control flow, assumptions, and edge cases for selected code.',
  },
  {
    command: 'wesai.refactorSelection',
    title: 'Refactor Selection',
    trigger: 'Editor Context Menu',
    purpose: 'Request a cleaner replacement block ready to insert at cursor.',
  },
  {
    command: 'wesai.fixDiagnostics',
    title: 'Fix Errors in Active File',
    trigger: 'Editor Context Menu',
    purpose: 'Collect VS Code errors/warnings and stream a targeted repair.',
  },
  {
    command: 'wesai.configureServer',
    title: 'Set Server URL',
    trigger: 'Command Palette',
    purpose: 'Point the extension at your hosted WesAI app or localhost:3000.',
  },
  {
    command: 'wesai.setAuthToken',
    title: 'Set or Clear Auth Token',
    trigger: 'Command Palette',
    purpose: 'Store an optional Firebase ID token inside VS Code SecretStorage.',
  },
];

const ROADMAP_PHASES = [
  {
    phase: 'Phase 01 · Included in Starter ZIP',
    title: 'Sidebar Chat, SSE Streaming & Editor Actions',
    description:
      'Streams responses directly from your WesAI backend (/api/gemini/chat/stream), attaches active file or selection context, pulls VS Code diagnostics, and inserts code blocks straight into the editor.',
  },
  {
    phase: 'Phase 02 · Next Iteration',
    title: 'URI Auth Handshake & Skill Routing',
    description:
      'Add a one-click "Connect VS Code" deep link from WesAI web settings so Firebase auth tokens and saved Skills sync automatically without manual token pasting.',
  },
  {
    phase: 'Phase 03 · Planned',
    title: 'Workspace Artifacts, Projects & Memory',
    description:
      'Browse your WesAI Projects, reusable Templates, and Artifacts Library directly inside VS Code and push local snippets back to your cloud workspace.',
  },
];

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

export const VSCodeExtensionPage: React.FC<VSCodeExtensionPageProps> = ({
  isSignedIn = false,
}) => {
  const defaultOrigin = useMemo(() => {
    if (typeof window === 'undefined') return 'https://wesai.onrender.com';
    return sanitizeExtensionServerUrl(window.location.origin);
  }, []);

  const [serverUrlInput, setServerUrlInput] = useState<string>(defaultOrigin);
  const [bundle, setBundle] = useState<ExtensionBundlePayload | null>(null);
  const [bundleLoading, setBundleLoading] = useState<boolean>(true);
  const [bundleError, setBundleError] = useState<string | null>(null);
  const [selectedPath, setSelectedPath] = useState<string>('src/extension.ts');
  const [downloading, setDownloading] = useState<boolean>(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const normalizedServerUrl = useMemo(
    () => sanitizeExtensionServerUrl(serverUrlInput, defaultOrigin),
    [serverUrlInput, defaultOrigin]
  );

  useEffect(() => {
    document.title = 'VS Code Extension — WesAI';
    return () => {
      document.title = 'WesAI — AI Research, Document & Artifact Workspace';
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();

    async function loadBundle() {
      setBundleLoading(true);
      setBundleError(null);
      try {
        const res = await fetch(
          `/api/vscode-extension/bundle?serverUrl=${encodeURIComponent(normalizedServerUrl)}`,
          { signal: controller.signal }
        );
        if (!res.ok) {
          throw new Error(`Failed to load extension files (${res.status}).`);
        }
        const data = (await res.json()) as ExtensionBundlePayload;
        if (cancelled) return;
        setBundle(data);
        setSelectedPath((prev) =>
          data.files.some((f) => f.relativePath === prev)
            ? prev
            : data.files[0]?.relativePath || 'package.json'
        );
      } catch (err) {
        if (cancelled || controller.signal.aborted) return;
        setBundleError(
          err instanceof Error ? err.message : 'Unable to load extension starter bundle.'
        );
      } finally {
        if (!cancelled) setBundleLoading(false);
      }
    }

    loadBundle();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [normalizedServerUrl]);

  const activeFile = useMemo(() => {
    if (!bundle?.files?.length) return null;
    return (
      bundle.files.find((f) => f.relativePath === selectedPath) ??
      bundle.files[0] ??
      null
    );
  }, [bundle, selectedPath]);

  const totalBundleBytes = useMemo(() => {
    if (!bundle?.files) return 0;
    return bundle.files.reduce((sum, f) => sum + f.bytes, 0);
  }, [bundle]);

  const setupSnippet = useMemo(
    () =>
      [
        'unzip wesai-vscode-extension.zip && cd wesai-vscode-extension',
        'npm install && npm run compile',
        '# Open the folder in VS Code and press F5 to launch Extension Development Host',
      ].join('\n'),
    []
  );

  const packageVsixSnippet = useMemo(
    () =>
      [
        'npm run compile && npm run package',
        'code --install-extension wesai-vscode-0.1.0.vsix',
      ].join('\n'),
    []
  );

  const copyText = async (id: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(id);
      window.setTimeout(() => {
        setCopiedId((current) => (current === id ? null : current));
      }, 1800);
    } catch {
      // Clipboard may be unavailable in restricted contexts
    }
  };

  const handleDownloadArchive = async () => {
    if (downloading) return;
    setDownloading(true);
    setDownloadError(null);
    try {
      const url = `/api/vscode-extension/download?serverUrl=${encodeURIComponent(
        normalizedServerUrl
      )}`;
      const res = await fetch(url);
      if (!res.ok) {
        throw new Error(`Download failed (${res.status}). Please try again.`);
      }
      const blob = await res.blob();
      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = objectUrl;
      anchor.download = 'wesai-vscode-extension.zip';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
    } catch (err) {
      setDownloadError(
        err instanceof Error ? err.message : 'Could not download the extension bundle.'
      );
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#f4f5f8] dark:bg-[#020202] text-zinc-900 dark:text-[#f3f4f7] font-sans">
      <PublicHeader activeRoute="vscode" />

      <main id="main" tabIndex={-1} className="flex-1 outline-none">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-10 sm:py-14 space-y-12">
          {/* Hero & Download Control Bar */}
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-7 space-y-4">
              <p className="font-mono text-xs font-medium tracking-wide text-zinc-600 dark:text-zinc-400">
                WesAI IDE Starter · v0.1.0 · VS Code ^1.90.0 · Node Extension Host
              </p>
              <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-zinc-950 dark:text-white leading-[1.15]">
                WesAI for VS Code
              </h1>
              <p className="text-sm sm:text-base leading-relaxed text-zinc-600 dark:text-zinc-400 max-w-2xl">
                Download the native VS Code starter extension wired directly to your WesAI streaming backend. Run it locally with{' '}
                <span className="font-mono text-zinc-900 dark:text-zinc-200">F5</span> or package a{' '}
                <span className="font-mono text-zinc-900 dark:text-zinc-200">.vsix</span> installer as we expand editor features step by step.
              </p>

              <div className="pt-2 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={handleDownloadArchive}
                  disabled={downloading}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-zinc-950 dark:bg-white px-5 py-2.5 text-sm font-semibold text-white dark:text-[#020202] hover:opacity-90 disabled:opacity-60 transition-opacity focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  {downloading ? (
                    <Loader2 size={16} className="animate-spin" aria-hidden="true" />
                  ) : (
                    <Download size={16} aria-hidden="true" />
                  )}
                  <span>
                    {downloading
                      ? 'Preparing ZIP…'
                      : 'Download Extension Starter (.zip)'}
                  </span>
                </button>

                <a
                  href="/"
                  onClick={(e) => {
                    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                    e.preventDefault();
                    navigateToLocalPath('/');
                  }}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114] px-4 py-2.5 text-sm font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-white/[0.06] transition-colors"
                >
                  <ArrowLeft size={15} aria-hidden="true" />
                  <span>{isSignedIn ? 'Back to Workspace' : 'Open WesAI'}</span>
                </a>
              </div>

              {downloadError && (
                <p
                  role="alert"
                  className="text-xs font-medium text-rose-600 dark:text-rose-400"
                >
                  {downloadError}
                </p>
              )}
            </div>

            {/* Right panel: Pre-configured Backend Target */}
            <div className="lg:col-span-5 rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114] p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-zinc-950 dark:text-white">
                  <FolderArchive size={16} className="text-zinc-500 dark:text-zinc-400" aria-hidden="true" />
                  <span>Bundle Configuration</span>
                </div>
                <span className="font-mono text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
                  {bundle ? `${bundle.files.length} files · ${formatBytes(totalBundleBytes)}` : 'Loading…'}
                </span>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="vscode-server-url"
                  className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                >
                  Pre-configured WesAI Server URL
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="vscode-server-url"
                    type="url"
                    value={serverUrlInput}
                    onChange={(e) => setServerUrlInput(e.target.value)}
                    placeholder={defaultOrigin}
                    className="w-full min-w-0 rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#0a0a0c] px-3 py-2 font-mono text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  />
                  <button
                    type="button"
                    onClick={() => copyText('server-url', normalizedServerUrl)}
                    title="Copy server URL"
                    aria-label="Copy server URL"
                    className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-zinc-200 dark:border-white/10 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors"
                  >
                    {copiedId === 'server-url' ? <Check size={14} /> : <Copy size={14} />}
                  </button>
                  <button
                    type="button"
                    onClick={() => setServerUrlInput(defaultOrigin)}
                    title="Reset to current WesAI origin"
                    aria-label="Reset to current WesAI origin"
                    className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-zinc-200 dark:border-white/10 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors"
                  >
                    <RotateCcw size={14} />
                  </button>
                </div>
                <p className="text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                  Injected into <span className="font-mono">wesai.serverUrl</span> inside{' '}
                  <span className="font-mono">package.json</span> when you download the ZIP.
                </p>
              </div>

              <div className="pt-2 border-t border-zinc-200/80 dark:border-white/10 grid grid-cols-2 gap-4 text-xs">
                <div>
                  <p className="text-zinc-500 dark:text-zinc-400">Stream Endpoint</p>
                  <p className="mt-0.5 font-mono text-zinc-900 dark:text-zinc-100 truncate">
                    /api/gemini/chat/stream
                  </p>
                </div>
                <div>
                  <p className="text-zinc-500 dark:text-zinc-400">Archive Name</p>
                  <p className="mt-0.5 font-mono text-zinc-900 dark:text-zinc-100 truncate">
                    wesai-vscode-extension.zip
                  </p>
                </div>
              </div>
            </div>
          </section>

          {/* 01. Local Run & VSIX Install */}
          <section className="space-y-4">
            <div className="space-y-1">
              <h2 className="text-lg font-semibold tracking-tight text-zinc-950 dark:text-white">
                01. Launch in VS Code or Package a VSIX
              </h2>
              <p className="text-sm text-zinc-600 dark:text-zinc-400">
                Requires Node 20+ and VS Code 1.90+. No extra Marketplace account required to test locally.
              </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114] overflow-hidden">
                <div className="flex items-center justify-between px-4 py-2.5 border-b border-zinc-200/80 dark:border-white/10">
                  <div className="flex items-center gap-2 text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                    <Terminal size={14} className="text-zinc-500 dark:text-zinc-400" aria-hidden="true" />
                    <span>Option A · Run Extension Development Host</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => copyText('setup-cmd', setupSnippet)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white"
                  >
                    {copiedId === 'setup-cmd' ? <Check size={13} /> : <Copy size={13} />}
                    <span>{copiedId === 'setup-cmd' ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
                <pre className="p-4 font-mono text-xs leading-relaxed text-zinc-800 dark:text-zinc-200 overflow-x-auto">
                  {setupSnippet}
                </pre>
              </div>

              <div className="rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114] overflow-hidden">
                <div className="flex items-center justify-between px-4 py-2.5 border-b border-zinc-200/80 dark:border-white/10">
                  <div className="flex items-center gap-2 text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                    <Terminal size={14} className="text-zinc-500 dark:text-zinc-400" aria-hidden="true" />
                    <span>Option B · Build &amp; Install Local .vsix</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => copyText('vsix-cmd', packageVsixSnippet)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white"
                  >
                    {copiedId === 'vsix-cmd' ? <Check size={13} /> : <Copy size={13} />}
                    <span>{copiedId === 'vsix-cmd' ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
                <pre className="p-4 font-mono text-xs leading-relaxed text-zinc-800 dark:text-zinc-200 overflow-x-auto">
                  {packageVsixSnippet}
                </pre>
              </div>
            </div>
          </section>

          {/* 02. Included Commands & Keybindings */}
          <section className="space-y-4">
            <div className="space-y-1">
              <h2 className="text-lg font-semibold tracking-tight text-zinc-950 dark:text-white">
                02. Included Commands &amp; Shortcuts
              </h2>
              <p className="text-sm text-zinc-600 dark:text-zinc-400">
                Available from the Activity Bar sidebar, editor right-click context menu, and Command Palette.
              </p>
            </div>

            <div className="rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114] overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs sm:text-sm">
                  <thead>
                    <tr className="border-b border-zinc-200/80 dark:border-white/10 text-xs font-semibold text-zinc-500 dark:text-zinc-400">
                      <th className="py-3 px-4">Command</th>
                      <th className="py-3 px-4">Trigger / Shortcut</th>
                      <th className="py-3 px-4">Behavior</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-200/70 dark:divide-white/[0.06]">
                    {INCLUDED_COMMANDS.map((row) => (
                      <tr key={row.command} className="hover:bg-zinc-50/80 dark:hover:bg-white/[0.02]">
                        <td className="py-3 px-4 align-top">
                          <div className="font-medium text-zinc-950 dark:text-white">{row.title}</div>
                          <div className="font-mono text-xs text-zinc-500 dark:text-zinc-400">
                            {row.command}
                          </div>
                        </td>
                        <td className="py-3 px-4 align-top whitespace-nowrap font-mono text-xs text-zinc-700 dark:text-zinc-300">
                          <span className="inline-flex items-center gap-1.5">
                            <Keyboard size={13} className="text-zinc-400" aria-hidden="true" />
                            <span>{row.trigger}</span>
                          </span>
                        </td>
                        <td className="py-3 px-4 align-top text-zinc-600 dark:text-zinc-400">
                          {row.purpose}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </section>

          {/* 03. Starter Source Explorer */}
          <section className="space-y-4">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div className="space-y-1">
                <h2 className="text-lg font-semibold tracking-tight text-zinc-950 dark:text-white">
                  03. Inspect Starter Files
                </h2>
                <p className="text-sm text-zinc-600 dark:text-zinc-400">
                  Live preview of the exact files packaged into{' '}
                  <span className="font-mono">wesai-vscode-extension.zip</span>.
                </p>
              </div>
              {activeFile && (
                <button
                  type="button"
                  onClick={() => copyText(`file-${activeFile.relativePath}`, activeFile.content)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114] px-3 py-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-white/[0.06]"
                >
                  {copiedId === `file-${activeFile.relativePath}` ? (
                    <Check size={13} />
                  ) : (
                    <Copy size={13} />
                  )}
                  <span>
                    {copiedId === `file-${activeFile.relativePath}`
                      ? 'Copied file'
                      : `Copy ${activeFile.relativePath}`}
                  </span>
                </button>
              )}
            </div>

            {bundleError ? (
              <div className="rounded-xl border border-rose-200 dark:border-rose-500/30 bg-white dark:bg-[#111114] p-4 text-sm text-rose-600 dark:text-rose-400">
                {bundleError}
              </div>
            ) : (
              <div className="rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114] overflow-hidden">
                <div
                  role="tablist"
                  aria-label="Extension starter files"
                  className="flex flex-wrap items-center gap-1 border-b border-zinc-200/80 dark:border-white/10 px-3 py-2 bg-zinc-50/70 dark:bg-[#0a0a0c]"
                >
                  {bundleLoading && !bundle ? (
                    <span className="px-2 py-1 text-xs text-zinc-500 dark:text-zinc-400">
                      Loading source tree…
                    </span>
                  ) : (
                    bundle?.files.map((file) => {
                      const isActive = activeFile?.relativePath === file.relativePath;
                      return (
                        <button
                          key={file.relativePath}
                          type="button"
                          role="tab"
                          aria-selected={isActive}
                          onClick={() => setSelectedPath(file.relativePath)}
                          className={clsx(
                            'inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 font-mono text-xs transition-colors',
                            isActive
                              ? 'bg-zinc-950 text-white dark:bg-white dark:text-[#020202] font-semibold'
                              : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200/60 dark:hover:bg-white/[0.06] hover:text-zinc-950 dark:hover:text-white'
                          )}
                        >
                          <FileCode2 size={13} aria-hidden="true" />
                          <span>{file.relativePath}</span>
                        </button>
                      );
                    })
                  )}
                </div>

                {activeFile && (
                  <div className="flex items-center justify-between px-4 py-2 border-b border-zinc-200/60 dark:border-white/[0.06] text-xs font-mono text-zinc-500 dark:text-zinc-400">
                    <span>{activeFile.relativePath}</span>
                    <span className="tabular-nums">
                      {activeFile.content.split('\n').length} lines · {formatBytes(activeFile.bytes)}
                    </span>
                  </div>
                )}

                <pre className="max-h-[420px] overflow-auto p-4 font-mono text-xs leading-relaxed text-zinc-800 dark:text-zinc-200">
                  {activeFile ? activeFile.content : 'Select a file to inspect its contents.'}
                </pre>
              </div>
            )}
          </section>

          {/* 04. Incremental Rollout Roadmap */}
          <section className="space-y-4">
            <div className="space-y-1">
              <h2 className="text-lg font-semibold tracking-tight text-zinc-950 dark:text-white">
                04. Incremental Integration Roadmap
              </h2>
              <p className="text-sm text-zinc-600 dark:text-zinc-400">
                Built cleanly so each next capability plugs into this starter without breaking existing commands.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {ROADMAP_PHASES.map((item) => (
                <div
                  key={item.phase}
                  className="rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114] p-5 space-y-2"
                >
                  <p className="font-mono text-xs text-zinc-500 dark:text-zinc-400">
                    {item.phase}
                  </p>
                  <h3 className="text-sm font-semibold text-zinc-950 dark:text-white">
                    {item.title}
                  </h3>
                  <p className="text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                    {item.description}
                  </p>
                </div>
              ))}
            </div>
          </section>
        </div>
      </main>

      <PublicFooter />
    </div>
  );
};

export default VSCodeExtensionPage;
