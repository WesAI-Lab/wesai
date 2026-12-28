import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildProjectPromptContext,
  cloneTemplateToProjectDraft,
  computeMissingPresetTags,
  normalizeProjectPresetTags,
  parseTagInputTokens,
  resolveProjectById,
  sanitizeProjectColor,
  sanitizeProjectDraft,
  sanitizeProjectId,
} from './projectUtils';
import { PROJECT_TEMPLATES } from '../data/projectTemplates';

test('sanitizeProjectDraft trims fields, normalizes presetTags, and enforces name requirement', () => {
  const clean = sanitizeProjectDraft({
    name: '  Q4 Launch  ',
    description: '  Ship MVP and billing  ',
    instructions: '  Keep responses concise and executive-ready.  ',
    notes: '  Target launch date: Nov 15.  ',
    color: 'emerald',
    presetTags: [' #Launch ', 'Billing Ops', 'launch', 'tag4', 'tag5', 'tag6'],
  });

  assert.equal(clean.name, 'Q4 Launch');
  assert.equal(clean.description, 'Ship MVP and billing');
  assert.equal(clean.instructions, 'Keep responses concise and executive-ready.');
  assert.equal(clean.notes, 'Target launch date: Nov 15.');
  assert.equal(clean.color, 'emerald');
  assert.deepEqual(clean.presetTags, ['launch', 'billing-ops', 'tag4', 'tag5', 'tag6']);

  assert.throws(() => sanitizeProjectDraft({ name: '   ' }), /required/i);
});

test('normalizeProjectPresetTags and parseTagInputTokens handle malformed inputs safely', () => {
  assert.deepEqual(normalizeProjectPresetTags(undefined), []);
  assert.deepEqual(normalizeProjectPresetTags(['#Coding', 'coding', '  web dev  ']), [
    'coding',
    'web-dev',
  ]);
  assert.deepEqual(parseTagInputTokens('#coding, design  #growth'), [
    'coding',
    'design',
    'growth',
  ]);
});

test('computeMissingPresetTags merges non-destructively within 5-tag session limit', () => {
  const res1 = computeMissingPresetTags(['urgent', 'coding'], ['coding', 'engineering', 'debug']);
  assert.deepEqual(res1.missing, ['engineering', 'debug']);
  assert.deepEqual(res1.added, ['engineering', 'debug']);
  assert.deepEqual(res1.merged, ['urgent', 'coding', 'engineering', 'debug']);

  // Respects 5-tag cap when existing session already has 4 tags
  const res2 = computeMissingPresetTags(['t1', 't2', 't3', 't4'], ['a', 'b', 'c']);
  assert.deepEqual(res2.added, ['a']);
  assert.deepEqual(res2.merged, ['t1', 't2', 't3', 't4', 'a']);

  // Returns no additions if session already has 5 tags
  const res3 = computeMissingPresetTags(['t1', 't2', 't3', 't4', 't5'], ['coding']);
  assert.deepEqual(res3.added, []);
  assert.equal(res3.merged.length, 5);
});

test('PROJECT_TEMPLATES include all 9 starter domains and clone cleanly into drafts', () => {
  assert.equal(PROJECT_TEMPLATES.length, 9);
  const names = PROJECT_TEMPLATES.map((t) => t.name);
  assert.deepEqual(names, [
    'Coding & Engineering',
    'Writing & Content',
    'Creative & Design',
    'Operations & Workflows',
    'Marketing & Growth',
    'Research & Strategy',
    'Client Relations & CRM',
    'Career & Skill Growth',
    'Support & Issue Triage',
  ]);

  for (const tpl of PROJECT_TEMPLATES) {
    const draft = cloneTemplateToProjectDraft(tpl);
    const sanitized = sanitizeProjectDraft(draft);
    assert.ok(sanitized.instructions.length > 20);
    assert.ok(sanitized.notes.length > 20);
    assert.ok(sanitized.presetTags.length >= 2 && sanitized.presetTags.length <= 5);
  }
});

test('sanitizeProjectId and sanitizeProjectColor reject invalid inputs', () => {
  assert.equal(sanitizeProjectId('proj_abc-123'), 'proj_abc-123');
  assert.equal(sanitizeProjectId('../bad$id'), '');
  assert.equal(sanitizeProjectColor('amber'), 'amber');
  assert.equal(sanitizeProjectColor('neon-pink'), 'indigo');
});

test('resolveProjectById and buildProjectPromptContext compose bounded context', () => {
  const projects = [
    {
      id: 'proj_1',
      name: 'WesAI Growth',
      description: 'SEO and landing page conversion roadmap',
      instructions: 'Prioritize practical growth experiments.',
      notes: 'Search Console quota hit on Oct 12.',
      color: 'indigo' as const,
      presetTags: ['growth', 'seo'],
    },
  ];

  const resolved = resolveProjectById('proj_1', projects);
  assert.equal(resolved?.name, 'WesAI Growth');
  assert.equal(resolveProjectById('missing', projects), null);

  const ctx = buildProjectPromptContext(resolved);
  assert.ok(ctx?.includes('Project: WesAI Growth'));
  assert.ok(ctx?.includes('Project Instructions:'));
  assert.ok(ctx?.includes('Project Knowledge Notes:'));
});
