import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  isTrivialRoutingPrompt,
  matchSkillLocallyForAuto,
  suggestSkillForPrompt,
} from './skillSuggest';
import { SKILL_TEMPLATES } from '../data/skills';
import { AUTO_SKILL_ID } from './skillUtils';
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

  it('respects the 12-character minimum length boundary and active custom skill suppression', () => {
    assert.equal(suggestSkillForPrompt('code review', SKILL_TEMPLATES), null);
    assert.equal(suggestSkillForPrompt('code review!', SKILL_TEMPLATES)?.id, 'code-reviewer');

    const customSkill: Skill = {
      id: 'custom-legal-bot',
      name: 'Legal Assistant',
      description: 'Reviews compliance contracts',
      category: 'custom',
      instructions: 'You are a legal counsel.',
      isBuiltIn: false,
    };
    const all = [...SKILL_TEMPLATES, customSkill];
    assert.equal(
      suggestSkillForPrompt('Ask my Legal Assistant to check this contract.', all, 'custom-legal-bot'),
      null
    );
  });

  it('matches merged frontend-ui-builder, technical-writer, and meeting-summarizer intents', () => {
    assert.equal(
      suggestSkillForPrompt('Build an interactive html calculator for loans', SKILL_TEMPLATES)?.id,
      'frontend-ui-builder'
    );
    // Legacy active ID suppresses suggesting its canonical replacement
    assert.equal(
      suggestSkillForPrompt('Build an interactive html calculator for loans', SKILL_TEMPLATES, 'html-tool-architect'),
      null
    );
    assert.equal(
      suggestSkillForPrompt('Please draft a readme documentation spec for this API', SKILL_TEMPLATES)?.id,
      'technical-writer'
    );
    assert.equal(
      suggestSkillForPrompt('Can you summarize this meeting transcript for me?', SKILL_TEMPLATES)?.id,
      'meeting-summarizer'
    );
  });

  it('suggests the new sandbox-ready coding skills accurately', () => {
    assert.equal(
      suggestSkillForPrompt('Build a responsive pricing card ui prototype', SKILL_TEMPLATES)?.id,
      'frontend-ui-builder'
    );
    assert.equal(
      suggestSkillForPrompt('Write a runnable typescript algorithm snippet for sorting', SKILL_TEMPLATES)?.id,
      'js-ts-sandbox'
    );
    assert.equal(
      suggestSkillForPrompt('Draw an animated svg logo with glowing rings', SKILL_TEMPLATES)?.id,
      'svg-motion-artist'
    );
    assert.equal(
      suggestSkillForPrompt('Write unit tests covering edge cases for this parser', SKILL_TEMPLATES)?.id,
      'unit-test-writer'
    );
    assert.equal(
      suggestSkillForPrompt('Please optimize this loop to reduce time complexity', SKILL_TEMPLATES)?.id,
      'perf-refactor-coach'
    );
    assert.equal(
      suggestSkillForPrompt('bro lets run this in sandbox', SKILL_TEMPLATES)?.id,
      'sandbox-app-builder'
    );
    assert.equal(
      suggestSkillForPrompt('Convert this React app to app.manifest.json', SKILL_TEMPLATES)?.id,
      'sandbox-app-builder'
    );
  });

  it('suggests data-spreadsheet-analyst for sheets, CSV, KPI, financial, and chart prompts', () => {
    assert.equal(
      suggestSkillForPrompt('Build an Excel formula using XLOOKUP for regional sales', SKILL_TEMPLATES)?.id,
      'data-spreadsheet-analyst'
    );
    assert.equal(
      suggestSkillForPrompt('Clean this messy csv export and flag duplicates', SKILL_TEMPLATES)?.id,
      'data-spreadsheet-analyst'
    );
    assert.equal(
      suggestSkillForPrompt('Analyze these monthly KPIs and explain variance drivers', SKILL_TEMPLATES)?.id,
      'data-spreadsheet-analyst'
    );
    assert.equal(
      suggestSkillForPrompt('Model our 12-month runway and unit economics', SKILL_TEMPLATES)?.id,
      'data-spreadsheet-analyst'
    );
    assert.equal(
      suggestSkillForPrompt('Which chart should I use for cohort retention trends?', SKILL_TEMPLATES)?.id,
      'data-spreadsheet-analyst'
    );
    // Keep SQL queries routed to sql-data-helper
    assert.equal(
      suggestSkillForPrompt('Please optimize this sql query with an inner join on postgres.', SKILL_TEMPLATES)?.id,
      'sql-data-helper'
    );
  });

  it('suppresses manual skill suggestion banner when Auto mode is active', () => {
    assert.equal(
      suggestSkillForPrompt('Can you review this code for memory leaks?', SKILL_TEMPLATES, AUTO_SKILL_ID),
      null
    );
  });

  it('filters trivial greetings while keeping short code/signal prompts eligible for Auto routing', () => {
    assert.equal(isTrivialRoutingPrompt('hello!', false), true);
    assert.equal(isTrivialRoutingPrompt('thanks', false), true);
    assert.equal(isTrivialRoutingPrompt('hi', false), true);
    assert.equal(isTrivialRoutingPrompt('', false), true);
    assert.equal(isTrivialRoutingPrompt('', true), false);
    assert.equal(isTrivialRoutingPrompt('sql?', false), false);
  });

  it('resolves clear intents locally with high confidence and hands ambiguous prompts to AI routing', () => {
    const greeting = matchSkillLocallyForAuto('Thanks!', SKILL_TEMPLATES);
    assert.equal(greeting.confidence, 'none');
    assert.equal(greeting.shouldSkipAiRouter, true);
    assert.equal(greeting.skill, null);

    const attachmentOnly = matchSkillLocallyForAuto('   ', SKILL_TEMPLATES, { hasAttachments: true });
    assert.equal(attachmentOnly.shouldSkipAiRouter, true);
    assert.equal(attachmentOnly.skill, null);

    const highSql = matchSkillLocallyForAuto(
      'Please optimize this postgres inner join sql query for faster execution',
      SKILL_TEMPLATES
    );
    assert.equal(highSql.confidence, 'high');
    assert.equal(highSql.skill?.id, 'sql-data-helper');
    assert.equal(highSql.shouldSkipAiRouter, false);

    const customSkill: Skill = {
      id: 'custom-qa-bot',
      name: 'Release QA Bot',
      description: 'Validates release checklists and smoke criteria',
      category: 'custom',
      instructions: 'Inspect deployment readiness.',
      isBuiltIn: false,
    };
    const customDirect = matchSkillLocallyForAuto(
      'Use Release QA Bot to inspect our staging deploy.',
      [...SKILL_TEMPLATES, customSkill]
    );
    assert.equal(customDirect.confidence, 'high');
    assert.equal(customDirect.skill?.id, 'custom-qa-bot');

    const ambiguous = matchSkillLocallyForAuto(
      'How do I structure an engineering roadmap for Q3?',
      SKILL_TEMPLATES
    );
    assert.equal(ambiguous.shouldSkipAiRouter, false);
    assert.notEqual(ambiguous.confidence, 'high');
  });
});
