# WesAI for VS Code (`v0.2.3`)

Connect your local VS Code editor directly to your WesAI backend (`/api/gemini/chat/stream`) with streaming Markdown responses, interactive **Grill Me** choice cards, approval-gated workspace tools, live active-file & open-tab context, diagnostics repair, and context compaction.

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

## Build, Package & Install (`.vsix`)

For a one-command clean rebuild, package, and install into your main VS Code window:

```bash
npm run build:install
```

Or run the steps manually:

```bash
npm run compile
npm run package
code --install-extension wesai-vscode-0.2.3.vsix
```

- On macOS, if the `code` command isn't in your `PATH`, open the VS Code Command Palette and run **Shell Command: Install 'code' command in PATH**, or install via **Extensions → `...` → Install from VSIX...**.

## Key Features

- **Interactive Grill Me Cards**: Runs structured `A`–`D` multiple-choice design interviews rendered as clickable cards with `#34d399` **Recommended** highlights (right-aligned for fast scanning), inline code pills, **Pick Recommended**, and one-click **Send Answers**.
- **Collapsible Logs & Tool Trace**: Long pasted user messages/logs (9+ lines or 520+ chars) auto-collapse with **Show full / Show less** and **Copy** controls. Workspace tool calls and any stray/hallucinated `<wesai_tool_result>` tags stay neatly contained inside scrollable collapsible mini-terminals.
- **Approval-Gated Workspace Tools**: Toggle **Tools: On/Off** directly in the composer to let WesAI inspect files, search code, read diagnostics, check staged/unstaged git diffs, and propose edits through VS Code diff previews (`replace_in_file` / `write_file`).
- **Context Meter & Compaction**: Visual token meter suggests manual compaction at **50%** and auto-compacts older turns at **75%** of your configured budget (`wesai.contextBudgetTokens`, default `32,000`).

## Included Commands & Shortcuts

- `WesAI: Open Chat Sidebar` (`Alt+Shift+W` / `Option+Shift+W`) — Focuses the WesAI chat sidebar.
- `WesAI: Ask About Selection or File` (`Alt+Shift+L` / `Option+Shift+L`) — Prompts WesAI with your active selection or file *(requires an open text editor)*.
- `WesAI: Grill Me (Design & Edge-Case Review)` — Launches an interactive multiple-choice architecture/design interview grounded in your repo.
- `WesAI: Explain Selection` (Editor right-click menu) — Explains highlighted code.
- `WesAI: Refactor Selection` (Editor right-click menu) — Suggests a cleaner refactor for highlighted code.
- `WesAI: Fix Errors in Active File` (Editor right-click menu) — Sends active VS Code diagnostics + code *(requires an open editor with warnings/errors)*.
- `WesAI: Fix Errors Across Workspace` — Collects diagnostics across open/workspace files to diagnose and fix issues.
- `WesAI: Review Current Git Changes` — Reviews staged and unstaged git diffs.
- `WesAI: Compact Conversation Context` — Manually summarizes older turns to free up context budget.
- `WesAI: Scaffold React Manifest into Workspace` — Scaffolds a WesAI `app.manifest.json` multi-file React app into your workspace.
- `WesAI: Sign In with Google (Firebase Sync)` — Opens your browser to sign in with Google, stores an auto-refreshing Firebase session in VS Code `SecretStorage`, and syncs your Firestore Projects and usage limits.
- `WesAI: Sign Out of Firebase Account` — Clears the saved Firebase session from VS Code `SecretStorage`.
- `WesAI: Refresh Firebase Projects & Memories` — Reloads your Firestore Projects & Memories into the sidebar Project picker.
- `WesAI: Set Server URL` — Updates `wesai.serverUrl` in global VS Code settings.
- `WesAI: Set or Clear API Key / Auth Token` — Optional credential fallback in VS Code `SecretStorage` (`wesai_sk_...` Admin API key for headless/unattended usage without Google Sign-In).
- `WesAI: Open Settings & Instructions` — Opens the sidebar Settings drawer (or click the Gear icon in the sidebar header).

## Configuration

Open VS Code Settings (`Ctrl+,` / `Cmd+,`) and search for **WesAI** (or use the sidebar Gear icon):

- `wesai.serverUrl` *(default: `https://wesai.onrender.com`)*: Your WesAI deployment or local dev URL (pre-configured automatically when downloaded from your WesAI `/vscode-extension` page).
- `wesai.defaultMode` *(default: `chat`)*: Reasoning mode used for new prompts (`chat`, `thinking`, `search`, or `fast`).
- `wesai.includeActiveFileByDefault` *(default: `true`)*: Automatically attaches the active selection or file excerpt (up to `wesai.maxContextChars`, default `100,000` chars). Use the **Tabs** button in the composer context bar to attach up to 8 additional open editor tabs (up to 32,000 chars total across tabs) alongside your prompt.
- `wesai.enableWorkspaceTools` *(default: `true`)*: Enables workspace inspection and approval-gated diff tools when **Tools: On** is toggled.
- `wesai.maxToolRounds` *(default: `6`, range `1–12`)*: Maximum automatic tool-call rounds WesAI may run per turn.
- `wesai.injectPersonalMemory` *(default: `false`)*: Keeps personal memories/web profile instructions off by default so VS Code prompts stay strictly focused on code while Google sign-in continues tracking usage limits.
- `wesai.contextBudgetTokens` *(default: `32000`, range `8000–128000`)*: Target conversation token budget shown in the context meter (suggests compact at 50%, auto-compacts at 75%).
- `wesai.autoCompactContext` *(default: `true`)*: Automatically compacts older turns into a short technical brief when reaching 75% of the budget.
- `wesai.excludedContextPatterns` *(default: `[".env", ".env.*", "*.pem", "*.key", "credentials*", "secrets*", "id_rsa*", "*.p12", "*.pfx", "*service-account*.json"]`)*: Glob patterns automatically blocked from reading or attaching active files, open tabs, and diagnostics.
- `wesai.customInstructions` *(default: `""`)*: Additional custom instructions appended to every WesAI prompt from VS Code.

## Troubleshooting

- **Missing or expired credentials (`401`/`403`)**: Click the **Account** icon in the WesAI sidebar header (or **Sign in with Google** on error banners) to connect an auto-refreshing Google session, or click **Set API Key** to save a `wesai_sk_...` key.
- **Connection errors**: Verify `wesai.serverUrl` has no trailing path and points to a running WesAI server.
