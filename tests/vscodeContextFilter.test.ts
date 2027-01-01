import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_EXCLUDED_CONTEXT_PATTERNS,
  matchExcludedContextFile,
  normalizeExcludedPatterns,
  parsePatternsInput,
} from '../vscode-extension/src/contextFilter';

test('default excluded patterns block .env, .env.*, *.pem, *.key, credentials*, secrets*', () => {
  const blockedFiles = [
    '.env',
    '.env.local',
    '.env.production',
    'apps/api/.env',
    'config\\.env.staging',
    'certs/server.pem',
    'DEV.PEM',
    'private.key',
    'keys/signing.key',
    'credentials.json',
    'config/Credentials.local.yaml',
    'config/credentials/prod.json',
    'secrets.ts',
    'secrets.yaml',
    'deploy/secrets/tokens.txt',
    'config/.env',
    'server/secrets.json',
    'id_rsa',
    'keys/id_rsa.pub',
    'certs/app.p12',
    'certs/app.pfx',
    'gcp/my-service-account-key.json',
  ];

  for (const file of blockedFiles) {
    const res = matchExcludedContextFile(file, DEFAULT_EXCLUDED_CONTEXT_PATTERNS);
    assert.equal(res.excluded, true, `Expected ${file} to be excluded`);
    assert.ok(res.matchedPattern, `Expected matchedPattern for ${file}`);
  }
});

test('allowed source and documentation files pass through filter', () => {
  const allowedFiles = [
    'README.md',
    'src/App.tsx',
    'src/environment.ts',
    'docs/env-guide.md',
    'utils/secretHelper.ts',
    'src/keybindings.ts',
    'types/credential.ts',
  ];

  for (const file of allowedFiles) {
    const res = matchExcludedContextFile(file, DEFAULT_EXCLUDED_CONTEXT_PATTERNS);
    assert.equal(res.excluded, false, `Expected ${file} NOT to be excluded`);
  }
});

test('parsePatternsInput and normalizeExcludedPatterns clean comma and newline input', () => {
  assert.deepEqual(
    parsePatternsInput('.env, .env.*\n*.pem\n\n*.key, .env'),
    ['.env', '.env.*', '*.pem', '*.key']
  );

  assert.deepEqual(normalizeExcludedPatterns(undefined), [...DEFAULT_EXCLUDED_CONTEXT_PATTERNS]);
  assert.deepEqual(normalizeExcludedPatterns([]), []);
  assert.deepEqual(normalizeExcludedPatterns([' *.crt ', '', 'token*']), ['*.crt', 'token*']);
});
