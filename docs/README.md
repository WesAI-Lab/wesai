# WesAI Documentation

This directory contains the working documentation for WesAI's architecture, delivery plan, and operational procedures.

## Documents

| Document | Purpose |
| --- | --- |
| [Agent Guide](../AGENT.md) | Repository conventions for AI agents & contributors, including keeping `bun.lock`, exact model IDs, and VS Code sync boundaries. |
| [Brand Kit](./BRAND-KIT.md) | Official brand assets, color palette, typography, surface tokens, and UI consistency rules. |
| [Architecture](./ARCHITECTURE.md) | System boundaries, workspace views, server & VS Code routes, data ownership, and deployment topology. |
| [Roadmap](./ROADMAP.md) | Completed milestones and prioritized product and engineering outcomes. |
| [Operations guide](./OPERATIONS.md) | Local development, CI, Render deployment, admin access, quota probes, and incident response. |
| [Firebase Auth Template](./FIREBASE-AUTH-TEMPLATE.md) | Google sign-in branding checklist, custom `authDomain` migration steps, and copy-paste email templates. |
| [VS Code Extension Guide](../vscode-extension/README.md) | Extension installation, Google loopback sign-in sync, secret-file filtering, and settings. |

## Documentation guidelines

- Keep architecture decisions tied to the current codebase.
- Record operational changes in the operations guide when they affect deployment, environment packages (`bun.lock`), or recovery.
- Add roadmap items with a clear outcome and a testable definition of done.
- Link to source files with relative paths when a detail is implementation-specific.
