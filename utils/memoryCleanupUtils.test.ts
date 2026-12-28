import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMemoryCleanupPrompts,
  normalizeCleanupCandidates,
  parseAndValidateCleanupProposals,
  planMemoryMergeBatchOperations,
} from './memoryCleanupUtils';

test('normalizeCleanupCandidates filters invalid rows, deduplicates IDs, and sorts newest first', () => {
  const list = normalizeCleanupCandidates([
    { id: 'm1', content: 'Older fact', updatedAt: 100 },
    { id: 'm1', content: 'Duplicate ID ignored', updatedAt: 500 },
    { id: 'm2', content: '  Newer   fact  ', updatedAt: 300 },
    { id: '', content: 'Missing id' },
    { id: 'm3', content: '   ' },
  ]);

  assert.equal(list.length, 2);
  assert.deepEqual(
    list.map((m) => m.id),
    ['m2', 'm1']
  );
  assert.equal(list[0].content, 'Newer fact');
});

test('parseAndValidateCleanupProposals rejects unknown IDs, singleton groups, and cross-group ID collisions', () => {
  const validMemories = [
    { id: 'a1', content: 'Uses TypeScript and React', updatedAt: 200 },
    { id: 'a2', content: 'Builds web apps with React + TS', updatedAt: 100 },
    { id: 'b1', content: 'Lives in Manila', updatedAt: 150 },
    { id: 'b2', content: 'Based in Metro Manila, Philippines', updatedAt: 300 },
  ];

  const rawResponse = `\`\`\`json
  {
    "groups": [
      {
        "mergedContent": "Builds web apps with React and TypeScript.",
        "reason": "Overlapping frontend stack notes",
        "sourceIds": ["a1", "a2", "fake_id"]
      },
      {
        "mergedContent": "Singleton ignored",
        "reason": "Only one real ID",
        "sourceIds": ["a1", "b1"]
      },
      {
        "mergedContent": "Based in Metro Manila, Philippines.",
        "reason": "Location overlap",
        "sourceIds": ["b1", "b2"]
      }
    ]
  }
  \`\`\``;

  const proposals = parseAndValidateCleanupProposals(rawResponse, validMemories);
  assert.equal(proposals.length, 2);
  assert.deepEqual(proposals[0].sourceIds, ['a1', 'a2']);
  assert.deepEqual(proposals[1].sourceIds, ['b1', 'b2']);
  assert.equal(proposals[0].id, 'merge_1');
  assert.equal(proposals[1].id, 'merge_2');
});

test('planMemoryMergeBatchOperations keeps newest memory ID and deletes redundant IDs', () => {
  const memories = [
    { id: 'old_1', content: 'Uses Vite', updatedAt: 100 },
    { id: 'new_1', content: 'Uses Vite + Express', updatedAt: 500 },
    { id: 'mid_1', content: 'Uses Vite for frontend', updatedAt: 300 },
  ];

  const plan = planMemoryMergeBatchOperations(
    [
      {
        id: 'merge_1',
        mergedContent: 'Uses Vite and Express for full-stack TypeScript builds.',
        reason: 'Overlapping Vite stack entries',
        sourceIds: ['old_1', 'new_1', 'mid_1'],
      },
    ],
    memories
  );

  assert.equal(plan.updates.length, 1);
  assert.equal(plan.updates[0].id, 'new_1');
  assert.equal(
    plan.updates[0].content,
    'Uses Vite and Express for full-stack TypeScript builds.'
  );
  assert.deepEqual(plan.deleteIds, ['mid_1', 'old_1']);
});

test('buildMemoryCleanupPrompts embeds memory IDs cleanly', () => {
  const { prompt } = buildMemoryCleanupPrompts([
    { id: 'mem_1', content: 'Prefers concise bullet lists' },
    { id: 'mem_2', content: 'Likes brief bullet-point answers' },
  ]);

  assert.ok(prompt.includes('[id=mem_1] Prefers concise bullet lists'));
  assert.ok(prompt.includes('[id=mem_2] Likes brief bullet-point answers'));
});
