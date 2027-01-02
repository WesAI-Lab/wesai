# WesAI Playground

Safe sandbox folder for testing the WesAI VS Code extension (file reading, search, approval-gated diffs, `git_diff`, and Grill Me workflows) without touching production code.

## Files

- `pricing.ts` — small cart pricing helper with subtle logic bugs (clean TypeScript types, safe for `npm run typecheck`).
- `retry.ts` — async retry utility with a `TODO` and a missing backoff cap.
- `config.json` — sample sandbox config for quick JSON diff-preview edits.
- `sample-log.txt` — mock server/test output for log-triage and long-paste collapse checks.
