import * as crypto from 'node:crypto';
import * as vscode from 'vscode';
import {
  DEFAULT_EXCLUDED_CONTEXT_PATTERNS,
  normalizeExcludedPatterns,
} from './contextFilter';
import {
  applyPendingFileChangeToDisk,
  closePreviewTabsForPath,
  openDiffPreviewForContent,
  previewCodeBlockAgainstActiveEditor,
  scaffoldManifestIntoWorkspace,
  type PendingFileChange,
} from './diffPreview';
import {
  computeLineDiffStats,
  type PendingFileChangeSummary,
} from './pendingChanges';
import {
  expandSlashCommand,
  SLASH_COMMANDS,
} from './slashCommands';
import {
  AUTH_TOKEN_SECRET_KEY,
  clearFirebaseSession,
  fetchCloudSessionMessages,
  fetchCloudSessions,
  fetchUserQuota,
  fetchWorkspaceContextSummary,
  getStoredFirebaseSession,
  getValidFirebaseSession,
  saveCloudChatTurn,
  signInWithGoogleLoopback,
  type CloudSessionItem,
  type WorkspaceContextSnapshot,
} from './firebaseAuth';
import {
  formatCombinedContextLabel,
  formatOpenTabsPayloadBlock,
  MAX_OPEN_TABS_COUNT,
  type OpenTabDescriptor,
  type OpenTabFilePayload,
} from './openTabsContext';
import {
  containsToolCallTag,
  DEFAULT_MAX_TOOL_ROUNDS,
  formatToolCallSummary,
  formatToolResultsMessage,
  LIGHTWEIGHT_CHAT_CONTEXT_CHARS,
  MAX_TOOL_CALLS_PER_ROUND,
  parseToolCalls,
  PRUNE_TOOL_RESULT_MIN_CHARS,
  pruneOlderToolResults,
  stripToolBlocksForDisplay,
  WORKSPACE_TOOL_SYSTEM_PROMPT,
  type WorkspaceToolResult,
} from './workspaceToolProtocol';
import {
  collectWorkspaceSnapshot,
  executeWorkspaceTool,
  getActiveWorkspaceName,
  type CommandApprovalPrompter,
  type WorkspaceEditStager,
} from './workspaceTools';
import { stripWorkspaceSnapshotBlock } from './workspaceSnapshot';
import {
  buildCompactedHistoryPrefix,
  buildCompactionPrompt,
  buildLocalFallbackSummary,
  compactAttachedFileBlocks,
  computeContextUsage,
  DEFAULT_CONTEXT_BUDGET_TOKENS,
  formatCompactTokenCount,
  KEEP_RECENT_MESSAGES,
  MINIMUM_COMPACT_SAVINGS_TOKENS,
  normalizeContextBudgetTokens,
  splitHistoryForCompaction,
} from './contextCompaction';

export type WesAIMode = 'chat' | 'thinking' | 'search' | 'fast';

export interface EditorContextPayload {
  fileName: string;
  languageId: string;
  hasSelection: boolean;
  startLine: number;
  endLine: number;
  truncated: boolean;
  code: string;
  excludedByFilter?: boolean;
  matchedPattern?: string;
}

interface ChatHistoryMessage {
  role: 'user' | 'model';
  content: string;
  displayText?: string;
  contextLabel?: string;
  mode?: WesAIMode;
  toolsActive?: boolean;
  type?: 'text' | 'error';
}

interface LastRequestState {
  prompt: string;
  mode: WesAIMode;
  editorCtx?: EditorContextPayload;
  openTabsCtx?: OpenTabFilePayload[];
  useTools?: boolean;
  autopilot?: boolean;
}

const MAX_CUSTOM_INSTRUCTIONS_CHARS = 4000;

export class WesAISidebarProvider implements vscode.WebviewViewProvider {
  public static readonly viewType = 'wesai.chatView';

  private view?: vscode.WebviewView;
  private activeAbortController: AbortController | null = null;
  private history: ChatHistoryMessage[] = [];
  private lastRequest: LastRequestState | null = null;
  private selectedProjectId = '';
  private activeSessionId = '';
  private cloudSessions: CloudSessionItem[] = [];
  private workspaceContext: WorkspaceContextSnapshot | null = null;
  private isSigningIn = false;
  private compactedSummary = '';
  private isCompacting = false;
  private lastCompactedHistoryLen = -1;
  private pendingChanges = new Map<string, PendingFileChange>();
  private pendingCommandApproval: {
    id: string;
    command: string;
    cwdRel: string;
    timeoutSec: number;
    highRisk: boolean;
    resolve: (decision: 'allow' | 'deny') => void;
  } | null = null;

  constructor(
    private readonly context: vscode.ExtensionContext,
    private readonly getEditorContext: () => EditorContextPayload | undefined,
    private readonly getOpenTabDescriptors: () => OpenTabDescriptor[] = () => [],
    private readonly readSelectedOpenTabs: (uris: string[]) => Promise<OpenTabFilePayload[]> = async () => []
  ) {
    this.context.subscriptions.push(
      vscode.window.onDidChangeActiveTextEditor(() => this.syncEditorContextToWebview()),
      vscode.window.onDidChangeTextEditorSelection(() => this.syncEditorContextToWebview()),
      vscode.window.tabGroups.onDidChangeTabs(() => this.syncEditorContextToWebview()),
      vscode.window.tabGroups.onDidChangeTabGroups(() => this.syncEditorContextToWebview()),
      vscode.workspace.onDidChangeConfiguration((event) => {
        if (event.affectsConfiguration('wesai')) {
          void this.syncSettingsToWebview();
          this.syncEditorContextToWebview();
        }
      })
    );
  }

  public resolveWebviewView(webviewView: vscode.WebviewView): void {
    this.view = webviewView;
    webviewView.webview.options = {
      enableScripts: true,
      localResourceRoots: [this.context.extensionUri],
    };

    webviewView.webview.html = this.buildHtml(webviewView.webview);

    webviewView.onDidChangeVisibility(() => {
      if (webviewView.visible) {
        this.syncEditorContextToWebview();
      }
    });

    webviewView.webview.onDidReceiveMessage(async (msg: Record<string, unknown>) => {
      const type = String(msg?.type || '');
      if (type === 'ready') {
        await this.syncSettingsToWebview();
        this.syncEditorContextToWebview();
        this.postMessage({
          type: 'historyReset',
          history: this.toWebviewHistory(),
          activeSessionId: this.activeSessionId,
        });
        this.syncPendingChangesToWebview();
        const existingSession = await getStoredFirebaseSession(this.context.secrets);
        if (existingSession) {
          void this.refreshFirebaseContext(false).catch(() => {
            // Silently ignore background refresh failure on initial open
          });
          void this.refreshCloudSessions(false).catch(() => {
            // Silently ignore initial cloud session list failure
          });
        }
        return;
      }
      if (type === 'sendPrompt') {
        const prompt = typeof msg.prompt === 'string' ? msg.prompt.trim() : '';
        const mode = (typeof msg.mode === 'string' ? msg.mode : 'chat') as WesAIMode;
        const includeEditor = Boolean(msg.includeEditor);
        const selectedTabUris = Array.isArray(msg.selectedTabUris)
          ? msg.selectedTabUris.filter(
              (u): u is string => typeof u === 'string' && u.trim().length > 0
            )
          : [];
        if (!prompt) return;
        const expanded = expandSlashCommand(prompt);
        const rawCtx = includeEditor ? this.getEditorContext() : undefined;
        const editorCtx = rawCtx && !rawCtx.excludedByFilter ? rawCtx : undefined;
        const openTabsCtx =
          selectedTabUris.length > 0 ? await this.readSelectedOpenTabs(selectedTabUris) : [];
        const useTools = Boolean(msg.useTools || expanded.autoEnableTools || msg.autopilot);
        const autopilot = Boolean(msg.autopilot || expanded.autopilot);
        await this.streamPrompt(expanded.text, mode, editorCtx, openTabsCtx, useTools, autopilot);
        return;
      }
      if (type === 'retryLast') {
        if (!this.lastRequest) return;
        await this.streamPrompt(
          this.lastRequest.prompt,
          this.lastRequest.mode,
          this.lastRequest.editorCtx,
          this.lastRequest.openTabsCtx,
          Boolean(this.lastRequest.useTools),
          Boolean(this.lastRequest.autopilot)
        );
        return;
      }
      if (type === 'quickAction') {
        const action = typeof msg.action === 'string' ? msg.action : '';
        if (action === 'grillMe') {
          await vscode.commands.executeCommand('wesai.grillMe');
        } else if (action === 'explain') {
          await vscode.commands.executeCommand('wesai.explainSelection');
        } else if (action === 'refactor') {
          await vscode.commands.executeCommand('wesai.refactorSelection');
        } else if (action === 'diagnostics') {
          await vscode.commands.executeCommand('wesai.fixDiagnostics');
        } else if (action === 'workspaceDiagnostics') {
          await vscode.commands.executeCommand('wesai.fixAllDiagnostics');
        } else if (action === 'gitDiff') {
          await vscode.commands.executeCommand('wesai.askGitDiff');
        }
        return;
      }
      if (type === 'stopStream') {
        this.activeAbortController?.abort();
        this.activeAbortController = null;
        this.resolvePendingCommandApproval(null, 'deny');
        this.postMessage({ type: 'streamStopped' });
        return;
      }
      if (type === 'approvePendingCommand') {
        const id = typeof msg.id === 'string' ? msg.id : null;
        const decision = msg.decision === 'allow' ? 'allow' : 'deny';
        this.resolvePendingCommandApproval(id, decision);
        return;
      }
      if (type === 'clearHistory') {
        this.activeAbortController?.abort();
        this.activeAbortController = null;
        this.resolvePendingCommandApproval(null, 'deny');
        this.history = [];
        this.compactedSummary = '';
        this.lastCompactedHistoryLen = -1;
        this.lastRequest = null;
        this.activeSessionId = '';
        this.postMessage({ type: 'historyReset', history: [], activeSessionId: '' });
        await this.syncSettingsToWebview();
        this.syncContextUsageToWebview();
        return;
      }
      if (type === 'compactContext') {
        await this.compactContext(true);
        return;
      }
      if (type === 'insertCode' && typeof msg.code === 'string') {
        await this.insertCodeAtCursor(msg.code);
        return;
      }
      if (type === 'copyCode' && typeof msg.code === 'string') {
        await vscode.env.clipboard.writeText(msg.code);
        return;
      }
      if (type === 'openInTab' && typeof msg.code === 'string') {
        await this.openCodeInNewTab(
          msg.code,
          typeof msg.language === 'string' ? msg.language : undefined
        );
        return;
      }
      if (type === 'previewDiff' && typeof msg.code === 'string') {
        const config = vscode.workspace.getConfiguration('wesai');
        const rawExcluded = config.get<unknown>('excludedContextPatterns');
        const excludedPatterns =
          rawExcluded === undefined
            ? [...DEFAULT_EXCLUDED_CONTEXT_PATTERNS]
            : normalizeExcludedPatterns(rawExcluded);
        await previewCodeBlockAgainstActiveEditor(
          msg.code,
          excludedPatterns,
          typeof msg.language === 'string' ? msg.language : undefined
        );
        return;
      }
      if (type === 'openPendingDiff' && typeof msg.relPath === 'string') {
        await this.openPendingDiff(msg.relPath);
        return;
      }
      if (type === 'applyPendingChange' && typeof msg.relPath === 'string') {
        await this.applyPendingChange(msg.relPath);
        return;
      }
      if (type === 'rejectPendingChange' && typeof msg.relPath === 'string') {
        await this.rejectPendingChange(msg.relPath);
        return;
      }
      if (type === 'applyAllPendingChanges') {
        await this.applyAllPendingChanges();
        return;
      }
      if (type === 'rejectAllPendingChanges') {
        await this.rejectAllPendingChanges();
        return;
      }
      if (type === 'scaffoldManifest' && typeof msg.code === 'string') {
        const config = vscode.workspace.getConfiguration('wesai');
        const rawExcluded = config.get<unknown>('excludedContextPatterns');
        const excludedPatterns =
          rawExcluded === undefined
            ? [...DEFAULT_EXCLUDED_CONTEXT_PATTERNS]
            : normalizeExcludedPatterns(rawExcluded);
        await scaffoldManifestIntoWorkspace(
          msg.code,
          excludedPatterns,
          typeof msg.title === 'string' ? msg.title : undefined
        );
        return;
      }
      if (type === 'openExternal' && typeof msg.url === 'string') {
        try {
          const parsed = new URL(msg.url);
          if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
            await vscode.env.openExternal(vscode.Uri.parse(parsed.toString()));
          }
        } catch {
          // Ignore malformed URLs
        }
        return;
      }
      if (type === 'configureServer') {
        await vscode.commands.executeCommand('wesai.configureServer');
        return;
      }
      if (type === 'setAuthToken') {
        await vscode.commands.executeCommand('wesai.setAuthToken');
        return;
      }
      if (type === 'saveSettings') {
        const config = vscode.workspace.getConfiguration('wesai');
        const nextInstructions =
          typeof msg.customInstructions === 'string'
            ? msg.customInstructions.trim().slice(0, MAX_CUSTOM_INSTRUCTIONS_CHARS)
            : '';
        const nextPatterns = normalizeExcludedPatterns(msg.excludedPatterns);
        const nextEnableTools =
          typeof msg.enableWorkspaceTools === 'boolean' ? msg.enableWorkspaceTools : true;
        const nextInjectMemory =
          typeof msg.injectPersonalMemory === 'boolean' ? msg.injectPersonalMemory : false;
        const nextAutoCompact =
          typeof msg.autoCompactContext === 'boolean' ? msg.autoCompactContext : true;
        await config.update(
          'customInstructions',
          nextInstructions,
          vscode.ConfigurationTarget.Global
        );
        await config.update(
          'excludedContextPatterns',
          nextPatterns,
          vscode.ConfigurationTarget.Global
        );
        await config.update(
          'enableWorkspaceTools',
          nextEnableTools,
          vscode.ConfigurationTarget.Global
        );
        await config.update(
          'injectPersonalMemory',
          nextInjectMemory,
          vscode.ConfigurationTarget.Global
        );
        await config.update(
          'autoCompactContext',
          nextAutoCompact,
          vscode.ConfigurationTarget.Global
        );
        await this.syncSettingsToWebview();
        this.syncEditorContextToWebview();
        this.syncContextUsageToWebview();
        this.postMessage({ type: 'settingsSaved' });
        return;
      }
      if (type === 'resetExcludedPatterns') {
        const config = vscode.workspace.getConfiguration('wesai');
        await config.update(
          'excludedContextPatterns',
          [...DEFAULT_EXCLUDED_CONTEXT_PATTERNS],
          vscode.ConfigurationTarget.Global
        );
        await this.syncSettingsToWebview();
        this.syncEditorContextToWebview();
        this.postMessage({ type: 'settingsSaved' });
        return;
      }
      if (type === 'openVsCodeSettings') {
        await vscode.commands.executeCommand('workbench.action.openSettings', '@ext:wesai.wesai-vscode');
        return;
      }
      if (type === 'signInGoogle') {
        await this.signInWithGoogle();
        return;
      }
      if (type === 'signOutFirebase') {
        await this.signOutFirebase();
        return;
      }
      if (type === 'refreshFirebaseContext') {
        await this.refreshFirebaseContext(true);
        await this.refreshCloudSessions(false);
        return;
      }
      if (type === 'refreshCloudSessions') {
        await this.refreshCloudSessions(true);
        return;
      }
      if (type === 'loadCloudSession' && typeof msg.sessionId === 'string') {
        await this.loadCloudSession(msg.sessionId);
        return;
      }
      if (type === 'openInWeb') {
        const base = this.getServerUrl();
        const target = this.activeSessionId
          ? `${base}/?session=${encodeURIComponent(this.activeSessionId)}`
          : base;
        await vscode.env.openExternal(vscode.Uri.parse(target));
        return;
      }
      if (type === 'selectProject') {
        this.selectedProjectId = typeof msg.projectId === 'string' ? msg.projectId.trim() : '';
        await this.syncSettingsToWebview();
      }
    });
  }

  public focusInput(): void {
    this.view?.show?.(true);
    this.postMessage({ type: 'focusInput' });
  }

  public openSettings(): void {
    this.view?.show?.(true);
    this.postMessage({ type: 'openSettings' });
  }

  public syncEditorContextToWebview(): void {
    const ctx = this.getEditorContext();
    const openTabs = this.getOpenTabDescriptors();
    this.postMessage({
      type: 'editorContext',
      context: ctx
        ? {
            fileName: ctx.fileName,
            hasSelection: ctx.hasSelection,
            startLine: ctx.startLine,
            endLine: ctx.endLine,
            excludedByFilter: Boolean(ctx.excludedByFilter),
            matchedPattern: ctx.matchedPattern,
          }
        : null,
      openTabs,
    });
  }

  private getServerUrl(): string {
    const config = vscode.workspace.getConfiguration('wesai');
    return config
      .get<string>('serverUrl', 'https://wesai.onrender.com')
      .trim()
      .replace(/\/+$/, '');
  }

  public async signInWithGoogle(): Promise<void> {
    if (this.isSigningIn) return;
    this.isSigningIn = true;
    const serverUrl = this.getServerUrl();
    this.postMessage({
      type: 'authStatus',
      signingIn: true,
      status: 'Complete Google sign-in in your browser…',
    });

    try {
      const session = await vscode.window.withProgress(
        {
          location: vscode.ProgressLocation.Notification,
          title: 'Signing in to WesAI with Google…',
          cancellable: false,
        },
        async () => signInWithGoogleLoopback(this.context.secrets, serverUrl)
      );
      try {
        await this.refreshFirebaseContext(true);
        await this.refreshCloudSessions(false);
      } catch {
        // Non-fatal if initial workspace summary fetch fails
      }
      await this.syncSettingsToWebview();
      vscode.window.showInformationMessage(`Signed in to WesAI as ${session.email}.`);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      vscode.window.showErrorMessage(`WesAI Google sign-in failed: ${message}`);
    } finally {
      this.isSigningIn = false;
      this.postMessage({ type: 'authStatus', signingIn: false, status: '' });
      await this.syncSettingsToWebview();
    }
  }

  public async signOutFirebase(): Promise<void> {
    await clearFirebaseSession(this.context.secrets);
    this.workspaceContext = null;
    this.selectedProjectId = '';
    this.activeSessionId = '';
    this.cloudSessions = [];
    await this.syncSettingsToWebview();
    vscode.window.showInformationMessage('Signed out of WesAI Firebase account.');
  }

  public async refreshFirebaseContext(forceRefresh = false): Promise<void> {
    const serverUrl = this.getServerUrl();
    try {
      const snapshot = await fetchWorkspaceContextSummary(
        this.context.secrets,
        serverUrl,
        forceRefresh
      );
      this.workspaceContext = snapshot;
      if (
        snapshot &&
        this.selectedProjectId &&
        !snapshot.projects.some((p) => p.id === this.selectedProjectId)
      ) {
        this.selectedProjectId = '';
      }
      await this.syncSettingsToWebview();
    } catch (err) {
      if (forceRefresh) {
        const message = err instanceof Error ? err.message : String(err);
        vscode.window.showWarningMessage(`Could not refresh WesAI Firebase context: ${message}`);
      }
      await this.syncSettingsToWebview();
    }
  }

  public async refreshCloudSessions(showWarningOnError = false): Promise<void> {
    const serverUrl = this.getServerUrl();
    try {
      const sessions = await fetchCloudSessions(this.context.secrets, serverUrl, 20);
      this.cloudSessions = sessions;
      await this.syncSettingsToWebview();
    } catch (err) {
      if (showWarningOnError) {
        const message = err instanceof Error ? err.message : String(err);
        vscode.window.showWarningMessage(`Could not load cloud chats: ${message}`);
      }
    }
  }

  public async loadCloudSession(rawSessionId: string): Promise<void> {
    const sessionId = rawSessionId.trim();
    if (!sessionId) return;
    const serverUrl = this.getServerUrl();
    try {
      this.postMessage({ type: 'streamStatus', status: 'Loading cloud chat…' });
      const cloudMessages = await fetchCloudSessionMessages(
        this.context.secrets,
        serverUrl,
        sessionId
      );
      const sessionMeta = this.cloudSessions.find((s) => s.id === sessionId);
      const sessionMode: WesAIMode =
        sessionMeta &&
        (sessionMeta.mode === 'chat' ||
          sessionMeta.mode === 'thinking' ||
          sessionMeta.mode === 'search' ||
          sessionMeta.mode === 'fast')
          ? sessionMeta.mode
          : 'chat';

      this.activeAbortController?.abort();
      this.activeAbortController = null;
      this.activeSessionId = sessionId;
      this.lastRequest = null;
      if (sessionMeta?.projectId) {
        this.selectedProjectId = sessionMeta.projectId;
      }

      this.compactedSummary = '';
      this.lastCompactedHistoryLen = -1;
      this.history = cloudMessages
        .filter((m) => m.role === 'user' || m.role === 'model')
        .map((m) => ({
          role: m.role === 'user' ? ('user' as const) : ('model' as const),
          content: m.content,
          displayText: m.content,
          mode: sessionMode,
          type: m.type === 'error' ? ('error' as const) : ('text' as const),
        }));

      this.postMessage({
        type: 'historyReset',
        history: this.toWebviewHistory(),
        activeSessionId: this.activeSessionId,
        mode: sessionMode,
      });
      await this.syncSettingsToWebview();
      this.syncContextUsageToWebview();
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      vscode.window.showErrorMessage(`Failed to open cloud chat: ${message}`);
    } finally {
      this.postMessage({ type: 'streamStatus', status: '' });
    }
  }

  public async syncSettingsToWebview(): Promise<void> {
    const config = vscode.workspace.getConfiguration('wesai');
    const serverUrl = this.getServerUrl();
    const defaultMode = config.get<WesAIMode>('defaultMode', 'chat');
    const includeActiveFile = config.get<boolean>('includeActiveFileByDefault', true);
    const customInstructions = config.get<string>('customInstructions', '');
    const rawExcluded = config.get<unknown>('excludedContextPatterns');
    const excludedContextPatterns =
      rawExcluded === undefined
        ? [...DEFAULT_EXCLUDED_CONTEXT_PATTERNS]
        : normalizeExcludedPatterns(rawExcluded);
    const enableWorkspaceTools = config.get<boolean>('enableWorkspaceTools', true);
    const injectPersonalMemory = config.get<boolean>('injectPersonalMemory', false);
    const autoCompactContext = config.get<boolean>('autoCompactContext', true);
    const contextBudgetTokens = normalizeContextBudgetTokens(
      config.get<number>('contextBudgetTokens', DEFAULT_CONTEXT_BUDGET_TOKENS)
    );
    const hasToken = Boolean(await this.context.secrets.get(AUTH_TOKEN_SECRET_KEY));
    const fbSession = await getStoredFirebaseSession(this.context.secrets);
    if (!fbSession) {
      this.workspaceContext = null;
      this.selectedProjectId = '';
      this.activeSessionId = '';
      this.cloudSessions = [];
    }
    this.postMessage({
      type: 'settings',
      serverUrl,
      defaultMode,
      includeActiveFile,
      enableWorkspaceTools,
      injectPersonalMemory,
      autoCompactContext,
      contextBudgetTokens,
      hasToken,
      firebaseUser: fbSession
        ? {
            uid: fbSession.uid,
            email: fbSession.email,
            displayName: fbSession.displayName || fbSession.email,
          }
        : null,
      workspaceContext: this.workspaceContext,
      selectedProjectId: this.selectedProjectId,
      activeSessionId: this.activeSessionId,
      cloudSessions: this.cloudSessions,
      isSigningIn: this.isSigningIn,
      customInstructions,
      excludedContextPatterns,
      slashCommands: SLASH_COMMANDS,
    });
    this.syncContextUsageToWebview();
  }

  private getContextUsageSnapshot() {
    const config = vscode.workspace.getConfiguration('wesai');
    const budgetTokens = normalizeContextBudgetTokens(
      config.get<number>('contextBudgetTokens', DEFAULT_CONTEXT_BUDGET_TOKENS)
    );
    return computeContextUsage({
      history: this.history,
      compactedSummary: this.compactedSummary,
      budgetTokens,
      keepRecentCount: KEEP_RECENT_MESSAGES,
    });
  }

  private syncContextUsageToWebview(): void {
    this.postMessage({
      type: 'contextUsage',
      usage: this.getContextUsageSnapshot(),
      compacting: this.isCompacting,
    });
  }

  public async compactContext(isManual: boolean): Promise<boolean> {
    if (this.isCompacting) return false;
    const before = this.getContextUsageSnapshot();
    const { toSummarize, toKeep } = splitHistoryForCompaction(this.history, KEEP_RECENT_MESSAGES);
    if (toSummarize.length === 0) {
      if (isManual) {
        vscode.window.showInformationMessage('Not enough older conversation turns to compact yet.');
      }
      return false;
    }

    this.isCompacting = true;
    this.syncContextUsageToWebview();
    this.postMessage({
      type: 'streamStatus',
      status: isManual ? 'Compacting context…' : 'Auto-compacting older context…',
    });

    const serverUrl = this.getServerUrl();
    const promptText = buildCompactionPrompt(this.compactedSummary, toSummarize);
    let summary = '';

    try {
      const fbSession = await getValidFirebaseSession(this.context.secrets, serverUrl);
      const fallbackToken = fbSession
        ? undefined
        : await this.context.secrets.get(AUTH_TOKEN_SECRET_KEY);
      const bearer = fbSession ? fbSession.idToken : fallbackToken;
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (bearer) headers.Authorization = `Bearer ${bearer}`;

      const resp = await fetch(`${serverUrl}/api/gemini/chat/stream`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          newMessage: promptText,
          mode: 'fast',
          history: [],
          userName: 'VS Code Developer',
          customInstruction:
            'You are a technical context compactor. Return only a tight bulleted engineering brief with no greeting, no personal facts, and no code fences unless essential.',
          useFirebaseContext: false,
        }),
      });

      if (resp.ok && resp.body) {
        const reader = resp.body.getReader();
        const decoder = new TextDecoder();
        let buf = '';
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buf += decoder.decode(value, { stream: true });
          const frames = buf.split('\n\n');
          buf = frames.pop() ?? '';
          for (const frame of frames) {
            for (const line of frame.split('\n')) {
              if (!line.startsWith('data:')) continue;
              const raw = line.slice(5).trim();
              if (!raw) continue;
              try {
                const evt = JSON.parse(raw) as Record<string, unknown>;
                if ((evt.type === 'chunk' || evt.type === 'done') && typeof evt.text === 'string') {
                  summary = evt.text;
                }
              } catch {
                // Ignore malformed frame
              }
            }
          }
        }
      }
    } catch {
      // Fall back to local extractive summary below
    }

    const finalSummary = (summary || '').trim() || buildLocalFallbackSummary(this.compactedSummary, toSummarize);
    const cleanedToKeep = toKeep.map((item) =>
      item.role === 'user' ? { ...item, content: compactAttachedFileBlocks(item.content) } : item
    );
    const candidateAfter = computeContextUsage({
      history: cleanedToKeep,
      compactedSummary: finalSummary,
      budgetTokens: before.budgetTokens,
      keepRecentCount: KEEP_RECENT_MESSAGES,
    });
    const savedTokens = Math.max(0, before.usedTokens - candidateAfter.usedTokens);
    this.isCompacting = false;

    if (!isManual && savedTokens < MINIMUM_COMPACT_SAVINGS_TOKENS) {
      this.lastCompactedHistoryLen = this.history.length;
      this.postMessage({ type: 'streamStatus', status: '' });
      this.syncContextUsageToWebview();
      return false;
    }

    this.compactedSummary = finalSummary;
    this.history = cleanedToKeep;
    this.lastCompactedHistoryLen = this.history.length;

    const after = this.getContextUsageSnapshot();
    const note = isManual
      ? `Context compacted · saved ~${formatCompactTokenCount(savedTokens)} tokens`
      : `Auto-compacted earlier turns · saved ~${formatCompactTokenCount(savedTokens)} tokens`;
    this.postMessage({
      type: 'contextCompacted',
      note,
      savedTokens,
      usage: after,
    });
    this.postMessage({ type: 'streamStatus', status: '' });
    return true;
  }

  public async runPromptWithContext(
    prompt: string,
    editorCtx?: EditorContextPayload,
    options?: { useTools?: boolean }
  ): Promise<void> {
    if (!this.view) {
      await vscode.commands.executeCommand('wesai.chatView.focus');
    }
    const config = vscode.workspace.getConfiguration('wesai');
    const defaultMode = config.get<WesAIMode>('defaultMode', 'chat');
    await this.streamPrompt(prompt, defaultMode, editorCtx, [], Boolean(options?.useTools));
  }

  private toWebviewHistory(): Array<{
    role: 'user' | 'model';
    content: string;
    contextLabel?: string;
    mode?: WesAIMode;
    toolsActive?: boolean;
  }> {
    return this.history.map((item) => ({
      role: item.role,
      content: item.displayText ?? item.content,
      contextLabel: item.contextLabel,
      mode: item.mode,
      toolsActive: item.toolsActive,
    }));
  }

  private formatContextLabel(editorCtx?: EditorContextPayload): string | undefined {
    if (!editorCtx) return undefined;
    const baseName = editorCtx.fileName.split(/[\\/]/).pop() || editorCtx.fileName;
    if (editorCtx.hasSelection) {
      return `${baseName} · L${editorCtx.startLine}–${editorCtx.endLine}`;
    }
    return `${baseName} · ${editorCtx.endLine} lines`;
  }

  private async streamPrompt(
    prompt: string,
    mode: WesAIMode,
    editorCtx?: EditorContextPayload,
    openTabsCtx: OpenTabFilePayload[] = [],
    useTools = false,
    autopilot = false
  ): Promise<void> {
    const rawSafeEditorCtx = editorCtx && !editorCtx.excludedByFilter ? editorCtx : undefined;
    const safeOpenTabsCtx = Array.isArray(openTabsCtx)
      ? openTabsCtx.filter((tab) => !tab.excludedByFilter)
      : [];
    const config = vscode.workspace.getConfiguration('wesai');
    const serverUrl = this.getServerUrl();
    const additionalInstructions = config
      .get<string>('customInstructions', '')
      .trim()
      .slice(0, MAX_CUSTOM_INSTRUCTIONS_CHARS);
    const rawExcluded = config.get<unknown>('excludedContextPatterns');
    const excludedPatterns =
      rawExcluded === undefined
        ? [...DEFAULT_EXCLUDED_CONTEXT_PATTERNS]
        : normalizeExcludedPatterns(rawExcluded);
    const workspaceName = getActiveWorkspaceName();
    const enableToolsSetting = config.get<boolean>('enableWorkspaceTools', true);
    const injectPersonalMemory = config.get<boolean>('injectPersonalMemory', false);
    const workspaceToolsActive = Boolean(useTools && enableToolsSetting && workspaceName);

    // Keep Chat mode lightweight so quick Q&A doesn't burn tokens on giant file dumps
    const safeEditorCtx =
      rawSafeEditorCtx && !workspaceToolsActive && rawSafeEditorCtx.code.length > LIGHTWEIGHT_CHAT_CONTEXT_CHARS
        ? {
            ...rawSafeEditorCtx,
            code: rawSafeEditorCtx.code.slice(0, LIGHTWEIGHT_CHAT_CONTEXT_CHARS),
            truncated: true,
          }
        : rawSafeEditorCtx;

    this.activeAbortController?.abort();
    const controller = new AbortController();
    this.activeAbortController = controller;
    this.lastRequest = {
      prompt,
      mode,
      editorCtx: rawSafeEditorCtx,
      openTabsCtx: safeOpenTabsCtx,
      useTools,
      autopilot,
    };

    let fbSession = await getValidFirebaseSession(this.context.secrets, serverUrl);
    const fallbackApiToken = fbSession
      ? undefined
      : await this.context.secrets.get(AUTH_TOKEN_SECRET_KEY);
    const authType: 'firebase' | 'apiKey' | 'none' = fbSession
      ? 'firebase'
      : fallbackApiToken
        ? 'apiKey'
        : 'none';
    // Bearer token still tracks quota/limits even when personal memory injection is off
    const shouldInjectFirebaseContext = authType === 'firebase' && injectPersonalMemory;

    const contextLabel = formatCombinedContextLabel(
      this.formatContextLabel(safeEditorCtx),
      safeOpenTabsCtx
    );
    const contextSections: string[] = [];
    if (safeEditorCtx) {
      contextSections.push(
        `Active VS Code ${safeEditorCtx.hasSelection ? 'selection' : 'file'} (${safeEditorCtx.fileName}, lines ${safeEditorCtx.startLine}-${safeEditorCtx.endLine}${safeEditorCtx.truncated ? ', truncated' : ''}):\n\`\`\`${safeEditorCtx.languageId}\n${safeEditorCtx.code}\n\`\`\``
      );
    }
    const openTabsBlock = formatOpenTabsPayloadBlock(safeOpenTabsCtx);
    if (openTabsBlock) {
      contextSections.push(openTabsBlock);
    }
    if (workspaceToolsActive) {
      const snapshotBlock = await collectWorkspaceSnapshot(excludedPatterns);
      if (snapshotBlock) {
        contextSections.push(snapshotBlock);
      }
    }
    const payloadMessage =
      contextSections.length > 0 ? `${prompt}\n\n${contextSections.join('\n\n')}` : prompt;

    const rawMaxRounds = config.get<number>('maxToolRounds', DEFAULT_MAX_TOOL_ROUNDS);
    const configuredMaxRounds =
      typeof rawMaxRounds === 'number' && Number.isFinite(rawMaxRounds)
        ? Math.floor(rawMaxRounds)
        : DEFAULT_MAX_TOOL_ROUNDS;
    const maxToolRounds = workspaceToolsActive
      ? Math.max(1, Math.min(12, autopilot ? Math.max(configuredMaxRounds, 10) : configuredMaxRounds))
      : 0;

    const baseInstruction =
      'You are assisting inside VS Code via the WesAI IDE extension. Stay strictly focused on the code and engineering task. Do not bring up personal background facts, profile trivia, or unrelated topics. Keep answers concise, cite exact file paths/lines when provided, and wrap replacement code in clean fenced code blocks. When asking clarifying questions or offering trade-offs, use short numbered questions with 2-4 labeled options (A, B, C, D), mark your pick with (Recommended) (vary the recommended letter across options), and accept compact replies like "1A 2B".';
    const instructionParts = [baseInstruction];
    if (workspaceToolsActive) {
      instructionParts.push(
        `Active VS Code workspace folder: "${workspaceName}".\n\n${WORKSPACE_TOOL_SYSTEM_PROMPT}`
      );
    }
    if (autopilot && workspaceToolsActive) {
      instructionParts.push(
        [
          'Autopilot Mode (Stage & Report):',
          '- Complete the full task autonomously without stopping for clarifying questions. Pick the safest, most idiomatic option for any minor ambiguity and note your assumption briefly in the final report.',
          '- Inspect all relevant files first, then stage every code change via replace_in_file or write_file into the Pending Changes review bar (do NOT claim files are already saved to disk).',
          '- Check get_diagnostics when helpful before finishing.',
          '- End with a concise report listing: (1) each staged file path, (2) what changed per file, (3) any assumptions/trade-offs chosen, and (4) suggested follow-up checks.',
        ].join('\n')
      );
    }
    if (additionalInstructions) {
      instructionParts.push(`Additional user instructions:\n${additionalInstructions}`);
    }
    const customInstruction = instructionParts.join('\n\n');

    const autoCompactEnabled = config.get<boolean>('autoCompactContext', true);
    const usageBeforeSend = this.getContextUsageSnapshot();
    if (
      autoCompactEnabled &&
      usageBeforeSend.shouldAutoCompact &&
      this.history.length !== this.lastCompactedHistoryLen
    ) {
      await this.compactContext(false);
    }

    const displayContextLabel = workspaceToolsActive
      ? contextLabel
        ? `${contextLabel} · ${autopilot ? 'Autopilot' : 'Tools'}`
        : autopilot
          ? 'Autopilot'
          : 'Code Tools'
      : contextLabel;

    this.postMessage({
      type: 'streamStart',
      userText: prompt,
      contextLabel: displayContextLabel,
      mode,
      toolsActive: workspaceToolsActive,
    });

    const loopHistory: Array<{
      role: 'user' | 'model';
      content: string;
      type: 'text' | 'error';
    }> = [
      ...buildCompactedHistoryPrefix(this.compactedSummary),
      ...this.history.slice(-16).map((item) => ({
        role: item.role,
        content: item.content,
        type: item.type || 'text',
      })),
    ];

    const sendChatRequest = async (
      messageText: string,
      historyItems: typeof loopHistory,
      bearerToken: string | undefined,
      useFirebaseContext: boolean,
      displayName: string
    ) => {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (bearerToken) {
        headers.Authorization = `Bearer ${bearerToken}`;
      }

      return fetch(`${serverUrl}/api/gemini/chat/stream`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          newMessage: messageText,
          mode,
          history: historyItems,
          userName: displayName,
          customInstruction,
          useFirebaseContext,
          projectId:
            useFirebaseContext && this.selectedProjectId ? this.selectedProjectId : undefined,
        }),
        signal: controller.signal,
      });
    };

    try {
      const toolTraceEntries: string[] = [];
      const readOnlyTools = new Set([
        'list_files',
        'read_file',
        'search_text',
        'get_diagnostics',
        'git_status',
        'git_diff',
      ]);
      const readOnlyCache = new Map<string, { round: number; outputLen: number; ok: boolean }>();
      let currentMessage = payloadMessage;
      let finalCleanText = '';
      let round = 0;

      while (round <= maxToolRounds) {
        const outboundHistory = workspaceToolsActive
          ? pruneOlderToolResults(loopHistory, 4)
          : loopHistory;
        let response = await sendChatRequest(
          currentMessage,
          outboundHistory,
          fbSession ? fbSession.idToken : fallbackApiToken,
          shouldInjectFirebaseContext,
          fbSession?.displayName || fbSession?.email || 'VS Code Developer'
        );

        if (response.status === 401 && authType === 'firebase') {
          fbSession = await getValidFirebaseSession(this.context.secrets, serverUrl, true);
          if (!fbSession) {
            this.workspaceContext = null;
            this.selectedProjectId = '';
            await this.syncSettingsToWebview();
            const expiredErr = new Error(
              'Your Google session expired. Click Sign in with Google to reconnect.'
            ) as Error & { status?: number };
            expiredErr.status = 401;
            throw expiredErr;
          }
          response = await sendChatRequest(
            currentMessage,
            outboundHistory,
            fbSession.idToken,
            shouldInjectFirebaseContext,
            fbSession.displayName || fbSession.email || 'VS Code Developer'
          );
        }

        if (!response.ok || !response.body) {
          const errorBody = await response.text().catch(() => '');
          const err = new Error(
            `Server returned ${response.status}${errorBody ? `: ${errorBody.slice(0, 180)}` : ''}`
          ) as Error & { status?: number };
          err.status = response.status;
          throw err;
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        let latestRawText = '';

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const frames = buffer.split('\n\n');
          buffer = frames.pop() ?? '';

          for (const frame of frames) {
            const lines = frame.split('\n');
            for (const line of lines) {
              if (!line.startsWith('data:')) continue;
              const jsonText = line.slice(5).trim();
              if (!jsonText) continue;

              let event: Record<string, unknown>;
              try {
                event = JSON.parse(jsonText) as Record<string, unknown>;
              } catch {
                continue;
              }

              if (event.type === 'chunk' && typeof event.text === 'string') {
                latestRawText = event.text;
                const display = stripToolBlocksForDisplay(latestRawText, true);
                if (display) {
                  this.postMessage({ type: 'streamChunk', text: display });
                } else if (containsToolCallTag(latestRawText)) {
                  this.postMessage({ type: 'streamStatus', status: 'Planning workspace tools…' });
                } else if (latestRawText.includes('<wesai_tool_result')) {
                  this.postMessage({ type: 'streamStatus', status: 'Waiting for response…' });
                }
              } else if (event.type === 'fallback' && typeof event.toModel === 'string') {
                latestRawText = '';
                const fromLabel =
                  typeof event.fromModel === 'string' && event.fromModel ? event.fromModel : '';
                const reasonText =
                  event.reason === 'quota_cooldown'
                    ? fromLabel
                      ? `Rate limit on ${fromLabel} → switching to ${event.toModel}…`
                      : `Rate limit hit → switching to ${event.toModel}…`
                    : event.reason === 'key_rotation'
                      ? `Rotating key for ${event.toModel}…`
                      : event.reason === 'groq_fallback'
                        ? `Gemini busy → switching to ${event.toModel}…`
                        : `Switching to ${event.toModel}…`;
                this.postMessage({ type: 'streamStatus', status: reasonText });
              } else if (event.type === 'done' && typeof event.text === 'string') {
                latestRawText = event.text;
              } else if (event.type === 'error') {
                throw new Error(
                  typeof event.error === 'string' ? event.error : 'WesAI returned a stream error.'
                );
              }
            }
          }
        }

        const toolCalls = workspaceToolsActive ? parseToolCalls(latestRawText) : [];
        const cleanedText = stripToolBlocksForDisplay(latestRawText, false);

        if (toolCalls.length === 0 || round >= maxToolRounds) {
          finalCleanText = cleanedText || (containsToolCallTag(latestRawText)
            ? 'Reached the maximum tool-call rounds for this turn. Ask me to continue if you want deeper inspection.'
            : latestRawText.includes('<wesai_tool_result')
              ? 'The model emitted raw tool-result tags instead of a final answer. Try sending your message again.'
              : '(Empty response)');
          break;
        }

        const editStager: WorkspaceEditStager = {
          getStagedContent: (relPath) => this.pendingChanges.get(relPath)?.proposedContent,
          stageEdit: async ({ relPath, targetUri, exists, originalContent, proposedContent }) => {
            const isFirstPending = this.pendingChanges.size === 0;
            const stats = computeLineDiffStats(originalContent, proposedContent);
            this.pendingChanges.set(relPath, {
              relPath,
              targetUri,
              exists,
              originalContent,
              proposedContent,
              addedLines: stats.addedLines,
              removedLines: stats.removedLines,
            });
            this.syncPendingChangesToWebview();
            await openDiffPreviewForContent({
              targetUri,
              displayPath: relPath,
              exists,
              proposedContent,
              preserveFocus: !isFirstPending,
            });
            return stats;
          },
        };
        const roundResults: WorkspaceToolResult[] = [];
        const callsToRun = toolCalls.slice(0, MAX_TOOL_CALLS_PER_ROUND);
        const skippedCalls = toolCalls.slice(MAX_TOOL_CALLS_PER_ROUND);

        for (const call of callsToRun) {
          if (controller.signal.aborted) break;
          const summaryLabel = formatToolCallSummary(call);
          const isReadOnly = readOnlyTools.has(call.tool);
          const sortedArgEntries = Object.entries(call.args).sort(([a], [b]) => a.localeCompare(b));
          const cacheKey = isReadOnly ? `${call.tool}:${JSON.stringify(sortedArgEntries)}` : '';
          const cached = cacheKey ? readOnlyCache.get(cacheKey) : undefined;
          const stillVisibleInContext =
            cached &&
            (round - cached.round <= 4 || cached.outputLen <= PRUNE_TOOL_RESULT_MIN_CHARS);

          if (cached && stillVisibleInContext) {
            const cachedRes: WorkspaceToolResult = {
              tool: call.tool,
              ok: cached.ok,
              summary: 'cached',
              output:
                'This exact tool call was already executed earlier in this turn and its result is still present above. Do not repeat it; proceed with your edits or final answer.',
            };
            roundResults.push(cachedRes);
            toolTraceEntries.push(`✓ ${summaryLabel} · cached`);
            this.postMessage({
              type: 'streamToolTrace',
              entries: [...toolTraceEntries],
            });
            continue;
          }

          this.postMessage({
            type: 'streamStatus',
            status:
              call.tool === 'run_command'
                ? 'Waiting for command approval…'
                : `Running ${summaryLabel}…`,
          });
          const commandPrompter: CommandApprovalPrompter = {
            requestApproval: (req) => this.requestCommandApproval(req),
          };
          const res = await executeWorkspaceTool(call, excludedPatterns, editStager, {
            commandPrompter,
            signal: controller.signal,
          });
          roundResults.push(res);
          if (isReadOnly && res.ok) {
            readOnlyCache.set(cacheKey, { round, outputLen: res.output.length, ok: res.ok });
          } else if (!isReadOnly && res.ok) {
            readOnlyCache.clear();
          }
          const traceEntry = `${res.ok ? '✓' : '✕'} ${summaryLabel} · ${res.summary}`;
          toolTraceEntries.push(traceEntry);
          this.postMessage({
            type: 'streamToolTrace',
            entries: [...toolTraceEntries],
          });
        }

        for (const call of skippedCalls) {
          if (controller.signal.aborted) break;
          const summaryLabel = formatToolCallSummary(call);
          roundResults.push({
            tool: call.tool,
            ok: false,
            summary: `skipped (cap ${MAX_TOOL_CALLS_PER_ROUND})`,
            output: `NOT EXECUTED: This round exceeded the ${MAX_TOOL_CALLS_PER_ROUND}-tool-call cap. Re-emit this <wesai_tool> call in the next round to execute it. Do not claim it succeeded or was staged.`,
          });
          toolTraceEntries.push(`✕ ${summaryLabel} · skipped (cap ${MAX_TOOL_CALLS_PER_ROUND})`);
          this.postMessage({
            type: 'streamToolTrace',
            entries: [...toolTraceEntries],
          });
        }

        if (controller.signal.aborted) return;

        this.postMessage({
          type: 'streamStatus',
          status: `Analyzing ${roundResults.length} tool result${roundResults.length === 1 ? '' : 's'}…`,
        });

        loopHistory.push(
          { role: 'user', content: currentMessage, type: 'text' },
          { role: 'model', content: latestRawText, type: 'text' }
        );
        currentMessage = formatToolResultsMessage(roundResults, {
          pendingFiles: Array.from(this.pendingChanges.keys()),
        });
        round += 1;
      }

      const finalText = finalCleanText || '(Empty response)';
      // Persist compact file stubs in history so giant attached files and snapshots never pin the context meter
      const historyUserContent = stripWorkspaceSnapshotBlock(
        compactAttachedFileBlocks(payloadMessage)
      );
      this.history.push(
        {
          role: 'user',
          content: historyUserContent,
          displayText: prompt,
          contextLabel: displayContextLabel,
          mode,
          toolsActive: workspaceToolsActive,
          type: 'text',
        },
        {
          role: 'model',
          content: finalText,
          displayText: finalText,
          mode,
          toolsActive: workspaceToolsActive,
          type: 'text',
        }
      );
      this.postMessage({ type: 'streamDone', text: finalText });
      this.syncContextUsageToWebview();

      if (authType === 'firebase' && fbSession) {
        const persistedUserContent = contextLabel ? `Context: ${contextLabel}\n\n${prompt}` : prompt;
        void saveCloudChatTurn(this.context.secrets, serverUrl, {
          sessionId: this.activeSessionId || undefined,
          mode,
          projectId: this.selectedProjectId || undefined,
          userMessage: persistedUserContent,
          assistantMessage: finalText,
          timestamp: Date.now(),
        })
          .then(async (saved) => {
            if (saved?.session) {
              this.activeSessionId = saved.session.id;
              this.cloudSessions = [
                saved.session,
                ...this.cloudSessions.filter((s) => s.id !== saved.session.id),
              ].slice(0, 20);
            }
            const nextQuota = await fetchUserQuota(this.context.secrets, serverUrl).catch(
              () => null
            );
            if (nextQuota && this.workspaceContext) {
              this.workspaceContext = { ...this.workspaceContext, quota: nextQuota };
            }
            await this.syncSettingsToWebview();
          })
          .catch(() => {
            // Keep UI responsive even if background Firestore commit fails temporarily
          });
      }
    } catch (err) {
      if (controller.signal.aborted) {
        return;
      }
      const message = err instanceof Error ? err.message : String(err);
      const status = (err as { status?: number })?.status;
      this.postMessage({
        type: 'streamError',
        error: message,
        isAuthError: status === 401 || status === 403,
        hasFirebaseAuth: authType === 'firebase',
      });
    } finally {
      if (this.activeAbortController === controller) {
        this.activeAbortController = null;
      }
    }
  }

  private async insertCodeAtCursor(code: string): Promise<void> {
    const editor = vscode.window.activeTextEditor;
    if (!editor) {
      await vscode.env.clipboard.writeText(code);
      vscode.window.showInformationMessage('No active editor — code copied to clipboard.');
      return;
    }
    await editor.edit((editBuilder) => {
      editBuilder.replace(editor.selection, code);
    });
  }

  private async openCodeInNewTab(code: string, language?: string): Promise<void> {
    const doc = await vscode.workspace.openTextDocument({
      content: code,
      language: language || 'plaintext',
    });
    await vscode.window.showTextDocument(doc, { preview: false });
  }

  private requestCommandApproval(params: {
    command: string;
    cwdRel: string;
    timeoutSec: number;
    highRisk: boolean;
    signal?: AbortSignal;
  }): Promise<'allow' | 'deny'> {
    // Cancel any stale approval prompt before showing a new one
    this.resolvePendingCommandApproval(null, 'deny');
    if (params.signal?.aborted) {
      return Promise.resolve('deny');
    }

    return new Promise<'allow' | 'deny'>((resolve) => {
      const id = crypto.randomUUID();
      let done = false;
      const finish = (decision: 'allow' | 'deny') => {
        if (done) return;
        done = true;
        params.signal?.removeEventListener('abort', onAbort);
        if (this.pendingCommandApproval?.id === id) {
          this.pendingCommandApproval = null;
        }
        this.postMessage({ type: 'pendingCommandApproval', item: null });
        resolve(decision);
      };
      const onAbort = () => finish('deny');
      params.signal?.addEventListener('abort', onAbort, { once: true });

      this.pendingCommandApproval = {
        id,
        command: params.command,
        cwdRel: params.cwdRel,
        timeoutSec: params.timeoutSec,
        highRisk: params.highRisk,
        resolve: finish,
      };
      this.postMessage({
        type: 'pendingCommandApproval',
        item: {
          id,
          command: params.command,
          cwdRel: params.cwdRel,
          timeoutSec: params.timeoutSec,
          highRisk: params.highRisk,
        },
      });
    });
  }

  private resolvePendingCommandApproval(id: string | null, decision: 'allow' | 'deny'): void {
    const current = this.pendingCommandApproval;
    if (!current) return;
    if (id && current.id !== id) return;
    current.resolve(decision);
  }

  private syncPendingChangesToWebview(): void {
    const items: PendingFileChangeSummary[] = Array.from(this.pendingChanges.values()).map((c) => ({
      relPath: c.relPath,
      exists: c.exists,
      addedLines: c.addedLines,
      removedLines: c.removedLines,
    }));
    this.postMessage({ type: 'pendingChanges', items });
  }

  private async openPendingDiff(relPath: string): Promise<void> {
    const change = this.pendingChanges.get(relPath);
    if (!change) return;
    await openDiffPreviewForContent({
      targetUri: change.targetUri,
      displayPath: change.relPath,
      exists: change.exists,
      proposedContent: change.proposedContent,
      preserveFocus: false,
    });
  }

  private async applyPendingChange(relPath: string): Promise<void> {
    const change = this.pendingChanges.get(relPath);
    if (!change) return;
    const outcome = await applyPendingFileChangeToDisk(change, { focusEditor: true });
    if (outcome.applied) {
      this.pendingChanges.delete(relPath);
      this.syncPendingChangesToWebview();
      this.postMessage({ type: 'streamStatus', status: `Applied ${relPath}` });
    } else {
      vscode.window.showWarningMessage(`Could not apply "${relPath}": ${outcome.reason}`);
    }
  }

  private async rejectPendingChange(relPath: string): Promise<void> {
    if (!this.pendingChanges.has(relPath)) return;
    this.pendingChanges.delete(relPath);
    await closePreviewTabsForPath(relPath);
    this.syncPendingChangesToWebview();
  }

  private async applyAllPendingChanges(): Promise<void> {
    const pending = Array.from(this.pendingChanges.values());
    if (pending.length === 0) return;

    let appliedCount = 0;
    const failures: string[] = [];
    for (let i = 0; i < pending.length; i += 1) {
      const change = pending[i];
      const outcome = await applyPendingFileChangeToDisk(change, {
        focusEditor: i === pending.length - 1,
      });
      if (outcome.applied) {
        this.pendingChanges.delete(change.relPath);
        appliedCount += 1;
      } else {
        failures.push(`${change.relPath}: ${outcome.reason}`);
      }
    }
    this.syncPendingChangesToWebview();

    if (failures.length > 0) {
      vscode.window.showWarningMessage(
        `Applied ${appliedCount} file(s); ${failures.length} failed (${failures[0]}).`
      );
    } else {
      this.postMessage({
        type: 'streamStatus',
        status: `Applied ${appliedCount} file${appliedCount === 1 ? '' : 's'}`,
      });
    }
  }

  private async rejectAllPendingChanges(): Promise<void> {
    const paths = Array.from(this.pendingChanges.keys());
    this.pendingChanges.clear();
    for (const relPath of paths) {
      await closePreviewTabsForPath(relPath);
    }
    this.syncPendingChangesToWebview();
  }

  private postMessage(payload: Record<string, unknown>): void {
    this.view?.webview.postMessage(payload);
  }

  private buildHtml(webview: vscode.Webview): string {
    const nonce = crypto.randomBytes(16).toString('hex');
    const iconUri = webview.asWebviewUri(
      vscode.Uri.joinPath(this.context.extensionUri, 'media', 'wesai-icon.png')
    );
    const csp = [
      `default-src 'none'`,
      `img-src ${webview.cspSource} data:`,
      `style-src ${webview.cspSource} 'unsafe-inline'`,
      `script-src 'nonce-${nonce}'`,
    ].join('; ');

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta http-equiv="Content-Security-Policy" content="${csp}" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>WesAI Chat</title>
  <style>
    :root {
      --wesai-accent: #14b8a6;
      --wesai-brand: #34d399;
      --wesai-brand-alt: #22d3ee;
      --wesai-border: var(--vscode-panel-border, rgba(128, 128, 128, 0.22));
      --wesai-subtle: var(--vscode-descriptionForeground);
      --wesai-surface: var(--vscode-input-background);
      --wesai-hover: var(--vscode-toolbar-hoverBackground, rgba(128, 128, 128, 0.14));
      --wesai-code-bg: var(--vscode-textCodeBlock-background, rgba(0, 0, 0, 0.22));
      --wesai-radius: 8px;
    }

    * { box-sizing: border-box; }

    html, body {
      margin: 0;
      padding: 0;
      height: 100vh;
      overflow: hidden;
    }

    body {
      display: flex;
      flex-direction: column;
      font-family: var(--vscode-font-family, system-ui, -apple-system, sans-serif);
      font-size: var(--vscode-font-size, 13px);
      color: var(--vscode-foreground);
      background: var(--vscode-sideBar-background, var(--vscode-editor-background));
      -webkit-font-smoothing: antialiased;
    }

    /* Top Header */
    .topbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 8px 12px;
      border-bottom: 1px solid var(--wesai-border);
      flex-shrink: 0;
    }

    .brand {
      display: flex;
      align-items: center;
      gap: 8px;
      min-width: 0;
      flex: 1;
    }

    .brand-icon {
      width: 18px;
      height: 18px;
      border-radius: 4px;
      flex-shrink: 0;
      object-fit: cover;
    }

    .brand-meta {
      display: flex;
      align-items: baseline;
      gap: 6px;
      min-width: 0;
    }

    .brand-name {
      font-size: 12px;
      font-weight: 600;
      letter-spacing: -0.01em;
      white-space: nowrap;
      flex-shrink: 0;
    }

    .host-label {
      font-size: 11px;
      color: var(--wesai-subtle);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      min-width: 0;
    }

    .toolbar-actions {
      display: flex;
      align-items: center;
      gap: 2px;
      flex-shrink: 0;
    }

    .icon-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 26px;
      height: 26px;
      padding: 0;
      border: none;
      border-radius: 5px;
      background: transparent;
      color: var(--wesai-subtle);
      cursor: pointer;
      transition: background 140ms ease, color 140ms ease;
    }

    .icon-btn:hover {
      background: var(--wesai-hover);
      color: var(--vscode-foreground);
    }

    .icon-btn:focus-visible,
    .chip-btn:focus-visible,
    .send-btn:focus-visible,
    .starter-btn:focus-visible,
    .code-action-btn:focus-visible,
    .mode-trigger:focus-visible,
    .mode-option:focus-visible,
    .settings-btn:focus-visible,
    .settings-link-btn:focus-visible,
    .settings-textarea:focus-visible {
      outline: 1px solid var(--vscode-focusBorder, var(--wesai-accent));
      outline-offset: 1px;
    }

    .icon-btn.active {
      background: var(--wesai-hover);
      color: var(--vscode-foreground);
    }

    .icon-btn.configured {
      color: var(--wesai-accent);
    }

    .icon-btn svg,
    .send-btn svg {
      width: 14px;
      height: 14px;
      display: block;
    }

    /* Settings Drawer */
    .settings-panel {
      display: flex;
      flex-direction: column;
      gap: 10px;
      padding: 11px 12px 12px;
      border-bottom: 1px solid var(--wesai-border);
      background: var(--vscode-sideBarSectionHeader-background, var(--vscode-editorWidget-background, rgba(128, 128, 128, 0.08)));
      flex-shrink: 0;
      max-height: 55vh;
      overflow-y: auto;
    }

    .settings-panel[hidden] {
      display: none;
    }

    .settings-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }

    .settings-title {
      font-size: 11.5px;
      font-weight: 600;
      letter-spacing: -0.01em;
      color: var(--vscode-foreground);
    }

    .settings-field {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .settings-label-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
    }

    .settings-label {
      font-size: 11px;
      font-weight: 600;
      color: var(--vscode-foreground);
    }

    .settings-hint {
      font-size: 10.5px;
      line-height: 1.4;
      color: var(--wesai-subtle);
    }

    .settings-link-btn {
      padding: 1px 4px;
      border: none;
      border-radius: 3px;
      background: transparent;
      color: var(--vscode-textLink-foreground, var(--wesai-accent));
      font-family: inherit;
      font-size: 10.5px;
      cursor: pointer;
    }

    .settings-link-btn:hover {
      text-decoration: underline;
    }

    .settings-textarea {
      width: 100%;
      min-height: 54px;
      max-height: 130px;
      resize: vertical;
      border: 1px solid var(--vscode-input-border, var(--wesai-border));
      border-radius: 6px;
      background: var(--vscode-input-background);
      color: var(--vscode-input-foreground, var(--vscode-foreground));
      font-family: inherit;
      font-size: 11.5px;
      line-height: 1.45;
      padding: 6px 8px;
    }

    .settings-textarea.mono {
      min-height: 44px;
      font-family: var(--vscode-editor-font-family, monospace);
      font-size: 11px;
    }

    .settings-textarea::placeholder {
      color: var(--vscode-input-placeholderForeground, var(--wesai-subtle));
    }

    .settings-actions {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding-top: 2px;
    }

    .settings-actions-left {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .settings-btn {
      height: 25px;
      padding: 0 10px;
      border: none;
      border-radius: 5px;
      background: var(--wesai-brand);
      color: #020202;
      font-family: inherit;
      font-size: 11px;
      font-weight: 600;
      cursor: pointer;
      white-space: nowrap;
      transition: background 140ms ease;
    }

    .settings-btn:hover {
      background: var(--wesai-brand-alt);
    }

    .settings-btn.secondary {
      border: 1px solid var(--wesai-border);
      background: var(--vscode-button-secondaryBackground, transparent);
      color: var(--vscode-button-secondaryForeground, var(--vscode-foreground));
      font-weight: 500;
    }

    .settings-btn.secondary:hover {
      background: var(--vscode-button-secondaryHoverBackground, var(--wesai-hover));
    }

    .settings-saved {
      font-size: 11px;
      color: var(--wesai-accent);
      opacity: 0;
      transition: opacity 160ms ease;
    }

    .settings-saved.visible {
      opacity: 1;
    }

    .settings-account-card {
      display: flex;
      flex-direction: column;
      gap: 7px;
      padding: 8px 9px;
      border-radius: 6px;
      border: 1px solid var(--wesai-border);
      background: var(--wesai-surface);
    }

    .settings-account-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      min-width: 0;
    }

    .settings-account-meta {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
    }

    .settings-account-email {
      font-size: 11.5px;
      font-weight: 600;
      color: var(--vscode-foreground);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .settings-account-stats {
      font-size: 10.5px;
      color: var(--wesai-subtle);
    }

    .settings-account-actions {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
    }

    .empty-auth-card {
      width: 100%;
      max-width: 280px;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 8px;
      padding: 10px 12px;
      border-radius: 8px;
      border: 1px solid var(--wesai-border);
      background: var(--wesai-surface);
    }

    .empty-auth-card[hidden],
    .settings-account-row[hidden],
    .settings-account-meta[hidden],
    .project-picker[hidden],
    .icon-btn[hidden],
    .quota-wrap[hidden] {
      display: none;
    }

    .quota-wrap {
      display: flex;
      flex-direction: column;
      gap: 4px;
      margin-top: 4px;
    }

    .quota-track {
      height: 4px;
      width: 100%;
      border-radius: 999px;
      background: rgba(128, 128, 128, 0.22);
      overflow: hidden;
    }

    .quota-fill {
      height: 100%;
      border-radius: 999px;
      background: var(--wesai-accent);
      transition: width 160ms ease;
    }

    .history-list {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .history-item-btn {
      width: 100%;
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 2px;
      padding: 6px 8px;
      border-radius: 6px;
      border: 1px solid var(--wesai-border);
      background: transparent;
      color: var(--vscode-foreground);
      font-family: inherit;
      text-align: left;
      cursor: pointer;
      transition: background 140ms ease, border-color 140ms ease;
    }

    .history-item-btn:hover,
    .history-item-btn:focus-visible {
      background: var(--wesai-hover);
      outline: none;
      border-color: var(--vscode-focusBorder, var(--wesai-accent));
    }

    .history-item-btn.active {
      border-color: var(--wesai-accent);
      background: var(--wesai-surface);
    }

    .history-item-title {
      width: 100%;
      font-size: 11.5px;
      font-weight: 500;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .history-item-meta {
      font-size: 10.5px;
      color: var(--wesai-subtle);
    }

    .empty-auth-text {
      font-size: 11px;
      line-height: 1.45;
      color: var(--wesai-subtle);
    }

    /* Message Stream */
    .messages {
      flex: 1;
      overflow-y: auto;
      overflow-x: hidden;
      padding: 14px 12px;
      display: flex;
      flex-direction: column;
      gap: 16px;
      scroll-behavior: smooth;
    }

    /* Empty State */
    .empty-state {
      margin: auto 0;
      padding: 18px 6px;
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
      gap: 12px;
    }

    .empty-logo {
      width: 40px;
      height: 40px;
      border-radius: 10px;
      object-fit: cover;
    }

    .empty-title {
      margin: 0;
      font-size: 15px;
      font-weight: 600;
      letter-spacing: -0.01em;
    }

    .empty-sub {
      margin: -6px 0 0;
      max-width: 240px;
      font-size: 12px;
      line-height: 1.5;
      color: var(--wesai-subtle);
    }

    .starter-list {
      width: 100%;
      max-width: 280px;
      display: flex;
      flex-direction: column;
      gap: 6px;
      margin-top: 4px;
    }

    .starter-btn {
      width: 100%;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 8px 11px;
      border-radius: 7px;
      border: 1px solid var(--wesai-border);
      background: transparent;
      color: var(--vscode-foreground);
      font-family: inherit;
      font-size: 12px;
      text-align: left;
      cursor: pointer;
      transition: background 140ms ease, border-color 140ms ease;
    }

    .starter-btn:hover {
      background: var(--wesai-hover);
      border-color: var(--vscode-focusBorder, var(--wesai-accent));
    }

    .starter-btn svg {
      width: 12px;
      height: 12px;
      color: var(--wesai-subtle);
      flex-shrink: 0;
    }

    .shortcut-hint {
      font-size: 11px;
      color: var(--wesai-subtle);
      margin-top: 4px;
    }

    kbd {
      font-family: var(--vscode-editor-font-family, monospace);
      font-size: 10px;
      padding: 1px 5px;
      border-radius: 3px;
      border: 1px solid var(--wesai-border);
      background: var(--wesai-surface);
    }

    /* Messages */
    .msg {
      display: flex;
      flex-direction: column;
      gap: 6px;
      word-break: break-word;
    }

    .msg.user {
      padding: 9px 11px;
      border-radius: var(--wesai-radius);
      background: var(--wesai-surface);
      border: 1px solid var(--wesai-border);
    }

    .msg.model {
      padding: 0 2px;
    }

    .msg-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      min-height: 18px;
    }

    .msg-author {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 11px;
      font-weight: 600;
      color: var(--vscode-foreground);
      min-width: 0;
    }

    .msg-meta {
      font-size: 11px;
      font-weight: 400;
      color: var(--wesai-subtle);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .msg-context {
      font-size: 11px;
      color: var(--wesai-subtle);
      font-family: var(--vscode-editor-font-family, monospace);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .msg-actions {
      display: flex;
      align-items: center;
      gap: 2px;
      opacity: 0;
      transition: opacity 140ms ease;
    }

    .msg.model:hover .msg-actions,
    .msg.model:focus-within .msg-actions {
      opacity: 1;
    }

    .msg-action-btn {
      padding: 2px 6px;
      border: none;
      border-radius: 4px;
      background: transparent;
      color: var(--wesai-subtle);
      font-family: inherit;
      font-size: 11px;
      cursor: pointer;
      white-space: nowrap;
      transition: background 140ms ease, color 140ms ease;
    }

    .msg-action-btn:hover {
      background: var(--wesai-hover);
      color: var(--vscode-foreground);
    }

    /* Markdown Typography */
    .msg-body {
      font-size: 12.5px;
      line-height: 1.55;
      color: var(--vscode-foreground);
    }

    .msg.user .msg-body {
      white-space: pre-wrap;
    }

    .msg.user .msg-body.collapsible {
      position: relative;
      max-height: 112px;
      overflow: hidden;
    }

    .msg.user .msg-body.collapsible::after {
      content: '';
      position: absolute;
      left: 0;
      right: 0;
      bottom: 0;
      height: 36px;
      background: linear-gradient(to bottom, transparent, var(--wesai-surface));
      pointer-events: none;
    }

    .msg.user .msg-body.collapsible.expanded {
      max-height: 480px;
      overflow-y: auto;
    }

    .msg.user .msg-body.collapsible.expanded::after {
      display: none;
    }

    .msg-collapse-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding-top: 2px;
    }

    .msg-collapse-btn {
      padding: 2px 7px;
      border: 1px solid var(--wesai-border);
      border-radius: 5px;
      background: transparent;
      color: var(--wesai-subtle);
      font-family: inherit;
      font-size: 10.5px;
      cursor: pointer;
      white-space: nowrap;
      transition: background 140ms ease, color 140ms ease, border-color 140ms ease;
    }

    .msg-collapse-btn:hover {
      background: var(--wesai-hover);
      color: var(--vscode-foreground);
    }

    .msg-body p {
      margin: 0 0 8px;
    }

    .msg-body p:last-child {
      margin-bottom: 0;
    }

    .msg-body h1,
    .msg-body h2,
    .msg-body h3 {
      margin: 12px 0 6px;
      font-weight: 600;
      letter-spacing: -0.01em;
      line-height: 1.3;
    }

    .msg-body h1 { font-size: 14.5px; }
    .msg-body h2 { font-size: 13.5px; }
    .msg-body h3 { font-size: 12.5px; }

    .msg-body h1:first-child,
    .msg-body h2:first-child,
    .msg-body h3:first-child {
      margin-top: 0;
    }

    .msg-body ul,
    .msg-body ol {
      margin: 0 0 8px;
      padding-left: 18px;
    }

    .msg-body li {
      margin: 3px 0;
    }

    .msg-body blockquote {
      margin: 6px 0;
      padding: 6px 10px;
      border-radius: 5px;
      background: var(--wesai-hover);
      color: var(--wesai-subtle);
      font-style: italic;
    }

    .msg-body code.inline {
      font-family: var(--vscode-editor-font-family, monospace);
      font-size: 11.5px;
      padding: 1px 4px;
      border-radius: 4px;
      background: var(--wesai-code-bg);
    }

    .msg-body a {
      color: var(--vscode-textLink-foreground, var(--wesai-accent));
      text-decoration: none;
    }

    .msg-body a:hover {
      text-decoration: underline;
    }

    /* Code Blocks */
    .code-wrap {
      margin: 8px 0;
      border: 1px solid var(--wesai-border);
      border-radius: 7px;
      overflow: hidden;
      background: var(--wesai-code-bg);
    }

    .code-wrap:last-child {
      margin-bottom: 0;
    }

    .code-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      padding: 4px 8px;
      border-bottom: 1px solid var(--wesai-border);
      font-size: 11px;
      color: var(--wesai-subtle);
      font-family: var(--vscode-editor-font-family, monospace);
    }

    .code-actions {
      display: flex;
      align-items: center;
      gap: 2px;
      font-family: var(--vscode-font-family, system-ui, sans-serif);
    }

    .code-action-btn {
      padding: 2px 6px;
      border: none;
      border-radius: 4px;
      background: transparent;
      color: var(--wesai-subtle);
      font-size: 11px;
      cursor: pointer;
      white-space: nowrap;
      transition: background 140ms ease, color 140ms ease;
    }

    .code-action-btn:hover {
      background: var(--wesai-hover);
      color: var(--vscode-foreground);
    }

    .code-pre {
      margin: 0;
      padding: 9px 10px;
      overflow-x: auto;
      font-family: var(--vscode-editor-font-family, monospace);
      font-size: 11.5px;
      line-height: 1.5;
      white-space: pre;
      tab-size: 2;
    }

    /* Live Waiting State */
    .typing-row {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 12px;
      color: var(--wesai-subtle);
    }

    .typing-dots {
      display: inline-flex;
      align-items: center;
      gap: 3px;
    }

    .typing-dots span {
      width: 4px;
      height: 4px;
      border-radius: 50%;
      background: var(--wesai-accent);
      opacity: 0.35;
      animation: wesaiPulse 1.1s infinite ease-in-out;
    }

    .typing-dots span:nth-child(2) { animation-delay: 160ms; }
    .typing-dots span:nth-child(3) { animation-delay: 320ms; }

    @keyframes wesaiPulse {
      0%, 80%, 100% { opacity: 0.25; transform: translateY(0); }
      40% { opacity: 1; transform: translateY(-2px); }
    }

    /* Error Banner */
    .error-banner {
      display: flex;
      flex-direction: column;
      gap: 8px;
      padding: 10px 11px;
      border-radius: var(--wesai-radius);
      border: 1px solid var(--vscode-inputValidation-errorBorder, #e11d48);
      background: var(--vscode-inputValidation-errorBackground, rgba(225, 29, 72, 0.1));
      font-size: 12px;
      line-height: 1.45;
    }

    .error-actions {
      display: flex;
      gap: 6px;
    }

    .chip-btn {
      padding: 3px 9px;
      border-radius: 5px;
      border: 1px solid var(--wesai-border);
      background: var(--vscode-button-secondaryBackground, transparent);
      color: var(--vscode-button-secondaryForeground, var(--vscode-foreground));
      font-family: inherit;
      font-size: 11px;
      cursor: pointer;
      white-space: nowrap;
    }

    .chip-btn:hover {
      background: var(--vscode-button-secondaryHoverBackground, var(--wesai-hover));
    }

    /* Status Line */
    .status-line {
      font-size: 11px;
      color: var(--wesai-subtle);
      padding: 0 12px 4px;
      min-height: 0;
      flex-shrink: 0;
    }

    .status-line:empty {
      display: none;
    }

    /* Context Usage Meter (Copilot / Trae style) */
    .context-meter {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 4px 12px 6px;
      font-size: 10.5px;
      color: var(--wesai-subtle);
      flex-shrink: 0;
    }

    .context-meter[hidden] {
      display: none;
    }

    .context-meter-track {
      flex: 1;
      height: 4px;
      border-radius: 999px;
      background: var(--wesai-surface);
      border: 1px solid var(--wesai-border);
      overflow: hidden;
      min-width: 48px;
    }

    .context-meter-fill {
      height: 100%;
      width: 0%;
      border-radius: 999px;
      background: var(--wesai-brand);
      transition: width 180ms ease, background-color 180ms ease;
    }

    .context-meter.warn .context-meter-fill {
      background: var(--vscode-editorWarning-foreground, #cca700);
    }

    .context-meter.high .context-meter-fill {
      background: var(--vscode-editorError-foreground, #f14c4c);
    }

    .context-meter-label {
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .context-meter.warn .context-meter-label {
      color: var(--vscode-editorWarning-foreground, #cca700);
      font-weight: 500;
    }

    .context-meter.high .context-meter-label {
      color: var(--vscode-editorError-foreground, #f14c4c);
      font-weight: 600;
    }

    .compact-btn {
      border: 1px solid var(--wesai-border);
      background: transparent;
      color: var(--vscode-foreground);
      font-family: inherit;
      font-size: 10.5px;
      padding: 2px 7px;
      border-radius: 5px;
      cursor: pointer;
      white-space: nowrap;
      flex-shrink: 0;
    }

    .compact-btn:hover:not(:disabled) {
      background: var(--wesai-hover);
    }

    .compact-btn.suggest {
      border-color: var(--vscode-editorWarning-foreground, #cca700);
      color: var(--vscode-editorWarning-foreground, #cca700);
    }

    .compact-btn.urgent {
      border-color: var(--vscode-editorError-foreground, #f14c4c);
      color: var(--vscode-editorError-foreground, #f14c4c);
    }

    /* Pending Changes Review Bar (Copilot Agent style) */
    .pending-bar {
      margin: 0 10px 6px;
      border-radius: var(--wesai-radius);
      border: 1px solid rgba(52, 211, 153, 0.34);
      background: var(--vscode-sideBar-background, rgba(18, 18, 18, 0.92));
      overflow: hidden;
      flex-shrink: 0;
    }

    .pending-bar[hidden] {
      display: none;
    }

    .pending-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      padding: 6px 8px;
      border-bottom: 1px solid var(--wesai-border);
    }

    .pending-summary {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      min-width: 0;
      font-size: 11px;
      font-weight: 600;
      color: var(--vscode-foreground);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .pending-head-actions {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      flex-shrink: 0;
    }

    .pending-btn {
      border: 1px solid var(--wesai-border);
      background: transparent;
      color: var(--vscode-foreground);
      font-family: inherit;
      font-size: 10.5px;
      font-weight: 600;
      padding: 2px 7px;
      border-radius: 5px;
      cursor: pointer;
      white-space: nowrap;
      transition: background 120ms ease, border-color 120ms ease, color 120ms ease;
    }

    .pending-btn:hover {
      background: var(--wesai-hover);
    }

    .pending-btn.apply {
      background: var(--wesai-brand);
      border-color: var(--wesai-brand);
      color: #020202;
    }

    .pending-btn.apply:hover {
      background: var(--wesai-brand-alt);
      border-color: var(--wesai-brand-alt);
    }

    .pending-btn.reject {
      color: var(--wesai-subtle);
    }

    .pending-btn.reject:hover {
      border-color: rgba(244, 63, 94, 0.5);
      color: #fb7185;
      background: rgba(244, 63, 94, 0.1);
    }

    /* Command Approval Bar */
    .command-bar {
      margin: 0 10px 6px;
      border-radius: var(--wesai-radius);
      border: 1px solid rgba(34, 211, 238, 0.42);
      background: var(--vscode-sideBar-background, rgba(18, 18, 18, 0.94));
      overflow: hidden;
      flex-shrink: 0;
    }

    .command-bar.high-risk {
      border-color: rgba(245, 158, 11, 0.65);
    }

    .command-bar[hidden] {
      display: none;
    }

    .command-body {
      padding: 6px 8px;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .command-code {
      margin: 0;
      padding: 5px 7px;
      border-radius: 5px;
      border: 1px solid var(--wesai-border);
      background: rgba(0, 0, 0, 0.28);
      color: var(--vscode-foreground);
      font-family: var(--vscode-editor-font-family, monospace);
      font-size: 11px;
      line-height: 1.4;
      white-space: pre-wrap;
      word-break: break-word;
      max-height: 72px;
      overflow-y: auto;
    }

    .command-meta {
      font-size: 10.5px;
      color: var(--wesai-subtle);
    }

    .command-bar.high-risk .command-meta {
      color: #fbbf24;
    }

    .pending-list {
      max-height: 140px;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
    }

    .pending-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      padding: 5px 8px;
      border-top: 1px solid rgba(128, 128, 128, 0.12);
    }

    .pending-row:first-child {
      border-top: none;
    }

    .pending-file-btn {
      flex: 1;
      min-width: 0;
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 0;
      border: none;
      background: transparent;
      color: var(--vscode-foreground);
      font-family: var(--vscode-editor-font-family, monospace);
      font-size: 11px;
      text-align: left;
      cursor: pointer;
    }

    .pending-file-btn:hover .pending-file-name {
      color: var(--wesai-brand);
      text-decoration: underline;
    }

    .pending-file-name {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .pending-new-tag {
      font-size: 9.5px;
      font-weight: 700;
      color: var(--wesai-brand);
      flex-shrink: 0;
      letter-spacing: 0.03em;
    }

    .diff-stat-add {
      color: var(--wesai-brand);
      font-family: var(--vscode-editor-font-family, monospace);
      font-size: 10.5px;
      font-variant-numeric: tabular-nums;
      flex-shrink: 0;
    }

    .diff-stat-del {
      color: #fb7185;
      font-family: var(--vscode-editor-font-family, monospace);
      font-size: 10.5px;
      font-variant-numeric: tabular-nums;
      flex-shrink: 0;
    }

    .pending-row-actions {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      flex-shrink: 0;
    }

    .compact-btn:disabled {
      opacity: 0.45;
      cursor: default;
    }

    .compacted-divider {
      text-align: center;
      font-size: 10.5px;
      color: var(--wesai-subtle);
      border: 1px dashed var(--wesai-border);
      border-radius: 6px;
      padding: 4px 8px;
      margin: 4px 0;
      background: var(--wesai-surface);
    }

    .tool-trace {
      margin-bottom: 8px;
      border: 1px solid var(--wesai-border);
      border-radius: 6px;
      background: var(--wesai-surface);
      font-size: 11px;
      color: var(--wesai-subtle);
      overflow: hidden;
    }

    .tool-trace summary {
      cursor: pointer;
      padding: 4px 8px;
      font-weight: 500;
      user-select: none;
    }

    .tool-trace-list {
      border-top: 1px solid var(--wesai-border);
      padding: 4px 8px;
      display: flex;
      flex-direction: column;
      gap: 2px;
      max-height: 220px;
      overflow-y: auto;
      font-family: var(--vscode-editor-font-family, monospace);
      font-size: 10.5px;
      word-break: break-word;
    }

    /* Interactive Choice Cards */
    .choice-group {
      margin: 10px 0;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .choice-card {
      border: 1px solid var(--wesai-border);
      border-radius: 8px;
      background: var(--wesai-surface);
      padding: 8px 9px;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .choice-question {
      font-size: 12px;
      font-weight: 600;
      line-height: 1.4;
      color: var(--vscode-foreground);
    }

    .choice-num {
      color: var(--wesai-brand);
      margin-right: 4px;
      font-variant-numeric: tabular-nums;
    }

    .choice-options {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .choice-option {
      width: 100%;
      text-align: left;
      display: flex;
      align-items: flex-start;
      gap: 8px;
      padding: 6px 8px;
      border-radius: 6px;
      border: 1px solid var(--wesai-border);
      background: transparent;
      color: var(--vscode-foreground);
      font-family: inherit;
      font-size: 11.5px;
      line-height: 1.4;
      cursor: pointer;
      transition: background 120ms ease, border-color 120ms ease;
    }

    .choice-option:hover {
      background: var(--wesai-hover);
    }

    .choice-option:focus-visible {
      outline: 2px solid var(--wesai-brand);
      outline-offset: 1px;
    }

    .choice-option.recommended {
      border-color: rgba(52, 211, 153, 0.5);
      background: rgba(52, 211, 153, 0.08);
    }

    .choice-option.recommended:hover {
      background: rgba(52, 211, 153, 0.14);
    }

    .choice-option.selected {
      border-color: var(--wesai-brand);
      background: rgba(52, 211, 153, 0.18);
    }

    .choice-key {
      flex-shrink: 0;
      width: 18px;
      height: 18px;
      border-radius: 4px;
      border: 1px solid var(--wesai-border);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-size: 10.5px;
      font-weight: 600;
      color: var(--wesai-subtle);
      margin-top: 1px;
    }

    .choice-option.recommended .choice-key {
      border-color: rgba(52, 211, 153, 0.65);
      color: var(--wesai-brand);
    }

    .choice-option.selected .choice-key {
      border-color: var(--wesai-brand);
      background: var(--wesai-brand);
      color: #020202;
    }

    .choice-label-wrap {
      flex: 1;
      min-width: 0;
      display: block;
    }

    .choice-option code.inline,
    .choice-question code.inline {
      font-size: 10.5px;
      padding: 0.5px 4px;
    }

    .choice-rec-tag {
      flex-shrink: 0;
      margin-left: auto;
      padding-left: 6px;
      margin-top: 2px;
      align-self: flex-start;
      font-size: 10px;
      font-weight: 600;
      color: var(--wesai-brand);
      letter-spacing: 0.01em;
      white-space: nowrap;
    }

    .choice-actions {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
      padding-top: 2px;
    }

    .choice-preview {
      font-size: 10.5px;
      color: var(--wesai-subtle);
      font-family: var(--vscode-editor-font-family, monospace);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      min-width: 0;
    }

    .choice-btn-row {
      display: flex;
      flex-wrap: wrap;
      justify-content: flex-end;
      align-items: center;
      gap: 6px;
      margin-left: auto;
    }

    .choice-btn-autopilot {
      padding: 4px 8px;
      border-radius: 5px;
      border: 1px solid rgba(34, 211, 238, 0.45);
      background: rgba(34, 211, 238, 0.1);
      color: var(--wesai-brand-alt);
      font-family: inherit;
      font-size: 11px;
      font-weight: 600;
      cursor: pointer;
    }

    .choice-btn-autopilot:hover {
      background: rgba(34, 211, 238, 0.2);
    }

    .choice-btn-secondary {
      padding: 4px 8px;
      border-radius: 5px;
      border: 1px solid rgba(52, 211, 153, 0.45);
      background: transparent;
      color: var(--wesai-brand);
      font-family: inherit;
      font-size: 11px;
      font-weight: 500;
      cursor: pointer;
      white-space: nowrap;
    }

    .choice-btn-secondary:hover:not(:disabled) {
      background: rgba(52, 211, 153, 0.12);
    }

    .choice-btn-primary {
      padding: 4px 10px;
      border-radius: 5px;
      border: 1px solid var(--wesai-brand);
      background: var(--wesai-brand);
      color: #020202;
      font-family: inherit;
      font-size: 11px;
      font-weight: 600;
      cursor: pointer;
      white-space: nowrap;
    }

    .choice-btn-primary:hover:not(:disabled) {
      background: var(--wesai-brand-alt);
      border-color: var(--wesai-brand-alt);
    }

    .choice-btn-primary:disabled,
    .choice-btn-secondary:disabled {
      opacity: 0.45;
      cursor: default;
    }

    .settings-checkbox-row {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 12px;
      color: var(--vscode-foreground);
      cursor: pointer;
    }

    /* Composer */
    .composer-wrap {
      position: relative;
      padding: 8px 10px 10px;
      border-top: 1px solid var(--wesai-border);
      flex-shrink: 0;
    }

    .slash-menu {
      position: absolute;
      left: 10px;
      right: 10px;
      bottom: calc(100% - 4px);
      z-index: 40;
      display: flex;
      flex-direction: column;
      border-radius: var(--wesai-radius);
      border: 1px solid rgba(52, 211, 153, 0.36);
      background: var(--vscode-sideBar-background, #121212);
      box-shadow: 0 10px 26px rgba(0, 0, 0, 0.45);
      overflow: hidden;
      max-height: 220px;
      overflow-y: auto;
    }

    .slash-menu[hidden] {
      display: none;
    }

    .slash-item {
      display: flex;
      align-items: baseline;
      gap: 8px;
      width: 100%;
      padding: 7px 10px;
      border: none;
      border-top: 1px solid rgba(128, 128, 128, 0.12);
      background: transparent;
      color: var(--vscode-foreground);
      font-family: inherit;
      font-size: 11.5px;
      text-align: left;
      cursor: pointer;
    }

    .slash-item:first-child {
      border-top: none;
    }

    .slash-item:hover,
    .slash-item.active {
      background: rgba(52, 211, 153, 0.14);
    }

    .slash-item-cmd {
      font-family: var(--vscode-editor-font-family, monospace);
      font-weight: 700;
      color: var(--wesai-brand);
      flex-shrink: 0;
    }

    .slash-item-desc {
      color: var(--wesai-subtle);
      font-size: 11px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .composer {
      display: flex;
      flex-direction: column;
      border-radius: var(--wesai-radius);
      border: 1px solid var(--vscode-input-border, var(--wesai-border));
      background: var(--wesai-surface);
      transition: border-color 140ms ease;
    }

    .composer:focus-within {
      border-color: var(--vscode-focusBorder, var(--wesai-accent));
    }

    .context-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      padding: 6px 8px 4px;
      border-bottom: 1px solid var(--wesai-border);
    }

    .context-toggle {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      flex: 1;
      min-width: 0;
      font-size: 11px;
      color: var(--wesai-subtle);
      cursor: pointer;
      user-select: none;
    }

    .context-toggle input {
      margin: 0;
      accent-color: var(--wesai-accent);
      cursor: pointer;
      flex-shrink: 0;
    }

    .context-toggle span {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-family: var(--vscode-editor-font-family, monospace);
      font-size: 10.5px;
    }

    .context-toggle.active span {
      color: var(--vscode-foreground);
    }

    .context-toggle.excluded {
      cursor: not-allowed;
    }

    .context-toggle.excluded input {
      cursor: not-allowed;
    }

    .context-toggle.excluded span {
      color: var(--vscode-editorWarning-foreground, #f59e0b);
    }

    .tabs-picker-btn {
      flex-shrink: 0;
      padding: 2px 7px;
      border-radius: 5px;
      border: 1px solid var(--wesai-border);
      background: transparent;
      color: var(--wesai-subtle);
      font-family: inherit;
      font-size: 10.5px;
      font-weight: 500;
      cursor: pointer;
      white-space: nowrap;
      transition: border-color 140ms ease, color 140ms ease, background 140ms ease;
    }

    .tabs-picker-btn:hover:not(:disabled) {
      border-color: var(--vscode-focusBorder, var(--wesai-accent));
      color: var(--vscode-foreground);
      background: var(--wesai-hover);
    }

    .tabs-picker-btn.has-selection {
      border-color: var(--wesai-accent);
      color: var(--wesai-accent);
      background: rgba(20, 184, 166, 0.1);
    }

    .tabs-picker-btn:disabled {
      opacity: 0.45;
      cursor: not-allowed;
    }

    .tabs-panel {
      border-bottom: 1px solid var(--wesai-border);
      background: var(--vscode-sideBar-background, rgba(0, 0, 0, 0.12));
      display: flex;
      flex-direction: column;
    }

    .tabs-panel[hidden] {
      display: none;
    }

    .tabs-panel-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 5px 8px 3px;
    }

    .tabs-panel-title {
      font-size: 10.5px;
      font-weight: 600;
      color: var(--wesai-subtle);
      letter-spacing: 0.02em;
    }

    .tabs-panel-actions {
      display: inline-flex;
      align-items: center;
      gap: 8px;
    }

    .tabs-panel-list {
      max-height: 148px;
      overflow-y: auto;
      padding: 2px 6px 6px;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }

    .tab-option {
      display: flex;
      align-items: center;
      gap: 6px;
      padding: 4px 6px;
      border-radius: 5px;
      cursor: pointer;
      user-select: none;
      font-size: 11px;
      color: var(--vscode-foreground);
    }

    .tab-option:hover {
      background: var(--wesai-hover);
    }

    .tab-option input {
      margin: 0;
      accent-color: var(--wesai-accent);
      cursor: pointer;
      flex-shrink: 0;
    }

    .tab-option.excluded {
      cursor: not-allowed;
      opacity: 0.78;
      color: var(--vscode-editorWarning-foreground, #f59e0b);
    }

    .tab-option.excluded input {
      cursor: not-allowed;
    }

    .tab-option-name {
      flex: 1;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-family: var(--vscode-editor-font-family, monospace);
      font-size: 10.5px;
    }

    .tab-option-meta {
      flex-shrink: 0;
      font-size: 10px;
      color: var(--wesai-subtle);
    }

    .composer textarea {
      width: 100%;
      min-height: 46px;
      max-height: 180px;
      resize: none;
      border: none;
      outline: none;
      background: transparent;
      color: var(--vscode-input-foreground, var(--vscode-foreground));
      font-family: inherit;
      font-size: 12.5px;
      line-height: 1.45;
      padding: 8px 9px 6px;
      overflow-y: auto;
    }

    .composer textarea::placeholder {
      color: var(--vscode-input-placeholderForeground, var(--wesai-subtle));
    }

    .composer-footer {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      padding: 4px 7px 7px;
      flex-wrap: wrap;
    }

    .footer-controls {
      display: flex;
      align-items: center;
      gap: 5px;
      min-width: 0;
      flex: 1;
    }

    /* Accessible Theme-Aware Mode & Project Dropdowns */
    .mode-picker,
    .project-picker {
      position: relative;
      display: inline-flex;
      align-items: center;
      min-width: 0;
    }

    .mode-trigger {
      display: inline-flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      min-width: 78px;
      height: 26px;
      padding: 0 8px;
      border: 1px solid var(--vscode-dropdown-border, var(--wesai-border));
      border-radius: 5px;
      background: var(--vscode-dropdown-background, var(--wesai-surface));
      color: var(--vscode-dropdown-foreground, var(--vscode-foreground));
      font-family: inherit;
      font-size: 11px;
      font-weight: 500;
      cursor: pointer;
      white-space: nowrap;
      transition: border-color 140ms ease, background 140ms ease;
    }

    .project-trigger {
      max-width: 132px;
      min-width: 0;
    }

    .project-trigger-label {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .mode-trigger:hover,
    .mode-trigger[aria-expanded="true"] {
      border-color: var(--vscode-focusBorder, var(--wesai-accent));
    }

    .mode-chevron {
      width: 12px;
      height: 12px;
      color: var(--wesai-subtle);
      flex-shrink: 0;
      transition: transform 140ms ease;
    }

    .mode-trigger[aria-expanded="true"] .mode-chevron {
      transform: rotate(180deg);
    }

    .mode-menu {
      position: absolute;
      left: 0;
      bottom: calc(100% + 6px);
      min-width: 176px;
      max-width: 240px;
      max-height: 220px;
      overflow-y: auto;
      padding: 4px;
      border-radius: 7px;
      border: 1px solid var(--vscode-dropdown-border, var(--vscode-menu-border, var(--wesai-border)));
      background: var(--vscode-dropdown-background, var(--vscode-menu-background, var(--vscode-editorWidget-background, #252526)));
      color: var(--vscode-dropdown-foreground, var(--vscode-menu-foreground, var(--vscode-foreground)));
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.36);
      z-index: 40;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }

    .mode-menu[hidden] {
      display: none;
    }

    .mode-option {
      width: 100%;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 6px 8px;
      border: none;
      border-radius: 5px;
      background: transparent;
      color: inherit;
      font-family: inherit;
      font-size: 11.5px;
      text-align: left;
      cursor: pointer;
      white-space: nowrap;
    }

    .mode-option:hover,
    .mode-option:focus-visible {
      background: var(--vscode-list-hoverBackground, rgba(128, 128, 128, 0.18));
      outline: none;
    }

    .mode-option[aria-selected="true"] {
      background: var(--vscode-list-activeSelectionBackground, var(--vscode-button-background, #094771));
      color: var(--vscode-list-activeSelectionForeground, var(--vscode-button-foreground, #ffffff));
      font-weight: 600;
    }

    .mode-option-hint {
      font-size: 10.5px;
      opacity: 0.72;
      font-weight: 400;
    }

    .mode-option[aria-selected="true"] .mode-option-hint {
      opacity: 0.9;
    }

    .send-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 5px;
      height: 26px;
      padding: 0 10px;
      border: none;
      border-radius: 5px;
      background: var(--wesai-brand);
      color: #020202;
      font-family: inherit;
      font-size: 11.5px;
      font-weight: 600;
      cursor: pointer;
      white-space: nowrap;
      transition: opacity 140ms ease, background 140ms ease;
    }

    .send-btn:hover:not(:disabled) {
      background: var(--wesai-brand-alt);
    }

    .send-btn:disabled {
      opacity: 0.45;
      cursor: not-allowed;
    }

    .send-btn.stop {
      background: var(--vscode-button-secondaryBackground, rgba(128, 128, 128, 0.25));
      color: var(--vscode-button-secondaryForeground, var(--vscode-foreground));
    }

    @media (prefers-reduced-motion: reduce) {
      .typing-dots span { animation: none; opacity: 0.7; }
      .messages { scroll-behavior: auto; }
      * { transition: none !important; }
    }
  </style>
</head>
<body>
  <header class="topbar">
    <div class="brand">
      <img class="brand-icon" src="${iconUri}" alt="WesAI" />
      <div class="brand-meta">
        <span class="brand-name">WesAI</span>
        <span class="host-label" id="hostLabel">Connecting</span>
      </div>
    </div>
    <div class="toolbar-actions">
      <button type="button" class="icon-btn" id="btnAccount" title="Sign in with Google" aria-label="Google Firebase Account">
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round">
          <circle cx="8" cy="5.4" r="2.6"/>
          <path d="M3 13.5c.7-2.2 2.6-3.4 5-3.4s4.3 1.2 5 3.4"/>
        </svg>
      </button>
      <button type="button" class="icon-btn" id="btnServer" title="Set Server URL" aria-label="Set Server URL">
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round">
          <circle cx="8" cy="8" r="6"/>
          <path d="M2 8h12M8 2a9 9 0 0 1 0 12M8 2a9 9 0 0 0 0 12"/>
        </svg>
      </button>
      <button type="button" class="icon-btn" id="btnToken" title="Set API Key" aria-label="Set API Key">
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round">
          <circle cx="5.5" cy="8.5" r="2.8"/>
          <path d="M8.3 8.5H14M11.5 8.5v2M13.5 8.5v1.6"/>
        </svg>
      </button>
      <button type="button" class="icon-btn" id="btnHistory" title="Cloud Chat History" aria-label="Cloud Chat History" aria-expanded="false" aria-controls="historyPanel" hidden>
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round">
          <circle cx="8" cy="8" r="5.8"/>
          <path d="M8 4.8v3.4l2.2 1.3"/>
        </svg>
      </button>
      <button type="button" class="icon-btn" id="btnOpenWeb" title="Open in WesAI Web" aria-label="Open in WesAI Web">
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round">
          <path d="M6.5 3.5H3.8a1.3 1.3 0 0 0-1.3 1.3v7.4a1.3 1.3 0 0 0 1.3 1.3h7.4a1.3 1.3 0 0 0 1.3-1.3V9.5"/>
          <path d="M9.5 2.5h4v4M13.3 2.7L7.5 8.5"/>
        </svg>
      </button>
      <button type="button" class="icon-btn" id="btnSettings" title="Settings & Additional Instructions" aria-label="Settings & Additional Instructions" aria-expanded="false" aria-controls="settingsPanel">
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round">
          <circle cx="8" cy="8" r="2.2"/>
          <path d="M6.7 2.2h2.6l.35 1.45c.4.14.78.34 1.12.6l1.4-.45 1.3 2.25-1.08 1c.05.31.08.63.08.95s-.03.64-.08.95l1.08 1-1.3 2.25-1.4-.45c-.34.26-.72.46-1.12.6l-.35 1.45H6.7l-.35-1.45a4.6 4.6 0 0 1-1.12-.6l-1.4.45-1.3-2.25 1.08-1A5 5 0 0 1 3.53 8c0-.32.03-.64.08-.95l-1.08-1 1.3-2.25 1.4.45c.34-.26.72-.46 1.12-.6L6.7 2.2z"/>
        </svg>
      </button>
      <button type="button" class="icon-btn" id="btnClear" title="New Chat" aria-label="New Chat">
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round">
          <path d="M8 3v10M3 8h10"/>
        </svg>
      </button>
    </div>
  </header>

  <section class="settings-panel" id="historyPanel" aria-label="Cloud Chat History" hidden>
    <div class="settings-head">
      <span class="settings-title">Cloud Chat History</span>
      <div class="settings-actions-left">
        <button type="button" class="settings-link-btn" id="btnRefreshHistory">Refresh</button>
        <button type="button" class="icon-btn" id="btnCloseHistory" title="Close History" aria-label="Close History">
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
            <path d="M4 4l8 8M12 4l-8 8"/>
          </svg>
        </button>
      </div>
    </div>
    <div class="settings-hint" id="historyEmptyHint">Sign in with Google to view and resume your WesAI chats.</div>
    <div class="history-list" id="historyList"></div>
  </section>

  <section class="settings-panel" id="settingsPanel" aria-label="WesAI Settings" hidden>
    <div class="settings-head">
      <span class="settings-title">Extension Settings</span>
      <button type="button" class="icon-btn" id="btnCloseSettings" title="Close Settings" aria-label="Close Settings">
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
          <path d="M4 4l8 8M12 4l-8 8"/>
        </svg>
      </button>
    </div>
    <div class="settings-account-card" id="settingsAccountCard">
      <div class="settings-account-row" id="accountSignedOutRow">
        <div class="settings-account-meta">
          <span class="settings-account-email">Google / Firebase Account</span>
          <span class="settings-account-stats">Sign in to load your saved Firestore Projects & Memories.</span>
        </div>
        <button type="button" class="settings-btn" id="btnDrawerSignIn">Sign in</button>
      </div>
      <div class="settings-account-meta" id="accountSignedInBox" hidden>
        <span class="settings-account-email" id="accountEmailLabel"></span>
        <span class="settings-account-stats" id="accountStatsLabel">Loading workspace context…</span>
        <div class="quota-wrap" id="accountQuotaWrap" hidden>
          <span class="settings-account-stats" id="accountQuotaLabel"></span>
          <div class="quota-track">
            <div class="quota-fill" id="accountQuotaFill" style="width: 0%"></div>
          </div>
        </div>
        <div class="settings-account-actions">
          <button type="button" class="settings-btn secondary" id="btnRefreshContext">Refresh</button>
          <button type="button" class="settings-btn secondary" id="btnSignOut">Sign Out</button>
        </div>
      </div>
    </div>
    <div class="settings-field">
      <label class="settings-label" for="customInstructionsInput">Additional Instructions</label>
      <textarea
        id="customInstructionsInput"
        class="settings-textarea"
        rows="3"
        maxlength="4000"
        placeholder="e.g. Always use TypeScript strict types and concise explanations…"
      ></textarea>
      <div class="settings-hint">Appended to every WesAI prompt in this editor.</div>
    </div>
    <div class="settings-field">
      <div class="settings-label-row">
        <label class="settings-label" for="excludedPatternsInput">Excluded Active Files</label>
        <button type="button" class="settings-link-btn" id="btnResetPatterns">Reset defaults</button>
      </div>
      <textarea
        id="excludedPatternsInput"
        class="settings-textarea mono"
        rows="2"
        placeholder=".env, .env.*, *.pem, *.key, credentials*, secrets*, id_rsa*, *.p12, *.pfx, *service-account*.json"
      ></textarea>
      <div class="settings-hint">Comma or newline separated globs blocked from auto-attaching and tools.</div>
    </div>
    <div class="settings-field">
      <label class="settings-checkbox-row" for="enableWorkspaceToolsInput">
        <input type="checkbox" id="enableWorkspaceToolsInput" checked />
        <span>Allow Code Tools mode</span>
      </label>
      <div class="settings-hint">Toggle Tools on in the composer to read/search your repo and propose approval-gated diff edits. Chat mode keeps tools off to save tokens.</div>
    </div>
    <div class="settings-field">
      <label class="settings-checkbox-row" for="injectPersonalMemoryInput">
        <input type="checkbox" id="injectPersonalMemoryInput" />
        <span>Include personal Memories</span>
      </label>
      <div class="settings-hint">Off by default so WesAI stays focused on code. Google sign-in still tracks your usage limits.</div>
    </div>
    <div class="settings-field">
      <label class="settings-checkbox-row" for="autoCompactContextInput">
        <input type="checkbox" id="autoCompactContextInput" checked />
        <span>Auto-compact context at 75%</span>
      </label>
      <div class="settings-hint">Summarizes older turns into a short technical brief before hitting your token budget. Suggests manual compact at 50%.</div>
    </div>
    <div class="settings-actions">
      <div class="settings-actions-left">
        <button type="button" class="settings-btn" id="btnSaveSettings">Save</button>
        <span class="settings-saved" id="settingsSavedBadge" aria-live="polite">Saved</span>
      </div>
      <button type="button" class="settings-btn secondary" id="btnOpenVsCodeSettings">VS Code Settings</button>
    </div>
  </section>

  <main class="messages" id="messages">
    <section class="empty-state" id="emptyState">
      <img class="empty-logo" src="${iconUri}" alt="WesAI" />
      <h1 class="empty-title">Ask WesAI</h1>
      <p class="empty-sub">Explain code, refactor selections, or fix diagnostics right beside your editor.</p>
      <div class="empty-auth-card" id="emptyAuthCard">
        <div class="empty-auth-text">Connect Google to sync your saved WesAI Projects, Memories, and profile instructions.</div>
        <button type="button" class="settings-btn" id="btnEmptySignIn">Sign in with Google</button>
      </div>
      <div class="starter-list">
        <button type="button" class="starter-btn" data-action="grillMe">
          <span>Grill me</span>
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3l5 5-5 5"/></svg>
        </button>
      </div>
      <div class="shortcut-hint">Shortcut: <kbd>Alt/Option+Shift+L</kbd> to ask about selection</div>
    </section>
  </main>

  <div class="status-line" id="statusLine"></div>

  <div class="context-meter" id="contextMeter" hidden>
    <div class="context-meter-track" aria-hidden="true">
      <div class="context-meter-fill" id="contextMeterFill"></div>
    </div>
    <span class="context-meter-label" id="contextMeterLabel">0%</span>
    <button
      type="button"
      class="compact-btn"
      id="btnCompactContext"
      title="Summarize older turns into a short technical brief to free context space"
      disabled
    >Compact</button>
  </div>

  <div class="command-bar" id="commandBar" hidden>
    <div class="pending-head">
      <span class="pending-summary" id="commandBarTitle">Run command?</span>
      <div class="pending-head-actions">
        <button type="button" class="pending-btn apply" id="btnApproveCommand">Run</button>
        <button type="button" class="pending-btn reject" id="btnDenyCommand">Deny</button>
      </div>
    </div>
    <div class="command-body">
      <pre class="command-code" id="commandBarCode"></pre>
      <div class="command-meta" id="commandBarMeta"></div>
    </div>
  </div>

  <div class="pending-bar" id="pendingBar" hidden>
    <div class="pending-head">
      <span class="pending-summary" id="pendingSummary">0 files changed</span>
      <div class="pending-head-actions">
        <button type="button" class="pending-btn apply" id="btnApplyAllPending" title="Apply all staged changes to disk">Apply All</button>
        <button type="button" class="pending-btn reject" id="btnRejectAllPending" title="Discard all staged changes">Reject All</button>
      </div>
    </div>
    <div class="pending-list" id="pendingList"></div>
  </div>

  <div class="composer-wrap">
    <div class="slash-menu" id="slashMenu" role="listbox" aria-label="Slash commands" hidden></div>
    <form class="composer" id="composerForm">
      <div class="context-bar">
        <label class="context-toggle" id="contextToggleLabel">
          <input type="checkbox" id="includeEditor" checked />
          <span id="contextFileLabel">No active file</span>
        </label>
        <button
          type="button"
          class="tabs-picker-btn"
          id="btnToolsToggle"
          aria-pressed="false"
          title="Code Tools mode: let WesAI read/search files, diagnostics, and git diff (off by default in Chat mode to save tokens)"
        >Tools: Off</button>
        <button
          type="button"
          class="tabs-picker-btn"
          id="btnTabsPicker"
          aria-expanded="false"
          aria-controls="tabsPanel"
          title="Attach additional open editor tabs to this prompt"
          disabled
        >Tabs (0)</button>
      </div>
      <div class="tabs-panel" id="tabsPanel" hidden>
        <div class="tabs-panel-head">
          <span class="tabs-panel-title" id="tabsPanelTitle">Open Editor Tabs</span>
          <div class="tabs-panel-actions">
            <button type="button" class="settings-link-btn" id="btnSelectAllTabs">All</button>
            <button type="button" class="settings-link-btn" id="btnClearTabs">Clear</button>
            <button type="button" class="settings-link-btn" id="btnCloseTabs">Done</button>
          </div>
        </div>
        <div class="tabs-panel-list" id="tabsList"></div>
      </div>
      <textarea
        id="promptInput"
        rows="2"
        placeholder="Ask anything… or type / for commands"
      ></textarea>
      <div class="composer-footer">
        <div class="footer-controls">
          <div class="mode-picker" id="modePicker">
            <button
              type="button"
              class="mode-trigger"
              id="modeTrigger"
              aria-haspopup="listbox"
              aria-expanded="false"
              aria-controls="modeListbox"
              aria-label="Reasoning mode"
            >
              <span id="modeTriggerLabel">Chat</span>
              <svg class="mode-chevron" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M4 6l4 4 4-4"/>
              </svg>
            </button>
            <div class="mode-menu" id="modeListbox" role="listbox" aria-label="Reasoning mode" hidden>
              <button type="button" class="mode-option" role="option" data-mode="chat" aria-selected="true" tabindex="-1">
                <span>Chat</span>
                <span class="mode-option-hint">Balanced</span>
              </button>
              <button type="button" class="mode-option" role="option" data-mode="thinking" aria-selected="false" tabindex="-1">
                <span>Thinking</span>
                <span class="mode-option-hint">Deep</span>
              </button>
              <button type="button" class="mode-option" role="option" data-mode="search" aria-selected="false" tabindex="-1">
                <span>Search</span>
                <span class="mode-option-hint">Web</span>
              </button>
              <button type="button" class="mode-option" role="option" data-mode="fast" aria-selected="false" tabindex="-1">
                <span>Fast</span>
                <span class="mode-option-hint">Quick</span>
              </button>
            </div>
          </div>
          <div class="project-picker" id="projectPicker" hidden>
            <button
              type="button"
              class="mode-trigger project-trigger"
              id="projectTrigger"
              aria-haspopup="listbox"
              aria-expanded="false"
              aria-controls="projectListbox"
              aria-label="Firebase project context"
              title="Scope prompt to a saved WesAI project"
            >
              <span class="project-trigger-label" id="projectTriggerLabel">All Projects</span>
              <svg class="mode-chevron" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M4 6l4 4 4-4"/>
              </svg>
            </button>
            <div class="mode-menu" id="projectListbox" role="listbox" aria-label="Firebase project context" hidden></div>
          </div>
        </div>
        <button type="submit" class="send-btn" id="btnSend" aria-label="Send message">
          <span id="btnSendLabel">Send</span>
          <svg id="iconSend" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
            <path d="M8 12.5V3.5M4 7.5l4-4 4 4"/>
          </svg>
          <svg id="iconStop" viewBox="0 0 16 16" fill="currentColor" style="display:none">
            <rect x="4.5" y="4.5" width="7" height="7" rx="1.2"/>
          </svg>
        </button>
      </div>
    </form>
  </div>

  <script nonce="${nonce}">
    const vscode = acquireVsCodeApi();
    const messagesEl = document.getElementById('messages');
    const emptyStateEl = document.getElementById('emptyState');
    const statusLineEl = document.getElementById('statusLine');
    const hostLabelEl = document.getElementById('hostLabel');
    const btnAccountEl = document.getElementById('btnAccount');
    const btnTokenEl = document.getElementById('btnToken');
    const btnHistoryEl = document.getElementById('btnHistory');
    const btnOpenWebEl = document.getElementById('btnOpenWeb');
    const btnSettingsEl = document.getElementById('btnSettings');
    const historyPanelEl = document.getElementById('historyPanel');
    const historyListEl = document.getElementById('historyList');
    const historyEmptyHintEl = document.getElementById('historyEmptyHint');
    const settingsPanelEl = document.getElementById('settingsPanel');
    const accountSignedOutRowEl = document.getElementById('accountSignedOutRow');
    const accountSignedInBoxEl = document.getElementById('accountSignedInBox');
    const accountEmailLabelEl = document.getElementById('accountEmailLabel');
    const accountStatsLabelEl = document.getElementById('accountStatsLabel');
    const accountQuotaWrapEl = document.getElementById('accountQuotaWrap');
    const accountQuotaLabelEl = document.getElementById('accountQuotaLabel');
    const accountQuotaFillEl = document.getElementById('accountQuotaFill');
    const btnDrawerSignInEl = document.getElementById('btnDrawerSignIn');
    const btnRefreshContextEl = document.getElementById('btnRefreshContext');
    const btnSignOutEl = document.getElementById('btnSignOut');
    const emptyAuthCardEl = document.getElementById('emptyAuthCard');
    const btnEmptySignInEl = document.getElementById('btnEmptySignIn');
    const customInstructionsInputEl = document.getElementById('customInstructionsInput');
    const excludedPatternsInputEl = document.getElementById('excludedPatternsInput');
    const enableWorkspaceToolsInputEl = document.getElementById('enableWorkspaceToolsInput');
    const injectPersonalMemoryInputEl = document.getElementById('injectPersonalMemoryInput');
    const autoCompactContextInputEl = document.getElementById('autoCompactContextInput');
    const contextMeterEl = document.getElementById('contextMeter');
    const contextMeterFillEl = document.getElementById('contextMeterFill');
    const contextMeterLabelEl = document.getElementById('contextMeterLabel');
    const btnCompactContextEl = document.getElementById('btnCompactContext');
    const pendingBarEl = document.getElementById('pendingBar');
    const pendingSummaryEl = document.getElementById('pendingSummary');
    const pendingListEl = document.getElementById('pendingList');
    const btnApplyAllPendingEl = document.getElementById('btnApplyAllPending');
    const btnRejectAllPendingEl = document.getElementById('btnRejectAllPending');
    const commandBarEl = document.getElementById('commandBar');
    const commandBarTitleEl = document.getElementById('commandBarTitle');
    const commandBarCodeEl = document.getElementById('commandBarCode');
    const commandBarMetaEl = document.getElementById('commandBarMeta');
    const btnApproveCommandEl = document.getElementById('btnApproveCommand');
    const btnDenyCommandEl = document.getElementById('btnDenyCommand');
    let activePendingCommandId = '';
    const settingsSavedBadgeEl = document.getElementById('settingsSavedBadge');
    const modePickerEl = document.getElementById('modePicker');
    const modeTriggerEl = document.getElementById('modeTrigger');
    const modeTriggerLabelEl = document.getElementById('modeTriggerLabel');
    const modeListboxEl = document.getElementById('modeListbox');
    const modeOptionEls = Array.from(modeListboxEl.querySelectorAll('.mode-option'));
    const projectPickerEl = document.getElementById('projectPicker');
    const projectTriggerEl = document.getElementById('projectTrigger');
    const projectTriggerLabelEl = document.getElementById('projectTriggerLabel');
    const projectListboxEl = document.getElementById('projectListbox');
    const includeEditorEl = document.getElementById('includeEditor');
    const contextToggleLabelEl = document.getElementById('contextToggleLabel');
    const contextFileLabelEl = document.getElementById('contextFileLabel');
    const btnToolsToggleEl = document.getElementById('btnToolsToggle');
    const btnTabsPickerEl = document.getElementById('btnTabsPicker');
    const tabsPanelEl = document.getElementById('tabsPanel');
    const tabsPanelTitleEl = document.getElementById('tabsPanelTitle');
    const tabsListEl = document.getElementById('tabsList');
    const btnSelectAllTabsEl = document.getElementById('btnSelectAllTabs');
    const btnClearTabsEl = document.getElementById('btnClearTabs');
    const btnCloseTabsEl = document.getElementById('btnCloseTabs');
    const slashMenuEl = document.getElementById('slashMenu');
    const promptInputEl = document.getElementById('promptInput');
    const btnSendEl = document.getElementById('btnSend');
    const btnSendLabelEl = document.getElementById('btnSendLabel');
    const iconSendEl = document.getElementById('iconSend');
    const iconStopEl = document.getElementById('iconStop');

    let streamingBody = null;
    let streamingRawText = '';
    let isStreaming = false;
    let activeEditorContext = null;
    let currentOpenTabs = [];
    const selectedTabUris = new Set();
    const MAX_SELECTABLE_OPEN_TABS = ${MAX_OPEN_TABS_COUNT};
    let currentMode = 'chat';
    let currentFirebaseUser = null;
    let currentWorkspaceContext = null;
    let currentSelectedProjectId = '';
    let currentActiveSessionId = '';
    let currentCloudSessions = [];
    let userIncludeEditorPref = true;
    let savedBadgeTimer = null;

    const MODE_LABELS = {
      chat: 'Chat',
      thinking: 'Thinking',
      search: 'Search',
      fast: 'Fast',
    };

    function setSelectedMode(nextMode) {
      if (!MODE_LABELS[nextMode]) return;
      currentMode = nextMode;
      modeTriggerLabelEl.textContent = MODE_LABELS[nextMode];
      modeOptionEls.forEach((opt) => {
        const isSelected = opt.getAttribute('data-mode') === nextMode;
        opt.setAttribute('aria-selected', isSelected ? 'true' : 'false');
      });
    }

    function openModeMenu() {
      closeProjectMenu(false);
      modeListboxEl.hidden = false;
      modeTriggerEl.setAttribute('aria-expanded', 'true');
      const selectedOpt =
        modeOptionEls.find((opt) => opt.getAttribute('data-mode') === currentMode) || modeOptionEls[0];
      if (selectedOpt) selectedOpt.focus();
    }

    function closeModeMenu(restoreFocus) {
      if (modeListboxEl.hidden) return;
      modeListboxEl.hidden = true;
      modeTriggerEl.setAttribute('aria-expanded', 'false');
      if (restoreFocus) modeTriggerEl.focus();
    }

    function openProjectMenu() {
      closeModeMenu(false);
      const optionEls = Array.from(projectListboxEl.querySelectorAll('.mode-option'));
      if (optionEls.length === 0) return;
      projectListboxEl.hidden = false;
      projectTriggerEl.setAttribute('aria-expanded', 'true');
      const selectedOpt =
        optionEls.find((opt) => opt.getAttribute('aria-selected') === 'true') || optionEls[0];
      if (selectedOpt) selectedOpt.focus();
    }

    function closeProjectMenu(restoreFocus) {
      if (projectListboxEl.hidden) return;
      projectListboxEl.hidden = true;
      projectTriggerEl.setAttribute('aria-expanded', 'false');
      if (restoreFocus) projectTriggerEl.focus();
    }

    function renderProjectPicker() {
      const projects = Array.isArray(currentWorkspaceContext && currentWorkspaceContext.projects)
        ? currentWorkspaceContext.projects
        : [];
      if (!currentFirebaseUser) {
        projectPickerEl.hidden = true;
        closeProjectMenu(false);
        return;
      }

      projectPickerEl.hidden = false;
      const activeProj = projects.find((p) => p.id === currentSelectedProjectId);
      const labelText = activeProj
        ? activeProj.name
        : projects.length > 0
          ? 'All Projects'
          : 'Firebase Sync';
      projectTriggerLabelEl.textContent = labelText;
      projectTriggerEl.title = activeProj
        ? 'Active project: ' + activeProj.name
        : projects.length > 0
          ? 'Auto-matching across ' + projects.length + ' saved projects'
          : 'Firebase memories & profile synced';

      projectListboxEl.replaceChildren();

      const choices = [{ id: '', name: 'All Projects', hint: 'Auto' }].concat(
        projects.map((p) => ({
          id: p.id,
          name: p.name,
          hint: Array.isArray(p.presetTags) && p.presetTags.length > 0 ? p.presetTags[0] : 'Project',
        }))
      );

      choices.forEach((choice, idx) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'mode-option';
        btn.setAttribute('role', 'option');
        btn.setAttribute('data-project-id', choice.id);
        btn.setAttribute('aria-selected', choice.id === currentSelectedProjectId ? 'true' : 'false');
        btn.setAttribute('tabindex', '-1');

        const nameSpan = document.createElement('span');
        nameSpan.textContent = choice.name;
        const hintSpan = document.createElement('span');
        hintSpan.className = 'mode-option-hint';
        hintSpan.textContent = choice.hint;

        btn.appendChild(nameSpan);
        btn.appendChild(hintSpan);

        btn.addEventListener('click', () => {
          currentSelectedProjectId = choice.id;
          renderProjectPicker();
          closeProjectMenu(true);
          vscode.postMessage({ type: 'selectProject', projectId: choice.id });
        });

        btn.addEventListener('keydown', (e) => {
          const allOpts = Array.from(projectListboxEl.querySelectorAll('.mode-option'));
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            allOpts[(idx + 1) % allOpts.length].focus();
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            allOpts[(idx - 1 + allOpts.length) % allOpts.length].focus();
          } else if (e.key === 'Home') {
            e.preventDefault();
            allOpts[0].focus();
          } else if (e.key === 'End') {
            e.preventDefault();
            allOpts[allOpts.length - 1].focus();
          } else if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            currentSelectedProjectId = choice.id;
            renderProjectPicker();
            closeProjectMenu(true);
            vscode.postMessage({ type: 'selectProject', projectId: choice.id });
          } else if (e.key === 'Escape' || e.key === 'Tab') {
            closeProjectMenu(e.key === 'Escape');
          }
        });

        projectListboxEl.appendChild(btn);
      });
    }

    function renderCloudHistoryList() {
      historyListEl.replaceChildren();
      if (!currentFirebaseUser) {
        historyEmptyHintEl.hidden = false;
        historyEmptyHintEl.textContent = 'Sign in with Google to view and resume your WesAI chats.';
        return;
      }
      if (!Array.isArray(currentCloudSessions) || currentCloudSessions.length === 0) {
        historyEmptyHintEl.hidden = false;
        historyEmptyHintEl.textContent = 'No synced chats found yet. Start a prompt to sync automatically.';
        return;
      }
      historyEmptyHintEl.hidden = true;
      currentCloudSessions.forEach((sess) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'history-item-btn' + (sess.id === currentActiveSessionId ? ' active' : '');
        const titleEl = document.createElement('span');
        titleEl.className = 'history-item-title';
        titleEl.textContent = sess.title || 'New Conversation';
        const metaEl = document.createElement('span');
        metaEl.className = 'history-item-meta';
        const sourceTag = Array.isArray(sess.tags) && sess.tags.includes('vscode') ? 'VS Code' : 'Web';
        const timeStr = sess.updatedAt ? new Date(sess.updatedAt).toLocaleDateString() : '';
        metaEl.textContent = (MODE_LABELS[sess.mode] || 'Chat') + ' · ' + sourceTag + (timeStr ? ' · ' + timeStr : '');
        btn.appendChild(titleEl);
        btn.appendChild(metaEl);
        btn.addEventListener('click', () => {
          toggleHistoryPanel(false);
          vscode.postMessage({ type: 'loadCloudSession', sessionId: sess.id });
        });
        historyListEl.appendChild(btn);
      });
    }

    function updateAccountUi(msg) {
      currentFirebaseUser = msg.firebaseUser || null;
      currentWorkspaceContext = msg.workspaceContext || null;
      currentSelectedProjectId = typeof msg.selectedProjectId === 'string' ? msg.selectedProjectId : '';
      currentActiveSessionId = typeof msg.activeSessionId === 'string' ? msg.activeSessionId : '';
      currentCloudSessions = Array.isArray(msg.cloudSessions) ? msg.cloudSessions : [];
      const signingIn = Boolean(msg.isSigningIn);

      btnDrawerSignInEl.disabled = signingIn;
      btnEmptySignInEl.disabled = signingIn;
      btnDrawerSignInEl.textContent = signingIn ? 'Connecting…' : 'Sign in';
      btnEmptySignInEl.textContent = signingIn ? 'Connecting…' : 'Sign in with Google';
      btnHistoryEl.hidden = !currentFirebaseUser;
      btnHistoryEl.classList.toggle('configured', Boolean(currentActiveSessionId));
      btnOpenWebEl.title = currentActiveSessionId
        ? 'Continue current chat in WesAI Web'
        : 'Open WesAI Web';
      btnOpenWebEl.classList.toggle('configured', Boolean(currentActiveSessionId));

      if (currentFirebaseUser) {
        btnAccountEl.classList.add('configured');
        btnAccountEl.title = 'Signed in as ' + currentFirebaseUser.email;
        accountSignedOutRowEl.hidden = true;
        accountSignedInBoxEl.hidden = false;
        accountEmailLabelEl.textContent = currentFirebaseUser.email;
        if (currentWorkspaceContext) {
          const pCount = Array.isArray(currentWorkspaceContext.projects)
            ? currentWorkspaceContext.projects.length
            : 0;
          const mCount = Number(currentWorkspaceContext.memoryCount || 0);
          const memStatus = currentWorkspaceContext.memoryEnabled
            ? mCount + ' memories'
            : 'Memory paused';
          accountStatsLabelEl.textContent = pCount + ' projects · ' + memStatus;
          if (currentWorkspaceContext.quota) {
            const q = currentWorkspaceContext.quota;
            accountQuotaWrapEl.hidden = false;
            if (q.unlimited) {
              accountQuotaLabelEl.textContent = 'Daily quota: Unlimited (Admin) · ' + q.usage.chatRequests + ' requests today';
              accountQuotaFillEl.style.width = '100%';
            } else {
              accountQuotaLabelEl.textContent =
                'Daily quota: ' + q.usage.chatRequests + '/' + q.limits.chatRequests + ' requests';
              accountQuotaFillEl.style.width = Math.min(100, Math.max(0, q.percentUsed.chatRequests || 0)) + '%';
            }
          } else {
            accountQuotaWrapEl.hidden = true;
          }
        } else {
          accountStatsLabelEl.textContent = 'Synced via Firebase · Click Refresh to reload';
          accountQuotaWrapEl.hidden = true;
        }
        emptyAuthCardEl.hidden = true;
      } else {
        btnAccountEl.classList.remove('configured');
        btnAccountEl.title = 'Sign in with Google';
        accountSignedOutRowEl.hidden = false;
        accountSignedInBoxEl.hidden = true;
        accountQuotaWrapEl.hidden = true;
        emptyAuthCardEl.hidden = Boolean(msg.hasToken);
        toggleHistoryPanel(false);
      }

      renderProjectPicker();
      renderCloudHistoryList();
    }

    function toggleHistoryPanel(forceOpen) {
      const nextOpen = typeof forceOpen === 'boolean' ? forceOpen : historyPanelEl.hidden;
      if (nextOpen) toggleSettingsPanel(false);
      historyPanelEl.hidden = !nextOpen;
      btnHistoryEl.classList.toggle('active', nextOpen);
      btnHistoryEl.setAttribute('aria-expanded', nextOpen ? 'true' : 'false');
    }

    function toggleSettingsPanel(forceOpen) {
      const nextOpen = typeof forceOpen === 'boolean' ? forceOpen : settingsPanelEl.hidden;
      if (nextOpen) toggleHistoryPanel(false);
      settingsPanelEl.hidden = !nextOpen;
      btnSettingsEl.classList.toggle('active', nextOpen);
      btnSettingsEl.setAttribute('aria-expanded', nextOpen ? 'true' : 'false');
      if (nextOpen) {
        customInstructionsInputEl.focus();
      }
    }

    function formatHost(urlStr) {
      if (!urlStr) return 'WesAI';
      try {
        return new URL(urlStr).host;
      } catch {
        return urlStr.replace(/^https?:\\/\\//, '').replace(/\\/.*$/, '');
      }
    }

    function autoGrowTextarea() {
      promptInputEl.style.height = 'auto';
      const next = Math.min(Math.max(promptInputEl.scrollHeight, 46), 180);
      promptInputEl.style.height = next + 'px';
    }

    function isNearBottom() {
      return messagesEl.scrollHeight - messagesEl.scrollTop - messagesEl.clientHeight < 90;
    }

    function scrollToBottom(force) {
      if (force || isNearBottom()) {
        messagesEl.scrollTop = messagesEl.scrollHeight;
      }
    }

    function pruneSelectedTabs() {
      const validUris = new Set(
        currentOpenTabs.filter((t) => t && !t.excludedByFilter && t.uri).map((t) => t.uri)
      );
      for (const uri of Array.from(selectedTabUris)) {
        if (!validUris.has(uri)) {
          selectedTabUris.delete(uri);
        }
      }
    }

    function renderTabsPicker() {
      pruneSelectedTabs();
      const totalTabs = currentOpenTabs.length;
      const selectedCount = selectedTabUris.size;

      btnTabsPickerEl.disabled = totalTabs === 0;
      btnTabsPickerEl.classList.toggle('has-selection', selectedCount > 0);
      btnTabsPickerEl.textContent =
        selectedCount > 0
          ? 'Tabs · ' + selectedCount + '/' + totalTabs
          : 'Tabs (' + totalTabs + ')';

      if (totalTabs === 0 && !tabsPanelEl.hidden) {
        tabsPanelEl.hidden = true;
        btnTabsPickerEl.setAttribute('aria-expanded', 'false');
      }

      tabsPanelTitleEl.textContent =
        'Open Editor Tabs (' + selectedCount + '/' + MAX_SELECTABLE_OPEN_TABS + ' max)';

      const eligibleTabs = currentOpenTabs.filter((t) => !t.excludedByFilter);
      btnSelectAllTabsEl.disabled =
        eligibleTabs.length === 0 ||
        selectedCount >= Math.min(eligibleTabs.length, MAX_SELECTABLE_OPEN_TABS);
      btnClearTabsEl.disabled = selectedCount === 0;

      tabsListEl.replaceChildren();
      currentOpenTabs.forEach((tab) => {
        const label = document.createElement('label');
        label.className = 'tab-option' + (tab.excludedByFilter ? ' excluded' : '');
        label.title = tab.excludedByFilter
          ? tab.fileName + ' (excluded · ' + (tab.matchedPattern || 'pattern') + ')'
          : tab.fileName;

        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        const isChecked = !tab.excludedByFilter && selectedTabUris.has(tab.uri);
        checkbox.checked = isChecked;
        checkbox.disabled =
          Boolean(tab.excludedByFilter) ||
          (!isChecked && selectedCount >= MAX_SELECTABLE_OPEN_TABS);

        checkbox.addEventListener('change', () => {
          if (tab.excludedByFilter) return;
          if (checkbox.checked) {
            if (selectedTabUris.size < MAX_SELECTABLE_OPEN_TABS) {
              selectedTabUris.add(tab.uri);
            }
          } else {
            selectedTabUris.delete(tab.uri);
          }
          renderTabsPicker();
          updateContextBar();
        });

        const nameSpan = document.createElement('span');
        nameSpan.className = 'tab-option-name';
        nameSpan.textContent = tab.fileName;

        label.appendChild(checkbox);
        label.appendChild(nameSpan);

        if (tab.excludedByFilter || tab.isDirty) {
          const metaSpan = document.createElement('span');
          metaSpan.className = 'tab-option-meta';
          metaSpan.textContent = tab.excludedByFilter
            ? 'excluded (' + (tab.matchedPattern || 'rule') + ')'
            : 'unsaved';
          label.appendChild(metaSpan);
        }

        tabsListEl.appendChild(label);
      });
    }

    function updateContextBar() {
      if (!activeEditorContext) {
        includeEditorEl.disabled = false;
        includeEditorEl.checked = userIncludeEditorPref;
        const extraTabs = selectedTabUris.size;
        contextFileLabelEl.textContent =
          extraTabs > 0
            ? extraTabs + ' open ' + (extraTabs === 1 ? 'tab' : 'tabs') + ' selected'
            : 'No active file';
        contextFileLabelEl.title = '';
        contextToggleLabelEl.classList.remove('excluded');
        contextToggleLabelEl.classList.toggle('active', extraTabs > 0);
        return;
      }
      const base = activeEditorContext.fileName.split(/[\\\\/]/).pop() || activeEditorContext.fileName;
      if (activeEditorContext.excludedByFilter) {
        const rule = activeEditorContext.matchedPattern || 'excluded';
        includeEditorEl.checked = false;
        includeEditorEl.disabled = true;
        contextFileLabelEl.textContent = base + ' (excluded · ' + rule + ')';
        contextFileLabelEl.title =
          activeEditorContext.fileName + ' is excluded from automatic context (' + rule + ')';
        contextToggleLabelEl.classList.remove('active');
        contextToggleLabelEl.classList.add('excluded');
        return;
      }
      includeEditorEl.disabled = false;
      includeEditorEl.checked = userIncludeEditorPref;
      const range = activeEditorContext.hasSelection
        ? ' · L' + activeEditorContext.startLine + '–' + activeEditorContext.endLine
        : '';
      contextFileLabelEl.textContent = base + range;
      contextFileLabelEl.title = activeEditorContext.fileName + range;
      contextToggleLabelEl.classList.remove('excluded');
      contextToggleLabelEl.classList.toggle('active', includeEditorEl.checked || selectedTabUris.size > 0);
    }

    function setStreamingState(active) {
      isStreaming = active;
      btnSendEl.classList.toggle('stop', active);
      btnSendLabelEl.textContent = active ? 'Stop' : 'Send';
      btnSendEl.setAttribute('aria-label', active ? 'Stop streaming' : 'Send message');
      iconSendEl.style.display = active ? 'none' : 'block';
      iconStopEl.style.display = active ? 'block' : 'none';
      if (!active) statusLineEl.textContent = '';
    }

    function appendInlineMarkdown(parent, text, depth = 0) {
      if (depth >= 3) {
        parent.appendChild(document.createTextNode(text));
        return;
      }
      const tokenRegex = /(\`[^\`]+\`|\\*\\*[^*]+\\*\\*|\\*[^*]+\\*|\\[[^\\]]+\\]\\(https?:\\/\\/[^\\s)]+\\))/g;
      let lastIdx = 0;
      let m;
      while ((m = tokenRegex.exec(text)) !== null) {
        if (m.index > lastIdx) {
          parent.appendChild(document.createTextNode(text.slice(lastIdx, m.index)));
        }
        const tok = m[0];
        if (tok.startsWith('\`') && tok.endsWith('\`')) {
          const code = document.createElement('code');
          code.className = 'inline';
          code.textContent = tok.slice(1, -1);
          parent.appendChild(code);
        } else if (tok.startsWith('**') && tok.endsWith('**')) {
          const strong = document.createElement('strong');
          appendInlineMarkdown(strong, tok.slice(2, -2), depth + 1);
          parent.appendChild(strong);
        } else if (tok.startsWith('*') && tok.endsWith('*')) {
          const em = document.createElement('em');
          appendInlineMarkdown(em, tok.slice(1, -1), depth + 1);
          parent.appendChild(em);
        } else if (tok.startsWith('[')) {
          const splitIdx = tok.indexOf('](');
          const label = tok.slice(1, splitIdx);
          const url = tok.slice(splitIdx + 2, -1);
          const a = document.createElement('a');
          a.href = url;
          a.textContent = label;
          a.addEventListener('click', (e) => {
            e.preventDefault();
            vscode.postMessage({ type: 'openExternal', url });
          });
          parent.appendChild(a);
        } else {
          parent.appendChild(document.createTextNode(tok));
        }
        lastIdx = tokenRegex.lastIndex;
      }
      if (lastIdx < text.length) {
        parent.appendChild(document.createTextNode(text.slice(lastIdx)));
      }
    }

    function createCodeBlock(lang, code) {
      const wrap = document.createElement('div');
      wrap.className = 'code-wrap';

      const head = document.createElement('div');
      head.className = 'code-head';
      const langSpan = document.createElement('span');
      langSpan.textContent = lang || 'text';
      head.appendChild(langSpan);

      const actions = document.createElement('div');
      actions.className = 'code-actions';

      const copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.className = 'code-action-btn';
      copyBtn.textContent = 'Copy';
      copyBtn.addEventListener('click', () => {
        vscode.postMessage({ type: 'copyCode', code });
        copyBtn.textContent = 'Copied';
        setTimeout(() => { copyBtn.textContent = 'Copy'; }, 1400);
      });

      const insertBtn = document.createElement('button');
      insertBtn.type = 'button';
      insertBtn.className = 'code-action-btn';
      insertBtn.textContent = 'Insert';
      insertBtn.title = 'Insert at cursor or replace selection';
      insertBtn.addEventListener('click', () => {
        vscode.postMessage({ type: 'insertCode', code });
      });

      const diffBtn = document.createElement('button');
      diffBtn.type = 'button';
      diffBtn.className = 'code-action-btn';
      diffBtn.textContent = 'Preview Diff';
      diffBtn.title = 'Compare against the active editor file or selection before applying';
      diffBtn.addEventListener('click', () => {
        vscode.postMessage({ type: 'previewDiff', code, language: lang || '' });
      });

      const tabBtn = document.createElement('button');
      tabBtn.type = 'button';
      tabBtn.className = 'code-action-btn';
      tabBtn.textContent = 'New Tab';
      tabBtn.addEventListener('click', () => {
        vscode.postMessage({ type: 'openInTab', code, language: lang || 'plaintext' });
      });

      actions.appendChild(copyBtn);
      actions.appendChild(insertBtn);
      actions.appendChild(diffBtn);
      if (
        String(lang || '').toLowerCase() === 'json' &&
        code.includes('"files"') &&
        code.includes('"path"')
      ) {
        const scaffoldBtn = document.createElement('button');
        scaffoldBtn.type = 'button';
        scaffoldBtn.className = 'code-action-btn';
        scaffoldBtn.textContent = 'Scaffold';
        scaffoldBtn.title = 'Unpack this app.manifest.json React bundle into workspace files';
        scaffoldBtn.addEventListener('click', () => {
          vscode.postMessage({ type: 'scaffoldManifest', code });
        });
        actions.appendChild(scaffoldBtn);
      }
      actions.appendChild(tabBtn);
      head.appendChild(actions);

      const pre = document.createElement('pre');
      pre.className = 'code-pre';
      pre.textContent = code;

      wrap.appendChild(head);
      wrap.appendChild(pre);
      return wrap;
    }

    function appendProseBlock(container, markdownText) {
      const lines = markdownText.replace(/\\r\\n/g, '\\n').split('\\n');
      let listEl = null;
      let listTag = null;
      let paraLines = [];

      function flushPara() {
        if (paraLines.length === 0) return;
        const p = document.createElement('p');
        paraLines.forEach((line, i) => {
          if (i > 0) p.appendChild(document.createElement('br'));
          appendInlineMarkdown(p, line);
        });
        container.appendChild(p);
        paraLines = [];
      }

      function flushList() {
        if (listEl) {
          container.appendChild(listEl);
          listEl = null;
          listTag = null;
        }
      }

      for (const rawLine of lines) {
        const line = rawLine;
        const trimmed = line.trim();
        if (!trimmed) {
          flushPara();
          flushList();
          continue;
        }

        const headingMatch = trimmed.match(/^(#{1,3})\\s+(.+)$/);
        if (headingMatch) {
          flushPara();
          flushList();
          const h = document.createElement('h' + headingMatch[1].length);
          appendInlineMarkdown(h, headingMatch[2]);
          container.appendChild(h);
          continue;
        }

        const bqMatch = trimmed.match(/^>\\s?(.*)$/);
        if (bqMatch) {
          flushPara();
          flushList();
          const bq = document.createElement('blockquote');
          appendInlineMarkdown(bq, bqMatch[1]);
          container.appendChild(bq);
          continue;
        }

        const ulMatch = trimmed.match(/^[-*]\\s+(.+)$/);
        if (ulMatch) {
          flushPara();
          if (listTag !== 'ul') {
            flushList();
            listEl = document.createElement('ul');
            listTag = 'ul';
          }
          const li = document.createElement('li');
          appendInlineMarkdown(li, ulMatch[1]);
          listEl.appendChild(li);
          continue;
        }

        const olMatch = trimmed.match(/^\\d+\\.\\s+(.+)$/);
        if (olMatch) {
          flushPara();
          if (listTag !== 'ol') {
            flushList();
            listEl = document.createElement('ol');
            listTag = 'ol';
          }
          const li = document.createElement('li');
          appendInlineMarkdown(li, olMatch[1]);
          listEl.appendChild(li);
          continue;
        }

        flushList();
        paraLines.push(line);
      }

      flushPara();
      flushList();
    }

    function renderMarkdownContent(container, rawText) {
      container.replaceChildren();
      const lines = String(rawText || '').replace(/\\r\\n/g, '\\n').split('\\n');
      let proseLines = [];
      let inFence = false;
      let fenceChar = '';
      let fenceLen = 0;
      let fenceLang = 'text';
      let codeLines = [];

      const flushProse = () => {
        if (proseLines.length === 0) return;
        const block = proseLines.join('\\n');
        proseLines = [];
        if (block.trim()) appendProseBlock(container, block);
      };

      const flushCode = () => {
        const code = codeLines.join('\\n');
        codeLines = [];
        container.appendChild(createCodeBlock(fenceLang || 'text', code));
      };

      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        if (!inFence) {
          const openMatch = line.match(/^ {0,3}(\`{3,}|~{3,})([^\\n]*)$/);
          if (openMatch) {
            flushProse();
            inFence = true;
            fenceChar = openMatch[1][0];
            fenceLen = openMatch[1].length;
            fenceLang = (openMatch[2] || '').trim().split(/\\s+/)[0] || 'text';
            codeLines = [];
            continue;
          }
          proseLines.push(line);
        } else {
          const closeRe = new RegExp('^ {0,3}' + fenceChar + '{' + fenceLen + ',}\\\\s*$');
          if (closeRe.test(line)) {
            flushCode();
            inFence = false;
            fenceChar = '';
            fenceLen = 0;
            fenceLang = 'text';
            continue;
          }
          codeLines.push(line);
        }
      }

      if (inFence) {
        flushCode();
      } else {
        flushProse();
      }
    }

    function showTypingState(container) {
      container.replaceChildren();
      const row = document.createElement('div');
      row.className = 'typing-row';
      const dots = document.createElement('span');
      dots.className = 'typing-dots';
      dots.appendChild(document.createElement('span'));
      dots.appendChild(document.createElement('span'));
      dots.appendChild(document.createElement('span'));
      const label = document.createElement('span');
      label.textContent = 'Thinking';
      row.appendChild(dots);
      row.appendChild(label);
      container.appendChild(row);
    }

    function summarizeRawToolTag(rawTag) {
      const s = String(rawTag || '').trim();
      const isResult = /^<wesai_tool_result\\b/i.test(s);
      const innerMatch = s.match(/^<wesai_tool(?:_result)?\\b[^>]*>([\\s\\S]*?)<\\/wesai_tool(?:_result)?>$/i);
      const inner = innerMatch ? innerMatch[1].trim() : s;
      const toolAttr = s.match(/\\btool="([^"]+)"/i);
      if (toolAttr) {
        return (isResult ? 'result · ' : 'call · ') + toolAttr[1];
      }
      try {
        const cleaned = inner.replace(/^\`\`\`(?:json)?\\s*/i, '').replace(/\\s*\`\`\`$/i, '').trim();
        const obj = JSON.parse(cleaned);
        if (obj && typeof obj === 'object' && typeof obj.tool === 'string') {
          const target = obj.args && typeof obj.args.path === 'string' ? ' ' + obj.args.path : '';
          return (isResult ? 'result · ' : 'call · ') + obj.tool + target;
        }
      } catch {}
      return (isResult ? 'result · ' : 'call · ') + inner.replace(/\\s+/g, ' ').slice(0, 96);
    }

    function splitRawToolBlocksForUi(rawText) {
      const src = String(rawText || '');
      if (!src || (src.indexOf('<wesai_tool') === -1 && src.indexOf('</wesai_tool') === -1)) {
        return { cleanText: src, toolEntries: [] };
      }
      const fenceRe = /(\`\`\`[\\s\\S]*?\`\`\`|~~~[\\s\\S]*?~~~)/g;
      const blockRe = /<wesai_tool(?:_result)?\\b[^>]*>(?:(?!<wesai_tool(?:_result)?\\b)[\\s\\S])*?<\\/wesai_tool(?:_result)?>/gi;
      const orphanCloseRe = /<\\/wesai_tool(?:_result)?>/gi;
      const parts = src.split(fenceRe);
      const toolEntries = [];
      const rebuilt = parts.map((part, idx) => {
        if (idx % 2 === 1) return part;
        const stripped = part.replace(blockRe, (match) => {
          toolEntries.push(summarizeRawToolTag(match));
          return '';
        });
        return stripped.replace(orphanCloseRe, '');
      });
      return {
        cleanText: rebuilt.join('').replace(/\\n{3,}/g, '\\n\\n').trim(),
        toolEntries,
      };
    }

    function renderCollapsibleToolTrace(card, beforeNode, label, entries) {
      if (!card || !Array.isArray(entries) || entries.length === 0) return null;
      const traceEl = document.createElement('details');
      traceEl.className = 'tool-trace';
      const sumEl = document.createElement('summary');
      sumEl.textContent = label + ' (' + entries.length + ')';
      traceEl.appendChild(sumEl);
      const listEl = document.createElement('div');
      listEl.className = 'tool-trace-list';
      for (const entry of entries) {
        const row = document.createElement('div');
        row.textContent = String(entry || '');
        listEl.appendChild(row);
      }
      traceEl.appendChild(listEl);
      card.insertBefore(traceEl, beforeNode || null);
      return traceEl;
    }

    function parseChoiceOptionLine(line) {
      const m = String(line || '').trim().match(/^(?:[-*]\\s*)?(?:\\*\\*)?([A-D])[).:](?:\\*\\*)?\\s+(.+)$/);
      if (!m) return null;
      const key = m[1];
      let label = m[2].trim();
      const recRe = /(?:\\s*[–—-]?\\s*(?:\\*{1,4})?\\(recommended\\)(?:\\*{1,4})?\\s*)$/i;
      const inlineRecRe = /(?:\\*{1,4}\\s*)?\\(recommended\\)(?:\\s*\\*{1,4})?/gi;
      const hasInlineRec = /\\(recommended\\)/i.test(label);
      if (hasInlineRec) {
        label = label
          .replace(recRe, '')
          .replace(inlineRecRe, ' ')
          .replace(/^(?:\\s*\\*{2,})+\\s+/, '')
          .replace(/\\s+(?:\\*{2,}\\s*)+$/, '')
          .replace(/^\\s*[–—-]\\s+/, '')
          .replace(/\\s*[–—-]\\s*$/, '')
          .replace(/\\s{2,}/g, ' ')
          .trim();
      }
      label = label.replace(/^\\*\\*(.*)\\*\\*$/, '$1').trim();
      return { key, label: label || m[2].trim(), recommended: hasInlineRec };
    }

    function cleanChoiceQuestionPrompt(line) {
      let s = String(line || '').trim();
      let explicitNum = null;
      const numMatch = s.match(/^(?:\\*\\*)?(\\d{1,2})[.)](?:\\*\\*)?\\s+(.+)$/);
      if (numMatch) {
        explicitNum = parseInt(numMatch[1], 10);
        s = numMatch[2].trim();
      }
      s = s.replace(/^#{1,4}\\s+/, '');
      s = s.replace(/^\\*\\*(.+)\\*\\*$/, '$1').replace(/^\\*(.+)\\*$/, '$1').trim();
      return { explicitNum, text: s };
    }

    function parseInteractiveChoices(rawText) {
      const lines = String(rawText || '').replace(/\\r\\n/g, '\\n').split('\\n');
      const blocks = [];
      let proseBuf = [];
      let inFence = false;
      let fenceChar = '';
      let fenceLen = 0;

      const flushProse = () => {
        if (proseBuf.length === 0) return;
        const text = proseBuf.join('\\n');
        proseBuf = [];
        if (text.trim()) blocks.push({ type: 'markdown', text });
      };

      let i = 0;
      while (i < lines.length) {
        const line = lines[i];
        const fenceMatch = line.match(/^ {0,3}(\`{3,}|~{3,})/);
        if (fenceMatch) {
          if (!inFence) {
            inFence = true;
            fenceChar = fenceMatch[1][0];
            fenceLen = fenceMatch[1].length;
          } else if (fenceMatch[1][0] === fenceChar && fenceMatch[1].length >= fenceLen) {
            inFence = false;
          }
          proseBuf.push(line);
          i += 1;
          continue;
        }
        if (inFence) {
          proseBuf.push(line);
          i += 1;
          continue;
        }

        const firstOpt = parseChoiceOptionLine(line);
        if (firstOpt && firstOpt.key === 'A') {
          const opts = [firstOpt];
          let j = i + 1;
          const expectedKeys = ['A', 'B', 'C', 'D'];
          while (j < lines.length && opts.length < 4) {
            const nextTrim = lines[j].trim();
            if (!nextTrim) {
              break;
            }
            const nextOpt = parseChoiceOptionLine(nextTrim);
            if (nextOpt && nextOpt.key === expectedKeys[opts.length]) {
              opts.push(nextOpt);
              j += 1;
            } else {
              break;
            }
          }

          if (opts.length >= 2) {
            // Pull the nearest non-empty line above as the question prompt
            let qIdx = proseBuf.length - 1;
            while (qIdx >= 0 && !proseBuf[qIdx].trim()) qIdx -= 1;
            let qPrompt = '';
            let explicitNum = null;
            if (qIdx >= 0) {
              const candidate = proseBuf[qIdx].trim();
              const looksLikeIntro = /questions?.*:$/i.test(candidate);
              if (!looksLikeIntro && candidate.length <= 280) {
                const cleanedQ = cleanChoiceQuestionPrompt(candidate);
                qPrompt = cleanedQ.text;
                explicitNum = cleanedQ.explicitNum;
                proseBuf = proseBuf.slice(0, qIdx);
              }
            }
            flushProse();
            blocks.push({
              type: 'question',
              explicitNum,
              prompt: qPrompt || 'Choose an option:',
              options: opts,
            });
            i = j;
            continue;
          }
        }

        proseBuf.push(line);
        i += 1;
      }
      flushProse();

      // Group adjacent questions into a single interactive choice card set
      const grouped = [];
      let qGroup = [];
      const flushQuestions = () => {
        if (qGroup.length === 0) return;
        const numbered = qGroup.map((q, idx) => ({
          number: q.explicitNum || idx + 1,
          prompt: q.prompt,
          options: q.options,
        }));
        grouped.push({ type: 'choices', questions: numbered });
        qGroup = [];
      };
      for (const b of blocks) {
        if (b.type === 'question') {
          qGroup.push(b);
        } else {
          flushQuestions();
          grouped.push(b);
        }
      }
      flushQuestions();

      const hasChoices = grouped.some((b) => b.type === 'choices');
      return { hasChoices, segments: grouped };
    }

    function submitPromptText(rawPrompt, opts) {
      const prompt = String(rawPrompt || '').trim();
      if (!prompt || isStreaming) return false;
      const now = Date.now();
      if (prompt === lastSubmittedText && now - lastSubmittedAt < 450) {
        return false;
      }
      lastSubmittedText = prompt;
      lastSubmittedAt = now;
      const forceTools = Boolean(opts && opts.useTools);
      const isAutopilot = Boolean(opts && opts.autopilot);
      if (forceTools && !btnToolsToggleEl.disabled && btnToolsToggleEl.getAttribute('aria-pressed') !== 'true') {
        btnToolsToggleEl.setAttribute('aria-pressed', 'true');
        btnToolsToggleEl.classList.add('has-selection');
        btnToolsToggleEl.textContent = 'Tools: On';
      }
      const canIncludeEditor =
        includeEditorEl.checked && !(activeEditorContext && activeEditorContext.excludedByFilter);
      vscode.postMessage({
        type: 'sendPrompt',
        prompt,
        mode: currentMode,
        includeEditor: canIncludeEditor,
        selectedTabUris: Array.from(selectedTabUris),
        useTools: Boolean(
          !btnToolsToggleEl.disabled &&
            (forceTools || btnToolsToggleEl.getAttribute('aria-pressed') === 'true')
        ),
        autopilot: isAutopilot,
      });
      return true;
    }

    function renderChoiceGroupElement(questions) {
      const wrapper = document.createElement('div');
      wrapper.className = 'choice-group';
      const selections = new Map();
      const optionBtnsByQ = new Map();

      const hasAnyRecommended = questions.some((q) => q.options.some((o) => o.recommended));

      const formatReply = () => {
        const parts = [];
        for (const q of questions) {
          const picked = selections.get(q.number);
          if (picked) parts.push(String(q.number) + picked);
        }
        return parts.join(' ');
      };

      const previewEl = document.createElement('span');
      previewEl.className = 'choice-preview';
      const sendBtn = document.createElement('button');
      sendBtn.type = 'button';
      sendBtn.className = 'choice-btn-primary';
      sendBtn.textContent = 'Send Answers';
      sendBtn.disabled = true;

      const syncUi = () => {
        for (const q of questions) {
          const picked = selections.get(q.number);
          const btns = optionBtnsByQ.get(q.number) || [];
          for (const entry of btns) {
            const isSel = picked === entry.key;
            entry.btn.classList.toggle('selected', isSel);
            entry.btn.setAttribute('aria-pressed', isSel ? 'true' : 'false');
          }
        }
        const reply = formatReply();
        previewEl.textContent = reply ? 'Reply: ' + reply : 'Click options to answer';
        sendBtn.disabled = !reply || isStreaming;
      };

      for (const q of questions) {
        const card = document.createElement('div');
        card.className = 'choice-card';

        const qTitle = document.createElement('div');
        qTitle.className = 'choice-question';
        const numSpan = document.createElement('span');
        numSpan.className = 'choice-num';
        numSpan.textContent = String(q.number) + '.';
        qTitle.appendChild(numSpan);
        appendInlineMarkdown(qTitle, q.prompt);
        card.appendChild(qTitle);

        const optList = document.createElement('div');
        optList.className = 'choice-options';
        const btns = [];

        for (const opt of q.options) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'choice-option' + (opt.recommended ? ' recommended' : '');
          btn.setAttribute('aria-pressed', 'false');

          const keyEl = document.createElement('span');
          keyEl.className = 'choice-key';
          keyEl.textContent = opt.key;
          btn.appendChild(keyEl);

          const labelWrap = document.createElement('span');
          labelWrap.className = 'choice-label-wrap';
          const textEl = document.createElement('span');
          appendInlineMarkdown(textEl, opt.label);
          labelWrap.appendChild(textEl);
          btn.appendChild(labelWrap);
          if (opt.recommended) {
            const recTag = document.createElement('span');
            recTag.className = 'choice-rec-tag';
            recTag.textContent = 'Recommended';
            btn.appendChild(recTag);
          }

          btn.addEventListener('click', () => {
            if (selections.get(q.number) === opt.key) {
              selections.delete(q.number);
            } else {
              selections.set(q.number, opt.key);
            }
            syncUi();
          });

          btns.push({ key: opt.key, btn });
          optList.appendChild(btn);
        }

        optionBtnsByQ.set(q.number, btns);
        card.appendChild(optList);
        wrapper.appendChild(card);
      }

      const actionsRow = document.createElement('div');
      actionsRow.className = 'choice-actions';
      actionsRow.appendChild(previewEl);

      const btnRow = document.createElement('div');
      btnRow.className = 'choice-btn-row';

      if (hasAnyRecommended) {
        const recBtn = document.createElement('button');
        recBtn.type = 'button';
        recBtn.className = 'choice-btn-secondary';
        recBtn.textContent = 'Pick Recommended';
        recBtn.addEventListener('click', () => {
          for (const q of questions) {
            const rec = q.options.find((o) => o.recommended);
            if (rec) selections.set(q.number, rec.key);
          }
          syncUi();
        });
        btnRow.appendChild(recBtn);
      }

      const autoBtn = document.createElement('button');
      autoBtn.type = 'button';
      autoBtn.className = 'choice-btn-autopilot';
      autoBtn.textContent = 'Autopilot';
      autoBtn.title = 'Apply recommended picks, stage all edits in Pending Changes, and report the summary';
      autoBtn.addEventListener('click', () => {
        const picks = [];
        for (const q of questions) {
          const chosen = selections.get(q.number);
          const rec = q.options.find((o) => o.recommended);
          if (chosen) picks.push(q.number + chosen);
          else if (rec) picks.push(q.number + rec.key);
        }
        const pickNote = picks.length > 0 ? ' with ' + picks.join(' ') : '';
        const autopilotPrompt =
          'Autopilot' +
          pickNote +
          ' — proceed end-to-end using workspace tools, stage every edit in Pending Changes (do not claim saved to disk), verify diagnostics if helpful, and report a concise summary of all staged changes.';
        submitPromptText(autopilotPrompt, { useTools: true, autopilot: true });
      });
      btnRow.appendChild(autoBtn);

      sendBtn.addEventListener('click', () => {
        const reply = formatReply();
        if (!reply) return;
        submitPromptText(reply);
      });

      btnRow.appendChild(sendBtn);
      actionsRow.appendChild(btnRow);
      wrapper.appendChild(actionsRow);
      syncUi();
      return wrapper;
    }

    function renderModelMessageContent(container, rawText) {
      const parsed = parseInteractiveChoices(rawText);
      if (!parsed.hasChoices) {
        renderMarkdownContent(container, rawText);
        return;
      }
      container.replaceChildren();
      for (const seg of parsed.segments) {
        if (seg.type === 'choices') {
          container.appendChild(renderChoiceGroupElement(seg.questions));
        } else if (seg.text && seg.text.trim()) {
          const mdWrap = document.createElement('div');
          renderMarkdownContent(mdWrap, seg.text);
          while (mdWrap.firstChild) {
            container.appendChild(mdWrap.firstChild);
          }
        }
      }
    }

    function appendMessage(role, text, opts) {
      if (emptyStateEl && emptyStateEl.parentNode) {
        emptyStateEl.remove();
      }
      const options = opts || {};
      const card = document.createElement('article');
      card.className = 'msg ' + role;

      const head = document.createElement('div');
      head.className = 'msg-head';

      const author = document.createElement('div');
      author.className = 'msg-author';
      const nameSpan = document.createElement('span');
      nameSpan.textContent = role === 'user' ? 'You' : 'WesAI';
      author.appendChild(nameSpan);

      if (role === 'model' && options.mode && MODE_LABELS[options.mode]) {
        const meta = document.createElement('span');
        meta.className = 'msg-meta';
        meta.textContent = '· ' + MODE_LABELS[options.mode] + (options.toolsActive ? ' · Tools' : '');
        author.appendChild(meta);
      }

      head.appendChild(author);

      if (role === 'model') {
        const actions = document.createElement('div');
        actions.className = 'msg-actions';

        const copyMsgBtn = document.createElement('button');
        copyMsgBtn.type = 'button';
        copyMsgBtn.className = 'msg-action-btn';
        copyMsgBtn.textContent = 'Copy';
        copyMsgBtn.addEventListener('click', () => {
          const val = card.dataset.rawText || '';
          if (!val) return;
          vscode.postMessage({ type: 'copyCode', code: val });
          copyMsgBtn.textContent = 'Copied';
          setTimeout(() => { copyMsgBtn.textContent = 'Copy'; }, 1400);
        });
        actions.appendChild(copyMsgBtn);
        head.appendChild(actions);
      }

      card.appendChild(head);

      if (role === 'user' && options.contextLabel) {
        const ctxEl = document.createElement('div');
        ctxEl.className = 'msg-context';
        ctxEl.textContent = options.contextLabel;
        card.appendChild(ctxEl);
      }

      const body = document.createElement('div');
      body.className = 'msg-body';

      if (options.waiting) {
        showTypingState(body);
        card.dataset.rawText = '';
      } else {
        const split = splitRawToolBlocksForUi(text);
        if (split.toolEntries.length > 0) {
          renderCollapsibleToolTrace(
            card,
            null,
            role === 'user' ? 'Tool blocks' : 'Workspace tool output',
            split.toolEntries
          );
        }
        if (role === 'user') {
          const userDisplay = split.cleanText || (split.toolEntries.length > 0 ? '' : text);
          if (userDisplay) {
            body.textContent = userDisplay;
          } else {
            body.style.display = 'none';
          }
          card.dataset.rawText = text;
        } else {
          renderModelMessageContent(body, split.cleanText || (split.toolEntries.length > 0 ? '' : text));
          card.dataset.rawText = split.cleanText || text;
        }
      }

      if (body.style.display !== 'none') {
        card.appendChild(body);
      }
      if (!options.waiting && role === 'user' && body.style.display !== 'none') {
        const userTextForStats = body.textContent || '';
        const normLines = userTextForStats.replace(/\\r\\n/g, '\\n').split('\\n').length;
        const charCount = userTextForStats.length;
        if (charCount >= 520 || normLines >= 9) {
          body.classList.add('collapsible');
          const charLabel =
            charCount >= 1000
              ? (charCount / 1000).toFixed(charCount >= 10000 ? 0 : 1).replace(/\\.0$/, '') + 'k chars'
              : charCount + ' chars';
          const statsLabel = normLines + ' lines · ' + charLabel;

          const row = document.createElement('div');
          row.className = 'msg-collapse-row';

          const toggleBtn = document.createElement('button');
          toggleBtn.type = 'button';
          toggleBtn.className = 'msg-collapse-btn';
          toggleBtn.setAttribute('aria-expanded', 'false');
          toggleBtn.textContent = 'Show full (' + statsLabel + ')';
          toggleBtn.addEventListener('click', () => {
            const expanded = body.classList.toggle('expanded');
            toggleBtn.setAttribute('aria-expanded', expanded ? 'true' : 'false');
            toggleBtn.textContent = expanded ? 'Show less' : 'Show full (' + statsLabel + ')';
          });

          const copyBtn = document.createElement('button');
          copyBtn.type = 'button';
          copyBtn.className = 'msg-action-btn';
          copyBtn.textContent = 'Copy';
          copyBtn.addEventListener('click', () => {
            const val = card.dataset.rawText || '';
            if (!val) return;
            vscode.postMessage({ type: 'copyCode', code: val });
            copyBtn.textContent = 'Copied';
            setTimeout(() => { copyBtn.textContent = 'Copy'; }, 1400);
          });

          row.appendChild(toggleBtn);
          row.appendChild(copyBtn);
          card.appendChild(row);
        }
      }
      messagesEl.appendChild(card);
      scrollToBottom(true);
      return body;
    }

    function appendErrorBanner(errorMessage, isAuthError, hasFirebaseAuth) {
      const box = document.createElement('div');
      box.className = 'error-banner';

      const textEl = document.createElement('div');
      textEl.textContent = errorMessage || 'Failed to connect to WesAI.';
      box.appendChild(textEl);

      const actions = document.createElement('div');
      actions.className = 'error-actions';

      const retryBtn = document.createElement('button');
      retryBtn.type = 'button';
      retryBtn.className = 'chip-btn';
      retryBtn.textContent = 'Retry';
      retryBtn.addEventListener('click', () => {
        if (box.parentNode) box.remove();
        vscode.postMessage({ type: 'retryLast' });
      });
      actions.appendChild(retryBtn);

      if (isAuthError) {
        const googleBtn = document.createElement('button');
        googleBtn.type = 'button';
        googleBtn.className = 'chip-btn';
        googleBtn.textContent = hasFirebaseAuth ? 'Reconnect Google' : 'Sign in with Google';
        googleBtn.addEventListener('click', () => vscode.postMessage({ type: 'signInGoogle' }));
        actions.appendChild(googleBtn);

        const keyBtn = document.createElement('button');
        keyBtn.type = 'button';
        keyBtn.className = 'chip-btn';
        keyBtn.textContent = 'Set API Key';
        keyBtn.addEventListener('click', () => vscode.postMessage({ type: 'setAuthToken' }));
        actions.appendChild(keyBtn);
      }

      box.appendChild(actions);
      messagesEl.appendChild(box);
      scrollToBottom(true);
    }

    let lastSubmittedText = '';
    let lastSubmittedAt = 0;

    document.getElementById('composerForm').addEventListener('submit', (e) => {
      e.preventDefault();
      if (isStreaming) {
        vscode.postMessage({ type: 'stopStream' });
        return;
      }
      const prompt = promptInputEl.value.trim();
      if (!prompt) return;
      const now = Date.now();
      if (prompt === lastSubmittedText && now - lastSubmittedAt < 450) {
        return;
      }
      lastSubmittedText = prompt;
      lastSubmittedAt = now;
      promptInputEl.value = '';
      autoGrowTextarea();
      const canIncludeEditor =
        includeEditorEl.checked && !(activeEditorContext && activeEditorContext.excludedByFilter);
      vscode.postMessage({
        type: 'sendPrompt',
        prompt,
        mode: currentMode,
        includeEditor: canIncludeEditor,
        selectedTabUris: Array.from(selectedTabUris),
        useTools: Boolean(btnToolsToggleEl.getAttribute('aria-pressed') === 'true' && !btnToolsToggleEl.disabled),
      });
    });

    let slashCommandsCatalog = [];
    let activeSlashMatches = [];
    let activeSlashIndex = 0;

    function closeSlashMenu() {
      activeSlashMatches = [];
      activeSlashIndex = 0;
      slashMenuEl.hidden = true;
      slashMenuEl.replaceChildren();
    }

    function applySlashCommand(cmd) {
      if (!cmd) return;
      promptInputEl.value = cmd.template || (cmd.label + ' ');
      if (cmd.autoEnableTools && !btnToolsToggleEl.disabled && btnToolsToggleEl.getAttribute('aria-pressed') !== 'true') {
        btnToolsToggleEl.setAttribute('aria-pressed', 'true');
        btnToolsToggleEl.classList.add('has-selection');
        btnToolsToggleEl.textContent = 'Tools: On';
      }
      closeSlashMenu();
      autoGrowTextarea();
      promptInputEl.focus();
      const endPos = promptInputEl.value.length;
      promptInputEl.setSelectionRange(endPos, endPos);
    }

    function updateSlashMenu() {
      if (!Array.isArray(slashCommandsCatalog) || slashCommandsCatalog.length === 0) {
        closeSlashMenu();
        return;
      }
      const val = promptInputEl.value;
      const m = val.match(/^\\/([a-z0-9_-]*)$/i);
      if (!m) {
        closeSlashMenu();
        return;
      }
      const query = m[1].toLowerCase();
      activeSlashMatches = query
        ? slashCommandsCatalog.filter(
            (c) =>
              String(c.id || '').toLowerCase().startsWith(query) ||
              String(c.description || '').toLowerCase().includes(query)
          )
        : slashCommandsCatalog.slice();
      if (activeSlashMatches.length === 0) {
        closeSlashMenu();
        return;
      }
      if (activeSlashIndex >= activeSlashMatches.length) {
        activeSlashIndex = 0;
      }
      slashMenuEl.replaceChildren();
      activeSlashMatches.forEach((cmd, idx) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.role = 'option';
        btn.className = 'slash-item' + (idx === activeSlashIndex ? ' active' : '');
        btn.setAttribute('aria-selected', idx === activeSlashIndex ? 'true' : 'false');
        btn.addEventListener('mousedown', (ev) => {
          ev.preventDefault();
          applySlashCommand(cmd);
        });
        const labelSpan = document.createElement('span');
        labelSpan.className = 'slash-item-cmd';
        labelSpan.textContent = cmd.label || ('/' + cmd.id);
        const descSpan = document.createElement('span');
        descSpan.className = 'slash-item-desc';
        descSpan.textContent = cmd.description || '';
        btn.appendChild(labelSpan);
        btn.appendChild(descSpan);
        slashMenuEl.appendChild(btn);
      });
      slashMenuEl.hidden = false;
    }

    promptInputEl.addEventListener('input', () => {
      autoGrowTextarea();
      updateSlashMenu();
    });
    promptInputEl.addEventListener('blur', () => {
      closeSlashMenu();
    });
    promptInputEl.addEventListener('keydown', (e) => {
      if (e.isComposing || e.keyCode === 229) return;
      if (!slashMenuEl.hidden && activeSlashMatches.length > 0) {
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          activeSlashIndex = (activeSlashIndex + 1) % activeSlashMatches.length;
          updateSlashMenu();
          return;
        }
        if (e.key === 'ArrowUp') {
          e.preventDefault();
          activeSlashIndex = (activeSlashIndex - 1 + activeSlashMatches.length) % activeSlashMatches.length;
          updateSlashMenu();
          return;
        }
        if (e.key === 'Escape') {
          e.preventDefault();
          closeSlashMenu();
          return;
        }
        if (e.key === 'Tab' || (e.key === 'Enter' && !e.shiftKey)) {
          e.preventDefault();
          applySlashCommand(activeSlashMatches[activeSlashIndex]);
          return;
        }
      }
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        document.getElementById('composerForm').requestSubmit();
      }
    });

    includeEditorEl.addEventListener('change', () => {
      if (activeEditorContext && activeEditorContext.excludedByFilter) return;
      userIncludeEditorPref = includeEditorEl.checked;
      updateContextBar();
    });

    btnToolsToggleEl.addEventListener('click', () => {
      if (btnToolsToggleEl.disabled) return;
      const nextActive = btnToolsToggleEl.getAttribute('aria-pressed') !== 'true';
      btnToolsToggleEl.setAttribute('aria-pressed', nextActive ? 'true' : 'false');
      btnToolsToggleEl.classList.toggle('has-selection', nextActive);
      btnToolsToggleEl.textContent = nextActive ? 'Tools: On' : 'Tools: Off';
    });

    btnTabsPickerEl.addEventListener('click', () => {
      if (btnTabsPickerEl.disabled) return;
      const nextOpen = tabsPanelEl.hidden;
      tabsPanelEl.hidden = !nextOpen;
      btnTabsPickerEl.setAttribute('aria-expanded', nextOpen ? 'true' : 'false');
    });

    btnSelectAllTabsEl.addEventListener('click', () => {
      for (const tab of currentOpenTabs) {
        if (tab.excludedByFilter) continue;
        if (selectedTabUris.size >= MAX_SELECTABLE_OPEN_TABS) break;
        selectedTabUris.add(tab.uri);
      }
      renderTabsPicker();
      updateContextBar();
    });

    btnClearTabsEl.addEventListener('click', () => {
      selectedTabUris.clear();
      renderTabsPicker();
      updateContextBar();
    });

    btnCloseTabsEl.addEventListener('click', () => {
      tabsPanelEl.hidden = true;
      btnTabsPickerEl.setAttribute('aria-expanded', 'false');
      btnTabsPickerEl.focus();
    });

    tabsPanelEl.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        tabsPanelEl.hidden = true;
        btnTabsPickerEl.setAttribute('aria-expanded', 'false');
        btnTabsPickerEl.focus();
      }
    });

    modeTriggerEl.addEventListener('click', () => {
      if (modeListboxEl.hidden) {
        openModeMenu();
      } else {
        closeModeMenu(false);
      }
    });

    modeTriggerEl.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openModeMenu();
      }
    });

    modeOptionEls.forEach((opt, idx) => {
      opt.addEventListener('click', () => {
        const modeVal = opt.getAttribute('data-mode');
        if (modeVal) setSelectedMode(modeVal);
        closeModeMenu(true);
      });
      opt.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          modeOptionEls[(idx + 1) % modeOptionEls.length].focus();
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          modeOptionEls[(idx - 1 + modeOptionEls.length) % modeOptionEls.length].focus();
        } else if (e.key === 'Home') {
          e.preventDefault();
          modeOptionEls[0].focus();
        } else if (e.key === 'End') {
          e.preventDefault();
          modeOptionEls[modeOptionEls.length - 1].focus();
        } else if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          const modeVal = opt.getAttribute('data-mode');
          if (modeVal) setSelectedMode(modeVal);
          closeModeMenu(true);
        } else if (e.key === 'Escape' || e.key === 'Tab') {
          closeModeMenu(e.key === 'Escape');
        }
      });
    });

    projectTriggerEl.addEventListener('click', () => {
      if (projectListboxEl.hidden) {
        openProjectMenu();
      } else {
        closeProjectMenu(false);
      }
    });

    projectTriggerEl.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openProjectMenu();
      }
    });

    document.addEventListener('click', (e) => {
      if (!modePickerEl.contains(e.target)) {
        closeModeMenu(false);
      }
      if (!projectPickerEl.contains(e.target)) {
        closeProjectMenu(false);
      }
    });
    window.addEventListener('blur', () => {
      closeModeMenu(false);
      closeProjectMenu(false);
    });

    btnAccountEl.addEventListener('click', () => {
      if (currentFirebaseUser) {
        toggleSettingsPanel();
      } else {
        vscode.postMessage({ type: 'signInGoogle' });
      }
    });
    btnDrawerSignInEl.addEventListener('click', () => vscode.postMessage({ type: 'signInGoogle' }));
    btnEmptySignInEl.addEventListener('click', () => vscode.postMessage({ type: 'signInGoogle' }));
    btnRefreshContextEl.addEventListener('click', () => vscode.postMessage({ type: 'refreshFirebaseContext' }));
    btnSignOutEl.addEventListener('click', () => vscode.postMessage({ type: 'signOutFirebase' }));

    btnHistoryEl.addEventListener('click', () => {
      const willOpen = historyPanelEl.hidden;
      toggleHistoryPanel(willOpen);
      if (willOpen) vscode.postMessage({ type: 'refreshCloudSessions' });
    });
    document.getElementById('btnCloseHistory').addEventListener('click', () => {
      toggleHistoryPanel(false);
      btnHistoryEl.focus();
    });
    document.getElementById('btnRefreshHistory').addEventListener('click', () => {
      vscode.postMessage({ type: 'refreshCloudSessions' });
    });
    historyPanelEl.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        toggleHistoryPanel(false);
        btnHistoryEl.focus();
      }
    });
    btnOpenWebEl.addEventListener('click', () => vscode.postMessage({ type: 'openInWeb' }));

    btnSettingsEl.addEventListener('click', () => toggleSettingsPanel());
    document.getElementById('btnCloseSettings').addEventListener('click', () => {
      toggleSettingsPanel(false);
      btnSettingsEl.focus();
    });
    settingsPanelEl.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        toggleSettingsPanel(false);
        btnSettingsEl.focus();
      }
    });
    document.getElementById('btnSaveSettings').addEventListener('click', () => {
      vscode.postMessage({
        type: 'saveSettings',
        customInstructions: customInstructionsInputEl.value,
        excludedPatterns: excludedPatternsInputEl.value,
        enableWorkspaceTools: Boolean(enableWorkspaceToolsInputEl.checked),
        injectPersonalMemory: Boolean(injectPersonalMemoryInputEl.checked),
        autoCompactContext: Boolean(autoCompactContextInputEl.checked),
      });
    });
    btnCompactContextEl.addEventListener('click', () => {
      if (btnCompactContextEl.disabled) return;
      vscode.postMessage({ type: 'compactContext' });
    });
    btnApplyAllPendingEl.addEventListener('click', () => {
      vscode.postMessage({ type: 'applyAllPendingChanges' });
    });
    btnRejectAllPendingEl.addEventListener('click', () => {
      vscode.postMessage({ type: 'rejectAllPendingChanges' });
    });
    btnApproveCommandEl.addEventListener('click', () => {
      if (!activePendingCommandId) return;
      vscode.postMessage({ type: 'approvePendingCommand', id: activePendingCommandId, decision: 'allow' });
    });
    btnDenyCommandEl.addEventListener('click', () => {
      if (!activePendingCommandId) return;
      vscode.postMessage({ type: 'approvePendingCommand', id: activePendingCommandId, decision: 'deny' });
    });

    function renderPendingCommandBar(item) {
      if (!item || !item.id) {
        activePendingCommandId = '';
        commandBarEl.hidden = true;
        commandBarEl.classList.remove('high-risk');
        commandBarCodeEl.textContent = '';
        commandBarMetaEl.textContent = '';
        return;
      }
      activePendingCommandId = String(item.id);
      const highRisk = Boolean(item.highRisk);
      commandBarEl.hidden = false;
      commandBarEl.classList.toggle('high-risk', highRisk);
      commandBarTitleEl.textContent = highRisk ? 'Caution: review command' : 'Run command?';
      commandBarCodeEl.textContent = String(item.command || '');
      commandBarMetaEl.textContent =
        'cwd: ' + (item.cwdRel || '.') + ' · timeout: ' + (item.timeoutSec || 60) + 's' + (highRisk ? ' · Potentially destructive' : '');
      if (highRisk) {
        btnDenyCommandEl.focus();
      } else {
        btnApproveCommandEl.focus();
      }
    }

    function renderPendingChangesBar(items) {
      if (!Array.isArray(items) || items.length === 0) {
        pendingBarEl.hidden = true;
        pendingListEl.replaceChildren();
        return;
      }
      pendingBarEl.hidden = false;
      const totalAdd = items.reduce((sum, item) => sum + (Number(item.addedLines) || 0), 0);
      const totalDel = items.reduce((sum, item) => sum + (Number(item.removedLines) || 0), 0);
      pendingSummaryEl.replaceChildren();
      const countSpan = document.createElement('span');
      countSpan.textContent = items.length + (items.length === 1 ? ' file changed' : ' files changed');
      pendingSummaryEl.appendChild(countSpan);
      if (totalAdd > 0) {
        const addSpan = document.createElement('span');
        addSpan.className = 'diff-stat-add';
        addSpan.textContent = '+' + totalAdd;
        pendingSummaryEl.appendChild(addSpan);
      }
      if (totalDel > 0) {
        const delSpan = document.createElement('span');
        delSpan.className = 'diff-stat-del';
        delSpan.textContent = '-' + totalDel;
        pendingSummaryEl.appendChild(delSpan);
      }

      btnApplyAllPendingEl.textContent = items.length === 1 ? 'Apply' : 'Apply All';
      btnRejectAllPendingEl.textContent = items.length === 1 ? 'Reject' : 'Reject All';

      pendingListEl.replaceChildren();
      for (const item of items) {
        const relPath = String(item.relPath || '');
        const row = document.createElement('div');
        row.className = 'pending-row';

        const fileBtn = document.createElement('button');
        fileBtn.type = 'button';
        fileBtn.className = 'pending-file-btn';
        fileBtn.title = 'Inspect diff for ' + relPath;
        fileBtn.addEventListener('click', () => {
          vscode.postMessage({ type: 'openPendingDiff', relPath });
        });

        const nameSpan = document.createElement('span');
        nameSpan.className = 'pending-file-name';
        nameSpan.textContent = relPath;
        fileBtn.appendChild(nameSpan);

        if (!item.exists) {
          const newTag = document.createElement('span');
          newTag.className = 'pending-new-tag';
          newTag.textContent = 'NEW';
          fileBtn.appendChild(newTag);
        }

        if (item.addedLines > 0) {
          const a = document.createElement('span');
          a.className = 'diff-stat-add';
          a.textContent = '+' + item.addedLines;
          fileBtn.appendChild(a);
        }
        if (item.removedLines > 0) {
          const d = document.createElement('span');
          d.className = 'diff-stat-del';
          d.textContent = '-' + item.removedLines;
          fileBtn.appendChild(d);
        }

        const actions = document.createElement('div');
        actions.className = 'pending-row-actions';

        if (items.length > 1) {
          const applyBtn = document.createElement('button');
          applyBtn.type = 'button';
          applyBtn.className = 'pending-btn apply';
          applyBtn.textContent = 'Apply';
          applyBtn.title = 'Apply changes to ' + relPath;
          applyBtn.addEventListener('click', () => {
            vscode.postMessage({ type: 'applyPendingChange', relPath });
          });

          const rejectBtn = document.createElement('button');
          rejectBtn.type = 'button';
          rejectBtn.className = 'pending-btn reject';
          rejectBtn.textContent = '×';
          rejectBtn.title = 'Discard changes to ' + relPath;
          rejectBtn.setAttribute('aria-label', 'Reject ' + relPath);
          rejectBtn.addEventListener('click', () => {
            vscode.postMessage({ type: 'rejectPendingChange', relPath });
          });

          actions.appendChild(applyBtn);
          actions.appendChild(rejectBtn);
        }

        row.appendChild(fileBtn);
        row.appendChild(actions);
        pendingListEl.appendChild(row);
      }
    }
    document.getElementById('btnResetPatterns').addEventListener('click', () => {
      vscode.postMessage({ type: 'resetExcludedPatterns' });
    });
    document.getElementById('btnOpenVsCodeSettings').addEventListener('click', () => {
      vscode.postMessage({ type: 'openVsCodeSettings' });
    });

    document.getElementById('btnClear').addEventListener('click', () => vscode.postMessage({ type: 'clearHistory' }));
    document.getElementById('btnServer').addEventListener('click', () => vscode.postMessage({ type: 'configureServer' }));
    document.getElementById('btnToken').addEventListener('click', () => vscode.postMessage({ type: 'setAuthToken' }));

    document.querySelectorAll('.starter-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const action = btn.getAttribute('data-action');
        if (action) vscode.postMessage({ type: 'quickAction', action });
      });
    });

    window.addEventListener('message', (event) => {
      const msg = event.data || {};
      if (msg.type === 'settings') {
        if (Array.isArray(msg.slashCommands)) {
          slashCommandsCatalog = msg.slashCommands;
        }
        hostLabelEl.textContent = formatHost(msg.serverUrl);
        const authDesc = msg.firebaseUser
          ? ' (Google: ' + msg.firebaseUser.email + ')'
          : msg.hasToken
            ? ' (API key saved)'
            : ' (Not signed in)';
        hostLabelEl.title = (msg.serverUrl || 'WesAI') + authDesc;
        btnTokenEl.classList.toggle('configured', Boolean(msg.hasToken));
        btnTokenEl.title = msg.hasToken ? 'API key saved (click to update or clear)' : 'Set API Key';
        updateAccountUi(msg);
        if (msg.defaultMode) setSelectedMode(msg.defaultMode);
        if (typeof msg.includeActiveFile === 'boolean') {
          userIncludeEditorPref = msg.includeActiveFile;
          updateContextBar();
        }
        const customInstr = typeof msg.customInstructions === 'string' ? msg.customInstructions : '';
        if (document.activeElement !== customInstructionsInputEl) {
          customInstructionsInputEl.value = customInstr;
        }
        btnSettingsEl.classList.toggle('configured', Boolean(customInstr.trim()));
        if (Array.isArray(msg.excludedContextPatterns) && document.activeElement !== excludedPatternsInputEl) {
          excludedPatternsInputEl.value = msg.excludedContextPatterns.join(', ');
        }
        if (typeof msg.enableWorkspaceTools === 'boolean') {
          enableWorkspaceToolsInputEl.checked = msg.enableWorkspaceTools;
          btnToolsToggleEl.disabled = !msg.enableWorkspaceTools;
          if (!msg.enableWorkspaceTools) {
            btnToolsToggleEl.setAttribute('aria-pressed', 'false');
            btnToolsToggleEl.classList.remove('has-selection');
            btnToolsToggleEl.textContent = 'Tools: Off';
          }
        }
        if (typeof msg.injectPersonalMemory === 'boolean') {
          injectPersonalMemoryInputEl.checked = msg.injectPersonalMemory;
        }
        if (typeof msg.autoCompactContext === 'boolean') {
          autoCompactContextInputEl.checked = msg.autoCompactContext;
        }
      } else if (msg.type === 'contextUsage') {
        const u = msg.usage;
        if (u && (u.messageCount > 0 || u.hasSummary)) {
          contextMeterEl.hidden = false;
          contextMeterEl.classList.toggle('warn', u.level === 'warn');
          contextMeterEl.classList.toggle('high', u.level === 'high');
          contextMeterFillEl.style.width = Math.max(2, u.percent) + '%';
          const usedLabel = u.usedTokens >= 1000 ? (u.usedTokens >= 10000 ? Math.round(u.usedTokens / 1000) + 'k' : (u.usedTokens / 1000).toFixed(1) + 'k') : String(u.usedTokens);
          const budgetLabel = Math.round(u.budgetTokens / 1000) + 'k';
          const hint = u.level === 'high'
            ? ' · Compacting soon'
            : u.shouldSuggestCompact
              ? ' · Compact recommended'
              : u.hasSummary
                ? ' · Brief active'
                : '';
          contextMeterLabelEl.textContent = u.percent + '% (~' + usedLabel + '/' + budgetLabel + ')' + hint;
          btnCompactContextEl.disabled = Boolean(msg.compacting) || !u.canCompact;
          btnCompactContextEl.textContent = msg.compacting ? 'Compacting…' : 'Compact';
          btnCompactContextEl.classList.toggle('suggest', u.level === 'warn' && !msg.compacting);
          btnCompactContextEl.classList.toggle('urgent', u.level === 'high' && !msg.compacting);
        } else {
          contextMeterEl.hidden = true;
        }
      } else if (msg.type === 'contextCompacted') {
        const div = document.createElement('div');
        div.className = 'compacted-divider';
        div.textContent = msg.note || 'Context compacted';
        messagesEl.appendChild(div);
        scrollToBottom(true);
        if (msg.usage) {
          contextMeterEl.hidden = false;
          contextMeterEl.classList.toggle('warn', msg.usage.level === 'warn');
          contextMeterEl.classList.toggle('high', msg.usage.level === 'high');
          contextMeterFillEl.style.width = Math.max(2, msg.usage.percent) + '%';
          const usedK = msg.usage.usedTokens >= 1000 ? (msg.usage.usedTokens / 1000).toFixed(1) + 'k' : String(msg.usage.usedTokens);
          const budgetK = Math.round(msg.usage.budgetTokens / 1000) + 'k';
          contextMeterLabelEl.textContent = msg.usage.percent + '% (~' + usedK + '/' + budgetK + ') · Brief active';
          btnCompactContextEl.disabled = !msg.usage.canCompact;
          btnCompactContextEl.textContent = 'Compact';
          btnCompactContextEl.classList.toggle('suggest', msg.usage.level === 'warn');
          btnCompactContextEl.classList.toggle('urgent', msg.usage.level === 'high');
        }
      } else if (msg.type === 'pendingChanges') {
        renderPendingChangesBar(msg.items);
      } else if (msg.type === 'pendingCommandApproval') {
        renderPendingCommandBar(msg.item);
      } else if (msg.type === 'authStatus') {
        const signingIn = Boolean(msg.signingIn);
        btnDrawerSignInEl.disabled = signingIn;
        btnEmptySignInEl.disabled = signingIn;
        btnDrawerSignInEl.textContent = signingIn ? 'Connecting…' : 'Sign in';
        btnEmptySignInEl.textContent = signingIn ? 'Connecting…' : 'Sign in with Google';
        statusLineEl.textContent = msg.status || '';
      } else if (msg.type === 'settingsSaved') {
        settingsSavedBadgeEl.classList.add('visible');
        if (savedBadgeTimer) clearTimeout(savedBadgeTimer);
        savedBadgeTimer = setTimeout(() => {
          settingsSavedBadgeEl.classList.remove('visible');
        }, 1800);
      } else if (msg.type === 'openSettings') {
        toggleSettingsPanel(true);
      } else if (msg.type === 'editorContext') {
        activeEditorContext = msg.context || null;
        currentOpenTabs = Array.isArray(msg.openTabs) ? msg.openTabs : [];
        renderTabsPicker();
        updateContextBar();
      } else if (msg.type === 'focusInput') {
        promptInputEl.focus();
      } else if (msg.type === 'historyReset') {
        if (typeof msg.activeSessionId === 'string') {
          currentActiveSessionId = msg.activeSessionId;
          btnOpenWebEl.title = currentActiveSessionId
            ? 'Continue current chat in WesAI Web'
            : 'Open WesAI Web';
          btnOpenWebEl.classList.toggle('configured', Boolean(currentActiveSessionId));
          btnHistoryEl.classList.toggle('configured', Boolean(currentActiveSessionId));
          renderCloudHistoryList();
        }
        if (msg.mode) setSelectedMode(msg.mode);
        messagesEl.replaceChildren();
        if (!Array.isArray(msg.history) || msg.history.length === 0) {
          messagesEl.appendChild(emptyStateEl);
        } else {
          for (const item of msg.history) {
            appendMessage(item.role === 'user' ? 'user' : 'model', item.content || '', {
              contextLabel: item.contextLabel,
              mode: item.mode,
              toolsActive: Boolean(item.toolsActive),
            });
          }
        }
      } else if (msg.type === 'streamStart') {
        appendMessage('user', msg.userText || '', { contextLabel: msg.contextLabel });
        streamingRawText = '';
        streamingBody = appendMessage('model', '', {
          mode: msg.mode,
          toolsActive: Boolean(msg.toolsActive),
          waiting: true,
        });
        setStreamingState(true);
      } else if (msg.type === 'streamStatus') {
        statusLineEl.textContent = msg.status || '';
      } else if (msg.type === 'streamToolTrace') {
        if (streamingBody && streamingBody.parentNode && Array.isArray(msg.entries) && msg.entries.length > 0) {
          let traceEl = streamingBody.parentNode.querySelector('.tool-trace');
          if (!traceEl) {
            traceEl = document.createElement('details');
            traceEl.className = 'tool-trace';
            const sumEl = document.createElement('summary');
            traceEl.appendChild(sumEl);
            const listEl = document.createElement('div');
            listEl.className = 'tool-trace-list';
            traceEl.appendChild(listEl);
            streamingBody.parentNode.insertBefore(traceEl, streamingBody);
          }
          const summaryEl = traceEl.querySelector('summary');
          if (summaryEl) {
            const count = msg.entries.length;
            summaryEl.textContent = 'Workspace tools used (' + count + ')';
          }
          const listEl = traceEl.querySelector('.tool-trace-list');
          if (listEl) {
            listEl.replaceChildren();
            for (const entry of msg.entries) {
              const row = document.createElement('div');
              row.textContent = String(entry || '');
              listEl.appendChild(row);
            }
          }
          scrollToBottom(isNearBottom());
        }
      } else if (msg.type === 'streamChunk') {
        if (streamingBody) {
          const stickBottom = isNearBottom();
          streamingRawText = msg.text || '';
          if (streamingBody.parentNode) streamingBody.parentNode.dataset.rawText = streamingRawText;
          renderMarkdownContent(streamingBody, streamingRawText);
          scrollToBottom(stickBottom);
        }
      } else if (msg.type === 'streamDone') {
        setStreamingState(false);
        if (streamingBody) {
          const split = splitRawToolBlocksForUi(msg.text || '');
          if (streamingBody.parentNode && split.toolEntries.length > 0 && !streamingBody.parentNode.querySelector('.tool-trace')) {
            renderCollapsibleToolTrace(
              streamingBody.parentNode,
              streamingBody,
              'Workspace tool output',
              split.toolEntries
            );
          }
          const finalVal = split.cleanText || (split.toolEntries.length > 0 ? '' : (msg.text || '(Empty response)'));
          if (streamingBody.parentNode) streamingBody.parentNode.dataset.rawText = finalVal;
          renderModelMessageContent(streamingBody, finalVal);
          scrollToBottom(false);
        }
        streamingBody = null;
        streamingRawText = '';
      } else if (msg.type === 'streamStopped') {
        if (streamingBody && !streamingRawText && streamingBody.parentNode) {
          streamingBody.parentNode.remove();
        }
        streamingBody = null;
        streamingRawText = '';
        setStreamingState(false);
      } else if (msg.type === 'streamError') {
        if (streamingBody && streamingBody.parentNode) {
          streamingBody.parentNode.remove();
        }
        streamingBody = null;
        streamingRawText = '';
        setStreamingState(false);
        appendErrorBanner(msg.error, Boolean(msg.isAuthError), Boolean(msg.hasFirebaseAuth));
      }
    });

    vscode.postMessage({ type: 'ready' });
  </script>
</body>
</html>`;
  }
}
