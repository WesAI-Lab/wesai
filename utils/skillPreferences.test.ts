import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseSkillsImportJson,
  serializeSkillsExport,
  sortSkillsWithPins,
  togglePinnedSkillId,
} from './skillPreferences';
import type { Skill } from '../types';

const SAMPLE_SKILLS: Skill[] = [
  {
    id: 'sk-1',
    name: 'API Reviewer',
    description: 'Audits REST and GraphQL handlers',
    category: 'coding',
    instructions: 'Check auth, rate limits, and validation.',
    recommendedMode: 'thinking',
    starterPrompt: 'Review this endpoint:',
    isBuiltIn: false,
  },
  {
    id: 'sk-2',
    name: 'Brief Writer',
    description: 'Drafts crisp executive briefs',
    category: 'writing',
    instructions: 'Lead with recommendation and metrics.',
    isBuiltIn: false,
  },
  {
    id: 'sk-3',
    name: 'SQL Helper',
    description: 'Optimizes queries',
    category: 'analysis',
    instructions: 'Inspect indexes and execution plans.',
    isBuiltIn: false,
  },
];

describe('skillPreferences', () => {
  it('toggles pinned skill IDs and floats pinned items first without losing relative order', () => {
    let pins = new Set<string>();
    pins = togglePinnedSkillId(pins, 'sk-3');
    pins = togglePinnedSkillId(pins, 'sk-1');
    assert.ok(pins.has('sk-1'));
    assert.ok(pins.has('sk-3'));

    const sorted = sortSkillsWithPins(SAMPLE_SKILLS, pins);
    assert.deepEqual(sorted.map((s) => s.id), ['sk-1', 'sk-3', 'sk-2']);

    pins = togglePinnedSkillId(pins, 'sk-1');
    const sortedAfterUnpin = sortSkillsWithPins(SAMPLE_SKILLS, pins);
    assert.deepEqual(sortedAfterUnpin.map((s) => s.id), ['sk-3', 'sk-1', 'sk-2']);
  });

  it('serializes skills cleanly and parses envelope, array, or single skill payloads', () => {
    const json = serializeSkillsExport(SAMPLE_SKILLS.slice(0, 2));
    const parsedEnvelope = parseSkillsImportJson(json);
    assert.equal(parsedEnvelope.error, undefined);
    assert.equal(parsedEnvelope.skippedCount, 0);
    assert.equal(parsedEnvelope.drafts.length, 2);
    assert.equal(parsedEnvelope.drafts[0].name, 'API Reviewer');
    assert.equal(parsedEnvelope.drafts[0].recommendedMode, 'thinking');

    const parsedArray = parseSkillsImportJson(
      JSON.stringify([
        { name: 'Valid Skill', instructions: 'Follow steps 1 and 2.', category: 'productivity' },
        { name: 'Missing Instructions' },
        'not-an-object',
      ])
    );
    assert.equal(parsedArray.error, undefined);
    assert.equal(parsedArray.drafts.length, 1);
    assert.equal(parsedArray.skippedCount, 2);
    assert.equal(parsedArray.drafts[0].category, 'productivity');

    const parsedSingle = parseSkillsImportJson(
      JSON.stringify({ name: 'Solo Skill', instructions: 'Be concise.' })
    );
    assert.equal(parsedSingle.drafts.length, 1);
    assert.equal(parsedSingle.drafts[0].category, 'custom');
  });

  it('returns clear errors on invalid or empty JSON imports', () => {
    assert.ok(parseSkillsImportJson('{not-json').error);
    assert.ok(parseSkillsImportJson(JSON.stringify({ foo: 'bar' })).error);
    assert.ok(parseSkillsImportJson(JSON.stringify([{ name: 'Only name' }])).error);
  });
});
