import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_ROUTE_CANDIDATES,
  buildSkillCandidateCatalog,
  buildSkillRouterPrompt,
  normalizeSkillRouteRequest,
  parseSkillRouterResponse,
} from './skillRoutingUtils';
import { SKILL_TEMPLATES } from '../data/skills';
import type { Skill } from '../types';

describe('skillRoutingUtils', () => {
  it('builds a deduplicated candidate catalog excluding invalid or auto sentinel IDs', () => {
    const extra: Skill[] = [
      {
        id: 'auto',
        name: 'Auto Sentinel',
        description: 'Should never appear',
        category: 'custom',
        instructions: 'ignored',
        isBuiltIn: false,
      },
      {
        id: 'custom-crm',
        name: 'CRM Lead Helper',
        description: 'Formats client follow-ups',
        category: 'custom',
        instructions: 'Follow up clearly.',
        isBuiltIn: false,
      },
      {
        id: 'code-reviewer',
        name: 'Duplicate Code Reviewer',
        description: 'Duplicate ID should be deduped',
        category: 'coding',
        instructions: 'dup',
        isBuiltIn: true,
      },
    ];

    const catalog = buildSkillCandidateCatalog([...extra, ...SKILL_TEMPLATES]);
    assert.ok(catalog.some((c) => c.id === 'custom-crm' && c.isCustom === true));
    assert.equal(catalog.some((c) => c.id === 'auto'), false);
    assert.equal(catalog.filter((c) => c.id === 'code-reviewer').length, 1);
    assert.ok(catalog.length <= MAX_ROUTE_CANDIDATES);
  });

  it('validates and normalizes skill route request payloads safely', () => {
    assert.equal(normalizeSkillRouteRequest({ prompt: '', candidates: [{ id: 'a', name: 'A' }] }).ok, false);
    assert.equal(normalizeSkillRouteRequest({ prompt: 'Help me', candidates: [] }).ok, false);
    assert.equal(
      normalizeSkillRouteRequest({ prompt: 'Help me', candidates: [{ id: 'auto', name: 'Auto' }] }).ok,
      false
    );

    const valid = normalizeSkillRouteRequest({
      prompt: '  Debug this flaky async test  ',
      candidates: [
        { id: 'bug-investigator', name: 'Bug Investigator', description: 'Debugs bugs', category: 'coding', isCustom: false },
        { id: '../bad', name: 'Bad' },
      ],
      recentUserMessages: ['First turn', '   ', 'Second turn', 'Third turn', 'Fourth turn'],
      mode: 'thinking',
    });

    assert.equal(valid.ok, true);
    if (valid.ok) {
      assert.equal(valid.data.prompt, 'Debug this flaky async test');
      assert.equal(valid.data.candidates.length, 1);
      assert.equal(valid.data.recentUserMessages.length, 3);
      assert.equal(valid.data.recentUserMessages[0], 'Second turn');
      assert.equal(valid.data.mode, 'thinking');
    }
  });

  it('builds router prompt with recent context and parses allowed/hallucinated responses cleanly', () => {
    const candidates = buildSkillCandidateCatalog(SKILL_TEMPLATES.slice(0, 4));
    const allowedIds = new Set(candidates.map((c) => c.id));
    const prompt = buildSkillRouterPrompt({
      prompt: 'Can you audit my TypeScript reducer?',
      candidates,
      recentUserMessages: ['Working on state management'],
      mode: 'chat',
    });
    assert.ok(prompt.includes('Working on state management'));
    assert.ok(prompt.includes('Can you audit my TypeScript reducer?'));

    const valid = parseSkillRouterResponse(
      `\`\`\`json\n{"skillId": "${candidates[0].id}", "reason": "Best match for reducer audit"}\n\`\`\``,
      allowedIds
    );
    assert.equal(valid.skillId, candidates[0].id);
    assert.equal(valid.reason, 'Best match for reducer audit');

    const hallucinated = parseSkillRouterResponse(
      '{"skillId": "invented-skill-id", "reason": "Hallucinated"}',
      allowedIds
    );
    assert.equal(hallucinated.skillId, null);

    const standardChat = parseSkillRouterResponse(
      '{"skillId": null, "reason": "Simple general chat"}',
      allowedIds
    );
    assert.equal(standardChat.skillId, null);
    assert.equal(standardChat.reason, 'Simple general chat');
  });
});
