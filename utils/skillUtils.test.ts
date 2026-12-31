import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { SKILL_TEMPLATES } from '../data/skills';
import {
  AUTO_SKILL_ID,
  MAX_COMBINED_INSTRUCTION_LEN,
  MAX_SKILL_INSTRUCTIONS_LEN,
  MAX_SKILL_NAME_LEN,
  cloneTemplateToSkillDraft,
  composeCombinedInstructions,
  composeSkillInstructionBlock,
  filterSkills,
  isAutoSkillMode,
  resolveSkillById,
  resolveSkillIdAlias,
  sanitizeSkillDraft,
  sanitizeSkillId,
} from './skillUtils';
import type { Skill } from '../types';

describe('skillUtils', () => {
  it('validates and sanitizes custom skill drafts with blueprint bounds', () => {
    assert.throws(() => sanitizeSkillDraft({ name: '   ', instructions: 'Do good work.' }));
    assert.throws(() => sanitizeSkillDraft({ name: 'Review', instructions: '   ' }));

    const clean = sanitizeSkillDraft({
      name: `  ${'A'.repeat(120)}  `,
      description: '  Checks diffs carefully  ',
      category: 'coding',
      instructions: '  Focus on invariants.  ',
      starterPrompt: '  Inspect this PR:  ',
      recommendedMode: 'thinking',
      sourceTemplateId: 'code-reviewer',
    });

    assert.equal(clean.name.length, MAX_SKILL_NAME_LEN);
    assert.equal(clean.description, 'Checks diffs carefully');
    assert.equal(clean.category, 'coding');
    assert.equal(clean.instructions, 'Focus on invariants.');
    assert.equal(clean.starterPrompt, 'Inspect this PR:');
    assert.equal(clean.recommendedMode, 'thinking');
    assert.equal(clean.sourceTemplateId, 'code-reviewer');
  });

  it('rejects invalid skill IDs while allowing valid slug/UUID IDs and auto sentinel', () => {
    assert.equal(AUTO_SKILL_ID, 'auto');
    assert.equal(isAutoSkillMode('auto'), true);
    assert.equal(isAutoSkillMode(' auto '), true);
    assert.equal(isAutoSkillMode('code-reviewer'), false);
    assert.equal(isAutoSkillMode(null), false);

    assert.equal(sanitizeSkillId('auto'), 'auto');
    assert.equal(sanitizeSkillId('code-reviewer'), 'code-reviewer');
    assert.equal(sanitizeSkillId('skill_123-abc'), 'skill_123-abc');
    assert.equal(sanitizeSkillId('../bad$id'), '');
    assert.equal(sanitizeSkillId('a'.repeat(129)), '');
    assert.equal(sanitizeSkillId(''), '');
  });

  it('resolves custom skills before templates and returns null for unknown or auto sentinel IDs', () => {
    const custom: Skill[] = [
      {
        id: 'custom-1',
        name: 'My Release Notes',
        description: 'Writes release summaries',
        category: 'writing',
        instructions: 'Group changes by Added, Fixed, Changed.',
      },
    ];

    assert.equal(resolveSkillById('custom-1', custom)?.name, 'My Release Notes');
    assert.equal(resolveSkillById('code-reviewer', custom)?.name, 'Code Reviewer');
    assert.equal(resolveSkillById('auto', custom), null);
    assert.equal(resolveSkillById('deleted-skill', custom), null);

    // Legacy ID alias maps retired html-tool-architect safely to frontend-ui-builder
    assert.equal(resolveSkillIdAlias('html-tool-architect'), 'frontend-ui-builder');
    assert.equal(resolveSkillIdAlias('code-reviewer'), 'code-reviewer');
    assert.equal(resolveSkillIdAlias('../invalid'), '');
    assert.equal(resolveSkillById('html-tool-architect', custom)?.id, 'frontend-ui-builder');
    assert.equal(resolveSkillById('html-tool-architect', custom)?.name, 'Interactive UI & Tool Builder');

    // A user custom skill with the exact legacy ID still wins over the built-in alias
    const customLegacy: Skill = {
      id: 'html-tool-architect',
      name: 'My Custom Tool Builder',
      description: 'Overrides alias',
      category: 'custom',
      instructions: 'Custom rules.',
    };
    assert.equal(resolveSkillById('html-tool-architect', [customLegacy])?.name, 'My Custom Tool Builder');
  });

  it('filters built-in templates cleanly by category and search query', () => {
    const ids = new Set(SKILL_TEMPLATES.map((s) => s.id));
    assert.equal(ids.size, SKILL_TEMPLATES.length);
    assert.equal(SKILL_TEMPLATES.length, 14);
    assert.equal(ids.has('html-tool-architect'), false);
    assert.equal(ids.has('frontend-ui-builder'), true);

    const codingOnly = filterSkills(SKILL_TEMPLATES, { category: 'coding' });
    assert.equal(codingOnly.length, 8);
    assert.ok(codingOnly.every((s) => s.category === 'coding'));

    const productivityOnly = filterSkills(SKILL_TEMPLATES, { category: 'productivity' });
    assert.equal(productivityOnly.length, 1);

    const sqlMatch = filterSkills(SKILL_TEMPLATES, { query: 'CTE' });
    assert.equal(sqlMatch.length, 1);
    assert.equal(sqlMatch[0].id, 'sql-data-helper');
  });

  it('includes sandbox-runnable guidance across technical and analysis built-in skills', () => {
    const expectedSandboxSkills = [
      'code-reviewer',
      'bug-investigator',
      'frontend-ui-builder',
      'js-ts-sandbox',
      'sandbox-app-builder',
      'svg-motion-artist',
      'unit-test-writer',
      'perf-refactor-coach',
      'sql-data-helper',
      'data-spreadsheet-analyst',
    ];
    for (const id of expectedSandboxSkills) {
      const skill = resolveSkillById(id, []);
      assert.ok(skill, `Missing skill ${id}`);
      assert.match(skill.instructions, /sandbox|app\.manifest\.json/i, `Expected sandbox guidance in ${id}`);
    }
  });

  it('clones a template into an editable custom skill draft', () => {
    const template = SKILL_TEMPLATES[0];
    const draft = cloneTemplateToSkillDraft(template);
    assert.ok(draft.name.includes(template.name));
    assert.equal(draft.instructions, template.instructions);
    assert.equal(draft.sourceTemplateId, template.id);
    assert.equal(draft.recommendedMode, template.recommendedMode);
  });

  it('composes skill and global instructions within the combined character budget', () => {
    const skill = {
      name: 'Bug Investigator',
      instructions: 'B'.repeat(MAX_SKILL_INSTRUCTIONS_LEN + 200),
    };
    const block = composeSkillInstructionBlock(skill);
    assert.ok(block.startsWith('Active Skill (Bug Investigator):\n'));
    assert.ok(block.length <= MAX_SKILL_INSTRUCTIONS_LEN + 50);

    const combined = composeCombinedInstructions('G'.repeat(7000), skill);
    assert.ok(combined);
    assert.ok(combined.length <= MAX_COMBINED_INSTRUCTION_LEN);
    assert.ok(combined.includes('Active Skill (Bug Investigator):'));

    assert.equal(composeCombinedInstructions('', null), undefined);
    assert.equal(composeCombinedInstructions('Only global rules', null), 'Only global rules');
  });
});
