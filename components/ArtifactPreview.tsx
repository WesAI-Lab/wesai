import React, { useMemo, useEffect, useRef } from 'react';
import {
  escapeInlineScriptContent,
  isScriptRunnableLanguage,
  isSvgRunnableLanguage,
  isTypeScriptLanguage,
  stripBasicTypeScriptTypes,
} from '../utils/sandboxUtils';

export interface ConsoleLogEntry {
  level: 'log' | 'warn' | 'error';
  message: string;
  timestamp: number;
}

interface ArtifactPreviewProps {
  code: string;
  language: string;
  fileName?: string | null;
  fullHeight?: boolean;
  onLogEntry?: (entry: ConsoleLogEntry) => void;
}

const CONSOLE_INTERCEPTOR_SCRIPT = `
<script>
  (function() {
    const origLog = console.log;
    const origInfo = console.info;
    const origWarn = console.warn;
    const origError = console.error;

    function formatArg(arg) {
      if (arg instanceof Error) return arg.stack || arg.message || String(arg);
      if (typeof arg === 'object' && arg !== null) {
        try { return JSON.stringify(arg, null, 2); } catch { return String(arg); }
      }
      return String(arg);
    }

    function send(level, args) {
      const message = args.map(formatArg).join(' ');
      window.parent.postMessage({ type: 'WESAI_CONSOLE', level, message, timestamp: Date.now() }, '*');
      if (typeof window.__wesaiRenderLog === 'function') {
        window.__wesaiRenderLog(level, message);
      }
    }

    console.log = function(...args) { origLog.apply(console, args); send('log', args); };
    console.info = function(...args) { origInfo.apply(console, args); send('log', args); };
    console.warn = function(...args) { origWarn.apply(console, args); send('warn', args); };
    console.error = function(...args) { origError.apply(console, args); send('error', args); };

    window.onerror = function(msg, url, line, col, error) {
      const detail = error && error.message ? error.message : String(msg);
      send('error', [detail + (line ? ' (line ' + line + ')' : '')]);
    };

    window.addEventListener('unhandledrejection', function(event) {
      const reason = event.reason;
      const formatted = reason && reason.message ? reason.message : formatArg(reason);
      send('error', ['Unhandled Promise Rejection: ' + formatted]);
    });
  })();
</script>
`;

function buildScriptRunnerSrcDoc(code: string, isTs: boolean, titleLabel: string): string {
  const preparedCode = isTs ? stripBasicTypeScriptTypes(code) : code;
  const safeCode = escapeInlineScriptContent(preparedCode);
  const safeTitle = titleLabel.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const noteText = isTs
    ? 'TypeScript annotations are stripped for browser execution. Complex compile-only syntax may require a build step.'
    : 'Executed in an isolated browser sandbox frame.';

  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${safeTitle}</title>
    <style>
      :root {
        color-scheme: dark light;
        --bg: #0d0d0f;
        --surface: #141418;
        --border: rgba(255, 255, 255, 0.08);
        --text: #e4e4e7;
        --muted: #71717a;
        --log-bg: rgba(255, 255, 255, 0.03);
        --warn-bg: rgba(217, 119, 6, 0.12);
        --warn-border: rgba(245, 158, 11, 0.28);
        --warn-text: #fcd34d;
        --err-bg: rgba(220, 38, 38, 0.12);
        --err-border: rgba(248, 113, 113, 0.32);
        --err-text: #fca5a5;
        --ok-text: #34d399;
      }
      @media (prefers-color-scheme: light) {
        :root {
          --bg: #fafafa;
          --surface: #ffffff;
          --border: #e4e4e7;
          --text: #18181b;
          --muted: #71717a;
          --log-bg: #f4f4f5;
          --warn-bg: #fef3c7;
          --warn-border: #fcd34d;
          --warn-text: #92400e;
          --err-bg: #fee2e2;
          --err-border: #fca5a5;
          --err-text: #991b1b;
          --ok-text: #047857;
        }
      }
      * { box-sizing: border-box; }
      body {
        margin: 0;
        padding: 20px;
        min-height: 100vh;
        background: var(--bg);
        color: var(--text);
        font-family: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
        font-size: 13px;
        line-height: 1.5;
      }
      .header {
        display: flex;
        align-items: baseline;
        justify-content: space-between;
        gap: 12px;
        padding-bottom: 12px;
        margin-bottom: 14px;
        border-bottom: 1px solid var(--border);
      }
      .title {
        font-size: 13px;
        font-weight: 600;
        margin: 0;
      }
      .status {
        font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
        font-size: 11px;
        font-variant-numeric: tabular-nums;
        color: var(--ok-text);
      }
      .status.has-error {
        color: var(--err-text);
      }
      .note {
        color: var(--muted);
        font-size: 12px;
        margin: 0 0 14px;
      }
      #output {
        display: flex;
        flex-direction: column;
        gap: 6px;
        font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
        font-size: 12px;
      }
      .row {
        display: flex;
        gap: 10px;
        align-items: flex-start;
        padding: 8px 10px;
        border-radius: 6px;
        border: 1px solid var(--border);
        background: var(--log-bg);
        white-space: pre-wrap;
        word-break: break-word;
      }
      .row.warn {
        background: var(--warn-bg);
        border-color: var(--warn-border);
        color: var(--warn-text);
      }
      .row.error {
        background: var(--err-bg);
        border-color: var(--err-border);
        color: var(--err-text);
      }
      .time {
        color: var(--muted);
        font-size: 11px;
        font-variant-numeric: tabular-nums;
        flex-shrink: 0;
        user-select: none;
      }
      .empty {
        color: var(--muted);
        font-family: ui-sans-serif, system-ui, sans-serif;
        font-size: 12px;
        padding: 16px 0;
      }
      #dom-root:not(:empty) {
        margin-top: 16px;
        padding-top: 14px;
        border-top: 1px solid var(--border);
      }
    </style>
    <script>
      (function() {
        var count = 0;
        var errors = 0;
        window.__wesaiRenderLog = function(level, message) {
          var out = document.getElementById('output');
          var empty = document.getElementById('empty-state');
          var status = document.getElementById('run-status');
          if (!out) return;
          if (empty) empty.remove();
          count++;
          if (level === 'error') errors++;
          var row = document.createElement('div');
          row.className = 'row ' + level;
          var time = document.createElement('span');
          time.className = 'time';
          time.textContent = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
          var msg = document.createElement('span');
          msg.textContent = message;
          row.appendChild(time);
          row.appendChild(msg);
          out.appendChild(row);
          if (status) {
            status.textContent = errors > 0
              ? errors + (errors === 1 ? ' error' : ' errors') + ' · ' + count + (count === 1 ? ' entry' : ' entries')
              : count + (count === 1 ? ' entry' : ' entries');
            if (errors > 0) status.classList.add('has-error');
          }
        };
      })();
    </script>
    ${CONSOLE_INTERCEPTOR_SCRIPT}
  </head>
  <body>
    <div class="header">
      <h1 class="title">${safeTitle}</h1>
      <span id="run-status" class="status">Completed</span>
    </div>
    <p class="note">${noteText}</p>
    <div id="output" role="log" aria-live="polite">
      <div id="empty-state" class="empty">Script finished with no console output. Use <code>console.log(...)</code> to inspect values.</div>
    </div>
    <div id="dom-root"></div>
    <script>
      try {
        ${safeCode}
      } catch (err) {
        console.error(err && err.message ? err.message : String(err));
      }
    </script>
  </body>
</html>`;
}

const ArtifactPreview: React.FC<ArtifactPreviewProps> = ({
  code,
  language,
  fileName,
  fullHeight = false,
  onLogEntry,
}) => {
  const iframeRef = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    if (!onLogEntry) return;
    const handleMessage = (event: MessageEvent) => {
      if (!iframeRef.current || event.source !== iframeRef.current.contentWindow) {
        return;
      }
      if (event.data && event.data.type === 'WESAI_CONSOLE') {
        const level =
          event.data.level === 'warn' || event.data.level === 'error'
            ? event.data.level
            : 'log';
        onLogEntry({
          level,
          message: String(event.data.message ?? ''),
          timestamp: typeof event.data.timestamp === 'number' ? event.data.timestamp : Date.now(),
        });
      }
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [onLogEntry]);

  const srcDoc = useMemo(() => {
    // 1. JS / TS Sandbox Runner
    if (isScriptRunnableLanguage(language, fileName)) {
      const isTs = isTypeScriptLanguage(language, fileName);
      const label = fileName || (isTs ? 'TypeScript Sandbox Output' : 'JavaScript Sandbox Output');
      return buildScriptRunnerSrcDoc(code, isTs, label);
    }

    // 2. SVG Handling: Center it and ensure it scales nicely
    if (isSvgRunnableLanguage(language, fileName) || (language === 'xml' && code.trim().startsWith('<svg'))) {
      return `
        <!DOCTYPE html>
        <html lang="en">
          <head>
            <meta charset="utf-8" />
            <title>SVG Artifact Preview</title>
            <style>
              body { 
                margin: 0; 
                display: flex; 
                align-items: center; 
                justify-content: center; 
                height: 100vh; 
                width: 100vw;
                background-color: transparent;
                overflow: hidden;
              }
              svg { 
                max-width: 90%; 
                max-height: 90%; 
                width: auto; 
                height: auto; 
              }
            </style>
            ${CONSOLE_INTERCEPTOR_SCRIPT}
          </head>
          <body>${code}</body>
        </html>
      `;
    }
    
    // 3. HTML Handling: Smart Wrapping
    const trimmedCode = code.trim();
    const isFullDocument = trimmedCode.toLowerCase().startsWith('<!doctype') || trimmedCode.toLowerCase().startsWith('<html');

    if (isFullDocument) {
        // Inject console interceptor before closing head or prepend
        if (trimmedCode.toLowerCase().includes('</head>')) {
          return trimmedCode.replace(/<\/head>/i, `${CONSOLE_INTERCEPTOR_SCRIPT}</head>`);
        }
        return `${CONSOLE_INTERCEPTOR_SCRIPT}\n${trimmedCode}`;
    }

    // Otherwise, wrap in a minimal standard boilerplate
    return `
      <!DOCTYPE html>
      <html lang="en">
        <head>
          <meta charset="utf-8">
          <meta name="viewport" content="width=device-width, initial-scale=1">
          <title>HTML Artifact Preview</title>
          <style>
            body { 
              font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
              padding: 20px; 
              color: #121212;
            }
            @media (prefers-color-scheme: dark) {
               body { color: #f4f4f5; background-color: #121212; }
            }
          </style>
          ${CONSOLE_INTERCEPTOR_SCRIPT}
        </head>
        <body>
          ${code}
        </body>
      </html>
    `;
  }, [code, language, fileName]);

  return (
    <div
      className={
        fullHeight
          ? 'w-full h-full bg-white dark:bg-[#121212] overflow-hidden relative group'
          : 'w-full h-[400px] bg-white dark:bg-[#121212] rounded-b-xl overflow-hidden border-t border-zinc-200 dark:border-white/5 relative group'
      }
    >
       {/* Background Grid Pattern for Transparency visualization */}
       <div className="absolute inset-0 z-0 opacity-10 pointer-events-none" 
            style={{ 
                backgroundImage: 'radial-gradient(#888 1px, transparent 1px)', 
                backgroundSize: '20px 20px' 
            }} 
       />
       
       <iframe
        ref={iframeRef}
        srcDoc={srcDoc}
        className="w-full h-full border-0 relative z-10"
        sandbox="allow-scripts allow-forms allow-popups allow-modals allow-downloads"
        title="Artifact Preview"
      />
    </div>
  );
};

export default ArtifactPreview;
