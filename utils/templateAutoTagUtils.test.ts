import test from 'node:test';
import assert from 'node:assert/strict';
import { MessageType, Role, type Project, type Session } from '../types';
import {
  buildUnifiedTagCatalog,
  detectFolderTemplateMatches,
  generateMemoryTemplateTags,
  generateSessionTemplateAutoTags,
  generateTemplateAutoTags,
} from './templateAutoTagUtils';

const now = Date.now();

const customProjects: Project[] = [
  {
    id: 'proj_ecommerce_ops',
    name: 'Marketplace Operations',
    description: 'Amazon and Shopify catalog workflows',
    instructions: '',
    notes: '',
    color: 'amber',
    presetTags: ['marketplace', 'ops'],
  },
];

test('detectFolderTemplateMatches identifies starter folder templates accurately across domains', () => {
  const careerOpsMatches = detectFolderTemplateMatches(
    'Operations specialist with 7 years of marketplace experience currently navigating a job transition and updating resume applications.'
  );
  const topIds = careerOpsMatches.map((m) => m.id);
  assert.ok(topIds.includes('career-skill-growth'));
  assert.ok(topIds.includes('operations-workflows'));

  const crmMatches = detectFolderTemplateMatches(
    'Follow up with qualified CRM leads and client onboarding pipeline before Friday.'
  );
  assert.equal(crmMatches[0].id, 'client-relations-crm');

  const ticketMatches = detectFolderTemplateMatches(
    'Escalate P1 support ticket with reproduction steps and incident workaround.'
  );
  assert.equal(ticketMatches[0].id, 'support-issue-triage');
});

test('generateMemoryTemplateTags matches both custom project folders and starter templates within limit', () => {
  const res = generateMemoryTemplateTags(
    'Managing multi-marketplace Amazon catalog operations while preparing job applications for next career role.',
    customProjects
  );
  assert.ok(res.tags.length > 0 && res.tags.length <= 5);
  assert.ok(res.tags.includes('marketplace') || res.tags.includes('ops'));
  assert.ok(res.tags.includes('career') || res.tags.includes('applications'));
  assert.ok(res.matchedFolders.length >= 1);
});

test('generateTemplateAutoTags preserves existing user tags and fills remaining slots non-destructively', () => {
  const res = generateTemplateAutoTags(
    'Debugging a React TypeScript stack trace in our API handler',
    customProjects,
    { existingTags: ['urgent', 'coding'], maxTags: 5 }
  );
  assert.deepEqual(res.tags.slice(0, 2), ['urgent', 'coding']);
  assert.ok(res.tags.includes('engineering'));
  assert.ok(res.tags.includes('debugging'));
  assert.ok(res.tags.length <= 5);
  assert.ok(!res.added.includes('urgent'));
  assert.ok(!res.added.includes('coding'));
});

test('generateSessionTemplateAutoTags uses assigned project presetTags + conversation intent and ignores lone greeting', () => {
  const emptySession: Session = {
    id: 's_empty',
    title: 'New Conversation',
    mode: 'chat',
    createdAt: now,
    updatedAt: now,
    messages: [
      { id: 'm1', role: Role.MODEL, type: MessageType.TEXT, content: 'Write code or debug tickets anytime!', timestamp: now },
    ],
  };
  const emptyRes = generateSessionTemplateAutoTags(emptySession, customProjects);
  assert.deepEqual(emptyRes.tags, []);

  const codingSession: Session = {
    id: 's_code',
    title: 'Fix Firestore permissions stack trace',
    mode: 'thinking',
    createdAt: now,
    updatedAt: now,
    messages: [
      { id: 'u1', role: Role.USER, type: MessageType.TEXT, content: 'Help me debug this TypeScript build error in our React component.', timestamp: now },
      { id: 'm2', role: Role.MODEL, type: MessageType.TEXT, content: 'Check your schema validation rules and component props.', timestamp: now + 10 },
    ],
  };
  const codingRes = generateSessionTemplateAutoTags(codingSession, customProjects, { maxTags: 3 });
  assert.equal(codingRes.tags.length, 3);
  assert.ok(codingRes.tags.includes('coding'));
  assert.ok(codingRes.tags.includes('engineering'));
  assert.ok(codingRes.tags.includes('debugging'));
});

test('buildUnifiedTagCatalog merges session tags, memory contextTags, custom project presets, and starter templates', () => {
  const catalog = buildUnifiedTagCatalog({
    sessionTags: [{ tag: 'career', count: 3, archivedCount: 0 }],
    projects: customProjects,
    memoryContextTags: [['career', 'marketplace']],
  });
  const career = catalog.find((c) => c.tag === 'career');
  assert.ok(career);
  assert.equal(career.count, 4);
  assert.ok(catalog.some((c) => c.tag === 'crm'));
  assert.ok(catalog.some((c) => c.tag === 'tickets'));
  assert.ok(catalog.some((c) => c.tag === 'ops'));
});
