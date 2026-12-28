import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { suggestSkillForPrompt } from './skillSuggest';
import { SKILL_TEMPLATES } from '../data/skills';
import type { Skill } from '../types';

describe('skillSuggest', () => {
  it('returns null for empty or trivial prompt texts', () => {
    assert.equal(suggestSkillForPrompt('', SKILL_TEMPLATES), null);
    assert.equal(suggestSkillForPrompt('hello', SKILL_TEMPLATES), null);
    assert.equal(suggestSkillForPrompt('what is 2+2?', SKILL_TEMPLATES), null);
  });

  it('suggests code-reviewer for code review inquiries', () => {
    const prompt = 'Can you review this code for performance and memory leaks?';
    const suggested = suggestSkillForPrompt(prompt, SKILL_TEMPLATES);
    assert.ok(suggested);
    assert.equal(suggested.id, 'code-reviewer');
  });

  it('suggests bug-investigator for debugging stack traces', () => {
    const prompt = 'Why is this failing with a TypeError runtime error?';
    const suggested = suggestSkillForPrompt(prompt, SKILL_TEMPLATES);
    assert.ok(suggested);
    assert.equal(suggested.id, 'bug-investigator');
  });

  it('suggests sql-data-helper for database and SQL questions', () => {
    const prompt = 'Please optimize this sql query with an inner join on postgres.';
    const suggested = suggestSkillForPrompt(prompt, SKILL_TEMPLATES);
    assert.ok(suggested);
    assert.equal(suggested.id, 'sql-data-helper');
  });

  it('does not suggest a skill if it is already active', () => {
    const prompt = 'Can you review this code?';
    const suggested = suggestSkillForPrompt(prompt, SKILL_TEMPLATES, 'code-reviewer');
    assert.equal(suggested, null);
  });

  it('prioritizes custom skills if prompt mentions the custom skill name', () => {
    const customSkill: Skill = {
      id: 'custom-legal-bot',
      name: 'Legal Assistant',
      description: 'Reviews compliance contracts',
      category: 'custom',
      instructions: 'You are a legal counsel.',
      isBuiltIn: false,
    };
    const all = [...SKILL_TEMPLATES, customSkill];
    const prompt = 'Ask my Legal Assistant to review this clause.';
    const suggested = suggestSkillForPrompt(prompt, all);
    assert.ok(suggested);
    assert.equal(suggested.id, 'custom-legal-bot');
  });
});
