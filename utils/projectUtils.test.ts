import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildProjectPromptContext,
  resolveProjectById,
  sanitizeProjectColor,
  sanitizeProjectDraft,
  sanitizeProjectId,
} from './projectUtils';

test('sanitizeProjectDraft trims fields and enforces name requirement', () => {
  const clean = sanitizeProjectDraft({
    name: '  Q4 Launch  ',
    description: '  Ship MVP and billing  ',
    instructions: '  Keep responses concise and executive-ready.  ',
    notes: '  Target launch date: Nov 15.  ',
    color: 'emerald',
  });

  assert.equal(clean.name, 'Q4 Launch');
  assert.equal(clean.description, 'Ship MVP and billing');
  assert.equal(clean.instructions, 'Keep responses concise and executive-ready.');
  assert.equal(clean.notes, 'Target launch date: Nov 15.');
  assert.equal(clean.color, 'emerald');

  assert.throws(() => sanitizeProjectDraft({ name: '   ' }), /required/i);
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
