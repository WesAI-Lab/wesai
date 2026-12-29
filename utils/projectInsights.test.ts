import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { filterProjectsForList, findProjectMemories } from './projectInsights';
import type { Project } from '../types';
import type { MemoryEntry } from '../services/memoryService';

const PROJECTS: Project[] = [
  {
    id: 'p1',
    name: 'Growth Marketing',
    description: 'Q4 campaigns and landing pages',
    instructions: '',
    notes: '',
    color: 'indigo',
    presetTags: ['growth', 'ads'],
    createdAt: 1,
    updatedAt: 10,
  },
  {
    id: 'p2',
    name: 'Platform API',
    description: 'Core backend services and webhooks',
    instructions: '',
    notes: '',
    color: 'emerald',
    presetTags: ['backend', 'typescript'],
    createdAt: 2,
    updatedAt: 20,
  },
];

describe('projectInsights', () => {
  it('filters projects by name, description, or #presetTag', () => {
    assert.equal(filterProjectsForList(PROJECTS, '').length, 2);
    assert.deepEqual(filterProjectsForList(PROJECTS, 'platform').map((p) => p.id), ['p2']);
    assert.deepEqual(filterProjectsForList(PROJECTS, '#ads').map((p) => p.id), ['p1']);
    assert.deepEqual(filterProjectsForList(PROJECTS, 'webhooks').map((p) => p.id), ['p2']);
    assert.deepEqual(filterProjectsForList(PROJECTS, 'nonexistent'), []);
  });

  it('matches and ranks project memories by presetTags, slug, and title words', () => {
    const memories: MemoryEntry[] = [
      {
        id: 'm1',
        content: 'Use strict TypeScript and schema validation on all endpoints.',
        source: 'manual',
        tag: 'Work',
        contextTags: ['backend'],
        createdAt: 1,
        updatedAt: 100,
      },
      {
        id: 'm2',
        content: 'Platform API rate limit is 120 req/min per workspace.',
        source: 'chat',
        tag: 'Context',
        contextTags: [],
        createdAt: 2,
        updatedAt: 200,
      },
      {
        id: 'm3',
        content: 'Both backend and typescript need unit tests.',
        source: 'chat',
        tag: 'Goal',
        contextTags: ['backend', 'typescript'],
        createdAt: 3,
        updatedAt: 50,
      },
      {
        id: 'm4',
        content: 'Buy groceries on Friday.',
        source: 'manual',
        tag: 'Personal',
        contextTags: ['home'],
        createdAt: 4,
        updatedAt: 300,
      },
    ];

    const matched = findProjectMemories(PROJECTS[1], memories);
    assert.deepEqual(matched.map((m) => m.id), ['m3', 'm1', 'm2']);
    assert.deepEqual(findProjectMemories(PROJECTS[1], memories, 2).map((m) => m.id), ['m3', 'm1']);
    assert.deepEqual(findProjectMemories(null, memories), []);
  });
});
