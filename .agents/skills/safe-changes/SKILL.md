---
name: safe-changes
description: Protect uncommitted work, repository configuration, and secrets when editing files or using Git.
---

# Safe Changes

Use this skill whenever modifying files, running scripts, or working with version control.

## Guardrails

- Inspect existing files and working-tree status before writing.
- Preserve uncommitted changes; never run destructive resets, forced checkouts, or silent overwrites.
- Do not commit, push, open pull requests, merge, or delete branches without explicit user approval.
- Never print, hardcode, or copy secret values from `.env` files or credentials into code or logs.
- Keep documentation and templates readable as plain Markdown without requiring DevKit or an editor plugin.

## Environment boundaries

- If the folder is not inside a Git repository, do not run `git init` automatically; note the state and let the user decide.
- If interactive confirmation is unavailable, preview proposed changes instead of applying destructive or consequential actions.
