import * as vscode from 'vscode';
import {
  DEFAULT_EXCLUDED_CONTEXT_PATTERNS,
  matchExcludedContextFile,
  normalizeExcludedPatterns,
} from './contextFilter';
import { WesAISidebarProvider, type EditorContextPayload } from './sidebarProvider';

const AUTH_TOKEN_SECRET_KEY = 'wesai.authToken';
const MAX_EDITOR_CONTEXT_CHARS = 16000;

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
  const truncated = rawText.length > MAX_EDITOR_CONTEXT_CHARS;
  const text = truncated ? rawText.slice(0, MAX_EDITOR_CONTEXT_CHARS) : rawText;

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
  if (!editor) return undefined;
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

export function activate(context: vscode.ExtensionContext): void {
  const sidebarProvider = new WesAISidebarProvider(context, () => getActiveEditorContext());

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

  context.subscriptions.push(
    openChatCmd,
    askSelectionCmd,
    explainSelectionCmd,
    refactorSelectionCmd,
    fixDiagnosticsCmd,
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
