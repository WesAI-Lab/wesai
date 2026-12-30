# WesAI for VS Code (Starter Extension)

Connect your local VS Code editor directly to your WesAI backend (`/api/gemini/chat/stream`) with streaming responses, active file context, diagnostics repair, and one-click code insertion.

## Quick Start (Run in VS Code)

1. Unzip `wesai-vscode-extension.zip` and open the folder in VS Code.
2. Install dependencies and compile TypeScript:

```bash
npm install
npm run compile
```

3. Press **F5** in VS Code to launch an **Extension Development Host** window with **WesAI** loaded in the Activity Bar.

## Package as a `.vsix` (Optional)

If you want to install the extension permanently into your main VS Code window:

```bash
npm run compile
npm run package
code --install-extension wesai-vscode-0.1.0.vsix
```

## Included Commands & Shortcuts

- `WesAI: Open Chat Sidebar` (`Ctrl+Shift+W` / `Cmd+Shift+W`)
- `WesAI: Ask About Selection or File` (`Ctrl+Shift+L` / `Cmd+Shift+L`)
- `WesAI: Explain Selection` (Editor right-click menu)
- `WesAI: Refactor Selection` (Editor right-click menu)
- `WesAI: Fix Errors in Active File` (Sends active VS Code diagnostics + code)
- `WesAI: Set Server URL` (Updates `wesai.serverUrl` in VS Code settings)
- `WesAI: Set or Clear API Key / Auth Token` (Stores a `wesai_sk_...` Admin API key or optional Firebase ID token securely in VS Code `SecretStorage`)

## Configuration

Open VS Code Settings and search for **WesAI**:

- `wesai.serverUrl`: Your WesAI deployment or local dev URL (pre-configured when downloaded from your WesAI `/vscode-extention` page).
- `wesai.defaultMode`: `chat`, `thinking`, `search`, or `fast`.
- `wesai.includeActiveFileByDefault`: Include the active editor selection or file excerpt with chat messages.
