---
name: repo-workflow
description: Follow this repository's local verification and Git safety workflow before finishing changes.
---

# Repository Workflow

Use this skill when making, reviewing, or verifying changes in this repository.

## Workflow

1. Inspect the relevant files and existing conventions before editing.
2. Keep changes focused on the task; avoid unrelated refactors or unnecessary dependencies.
3. Run local checks after editing:
- Run `devkit verify` (configured in `devkit.config.mjs`) before wrapping up changes.
- Available package scripts: `lint`, `typecheck`, `test`, `build`.
4. Summarize what changed, what was checked, and anything that could not be verified.

## Environment boundaries

- Core checks must work locally without requiring an AI service, API key, or hosted CI.
- If a check command, Git, or a package manager is unavailable in this environment, skip running it and report the limitation clearly.
- Never assume a skipped check passed.
