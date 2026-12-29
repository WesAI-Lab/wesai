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
  type?: 'text' | 'error';
}

const AUTH_TOKEN_SECRET_KEY = 'wesai.authToken';

export class WesAISidebarProvider implements vscode.WebviewViewProvider {
  public static readonly viewType = 'wesai.chatView';

  private view?: vscode.WebviewView;
  private activeAbortController: AbortController | null = null;
  private history: ChatHistoryMessage[] = [];

  constructor(
    private readonly context: vscode.ExtensionContext,
    private readonly getEditorContext: () => EditorContextPayload | undefined
  ) {}

  public resolveWebviewView(webviewView: vscode.WebviewView): void {
    this.view = webviewView;
    webviewView.webview.options = {
      enableScripts: true,
      localResourceRoots: [this.context.extensionUri],
    };

    webviewView.webview.html = this.buildHtml(webviewView.webview);

    webviewView.webview.onDidReceiveMessage(async (msg: Record<string, unknown>) => {
      const type = String(msg?.type || '');
      if (type === 'ready') {
        await this.syncSettingsToWebview();
        this.postMessage({ type: 'historyReset', history: this.history });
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
        this.postMessage({ type: 'historyReset', history: [] });
        return;
      }
      if (type === 'insertCode' && typeof msg.code === 'string') {
        await this.insertCodeAtCursor(msg.code);
        return;
      }
      if (type === 'openInTab' && typeof msg.code === 'string') {
        await this.openCodeInNewTab(
          msg.code,
          typeof msg.language === 'string' ? msg.language : undefined
        );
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

  public async syncSettingsToWebview(): Promise<void> {
    const config = vscode.workspace.getConfiguration('wesai');
    const serverUrl = config.get<string>('serverUrl', 'https://wesai.onrender.com').replace(/\/+$/, '');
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

  private async streamPrompt(
    prompt: string,
    mode: WesAIMode,
    editorCtx?: EditorContextPayload
  ): Promise<void> {
    this.activeAbortController?.abort();
    const controller = new AbortController();
    this.activeAbortController = controller;

    const config = vscode.workspace.getConfiguration('wesai');
    const serverUrl = config
      .get<string>('serverUrl', 'https://wesai.onrender.com')
      .trim()
      .replace(/\/+$/, '');
    const token = await this.context.secrets.get(AUTH_TOKEN_SECRET_KEY);

    const displayPrompt = editorCtx
      ? `${prompt}\n\n[Context: ${editorCtx.fileName} lines ${editorCtx.startLine}-${editorCtx.endLine}]`
      : prompt;

    const payloadMessage = editorCtx
      ? `${prompt}\n\nActive VS Code ${editorCtx.hasSelection ? 'selection' : 'file'} (${editorCtx.fileName}, lines ${editorCtx.startLine}-${editorCtx.endLine}${editorCtx.truncated ? ', truncated' : ''}):\n\`\`\`${editorCtx.languageId}\n${editorCtx.code}\n\`\`\``
      : prompt;

    this.postMessage({
      type: 'streamStart',
      userText: displayPrompt,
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
        throw new Error(
          `WesAI server returned ${response.status}${errorBody ? `: ${errorBody.slice(0, 200)}` : ''}`
        );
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
              this.postMessage({ type: 'streamStatus', status: `Routing via ${event.toModel}...` });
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

      this.history.push(
        { role: 'user', content: payloadMessage, type: 'text' },
        { role: 'model', content: latestText || '(Empty response)', type: 'text' }
      );
      this.postMessage({ type: 'streamDone', text: latestText });
    } catch (err) {
      if (controller.signal.aborted) {
        return;
      }
      const message = err instanceof Error ? err.message : String(err);
      this.postMessage({ type: 'streamError', error: message });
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
    const csp = [
      `default-src 'none'`,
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
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 0;
      height: 100vh;
      display: flex;
      flex-direction: column;
      font-family: var(--vscode-font-family, system-ui, sans-serif);
      font-size: var(--vscode-font-size, 13px);
      color: var(--vscode-foreground);
      background: var(--vscode-sideBar-background, var(--vscode-editor-background));
    }
    .topbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      padding: 8px 10px;
      border-bottom: 1px solid var(--vscode-panel-border, rgba(128,128,128,0.22));
    }
    .server-label {
      font-size: 11px;
      color: var(--vscode-descriptionForeground);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      flex: 1;
    }
    .toolbar-actions {
      display: flex;
      gap: 4px;
    }
    button.ghost {
      background: transparent;
      color: var(--vscode-foreground);
      border: 1px solid var(--vscode-panel-border, rgba(128,128,128,0.25));
      border-radius: 4px;
      padding: 2px 7px;
      font-size: 11px;
      cursor: pointer;
    }
    button.ghost:hover {
      background: var(--vscode-toolbar-hoverBackground, rgba(128,128,128,0.14));
    }
    .messages {
      flex: 1;
      overflow-y: auto;
      padding: 10px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .empty-state {
      margin: auto 0;
      padding: 16px 10px;
      text-align: center;
      color: var(--vscode-descriptionForeground);
      line-height: 1.5;
    }
    .msg {
      border-radius: 6px;
      padding: 8px 10px;
      border: 1px solid var(--vscode-panel-border, rgba(128,128,128,0.2));
      background: var(--vscode-editor-background);
      line-height: 1.5;
      white-space: pre-wrap;
      word-break: break-word;
    }
    .msg.user {
      background: var(--vscode-input-background);
    }
    .msg-role {
      font-size: 10px;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: var(--vscode-descriptionForeground);
      margin-bottom: 4px;
    }
    .code-wrap {
      margin: 8px 0;
      border: 1px solid var(--vscode-panel-border, rgba(128,128,128,0.25));
      border-radius: 5px;
      overflow: hidden;
      background: var(--vscode-textCodeBlock-background, rgba(0,0,0,0.2));
    }
    .code-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      padding: 4px 8px;
      font-size: 11px;
      border-bottom: 1px solid var(--vscode-panel-border, rgba(128,128,128,0.2));
      color: var(--vscode-descriptionForeground);
    }
    .code-actions {
      display: flex;
      gap: 4px;
    }
    .code-pre {
      margin: 0;
      padding: 8px;
      overflow-x: auto;
      font-family: var(--vscode-editor-font-family, monospace);
      font-size: 12px;
      line-height: 1.45;
      white-space: pre;
    }
    .status-line {
      font-size: 11px;
      color: var(--vscode-descriptionForeground);
      padding: 0 10px 4px;
      min-height: 16px;
    }
    .error-banner {
      padding: 8px 10px;
      border-radius: 5px;
      border: 1px solid var(--vscode-inputValidation-errorBorder, #e11d48);
      background: var(--vscode-inputValidation-errorBackground, rgba(225,29,72,0.12));
      font-size: 12px;
    }
    .composer {
      border-top: 1px solid var(--vscode-panel-border, rgba(128,128,128,0.22));
      padding: 8px 10px 10px;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .controls {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      font-size: 11px;
    }
    select {
      background: var(--vscode-dropdown-background, var(--vscode-input-background));
      color: var(--vscode-dropdown-foreground, var(--vscode-foreground));
      border: 1px solid var(--vscode-dropdown-border, rgba(128,128,128,0.3));
      border-radius: 4px;
      padding: 2px 6px;
      font-size: 11px;
    }
    label.toggle {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      color: var(--vscode-descriptionForeground);
      cursor: pointer;
    }
    textarea {
      width: 100%;
      min-height: 62px;
      max-height: 180px;
      resize: vertical;
      padding: 7px 8px;
      border-radius: 5px;
      border: 1px solid var(--vscode-input-border, rgba(128,128,128,0.3));
      background: var(--vscode-input-background);
      color: var(--vscode-input-foreground);
      font-family: inherit;
      font-size: 12px;
    }
    .send-row {
      display: flex;
      justify-content: flex-end;
      gap: 6px;
    }
    button.primary {
      background: var(--vscode-button-background);
      color: var(--vscode-button-foreground);
      border: none;
      border-radius: 4px;
      padding: 5px 12px;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
    }
    button.primary:hover {
      background: var(--vscode-button-hoverBackground);
    }
  </style>
</head>
<body>
  <div class="topbar">
    <span class="server-label" id="serverLabel">WesAI · Connecting...</span>
    <div class="toolbar-actions">
      <button type="button" class="ghost" id="btnServer" title="Change WesAI Server URL">Server</button>
      <button type="button" class="ghost" id="btnToken" title="Set Auth Token">Token</button>
      <button type="button" class="ghost" id="btnClear" title="Clear conversation">Clear</button>
    </div>
  </div>

  <div class="messages" id="messages">
    <div class="empty-state" id="emptyState">
      Ask WesAI anything, right-click selected code in the editor, or press <strong>Ctrl/Cmd+Shift+L</strong>.
    </div>
  </div>

  <div class="status-line" id="statusLine"></div>

  <form class="composer" id="composerForm">
    <div class="controls">
      <select id="modeSelect" aria-label="Reasoning mode">
        <option value="chat">Chat</option>
        <option value="thinking">Thinking</option>
        <option value="search">Search</option>
        <option value="fast">Fast</option>
      </select>
      <label class="toggle">
        <input type="checkbox" id="includeEditor" checked />
        <span>Include active file</span>
      </label>
    </div>
    <textarea id="promptInput" placeholder="Ask WesAI about your code... (Enter to send, Shift+Enter for newline)"></textarea>
    <div class="send-row">
      <button type="button" class="ghost" id="btnStop" hidden>Stop</button>
      <button type="submit" class="primary" id="btnSend">Send</button>
    </div>
  </form>

  <script nonce="${nonce}">
    const vscode = acquireVsCodeApi();
    const messagesEl = document.getElementById('messages');
    const emptyStateEl = document.getElementById('emptyState');
    const statusLineEl = document.getElementById('statusLine');
    const serverLabelEl = document.getElementById('serverLabel');
    const modeSelectEl = document.getElementById('modeSelect');
    const includeEditorEl = document.getElementById('includeEditor');
    const promptInputEl = document.getElementById('promptInput');
    const btnStopEl = document.getElementById('btnStop');
    const btnSendEl = document.getElementById('btnSend');

    let streamingCard = null;
    let isStreaming = false;

    function setStreamingState(active) {
      isStreaming = active;
      btnStopEl.hidden = !active;
      btnSendEl.disabled = active;
      if (!active) statusLineEl.textContent = '';
    }

    function renderFormattedContent(container, rawText) {
      container.replaceChildren();
      const fenceRegex = /\`\`\`([a-zA-Z0-9_-]*)\n([\s\S]*?)\`\`\`/g;
      let lastIndex = 0;
      let match;
      while ((match = fenceRegex.exec(rawText)) !== null) {
        if (match.index > lastIndex) {
          const textNode = document.createTextNode(rawText.slice(lastIndex, match.index));
          container.appendChild(textNode);
        }
        const lang = match[1] || 'text';
        const code = match[2];

        const wrap = document.createElement('div');
        wrap.className = 'code-wrap';

        const head = document.createElement('div');
        head.className = 'code-head';
        const langSpan = document.createElement('span');
        langSpan.textContent = lang;
        head.appendChild(langSpan);

        const actions = document.createElement('div');
        actions.className = 'code-actions';

        const insertBtn = document.createElement('button');
        insertBtn.type = 'button';
        insertBtn.className = 'ghost';
        insertBtn.textContent = 'Insert';
        insertBtn.addEventListener('click', () => {
          vscode.postMessage({ type: 'insertCode', code });
        });

        const tabBtn = document.createElement('button');
        tabBtn.type = 'button';
        tabBtn.className = 'ghost';
        tabBtn.textContent = 'New Tab';
        tabBtn.addEventListener('click', () => {
          vscode.postMessage({ type: 'openInTab', code, language: lang });
        });

        actions.appendChild(insertBtn);
        actions.appendChild(tabBtn);
        head.appendChild(actions);

        const pre = document.createElement('pre');
        pre.className = 'code-pre';
        pre.textContent = code;

        wrap.appendChild(head);
        wrap.appendChild(pre);
        container.appendChild(wrap);
        lastIndex = fenceRegex.lastIndex;
      }

      if (lastIndex < rawText.length) {
        container.appendChild(document.createTextNode(rawText.slice(lastIndex)));
      }
    }

    function appendMessage(role, text) {
      if (emptyStateEl && emptyStateEl.parentNode) {
        emptyStateEl.remove();
      }
      const card = document.createElement('div');
      card.className = 'msg ' + role;

      const roleLabel = document.createElement('div');
      roleLabel.className = 'msg-role';
      roleLabel.textContent = role === 'user' ? 'You' : 'WesAI';

      const body = document.createElement('div');
      renderFormattedContent(body, text);

      card.appendChild(roleLabel);
      card.appendChild(body);
      messagesEl.appendChild(card);
      messagesEl.scrollTop = messagesEl.scrollHeight;
      return body;
    }

    document.getElementById('composerForm').addEventListener('submit', (e) => {
      e.preventDefault();
      if (isStreaming) return;
      const prompt = promptInputEl.value.trim();
      if (!prompt) return;
      promptInputEl.value = '';
      vscode.postMessage({
        type: 'sendPrompt',
        prompt,
        mode: modeSelectEl.value,
        includeEditor: includeEditorEl.checked,
      });
    });

    promptInputEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        document.getElementById('composerForm').requestSubmit();
      }
    });

    btnStopEl.addEventListener('click', () => vscode.postMessage({ type: 'stopStream' }));
    document.getElementById('btnClear').addEventListener('click', () => vscode.postMessage({ type: 'clearHistory' }));
    document.getElementById('btnServer').addEventListener('click', () => vscode.postMessage({ type: 'configureServer' }));
    document.getElementById('btnToken').addEventListener('click', () => vscode.postMessage({ type: 'setAuthToken' }));

    window.addEventListener('message', (event) => {
      const msg = event.data || {};
      if (msg.type === 'settings') {
        serverLabelEl.textContent = (msg.hasToken ? '● ' : '') + (msg.serverUrl || 'WesAI');
        if (msg.defaultMode) modeSelectEl.value = msg.defaultMode;
        if (typeof msg.includeActiveFile === 'boolean') includeEditorEl.checked = msg.includeActiveFile;
      } else if (msg.type === 'focusInput') {
        promptInputEl.focus();
      } else if (msg.type === 'historyReset') {
        messagesEl.replaceChildren();
        if (!Array.isArray(msg.history) || msg.history.length === 0) {
          messagesEl.appendChild(emptyStateEl);
        } else {
          for (const item of msg.history) {
            appendMessage(item.role === 'user' ? 'user' : 'model', item.content || '');
          }
        }
      } else if (msg.type === 'streamStart') {
        appendMessage('user', msg.userText || '');
        streamingCard = appendMessage('model', 'Thinking...');
        setStreamingState(true);
      } else if (msg.type === 'streamStatus') {
        statusLineEl.textContent = msg.status || '';
      } else if (msg.type === 'streamChunk') {
        if (streamingCard) {
          renderFormattedContent(streamingCard, msg.text || '');
          messagesEl.scrollTop = messagesEl.scrollHeight;
        }
      } else if (msg.type === 'streamDone') {
        if (streamingCard) {
          renderFormattedContent(streamingCard, msg.text || '(Empty response)');
        }
        streamingCard = null;
        setStreamingState(false);
      } else if (msg.type === 'streamStopped') {
        streamingCard = null;
        setStreamingState(false);
      } else if (msg.type === 'streamError') {
        if (streamingCard && streamingCard.parentNode) {
          streamingCard.parentNode.remove();
        }
        streamingCard = null;
        setStreamingState(false);
        const errBox = document.createElement('div');
        errBox.className = 'error-banner';
        errBox.textContent = msg.error || 'Failed to connect to WesAI.';
        messagesEl.appendChild(errBox);
        messagesEl.scrollTop = messagesEl.scrollHeight;
      }
    });

    vscode.postMessage({ type: 'ready' });
  </script>
</body>
</html>`;
  }
}
