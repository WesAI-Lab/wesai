---
name: safe-changes
description: Protect uncommitted work, repository configuration, secrets, and system integrity when editing files, running scripts, or working with version control.
---

# Safe Changes

Use this skill whenever modifying files, running local scripts, or working with version control.

## Guardrails & Best Practices

1. **Pre-Flight Inspection:**
   - Inspect target files and check working-tree status (`git_status`, `git_diff`) before making modifications.
   - Verify dependencies, existing configurations, and file encodings to avoid breaking builds or causing unexpected diff churn.

2. **Work Preservation & Destructive Actions:**
   - Preserve uncommitted user work; never run destructive resets (`git reset --hard`), forced checkouts, or silent overwrites.
   - For major refactors or multi-file mutations, ensure changes can be cleanly rolled back or isolated.
   - **Never** commit, push, create pull requests, merge branches, or delete code without explicit user approval.

3. **Secret & Config Hygiene:**
   - Never print, hardcode, log, or commit secret values, API keys, service account JSONs, or environment variables from `.env` files into source code or test logs.
   - Keep documentation and templates readable as plain Markdown without requiring DevKit or proprietary editor plugins.

4. **Diff Transparency:**
   - Keep changes minimal and focused solely on the user's requirements. Avoid mixing unrelated formatting changes, dependency upgrades, or refactoring into bug fixes.

## Environment boundaries

- If the folder is not inside a Git repository, do not run `git init` automatically; note the state and let the user decide.
- If interactive confirmation or a safe rollback path is unavailable, preview proposed changes in full instead of applying consequential or destructive actions.
- **Never assume permission.** When in doubt regarding file deletion, config overwrites, or branch mutations, stop and ask the user.