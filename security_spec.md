# WesAI Firestore Security Specification

## 1. Data Invariants
1. **Strict Ownership**: Every document under `/users/{userId}` belongs exclusively to `userId == request.auth.uid`. No user can read, list, create, update, or delete another user's profile, sessions, or messages.
2. **Verified Email Writes**: All writes require `request.auth != null && request.auth.token.email_verified == true`.
3. **No Orphaned Messages**: A message under `/users/{userId}/sessions/{sessionId}/messages/{messageId}` can only be created or updated if its parent session exists and has `userId == request.auth.uid`.
4. **Immutable Identity & Creation Time**: `userId`, `id`, `sessionId`, and `createdAt` can never change after creation.
5. **Temporal Integrity**: `createdAt` must equal `request.time` on create; `updatedAt` must equal `request.time` on create and update.
6. **Strict Schema & Bounds**: Unknown/ghost fields are blocked on both create (`hasOnly`) and update (`diff().affectedKeys().hasOnly(...)`). All strings, IDs, and arrays have strict size limits.
7. **PII Isolation**: User email is stored only in `/users/{userId}`, readable solely by the owner (`request.auth.uid == userId`).
8. **Admin-Only Config & Allowlist Integrity**: `/adminConfig/allowlist` can only be read, created, or updated by verified admins (`tsumikageno@gmail.com` or an email already present in `/adminConfig/allowlist.emails`), with `tsumikageno@gmail.com` permanently retained in `emails` (bounded 1..25) and `list` / `delete` blocked.
9. **Custom Skills Isolation**: Documents under `/users/{userId}/skills/{skillId}` are strictly owner-only, verified-email required for writes, validated by `isValidSkill`, and bounded in string sizes (`name` 1..80, `description` <= 240, `instructions` 1..4000, `starterPrompt` <= 1000).
10. **Project Folders Isolation**: Documents under `/users/{userId}/projects/{projectId}` are strictly owner-only, verified-email required for writes, validated by `isValidProject`, and bounded (`name` 1..80, `description` <= 300, `instructions` <= 4000, `notes` <= 8000, `color` in approved palette, optional `presetTags` <= 5 strings 1..24 chars).
11. **Memory Tagging & Context Connections**: Documents under `/users/{userId}/memories/{memoryId}` validate optional `tag` against `['Preference', 'Context', 'Goal', 'Work', 'Personal']` and optional `contextTags` (`<= 5` items, 1..24 chars each).
12. **Standalone Private Artifacts Isolation**: Documents under `/users/{userId}/artifacts/{artifactId}` are strictly owner-only, require verified email for writes, validate `isValidPrivateArtifact` (`kind` in `html`/`svg`/`csv`/`markdown`/`code`, `content` 1..100,000, `note` <= 240, optional valid `publishedTemplateId`, immutable `id`/`userId`/`artifactKey`/`createdAt`), and have no parent dependency on `sessions` so saved artifacts survive chat deletion.
13. **Template Discovery Tags Bounds**: Documents under `/users/{userId}/templates/{templateId}` and `/publicTemplates/{templateId}` validate optional `tags` (`<= 5` items, 1..24 chars each) on both create and owner-scoped update.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Identity Spoofing (User Create)**: Alice creates `/users/bob` with `{ userId: 'alice', ... }` → `PERMISSION_DENIED`.
2. **Email Spoofing (Unverified Write)**: Unverified token (`email_verified: false`) writes `/users/alice/sessions/s1` or reads `/adminConfig/allowlist` → `PERMISSION_DENIED`.
3. **Shadow / Ghost Field (Session Create)**: Alice adds `{ isAdmin: true }` to `/users/alice/sessions/s1` → `PERMISSION_DENIED`.
4. **Shadow Update (Session Update)**: Alice updates `/users/alice/sessions/s1` with `{ title: 'ok', role: 'admin', updatedAt: serverTimestamp() }` → `PERMISSION_DENIED`.
5. **Cross-User Read (PII Leak)**: Alice reads `/users/bob` or non-admin reads `/adminConfig/allowlist` → `PERMISSION_DENIED`.
6. **Cross-User List (Scraping)**: Alice lists `/users/bob/sessions`, `/users/bob/skills`, or `/adminConfig` → `PERMISSION_DENIED`.
7. **Orphaned Message Create**: Alice writes message under non-existent `/users/alice/sessions/missing/messages/m1` → `PERMISSION_DENIED`.
8. **ID Poisoning**: Alice creates session or skill with 200-char ID or invalid characters (`../bad$id`) → `PERMISSION_DENIED`.
9. **Value Poisoning (Type/Size)**: Alice updates session `title` to a number/500-char string, or creates skill `instructions` > 4000 chars → `PERMISSION_DENIED`.
10. **Immutable Field Tampering**: Alice updates `createdAt` or `userId` on an existing session, message, or skill → `PERMISSION_DENIED`.
11. **Client Timestamp Forgery**: Alice creates session or skill with `createdAt: new Date(0)` instead of `request.time` → `PERMISSION_DENIED`.
12. **Unbounded Array Abuse**: Alice creates message with `groundingMetadata` containing 50 items (max 20) or `adminConfig/allowlist` removes `tsumikageno@gmail.com` / exceeds 25 emails → `PERMISSION_DENIED`.
13. **Cross-User Skill Write**: Bob creates or updates `/users/alice/skills/sk1` → `PERMISSION_DENIED`.
14. **SharedArtifact Unauthorized List / Cross-User Update & Delete**: Anyone lists `/sharedArtifacts` without `ownerId == auth.uid`, or Bob updates/deletes Alice's `/sharedArtifacts/sh_1` → `PERMISSION_DENIED`.
15. **SharedArtifact Shadow Field / Oversized Content / Invalid Kind**: Creating `/sharedArtifacts/sh_1` with `{ ownerEmail: 'a@b.com' }`, `kind: 'pdf'`, or `content` > 100,000 chars → `PERMISSION_DENIED`.
16. **Cross-User Project Read/Write & Invalid Color / Unbounded PresetTags**: Bob reads or writes `/users/alice/projects/p1`, or Alice sets `color: 'rainbow'`, `notes` > 8000 chars, or `presetTags` > 5 items → `PERMISSION_DENIED`.
17. **Invalid Memory Tag / Unbounded ContextTags**: Alice sets `tag: 'Secret'` or `contextTags` > 5 items on `/users/alice/memories/m1` → `PERMISSION_DENIED`.
18. **User Profile Email Spoofing or Oversized/Non-Image Custom Avatar**: Creating `/users/alice` with mismatched token `email`, or setting `customAvatar` to a non-image URI or > 48,000 chars → `PERMISSION_DENIED`.
19. **Cross-User Private Artifact Read, List, or Tampering**: Bob reads, lists, creates, updates, or deletes `/users/alice/artifacts/*` → `PERMISSION_DENIED`.
20. **Private Artifact Immutable Key/Session Injection or Oversized Note/Content**: Alice updates immutable `artifactKey`, adds a shadow field, sets `kind: 'pdf'`, sets invalid `publishedTemplateId`, sets `note` > 240 chars, or sets empty/`> 100,000` char `content` on `/users/alice/artifacts/pa_1` → `PERMISSION_DENIED`.
21. **Unbounded or Oversized Template Tags**: Alice writes `tags` with > 5 items or > 24 chars on `/users/alice/templates/tpl_1` or `/publicTemplates/ptpl_1` → `PERMISSION_DENIED`.
