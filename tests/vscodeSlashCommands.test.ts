import test from 'node:test';
import assert from 'node:assert/strict';
import {
  expandSlashCommand,
  matchSlashCommands,
  SLASH_COMMANDS,
} from '../vscode-extension/src/slashCommands';

test('matchSlashCommands filters leading slash tokens and ignores normal prompts', () => {
  assert.equal(matchSlashCommands('/').length, SLASH_COMMANDS.length);
  assert.deepEqual(
    matchSlashCommands('/gr').map((c) => c.id),
    ['grill', 'grillmem']
  );
  assert.deepEqual(
    matchSlashCommands('/grillmem').map((c) => c.id),
    ['grillmem']
  );
  // Once a space or newline is typed, close autocomplete
  assert.deepEqual(matchSlashCommands('/grill pricing.ts'), []);
  assert.deepEqual(matchSlashCommands('hello /grill'), []);
});

test('expandSlashCommand expands /grill, /grillmem, and /fix cleanly with optional tail text', () => {
  const grill = expandSlashCommand('/grill harden retry backoff');
  assert.equal(grill.matched, true);
  assert.equal(grill.autoEnableTools, true);
  assert.ok(grill.text.includes('Grill me before writing any code'));
  assert.ok(grill.text.endsWith('Goal / context: harden retry backoff'));

  const grillMem = expandSlashCommand('/grillmem always use strict TypeScript');
  assert.equal(grillMem.matched, true);
  assert.equal(grillMem.autoEnableTools, false);
  assert.ok(grillMem.text.includes('Grill me before saving'));
  assert.ok(grillMem.text.endsWith('Save candidate: always use strict TypeScript'));

  const fix = expandSlashCommand('/fix pricing.ts');
  assert.equal(fix.matched, true);
  assert.equal(fix.autoEnableTools, true);
  assert.equal(fix.autopilot, false);
  assert.ok(fix.text.includes('Pending Changes'));
  assert.ok(fix.text.endsWith('Target / issue: pricing.ts'));

  const autopilot = expandSlashCommand('/autopilot harden retry.ts and add unit tests');
  assert.equal(autopilot.matched, true);
  assert.equal(autopilot.autoEnableTools, true);
  assert.equal(autopilot.autopilot, true);
  assert.ok(autopilot.text.includes('Autopilot mode'));
  assert.ok(autopilot.text.endsWith('Task: harden retry.ts and add unit tests'));

  // Unknown slash tokens stay untouched
  const unknown = expandSlashCommand('/unknown arg');
  assert.equal(unknown.matched, false);
  assert.equal(unknown.text, '/unknown arg');
});
