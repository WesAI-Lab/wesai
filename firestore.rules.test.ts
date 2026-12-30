/**
 * Security rules verification checklist for WesAI Firestore rules.
 * Mirrors the "Dirty Dozen" adversarial payloads defined in security_spec.md.
 * Run against the Firebase Local Emulator Suite when @firebase/rules-unit-testing is installed.
 */

export const DIRTY_DOZEN_SCENARIOS = [
  { name: '1. Identity Spoofing on User Create', expected: 'PERMISSION_DENIED', path: 'users/bob', op: 'create' },
  { name: '2. Unverified Email Write', expected: 'PERMISSION_DENIED', path: 'users/alice/sessions/s1', op: 'create' },
  { name: '3. Shadow Field on Session Create', expected: 'PERMISSION_DENIED', path: 'users/alice/sessions/s1', op: 'create' },
  { name: '4. Shadow Update on Session', expected: 'PERMISSION_DENIED', path: 'users/alice/sessions/s1', op: 'update' },
  { name: '5. Cross-User PII Read', expected: 'PERMISSION_DENIED', path: 'users/bob', op: 'get' },
  { name: '6. Cross-User Session List', expected: 'PERMISSION_DENIED', path: 'users/bob/sessions', op: 'list' },
  { name: '7. Orphaned Message Create', expected: 'PERMISSION_DENIED', path: 'users/alice/sessions/missing/messages/m1', op: 'create' },
  { name: '8. ID Poisoning on Session Create', expected: 'PERMISSION_DENIED', path: 'users/alice/sessions/bad$id', op: 'create' },
  { name: '9. Value Poisoning on Session Title', expected: 'PERMISSION_DENIED', path: 'users/alice/sessions/s1', op: 'update' },
  { name: '10. Immutable Field Tampering', expected: 'PERMISSION_DENIED', path: 'users/alice/sessions/s1', op: 'update' },
  { name: '11. Client Timestamp Forgery', expected: 'PERMISSION_DENIED', path: 'users/alice/sessions/s1', op: 'create' },
  { name: '12. Unbounded Array on Message', expected: 'PERMISSION_DENIED', path: 'users/alice/sessions/s1/messages/m1', op: 'create' },
  { name: '13. Non-Admin Read on Admin Allowlist', expected: 'PERMISSION_DENIED', path: 'adminConfig/allowlist', op: 'get' },
  { name: '14. Non-Admin Escalation Write on Admin Allowlist', expected: 'PERMISSION_DENIED', path: 'adminConfig/allowlist', op: 'update' },
  { name: '15. Primary Owner Removal Attempt on Admin Allowlist', expected: 'PERMISSION_DENIED', path: 'adminConfig/allowlist', op: 'update' },
  { name: '16. Cross-User ArtifactVersion Read', expected: 'PERMISSION_DENIED', path: 'users/bob/artifactVersions/v1', op: 'get' },
  { name: '17. Unbounded Tags Array on Session Update', expected: 'PERMISSION_DENIED', path: 'users/alice/sessions/s1', op: 'update' },
  { name: '18. Non-Admin Read/Write on AdminMetrics', expected: 'PERMISSION_DENIED', path: 'adminMetrics/2026-12-26', op: 'get' },
  { name: '19. Cross-User Skill Read & List', expected: 'PERMISSION_DENIED', path: 'users/bob/skills/sk1', op: 'get' },
  { name: '20. Oversized Instructions on Skill Create', expected: 'PERMISSION_DENIED', path: 'users/alice/skills/sk1', op: 'create' },
  { name: '21. Shadow Field on Skill Update', expected: 'PERMISSION_DENIED', path: 'users/alice/skills/sk1', op: 'update' },
  { name: '22. Blanket List on SharedArtifacts', expected: 'PERMISSION_DENIED', path: 'sharedArtifacts', op: 'list' },
  { name: '23. Cross-User Update/Delete on SharedArtifact', expected: 'PERMISSION_DENIED', path: 'sharedArtifacts/sh_1', op: 'update' },
  { name: '24. Shadow Field / PII Injection on SharedArtifact Create', expected: 'PERMISSION_DENIED', path: 'sharedArtifacts/sh_1', op: 'create' },
  { name: '25. Cross-User Project Read & Write', expected: 'PERMISSION_DENIED', path: 'users/bob/projects/p1', op: 'create' },
  { name: '26. Invalid Color or Oversized Notes on Project', expected: 'PERMISSION_DENIED', path: 'users/alice/projects/p1', op: 'update' },
  { name: '27. Unbounded PresetTags Array on Project Update', expected: 'PERMISSION_DENIED', path: 'users/alice/projects/p1', op: 'update' },
  { name: '28. Invalid Memory Tag or Unbounded ContextTags Array', expected: 'PERMISSION_DENIED', path: 'users/alice/memories/m1', op: 'update' },
  { name: '29. Non-Admin Read/List on AdminApiKeys', expected: 'PERMISSION_DENIED', path: 'adminApiKeys/ak_000000000000000000', op: 'get' },
  { name: '30. Plaintext Secret or Bad Hash on AdminApiKey Create', expected: 'PERMISSION_DENIED', path: 'adminApiKeys/ak_000000000000000000', op: 'create' },
  { name: '31. Immutable Hash or Scope Tampering on AdminApiKey Update', expected: 'PERMISSION_DENIED', path: 'adminApiKeys/ak_000000000000000000', op: 'update' },
  { name: '32. Self-Delete Quota Wipe on UserDailyQuota', expected: 'PERMISSION_DENIED', path: 'users/alice/dailyQuotas/2026-12-30', op: 'delete' },
  { name: '33. Counter Rollback on UserDailyQuota Update', expected: 'PERMISSION_DENIED', path: 'users/alice/dailyQuotas/2026-12-30', op: 'update' },
  { name: '34. Float or Overflow Value on UserDailyQuota Create', expected: 'PERMISSION_DENIED', path: 'users/alice/dailyQuotas/2026-12-30', op: 'create' },
  { name: '35. Cross-User Read/Write on UserDailyQuota', expected: 'PERMISSION_DENIED', path: 'users/bob/dailyQuotas/2026-12-30', op: 'get' },
] as const;
