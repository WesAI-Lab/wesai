import * as crypto from 'node:crypto';
import * as vscode from 'vscode';

export type WesAIMode = 'chat' | 'thinking' | 'search' | 'fast';

export interface EditorContextPayload {
  fileName: string;
  languageId: string;
  hasSelection: boolean;
  startLine: number;
  endLine: number;
  truncated: boolean;
  code: string;
}

interface ChatHistoryMessage {
  role: 'user' | 'model';
  content: string;
  displayText?: string;
  contextLabel?: string;
  mode?: WesAIMode;
  type?: 'text' | 'error';
}

interface LastRequestState {
  prompt: string;
  mode: WesAIMode;
  editorCtx?: EditorContextPayload;
}

const AUTH_TOKEN_SECRET_KEY = 'wesai.authToken';

export class WesAISidebarProvider implements vscode.WebviewViewProvider {
  public static readonly viewType = 'wesai.chatView';

  private view?: vscode.WebviewView;
  private activeAbortController: AbortController | null = null;
  private history: ChatHistoryMessage[] = [];
  private lastRequest: LastRequestState | null = null;

  constructor(
    private readonly context: vscode.ExtensionContext,
    private readonly getEditorContext: () => EditorContextPayload | undefined
  ) {
    this.context.subscriptions.push(
      vscode.window.onDidChangeActiveTextEditor(() => this.syncEditorContextToWebview()),
      vscode.window.onDidChangeTextEditorSelection(() => this.syncEditorContextToWebview())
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
        this.postMessage({ type: 'historyReset', history: this.toWebviewHistory() });
        return;
      }
      if (type === 'sendPrompt') {
        const prompt = typeof msg.prompt === 'string' ? msg.prompt.trim() : '';
        const mode = (typeof msg.mode === 'string' ? msg.mode : 'chat') as WesAIMode;
        const includeEditor = Boolean(msg.includeEditor);
        if (!prompt) return;
        const editorCtx = includeEditor ? this.getEditorContext() : undefined;
        await this.streamPrompt(prompt, mode, editorCtx);
        return;
      }
      if (type === 'retryLast') {
        if (!this.lastRequest) return;
        await this.streamPrompt(
          this.lastRequest.prompt,
          this.lastRequest.mode,
          this.lastRequest.editorCtx
        );
        return;
      }
      if (type === 'quickAction') {
        const action = typeof msg.action === 'string' ? msg.action : '';
        if (action === 'explain') {
          await vscode.commands.executeCommand('wesai.explainSelection');
        } else if (action === 'refactor') {
          await vscode.commands.executeCommand('wesai.refactorSelection');
        } else if (action === 'diagnostics') {
          await vscode.commands.executeCommand('wesai.fixDiagnostics');
        }
        return;
      }
      if (type === 'stopStream') {
        this.activeAbortController?.abort();
        this.activeAbortController = null;
        this.postMessage({ type: 'streamStopped' });
        return;
      }
      if (type === 'clearHistory') {
        this.activeAbortController?.abort();
        this.activeAbortController = null;
        this.history = [];
        this.lastRequest = null;
        this.postMessage({ type: 'historyReset', history: [] });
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
      }
    });
  }

  public focusInput(): void {
    this.view?.show?.(true);
    this.postMessage({ type: 'focusInput' });
  }

  public syncEditorContextToWebview(): void {
    const ctx = this.getEditorContext();
    if (!ctx) {
      this.postMessage({ type: 'editorContext', context: null });
      return;
    }
    this.postMessage({
      type: 'editorContext',
      context: {
        fileName: ctx.fileName,
        hasSelection: ctx.hasSelection,
        startLine: ctx.startLine,
        endLine: ctx.endLine,
      },
    });
  }

  public async syncSettingsToWebview(): Promise<void> {
    const config = vscode.workspace.getConfiguration('wesai');
    const serverUrl = config
      .get<string>('serverUrl', 'https://wesai.onrender.com')
      .replace(/\/+$/, '');
    const defaultMode = config.get<WesAIMode>('defaultMode', 'chat');
    const includeActiveFile = config.get<boolean>('includeActiveFileByDefault', true);
    const hasToken = Boolean(await this.context.secrets.get(AUTH_TOKEN_SECRET_KEY));
    this.postMessage({
      type: 'settings',
      serverUrl,
      defaultMode,
      includeActiveFile,
      hasToken,
    });
  }

  public async runPromptWithContext(
    prompt: string,
    editorCtx?: EditorContextPayload
  ): Promise<void> {
    if (!this.view) {
      await vscode.commands.executeCommand('wesai.chatView.focus');
    }
    const config = vscode.workspace.getConfiguration('wesai');
    const defaultMode = config.get<WesAIMode>('defaultMode', 'chat');
    await this.streamPrompt(prompt, defaultMode, editorCtx);
  }

  private toWebviewHistory(): Array<{
    role: 'user' | 'model';
    content: string;
    contextLabel?: string;
    mode?: WesAIMode;
  }> {
    return this.history.map((item) => ({
      role: item.role,
      content: item.displayText ?? item.content,
      contextLabel: item.contextLabel,
      mode: item.mode,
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
    editorCtx?: EditorContextPayload
  ): Promise<void> {
    this.activeAbortController?.abort();
    const controller = new AbortController();
    this.activeAbortController = controller;
    this.lastRequest = { prompt, mode, editorCtx };

    const config = vscode.workspace.getConfiguration('wesai');
    const serverUrl = config
      .get<string>('serverUrl', 'https://wesai.onrender.com')
      .trim()
      .replace(/\/+$/, '');
    const token = await this.context.secrets.get(AUTH_TOKEN_SECRET_KEY);

    const contextLabel = this.formatContextLabel(editorCtx);
    const payloadMessage = editorCtx
      ? `${prompt}\n\nActive VS Code ${editorCtx.hasSelection ? 'selection' : 'file'} (${editorCtx.fileName}, lines ${editorCtx.startLine}-${editorCtx.endLine}${editorCtx.truncated ? ', truncated' : ''}):\n\`\`\`${editorCtx.languageId}\n${editorCtx.code}\n\`\`\``
      : prompt;

    this.postMessage({
      type: 'streamStart',
      userText: prompt,
      contextLabel,
      mode,
    });

    const requestHistory = this.history.slice(-16).map((item) => ({
      role: item.role,
      content: item.content,
      type: item.type || 'text',
    }));

    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }

      const response = await fetch(`${serverUrl}/api/gemini/chat/stream`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          newMessage: payloadMessage,
          mode,
          history: requestHistory,
          userName: 'VS Code Developer',
          customInstruction:
            'You are assisting inside VS Code via the WesAI IDE extension. Keep answers concise, cite exact file paths/lines when provided, and wrap replacement code in clean fenced code blocks.',
        }),
        signal: controller.signal,
      });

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
      let latestText = '';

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
              latestText = event.text;
              this.postMessage({ type: 'streamChunk', text: latestText });
            } else if (event.type === 'fallback' && typeof event.toModel === 'string') {
              this.postMessage({ type: 'streamStatus', status: `Switching to ${event.toModel}…` });
            } else if (event.type === 'done' && typeof event.text === 'string') {
              latestText = event.text;
            } else if (event.type === 'error') {
              throw new Error(
                typeof event.error === 'string' ? event.error : 'WesAI returned a stream error.'
              );
            }
          }
        }
      }

      const finalText = latestText || '(Empty response)';
      this.history.push(
        {
          role: 'user',
          content: payloadMessage,
          displayText: prompt,
          contextLabel,
          mode,
          type: 'text',
        },
        {
          role: 'model',
          content: finalText,
          displayText: finalText,
          mode,
          type: 'text',
        }
      );
      this.postMessage({ type: 'streamDone', text: finalText });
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
    select:focus-visible {
      outline: 1px solid var(--vscode-focusBorder, var(--wesai-accent));
      outline-offset: 1px;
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

    /* Composer */
    .composer-wrap {
      padding: 8px 10px 10px;
      border-top: 1px solid var(--wesai-border);
      flex-shrink: 0;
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

    textarea {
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

    textarea::placeholder {
      color: var(--vscode-input-placeholderForeground, var(--wesai-subtle));
    }

    .composer-footer {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      padding: 4px 7px 7px;
    }

    select {
      appearance: auto;
      background: transparent;
      color: var(--wesai-subtle);
      border: 1px solid var(--wesai-border);
      border-radius: 5px;
      padding: 3px 6px;
      font-family: inherit;
      font-size: 11px;
      cursor: pointer;
      transition: color 140ms ease, border-color 140ms ease;
    }

    select:hover {
      color: var(--vscode-foreground);
      border-color: var(--vscode-focusBorder, var(--wesai-accent));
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
      background: var(--vscode-button-background, var(--wesai-accent));
      color: var(--vscode-button-foreground, #ffffff);
      font-family: inherit;
      font-size: 11.5px;
      font-weight: 600;
      cursor: pointer;
      white-space: nowrap;
      transition: opacity 140ms ease, background 140ms ease;
    }

    .send-btn:hover:not(:disabled) {
      background: var(--vscode-button-hoverBackground);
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
      <button type="button" class="icon-btn" id="btnClear" title="New Chat" aria-label="New Chat">
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round">
          <path d="M8 3v10M3 8h10"/>
        </svg>
      </button>
    </div>
  </header>

  <main class="messages" id="messages">
    <section class="empty-state" id="emptyState">
      <img class="empty-logo" src="${iconUri}" alt="WesAI" />
      <h1 class="empty-title">Ask WesAI</h1>
      <p class="empty-sub">Explain code, refactor selections, or fix diagnostics right beside your editor.</p>
      <div class="starter-list">
        <button type="button" class="starter-btn" data-action="explain">
          <span>Explain active file or selection</span>
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3l5 5-5 5"/></svg>
        </button>
        <button type="button" class="starter-btn" data-action="refactor">
          <span>Refactor selected code</span>
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3l5 5-5 5"/></svg>
        </button>
        <button type="button" class="starter-btn" data-action="diagnostics">
          <span>Fix errors in active file</span>
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3l5 5-5 5"/></svg>
        </button>
      </div>
      <div class="shortcut-hint">Shortcut: <kbd>Alt/Option+Shift+L</kbd> to ask about selection</div>
    </section>
  </main>

  <div class="status-line" id="statusLine"></div>

  <div class="composer-wrap">
    <form class="composer" id="composerForm">
      <div class="context-bar">
        <label class="context-toggle" id="contextToggleLabel">
          <input type="checkbox" id="includeEditor" checked />
          <span id="contextFileLabel">No active file</span>
        </label>
      </div>
      <textarea
        id="promptInput"
        rows="2"
        placeholder="Ask anything about your code…"
      ></textarea>
      <div class="composer-footer">
        <select id="modeSelect" aria-label="Reasoning mode">
          <option value="chat">Chat</option>
          <option value="thinking">Thinking</option>
          <option value="search">Search</option>
          <option value="fast">Fast</option>
        </select>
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
    const btnTokenEl = document.getElementById('btnToken');
    const modeSelectEl = document.getElementById('modeSelect');
    const includeEditorEl = document.getElementById('includeEditor');
    const contextToggleLabelEl = document.getElementById('contextToggleLabel');
    const contextFileLabelEl = document.getElementById('contextFileLabel');
    const promptInputEl = document.getElementById('promptInput');
    const btnSendEl = document.getElementById('btnSend');
    const btnSendLabelEl = document.getElementById('btnSendLabel');
    const iconSendEl = document.getElementById('iconSend');
    const iconStopEl = document.getElementById('iconStop');

    let streamingBody = null;
    let streamingRawText = '';
    let isStreaming = false;
    let activeEditorContext = null;

    const MODE_LABELS = {
      chat: 'Chat',
      thinking: 'Thinking',
      search: 'Search',
      fast: 'Fast',
    };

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

    function updateContextBar() {
      if (!activeEditorContext) {
        contextFileLabelEl.textContent = 'No active file';
        contextToggleLabelEl.classList.remove('active');
        return;
      }
      const base = activeEditorContext.fileName.split(/[\\\\/]/).pop() || activeEditorContext.fileName;
      const range = activeEditorContext.hasSelection
        ? ' · L' + activeEditorContext.startLine + '–' + activeEditorContext.endLine
        : '';
      contextFileLabelEl.textContent = base + range;
      contextFileLabelEl.title = activeEditorContext.fileName + range;
      contextToggleLabelEl.classList.toggle('active', includeEditorEl.checked);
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

    function appendInlineMarkdown(parent, text) {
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
          strong.textContent = tok.slice(2, -2);
          parent.appendChild(strong);
        } else if (tok.startsWith('*') && tok.endsWith('*')) {
          const em = document.createElement('em');
          em.textContent = tok.slice(1, -1);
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

      const tabBtn = document.createElement('button');
      tabBtn.type = 'button';
      tabBtn.className = 'code-action-btn';
      tabBtn.textContent = 'New Tab';
      tabBtn.addEventListener('click', () => {
        vscode.postMessage({ type: 'openInTab', code, language: lang || 'plaintext' });
      });

      actions.appendChild(copyBtn);
      actions.appendChild(insertBtn);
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
      const source = String(rawText || '');
      let cursor = 0;

      while (cursor < source.length) {
        const openIdx = source.indexOf('\`\`\`', cursor);
        if (openIdx === -1) {
          const rest = source.slice(cursor);
          if (rest.trim()) appendProseBlock(container, rest);
          break;
        }

        if (openIdx > cursor) {
          const before = source.slice(cursor, openIdx);
          if (before.trim()) appendProseBlock(container, before);
        }

        const newlineIdx = source.indexOf('\\n', openIdx + 3);
        if (newlineIdx === -1) {
          const rest = source.slice(openIdx);
          if (rest.trim()) appendProseBlock(container, rest);
          break;
        }

        const lang = source.slice(openIdx + 3, newlineIdx).trim().split(/\\s+/)[0] || 'text';
        const closeIdx = source.indexOf('\`\`\`', newlineIdx + 1);
        if (closeIdx === -1) {
          // Handle unclosed fence cleanly while streaming
          const code = source.slice(newlineIdx + 1);
          container.appendChild(createCodeBlock(lang, code));
          break;
        }

        const code = source.slice(newlineIdx + 1, closeIdx);
        container.appendChild(createCodeBlock(lang, code));
        cursor = closeIdx + 3;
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
        meta.textContent = '· ' + MODE_LABELS[options.mode];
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
      } else if (role === 'user') {
        body.textContent = text;
        card.dataset.rawText = text;
      } else {
        renderMarkdownContent(body, text);
        card.dataset.rawText = text;
      }

      card.appendChild(body);
      messagesEl.appendChild(card);
      scrollToBottom(true);
      return body;
    }

    function appendErrorBanner(errorMessage, isAuthError) {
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

    document.getElementById('composerForm').addEventListener('submit', (e) => {
      e.preventDefault();
      if (isStreaming) {
        vscode.postMessage({ type: 'stopStream' });
        return;
      }
      const prompt = promptInputEl.value.trim();
      if (!prompt) return;
      promptInputEl.value = '';
      autoGrowTextarea();
      vscode.postMessage({
        type: 'sendPrompt',
        prompt,
        mode: modeSelectEl.value,
        includeEditor: includeEditorEl.checked,
      });
    });

    promptInputEl.addEventListener('input', autoGrowTextarea);
    promptInputEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        document.getElementById('composerForm').requestSubmit();
      }
    });

    includeEditorEl.addEventListener('change', updateContextBar);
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
        hostLabelEl.textContent = formatHost(msg.serverUrl);
        hostLabelEl.title = (msg.serverUrl || 'WesAI') + (msg.hasToken ? ' (API key saved)' : ' (No API key saved)');
        btnTokenEl.classList.toggle('configured', Boolean(msg.hasToken));
        btnTokenEl.title = msg.hasToken ? 'API key saved (click to update or clear)' : 'Set API Key';
        if (msg.defaultMode) modeSelectEl.value = msg.defaultMode;
        if (typeof msg.includeActiveFile === 'boolean') {
          includeEditorEl.checked = msg.includeActiveFile;
          updateContextBar();
        }
      } else if (msg.type === 'editorContext') {
        activeEditorContext = msg.context || null;
        updateContextBar();
      } else if (msg.type === 'focusInput') {
        promptInputEl.focus();
      } else if (msg.type === 'historyReset') {
        messagesEl.replaceChildren();
        if (!Array.isArray(msg.history) || msg.history.length === 0) {
          messagesEl.appendChild(emptyStateEl);
        } else {
          for (const item of msg.history) {
            appendMessage(item.role === 'user' ? 'user' : 'model', item.content || '', {
              contextLabel: item.contextLabel,
              mode: item.mode,
            });
          }
        }
      } else if (msg.type === 'streamStart') {
        appendMessage('user', msg.userText || '', { contextLabel: msg.contextLabel });
        streamingRawText = '';
        streamingBody = appendMessage('model', '', { mode: msg.mode, waiting: true });
        setStreamingState(true);
      } else if (msg.type === 'streamStatus') {
        statusLineEl.textContent = msg.status || '';
      } else if (msg.type === 'streamChunk') {
        if (streamingBody) {
          const stickBottom = isNearBottom();
          streamingRawText = msg.text || '';
          if (streamingBody.parentNode) streamingBody.parentNode.dataset.rawText = streamingRawText;
          renderMarkdownContent(streamingBody, streamingRawText);
          scrollToBottom(stickBottom);
        }
      } else if (msg.type === 'streamDone') {
        if (streamingBody) {
          const finalVal = msg.text || '(Empty response)';
          if (streamingBody.parentNode) streamingBody.parentNode.dataset.rawText = finalVal;
          renderMarkdownContent(streamingBody, finalVal);
          scrollToBottom(false);
        }
        streamingBody = null;
        streamingRawText = '';
        setStreamingState(false);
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
        appendErrorBanner(msg.error, Boolean(msg.isAuthError));
      }
    });

    vscode.postMessage({ type: 'ready' });
  </script>
</body>
</html>`;
  }
}
