# WesAI for VS Code

Connect your local VS Code editor directly to your WesAI backend (`/api/gemini/chat/stream`) with streaming Markdown responses, live active-file context, diagnostics repair, and one-click code copy/insertion.

## Prerequisites

- **VS Code**: `^1.90.0`
- **Node.js & npm**: Node 20+ (used to compile TypeScript and optionally package a `.vsix`)
- **Packaging tool** *(optional)*: `npm run package` downloads/runs `@vscode/vsce` via `npx`

## Quick Start (Run in VS Code)

1. Unzip `wesai-vscode-extension.zip` and open the folder in VS Code.
2. Install dependencies and compile TypeScript:

```bash
npm install
npm run compile
```

3. Press **F5** (uses the included `.vscode/launch.json`) to launch an **Extension Development Host** window with **WesAI** in the Activity Bar.

## Package as a `.vsix` (Optional)

If you want to install the extension permanently into your main VS Code window:

```bash
npm run compile
npm run package
code --install-extension wesai-vscode-<version>.vsix
```

- On macOS, if the `code` command isn't in your `PATH`, open the VS Code Command Palette and run **Shell Command: Install 'code' command in PATH**, or install via **Extensions → `...` → Install from VSIX...**.

## Included Commands & Shortcuts

- `WesAI: Open Chat Sidebar` (`Alt+Shift+W` / `Option+Shift+W`) — Focuses the WesAI chat sidebar.
- `WesAI: Ask About Selection or File` (`Alt+Shift+L` / `Option+Shift+L`) — Prompts WesAI with your active selection or file *(requires an open text editor)*.
- `WesAI: Explain Selection` (Editor right-click menu) — Explains highlighted code.
- `WesAI: Refactor Selection` (Editor right-click menu) — Suggests a cleaner refactor for highlighted code.
- `WesAI: Fix Errors in Active File` (Editor right-click menu) — Sends active VS Code diagnostics + code *(requires an open editor with warnings/errors)*.
- `WesAI: Sign In with Google (Firebase Sync)` — Opens your browser to sign in with Google, stores an auto-refreshing Firebase session in VS Code `SecretStorage`, and syncs your Firestore Projects, Memories, and profile instructions.
- `WesAI: Sign Out of Firebase Account` — Clears the saved Firebase session from VS Code `SecretStorage`.
- `WesAI: Refresh Firebase Projects & Memories` — Reloads your Firestore Projects & Memories into the sidebar Project picker.
- `WesAI: Set Server URL` — Updates `wesai.serverUrl` in global VS Code settings.
- `WesAI: Set or Clear API Key / Auth Token` — Optional credential fallback in VS Code `SecretStorage` (`wesai_sk_...` Admin API key for headless/unattended usage without Google Sign-In).
- `WesAI: Open Settings & Instructions` — Opens the sidebar Settings drawer (or click the Gear icon in the sidebar header).

## Configuration

Open VS Code Settings (`Ctrl+,` / `Cmd+,`) and search for **WesAI** (or use the sidebar Gear icon):

- `wesai.serverUrl` *(default: `https://wesai.onrender.com`)*: Your WesAI deployment or local dev URL (pre-configured automatically when downloaded from your WesAI `/vscode-extension` or `/vscode-extention` page).
- `wesai.defaultMode` *(default: `chat`)*: Reasoning mode used for new prompts (`chat`, `thinking`, `search`, or `fast`).
- `wesai.includeActiveFileByDefault` *(default: `true`)*: Automatically attaches the active selection or file excerpt (up to 16,000 chars) to chat prompts. Use the **Tabs** button in the composer context bar to attach up to 8 additional open editor tabs (up to 32,000 chars total across tabs) alongside your prompt.
- `wesai.excludedContextPatterns` *(default: `[".env", ".env.*", "*.pem", "*.key", "credentials*", "secrets*"]`)*: Glob patterns automatically blocked from reading or attaching active files, open tabs, and diagnostics.
- `wesai.customInstructions` *(default: `""`)*: Additional custom instructions appended to every WesAI prompt from VS Code.

## Troubleshooting

- **Missing or expired credentials (`401`/`403`)**: Click the **Account** icon in the WesAI sidebar header (or **Sign in with Google** on error banners) to connect an auto-refreshing Google session, or click **Set API Key** to save a `wesai_sk_...` key.
- **Connection errors**: Verify `wesai.serverUrl` has no trailing path and points to a running WesAI server.
