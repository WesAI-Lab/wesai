import * as vscode from 'vscode';
import {
  DEFAULT_EXCLUDED_CONTEXT_PATTERNS,
  matchExcludedContextFile,
  normalizeExcludedPatterns,
} from './contextFilter';
import {
  capOpenTabContent,
  MAX_OPEN_TABS_COUNT,
  MAX_OPEN_TAB_FILE_CHARS,
  MAX_OPEN_TABS_TOTAL_CHARS,
  type OpenTabDescriptor,
  type OpenTabFilePayload,
} from './openTabsContext';
import { WesAISidebarProvider, type EditorContextPayload } from './sidebarProvider';
import {
  registerDiffPreviewProvider,
  scaffoldManifestIntoWorkspace,
} from './diffPreview';
import { parseAppManifestJson } from './manifestScaffold';
import {
  collectWorkspaceDiagnosticsSummary,
  runGitDiffSummary,
  runGitStatusSummary,
} from './workspaceTools';

const AUTH_TOKEN_SECRET_KEY = 'wesai.authToken';
const DEFAULT_MAX_EDITOR_CONTEXT_CHARS = 100000;
const ALLOWED_TAB_SCHEMES = new Set(['file', 'untitled', 'vscode-remote']);

function getMaxEditorContextChars(): number {
  const config = vscode.workspace.getConfiguration('wesai');
  const raw = config.get<number>('maxContextChars', DEFAULT_MAX_EDITOR_CONTEXT_CHARS);
  if (typeof raw !== 'number' || !Number.isFinite(raw)) {
    return DEFAULT_MAX_EDITOR_CONTEXT_CHARS;
  }
  return Math.max(8000, Math.min(250000, Math.floor(raw)));
}

function getExcludedPatternsFromConfig(): string[] {
  const config = vscode.workspace.getConfiguration('wesai');
  const raw = config.get<unknown>('excludedContextPatterns');
  if (raw === undefined) {
    return [...DEFAULT_EXCLUDED_CONTEXT_PATTERNS];
  }
  return normalizeExcludedPatterns(raw);
}

function getActiveEditorContext(): EditorContextPayload | undefined {
  const editor = vscode.window.activeTextEditor;
  if (!editor) return undefined;

  const doc = editor.document;
  if (!ALLOWED_TAB_SCHEMES.has(doc.uri.scheme)) return undefined;
  const fileName = vscode.workspace.asRelativePath(doc.uri, false);
  const filterMatch = matchExcludedContextFile(fileName, getExcludedPatternsFromConfig());
  if (filterMatch.excluded) {
    return {
      fileName,
      languageId: doc.languageId,
      hasSelection: false,
      startLine: 1,
      endLine: 1,
      truncated: false,
      code: '',
      excludedByFilter: true,
      matchedPattern: filterMatch.matchedPattern,
    };
  }

  const selection = editor.selection;
  const hasSelection = !selection.isEmpty;
  const rawText = hasSelection ? doc.getText(selection) : doc.getText();
  const maxChars = getMaxEditorContextChars();
  const truncated = rawText.length > maxChars;
  const text = truncated ? rawText.slice(0, maxChars) : rawText;

  return {
    fileName,
    languageId: doc.languageId,
    hasSelection,
    startLine: (hasSelection ? selection.start.line : 0) + 1,
    endLine: (hasSelection ? selection.end.line : Math.max(0, doc.lineCount - 1)) + 1,
    truncated,
    code: text,
  };
}

function warnIfExcluded(editorCtx: EditorContextPayload): boolean {
  if (!editorCtx.excludedByFilter) return false;
  const rule = editorCtx.matchedPattern || 'sensitive file pattern';
  vscode.window.showWarningMessage(
    `WesAI blocked sharing "${editorCtx.fileName}" because it matches excluded pattern (${rule}).`
  );
  return true;
}

function getActiveFileDiagnosticsSummary(): string | undefined {
  const editor = vscode.window.activeTextEditor;
  if (!editor || !ALLOWED_TAB_SCHEMES.has(editor.document.uri.scheme)) return undefined;
  const diagnostics = vscode.languages
    .getDiagnostics(editor.document.uri)
    .filter(
      (d) =>
        d.severity === vscode.DiagnosticSeverity.Error ||
        d.severity === vscode.DiagnosticSeverity.Warning
    )
    .slice(0, 20);

  if (diagnostics.length === 0) return undefined;

  return diagnostics
    .map((d) => {
      const severity = d.severity === vscode.DiagnosticSeverity.Error ? 'ERROR' : 'WARN';
      const line = d.range.start.line + 1;
      const col = d.range.start.character + 1;
      return `- [${severity}] Line ${line}:${col} — ${d.message}`;
    })
    .join('\n');
}

function getOpenTabUriMap(): Map<string, { uri: vscode.Uri; isDirty: boolean; isActive: boolean }> {
  const map = new Map<string, { uri: vscode.Uri; isDirty: boolean; isActive: boolean }>();
  for (const group of vscode.window.tabGroups.all) {
    for (const tab of group.tabs) {
      if (!(tab.input instanceof vscode.TabInputText)) continue;
      const uri = tab.input.uri;
      if (!ALLOWED_TAB_SCHEMES.has(uri.scheme)) continue;
      const key = uri.toString();
      if (!map.has(key)) {
        map.set(key, {
          uri,
          isDirty: Boolean(tab.isDirty),
          isActive: Boolean(tab.isActive && group.isActive),
        });
      }
    }
  }
  return map;
}

function getOpenTabDescriptors(): OpenTabDescriptor[] {
  const activeUriString = vscode.window.activeTextEditor?.document.uri.toString();
  const excludedPatterns = getExcludedPatternsFromConfig();
  const openMap = getOpenTabUriMap();
  const descriptors: OpenTabDescriptor[] = [];

  for (const [uriStr, entry] of openMap.entries()) {
    if (uriStr === activeUriString) continue;
    const fileName = vscode.workspace.asRelativePath(entry.uri, false);
    const openDoc = vscode.workspace.textDocuments.find((d) => d.uri.toString() === uriStr);
    const filterMatch = matchExcludedContextFile(fileName, excludedPatterns);
    descriptors.push({
      uri: uriStr,
      fileName,
      languageId: openDoc?.languageId || 'text',
      isDirty: Boolean(entry.isDirty || openDoc?.isDirty),
      isActiveTab: entry.isActive,
      ...(filterMatch.excluded
        ? { excludedByFilter: true, matchedPattern: filterMatch.matchedPattern }
        : {}),
    });
  }

  return descriptors;
}

async function readSelectedOpenTabs(selectedUris: string[]): Promise<OpenTabFilePayload[]> {
  if (!Array.isArray(selectedUris) || selectedUris.length === 0) {
    return [];
  }

  const activeUriString = vscode.window.activeTextEditor?.document.uri.toString();
  const excludedPatterns = getExcludedPatternsFromConfig();
  const openMap = getOpenTabUriMap();
  const seen = new Set<string>();
  const results: OpenTabFilePayload[] = [];
  let remainingBudget = MAX_OPEN_TABS_TOTAL_CHARS;

  for (const rawUri of selectedUris) {
    if (typeof rawUri !== 'string') continue;
    const uriStr = rawUri.trim();
    if (!uriStr || seen.has(uriStr) || uriStr === activeUriString) continue;
    seen.add(uriStr);

    const openEntry = openMap.get(uriStr);
    if (!openEntry) continue;

    const fileName = vscode.workspace.asRelativePath(openEntry.uri, false);
    const filterMatch = matchExcludedContextFile(fileName, excludedPatterns);
    if (filterMatch.excluded) {
      continue;
    }

    if (results.length >= MAX_OPEN_TABS_COUNT || remainingBudget <= 0) {
      break;
    }

    try {
      const doc = await vscode.workspace.openTextDocument(openEntry.uri);
      const rawText = doc.getText();
      const { text, truncated } = capOpenTabContent(
        rawText,
        remainingBudget,
        MAX_OPEN_TAB_FILE_CHARS
      );
      remainingBudget = Math.max(0, remainingBudget - text.length);

      results.push({
        uri: uriStr,
        fileName,
        languageId: doc.languageId || 'text',
        startLine: 1,
        endLine: Math.max(1, doc.lineCount),
        truncated,
        code: text,
      });
    } catch {
      // Skip unreadable or closed tab cleanly
    }
  }

  return results;
}

export function activate(context: vscode.ExtensionContext): void {
  registerDiffPreviewProvider(context);

  const sidebarProvider = new WesAISidebarProvider(
    context,
    () => getActiveEditorContext(),
    () => getOpenTabDescriptors(),
    (uris) => readSelectedOpenTabs(uris)
  );

  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider(WesAISidebarProvider.viewType, sidebarProvider, {
      webviewOptions: { retainContextWhenHidden: true },
    })
  );

  const openChatCmd = vscode.commands.registerCommand('wesai.openChat', async () => {
    await vscode.commands.executeCommand('workbench.view.extension.wesai');
    sidebarProvider.focusInput();
  });

  const askSelectionCmd = vscode.commands.registerCommand('wesai.askSelection', async () => {
    const editorCtx = getActiveEditorContext();
    if (!editorCtx) {
      vscode.window.showInformationMessage('Open a file in the editor first to ask WesAI about it.');
      return;
    }
    if (warnIfExcluded(editorCtx)) return;

    const question = await vscode.window.showInputBox({
      prompt: editorCtx.hasSelection
        ? `Ask WesAI about selection in ${editorCtx.fileName}`
        : `Ask WesAI about ${editorCtx.fileName}`,
      placeHolder: 'e.g. Find edge cases, add types, or summarize what this module does',
    });

    if (!question || !question.trim()) return;
    await vscode.commands.executeCommand('workbench.view.extension.wesai');
    await sidebarProvider.runPromptWithContext(question.trim(), editorCtx);
  });

  const explainSelectionCmd = vscode.commands.registerCommand('wesai.explainSelection', async () => {
    const editorCtx = getActiveEditorContext();
    if (!editorCtx) {
      vscode.window.showInformationMessage('Open a file and select code to explain.');
      return;
    }
    if (warnIfExcluded(editorCtx)) return;
    await vscode.commands.executeCommand('workbench.view.extension.wesai');
    await sidebarProvider.runPromptWithContext(
      'Explain clearly what this code does, key control flow, assumptions, and any potential pitfalls.',
      editorCtx
    );
  });

  const refactorSelectionCmd = vscode.commands.registerCommand('wesai.refactorSelection', async () => {
    const editorCtx = getActiveEditorContext();
    if (!editorCtx) {
      vscode.window.showInformationMessage('Select code in the editor to refactor.');
      return;
    }
    if (warnIfExcluded(editorCtx)) return;
    await vscode.commands.executeCommand('workbench.view.extension.wesai');
    await sidebarProvider.runPromptWithContext(
      'Suggest a cleaner, safer refactor of this code while preserving behavior. Return a single updated code block when ready.',
      editorCtx
    );
  });

  const fixDiagnosticsCmd = vscode.commands.registerCommand('wesai.fixDiagnostics', async () => {
    const editorCtx = getActiveEditorContext();
    if (!editorCtx) {
      vscode.window.showInformationMessage('Open a file in the editor first.');
      return;
    }
    if (warnIfExcluded(editorCtx)) return;
    const diagSummary = getActiveFileDiagnosticsSummary();
    if (!diagSummary) {
      vscode.window.showInformationMessage('No errors or warnings found in the active file.');
      return;
    }
    await vscode.commands.executeCommand('workbench.view.extension.wesai');
    await sidebarProvider.runPromptWithContext(
      `Fix the following diagnostics reported by VS Code:\n\n${diagSummary}\n\nExplain the root cause briefly and provide the corrected code.`,
      editorCtx
    );
  });

  const configureServerCmd = vscode.commands.registerCommand('wesai.configureServer', async () => {
    const config = vscode.workspace.getConfiguration('wesai');
    const currentUrl = config.get<string>('serverUrl', 'https://wesai.onrender.com');
    const nextUrl = await vscode.window.showInputBox({
      title: 'WesAI Server URL',
      prompt: 'Enter the base URL of your WesAI app (no trailing slash)',
      value: currentUrl,
      validateInput: (val) => {
        const trimmed = val.trim();
        if (!trimmed) return 'Server URL cannot be empty.';
        try {
          const parsed = new URL(trimmed);
          if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
            return 'URL must start with http:// or https://';
          }
          return undefined;
        } catch {
          return 'Enter a valid http:// or https:// URL.';
        }
      },
    });

    if (!nextUrl) return;
    const normalized = nextUrl.trim().replace(/\/+$/, '');
    await config.update('serverUrl', normalized, vscode.ConfigurationTarget.Global);
    sidebarProvider.syncSettingsToWebview();
    vscode.window.showInformationMessage(`WesAI server URL updated to ${normalized}`);
  });

  const setAuthTokenCmd = vscode.commands.registerCommand('wesai.setAuthToken', async () => {
    const choice = await vscode.window.showQuickPick(
      [
        { label: 'Save API Key or Auth Token', action: 'set' as const },
        { label: 'Clear Saved Key / Token', action: 'clear' as const },
      ],
      { placeHolder: 'Manage your WesAI API key (wesai_sk_...) or Firebase ID token in SecretStorage' }
    );
    if (!choice) return;

    if (choice.action === 'clear') {
      await context.secrets.delete(AUTH_TOKEN_SECRET_KEY);
      sidebarProvider.syncSettingsToWebview();
      vscode.window.showInformationMessage('Cleared saved WesAI API key / auth token.');
      return;
    }

    const token = await vscode.window.showInputBox({
      title: 'WesAI API Key / Auth Token',
      prompt: 'Paste your wesai_sk_... Admin API key (or a Firebase ID token)',
      password: true,
      ignoreFocusOut: true,
    });
    if (!token || !token.trim()) return;
    await context.secrets.store(AUTH_TOKEN_SECRET_KEY, token.trim());
    sidebarProvider.syncSettingsToWebview();
    vscode.window.showInformationMessage('Saved WesAI API key / auth token securely.');
  });

  const openSettingsCmd = vscode.commands.registerCommand('wesai.openSettings', async () => {
    await vscode.commands.executeCommand('workbench.view.extension.wesai');
    sidebarProvider.openSettings();
  });

  const signInCmd = vscode.commands.registerCommand('wesai.signIn', async () => {
    await vscode.commands.executeCommand('workbench.view.extension.wesai');
    await sidebarProvider.signInWithGoogle();
  });

  const signOutCmd = vscode.commands.registerCommand('wesai.signOut', async () => {
    await sidebarProvider.signOutFirebase();
  });

  const refreshContextCmd = vscode.commands.registerCommand('wesai.refreshContext', async () => {
    await sidebarProvider.refreshFirebaseContext(true);
  });

  const fixAllDiagnosticsCmd = vscode.commands.registerCommand(
    'wesai.fixAllDiagnostics',
    async () => {
      const diag = collectWorkspaceDiagnosticsSummary(getExcludedPatternsFromConfig(), {
        severity: 'all',
        maxItems: 80,
      });
      if (diag.count === 0) {
        vscode.window.showInformationMessage('No errors or warnings found in the workspace.');
        return;
      }
      await vscode.commands.executeCommand('workbench.view.extension.wesai');
      await sidebarProvider.runPromptWithContext(
        `Diagnose and propose minimal fixes for these workspace problems (${diag.errorCount} error(s), ${diag.warningCount} warning(s)). Read the relevant files before proposing code:\n\n${diag.text}`,
        undefined,
        { useTools: true }
      );
    }
  );

  const askGitDiffCmd = vscode.commands.registerCommand('wesai.askGitDiff', async () => {
    const folder = vscode.workspace.workspaceFolders?.[0];
    if (!folder) {
      vscode.window.showInformationMessage('Open a folder or workspace first to inspect git changes.');
      return;
    }
    const excluded = getExcludedPatternsFromConfig();
    const [statusRes, unstagedRes, stagedRes] = await Promise.all([
      runGitStatusSummary(folder),
      runGitDiffSummary(folder, { staged: false }, excluded),
      runGitDiffSummary(folder, { staged: true }, excluded),
    ]);
    if (!statusRes.ok && !unstagedRes.ok && !stagedRes.ok) {
      vscode.window.showWarningMessage(statusRes.output || 'Could not inspect git changes.');
      return;
    }
    const hasUnstaged = unstagedRes.ok && unstagedRes.summary !== 'no diff';
    const hasStaged = stagedRes.ok && stagedRes.summary !== 'no diff';
    const hasStatusChanges = statusRes.ok && statusRes.summary !== 'clean';
    if (!hasUnstaged && !hasStaged && !hasStatusChanges) {
      vscode.window.showInformationMessage(
        'No staged, unstaged, or untracked git changes to review.'
      );
      return;
    }
    await vscode.commands.executeCommand('workbench.view.extension.wesai');
    await sidebarProvider.runPromptWithContext(
      [
        'Review my current git changes (staged and unstaged) for bugs, edge cases, security issues, and regressions. Read surrounding files with tools if helpful.',
        '',
        `Git Status:\n${statusRes.output}`,
        '',
        `Staged Diff (git diff --cached):\n${stagedRes.output}`,
        '',
        `Unstaged Diff (git diff):\n${unstagedRes.output}`,
      ].join('\n'),
      undefined,
      { useTools: true }
    );
  });

  const compactContextCmd = vscode.commands.registerCommand('wesai.compactContext', async () => {
    await vscode.commands.executeCommand('workbench.view.extension.wesai');
    await sidebarProvider.compactContext(true);
  });

  const scaffoldManifestCmd = vscode.commands.registerCommand(
    'wesai.scaffoldManifest',
    async () => {
      const excluded = getExcludedPatternsFromConfig();
      const editor = vscode.window.activeTextEditor;
      let rawJson = '';
      let defaultTitle: string | undefined;

      if (editor) {
        const relPath = vscode.workspace.asRelativePath(editor.document.uri, false);
        const filterMatch = matchExcludedContextFile(relPath, excluded);
        if (!filterMatch.excluded) {
          const candidate = editor.selection.isEmpty
            ? editor.document.getText()
            : editor.document.getText(editor.selection);
          if (parseAppManifestJson(candidate)) {
            rawJson = candidate;
            defaultTitle = relPath.split(/[\\/]/).pop();
          }
        }
      }

      if (!rawJson) {
        const clipboardText = await vscode.env.clipboard.readText();
        if (parseAppManifestJson(clipboardText)) {
          rawJson = clipboardText;
        }
      }

      if (!rawJson) {
        vscode.window.showInformationMessage(
          'Open a valid WesAI app.manifest.json file or copy its JSON to your clipboard first.'
        );
        return;
      }

      await scaffoldManifestIntoWorkspace(rawJson, excluded, defaultTitle);
    }
  );

  const grillMeCmd = vscode.commands.registerCommand('wesai.grillMe', async () => {
    const rawCtx = getActiveEditorContext();
    const editorCtx = rawCtx && !rawCtx.excludedByFilter ? rawCtx : undefined;
    const hasWorkspace = Boolean(vscode.workspace.workspaceFolders?.length);
    await vscode.commands.executeCommand('workbench.view.extension.wesai');
    await sidebarProvider.runPromptWithContext(
      [
        'Grill me before writing any code.',
        'Ask me 3-5 short, high-signal questions to pressure-test my goal, constraints, edge cases, architecture trade-offs, and failure modes.',
        'Format each question with 2-4 short labeled options (A, B, C, D), mark your pick with (Recommended) (vary which letter is recommended across questions), and wait for my compact reply (e.g. 1A 2B 3C) before writing any code.',
        hasWorkspace
          ? 'If helpful, briefly inspect the relevant files first so your questions are grounded in this repo.'
          : '',
      ]
        .filter(Boolean)
        .join(' '),
      editorCtx,
      { useTools: hasWorkspace }
    );
  });

  context.subscriptions.push(
    openChatCmd,
    askSelectionCmd,
    explainSelectionCmd,
    refactorSelectionCmd,
    fixDiagnosticsCmd,
    fixAllDiagnosticsCmd,
    askGitDiffCmd,
    compactContextCmd,
    scaffoldManifestCmd,
    grillMeCmd,
    configureServerCmd,
    setAuthTokenCmd,
    openSettingsCmd,
    signInCmd,
    signOutCmd,
    refreshContextCmd
  );
}

export function deactivate(): void {
  // Cleanup handled via ExtensionContext subscriptions
}
