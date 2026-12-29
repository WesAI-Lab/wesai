import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseGlobalSearchQuery,
  collectSearchTags,
  rankAndFilterSessions,
  getVisibleTagEntries,
  filterAndRankMemories,
  getGlobalSearchSnippet,
  parseCommandPaletteQuery,
  filterQuickActions,
  rankAndFilterArtifacts,
  rankAndFilterTemplates,
  rankAndFilterProjects,
  rankAndFilterSkills,
} from './globalSearchUtils.ts';
import { Role, MessageType, type Session } from '../types.ts';

function makeSession(overrides: Partial<Session> & { id: string; title: string }): Session {
  return {
    mode: 'chat',
    messages: [
      {
        id: `${overrides.id}-m1`,
        role: Role.USER,
        type: MessageType.TEXT,
        content: 'Default conversation message',
        timestamp: 1000,
      },
    ],
    createdAt: 1000,
    updatedAt: 1000,
    ...overrides,
  };
}

describe('globalSearchUtils', () => {
  it('parses leading #tag tokens separately from keywords and detects bare hash', () => {
    const parsed = parseGlobalSearchQuery('#Bug  React #UI-Kit');
    assert.deepEqual(parsed.tagTokens, ['bug', 'ui-kit']);
    assert.deepEqual(parsed.keywords, ['react']);
    assert.equal(parsed.keywordText, 'react');
    assert.equal(parsed.hasBareHash, false);

    const bare = parseGlobalSearchQuery('#');
    assert.deepEqual(bare.tagTokens, []);
    assert.equal(bare.hasBareHash, true);
  });

  it('aggregates tag counts across both active and archived chats sorted by frequency', () => {
    const sessions = [
      makeSession({ id: '1', title: 'A', tags: ['coding', 'react'] }),
      makeSession({ id: '2', title: 'B', tags: ['coding'], archived: true }),
      makeSession({ id: '3', title: 'C', tags: ['design'] }),
    ];

    const tags = collectSearchTags(sessions);
    assert.deepEqual(tags, [
      { tag: 'coding', count: 2, archivedCount: 1 },
      { tag: 'design', count: 1, archivedCount: 0 },
      { tag: 'react', count: 1, archivedCount: 0 },
    ]);
  });

  it('ranks exact tag matches above partial tag, title, and message body matches', () => {
    const bodyMatch = makeSession({
      id: 'body',
      title: 'Weekly Notes',
      updatedAt: 5000,
      messages: [
        {
          id: 'bm1',
          role: Role.USER,
          type: MessageType.TEXT,
          content: 'We discussed bug triage later.',
          timestamp: 5000,
        },
      ],
    });
    const titleMatch = makeSession({
      id: 'title',
      title: 'Bug triage checklist',
      updatedAt: 4000,
    });
    const partialTagMatch = makeSession({
      id: 'partial',
      title: 'Sprint retro',
      tags: ['bugfix'],
      updatedAt: 3000,
    });
    const exactTagMatch = makeSession({
      id: 'exact',
      title: 'Crash investigation',
      tags: ['react', 'bug'],
      updatedAt: 2000,
    });

    const ranked = rankAndFilterSessions({
      sessions: [bodyMatch, titleMatch, partialTagMatch, exactTagMatch],
      parsedQuery: parseGlobalSearchQuery('bug'),
    });

    assert.deepEqual(
      ranked.map((r) => r.session.id),
      ['exact', 'partial', 'title', 'body']
    );
    // Matching tag 'bug' should be floated ahead of 'react'
    assert.deepEqual(ranked[0].orderedTags, ['bug', 'react']);
    assert.deepEqual(ranked[0].matchedTags, ['bug']);
  });

  it('matches #tag queries combined with keywords and active tag filter chips', () => {
    const s1 = makeSession({
      id: 's1',
      title: 'Sandbox preview fix',
      tags: ['coding', 'sandbox'],
      messages: [{ id: 'm1', role: Role.USER, type: MessageType.TEXT, content: 'Fix diff view', timestamp: 1 }],
    });
    const s2 = makeSession({
      id: 's2',
      title: 'Billing notes',
      tags: ['finance'],
      messages: [{ id: 'm2', role: Role.USER, type: MessageType.TEXT, content: 'Fix diff invoice', timestamp: 2 }],
    });

    const hashMatches = rankAndFilterSessions({
      sessions: [s1, s2],
      parsedQuery: parseGlobalSearchQuery('#coding diff'),
    });
    assert.deepEqual(hashMatches.map((r) => r.session.id), ['s1']);

    const chipMatches = rankAndFilterSessions({
      sessions: [s1, s2],
      parsedQuery: parseGlobalSearchQuery('diff'),
      activeTagFilter: '#sandbox',
    });
    assert.deepEqual(chipMatches.map((r) => r.session.id), ['s1']);
  });

  it('suggests co-occurring related tags when a tag filter is active', () => {
    const sessions = [
      makeSession({ id: '1', title: 'One', tags: ['coding', 'sandbox', 'ui'] }),
      makeSession({ id: '2', title: 'Two', tags: ['coding', 'sandbox'] }),
      makeSession({ id: '3', title: 'Three', tags: ['finance', 'tax'] }),
    ];

    const allTags = collectSearchTags(sessions);
    const parsedQuery = parseGlobalSearchQuery('');
    const narrowed = rankAndFilterSessions({ sessions, parsedQuery, activeTagFilter: 'coding' });
    const related = getVisibleTagEntries({
      allTags,
      matchedSessions: narrowed,
      parsedQuery,
      activeTagFilter: 'coding',
    });

    assert.deepEqual(related, [
      { tag: 'sandbox', count: 2, archivedCount: 0, isRelated: true },
      { tag: 'ui', count: 1, archivedCount: 0, isRelated: true },
    ]);
  });

  it('normalizes # prefix when filtering memories and ranks tag hits above content hits', () => {
    const memories = [
      { id: 'm1', content: 'Remember coding style guidelines', tag: 'general', source: 'chat' },
      { id: 'm2', content: 'Prefer TypeScript strict mode', tag: 'coding', source: 'manual' },
    ];

    const filtered = filterAndRankMemories({
      memories,
      parsedQuery: parseGlobalSearchQuery('#coding'),
    });
    assert.deepEqual(filtered.map((m) => m.id), ['m2']);

    const ranked = filterAndRankMemories({
      memories,
      parsedQuery: parseGlobalSearchQuery('coding'),
    });
    assert.deepEqual(ranked.map((m) => m.id), ['m2', 'm1']);
  });

  it('builds snippets using keyword text rather than raw #tag tokens', () => {
    const session = makeSession({
      id: 'snip',
      title: 'T',
      tags: ['coding'],
      messages: [
        { id: 'x', role: Role.USER, type: MessageType.TEXT, content: 'How do we optimize rendering speed?', timestamp: 1 },
      ],
    });
    const snippet = getGlobalSearchSnippet(session, parseGlobalSearchQuery('#coding optimize'));
    assert.ok(snippet.includes('optimize rendering speed'));
  });

  it('includes memory contextTags in collectSearchTags and filterAndRankMemories', () => {
    const sessions = [makeSession({ id: 's1', title: 'Job Prep', tags: ['career'] })];
    const memories = [
      {
        id: 'm1',
        content: 'Updated E-commerce Operations resume',
        tag: 'Goal',
        source: 'manual',
        contextTags: ['career', 'operations'],
      },
      {
        id: 'm2',
        content: 'Prefers concise bullet points',
        tag: 'Preference',
        source: 'manual',
        contextTags: ['writing'],
      },
    ];

    const collected = collectSearchTags(sessions, memories);
    const career = collected.find((c) => c.tag === 'career');
    assert.equal(career?.count, 2);
    assert.ok(collected.some((c) => c.tag === 'operations'));

    const matched = filterAndRankMemories({
      memories,
      parsedQuery: parseGlobalSearchQuery('#career'),
    });
    assert.deepEqual(matched.map((m) => m.id), ['m1']);

    const chipMatched = filterAndRankMemories({
      memories,
      parsedQuery: parseGlobalSearchQuery(''),
      activeTagFilter: 'writing',
    });
    assert.deepEqual(chipMatched.map((m) => m.id), ['m2']);
  });

  it('detects > command mode and ranks quick actions cleanly', () => {
    assert.deepEqual(parseCommandPaletteQuery('> theme '), {
      isCommandMode: true,
      commandText: 'theme',
      searchQuery: '',
    });
    assert.deepEqual(parseCommandPaletteQuery('dashboard'), {
      isCommandMode: false,
      commandText: 'dashboard',
      searchQuery: 'dashboard',
    });

    const actions = [
      { id: 'a1', label: 'New Chat', description: 'Start a fresh thread', keywords: ['create'] },
      { id: 'a2', label: 'Switch to Dark Mode', description: 'Toggle theme', keywords: ['appearance'] },
      { id: 'a3', label: 'Go to Templates', description: 'Browse reusable templates', keywords: ['fork'] },
    ];
    assert.deepEqual(filterQuickActions(actions, 'theme').map((a) => a.id), ['a2']);
    assert.deepEqual(filterQuickActions(actions, 'temp').map((a) => a.id), ['a3']);
  });

  it('ranks artifacts, templates, and projects accurately', () => {
    const artifacts = [
      { id: 'art1', title: 'Notes', kind: 'markdown', content: 'KPI revenue targets', timestamp: 100 },
      { id: 'art2', title: 'KPI Dashboard', kind: 'html', fileName: 'kpi.html', content: '<div/>', timestamp: 50 },
      { id: 'art3', title: 'Banner', kind: 'image', content: 'data:image/png;base64,kpi', timestamp: 200 },
    ];
    // Title match beats body match; image base64 is ignored
    assert.deepEqual(
      rankAndFilterArtifacts(artifacts, parseGlobalSearchQuery('kpi')).map((a) => a.id),
      ['art2', 'art1']
    );

    const templates = [
      { id: 't1', title: 'Budget Sheet', summary: 'Track monthly cashflow', category: 'finance', kind: 'html', fileName: 'budget.html' },
      { id: 't2', title: 'Cashflow Tracker', summary: 'Forecast runway', category: 'finance', kind: 'html', fileName: 'runway.html' },
    ];
    assert.deepEqual(
      rankAndFilterTemplates(templates, parseGlobalSearchQuery('cashflow')).map((t) => t.id),
      ['t2', 't1']
    );

    const projects = [
      { id: 'p1', name: 'Growth Ops', description: 'Q4 experiments', presetTags: ['marketing'], updatedAt: 10 },
      { id: 'p2', name: 'Finance Hub', description: 'Monthly close', presetTags: ['ops', 'finance'], updatedAt: 20 },
    ];
    assert.deepEqual(
      rankAndFilterProjects(projects, parseGlobalSearchQuery('#marketing')).map((p) => p.id),
      ['p1']
    );
    assert.deepEqual(
      rankAndFilterProjects(projects, parseGlobalSearchQuery('finance')).map((p) => p.id),
      ['p2']
    );
  });

  it('ranks skills by name, category, description, and instructions', () => {
    const skills = [
      { id: 's1', name: 'PRD Writer', description: 'Spec generator', category: 'writing', instructions: 'Include React metrics' },
      { id: 's2', name: 'React Architect', description: 'Component systems', category: 'coding', instructions: 'Use TypeScript hooks' },
      { id: 's3', name: 'Bug Hunter', description: 'Debug React state', category: 'coding', instructions: 'Isolate root cause' },
    ];
    assert.deepEqual(
      rankAndFilterSkills(skills, parseGlobalSearchQuery('react')).map((s) => s.id),
      ['s2', 's3', 's1']
    );
    assert.deepEqual(
      rankAndFilterSkills(skills, parseGlobalSearchQuery('coding')).map((s) => s.id),
      ['s3', 's2']
    );
  });
});


