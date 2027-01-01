---
name: repo-workflow
description: Follow this repository's local verification, tool inspection, and Git safety workflow before finishing changes.
---

# Repository Workflow

Use this skill when making, reviewing, or verifying changes in this repository.

## Workflow

1. **Inspect & Understand:**
   - Read relevant workspace files and existing conventions before editing.
   - Use available workspace tools (such as `list_files`, `search_text`, or `get_diagnostics`) to check for existing patterns, lint errors, or strict TypeScript types.
   - Keep changes focused on the user's task; avoid unrelated refactors, formatting churn, or unauthorized package dependencies.

2. **Verify Locally:**
   - Run local checks after editing before wrapping up changes:
     - Run `devkit verify` (configured in `devkit.config.mjs`) if present.
     - Run relevant package scripts (`npm run lint`, `npm run typecheck`, `npm run test`, `npm run build`) based on `package.json`.
   - Inspect VS Code Problems (`get_diagnostics`) to ensure zero new errors or warnings were introduced.

3. **Git & Commit Hygiene:**
   - Check git status (`git_status`) and review diffs (`git_diff`) to ensure only intended changes are staged.
   - Write clear, descriptive commit messages or summaries detailing what changed and why.

4. **Summarize & Report:**
   - Clearly state what changed, what local checks were executed, and the exact outcomes.
   - Highlight any environment limitations or unverified edge cases.

## Environment boundaries

- Core checks must work locally without requiring an external AI service, live API key, or hosted CI.
- If a check command, Git CLI, or package manager is unavailable in the current sandbox environment, skip running it and report the limitation explicitly.
- **Never assume a skipped check passed.** Always disclose when verification could not be fully completed.