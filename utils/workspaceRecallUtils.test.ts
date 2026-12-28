import test from 'node:test';
import assert from 'node:assert/strict';
import { MessageType, Role, type Project, type Session } from '../types';
import {
  buildWorkspaceRecallContext,
  extractQueryKeywords,
  findWorkspaceRecallMatches,
} from './workspaceRecallUtils';

const now = Date.now();

const sampleProjects: Project[] = [
  {
    id: 'proj_alpha',
    name: 'Alpha Mobile',
    description: 'iOS & Android launch',
    instructions: '',
    notes: '',
    color: 'indigo',
  },
  {
    id: 'proj_beta',
    name: 'Beta Docs',
    description: 'Documentation site',
    instructions: '',
    notes: '',
    color: 'emerald',
  },
];

const sampleSessions: Session[] = [
  {
    id: 'sess_current',
    title: 'Current Active Chat',
    mode: 'chat',
    projectId: 'proj_alpha',
    createdAt: now - 1000,
    updatedAt: now - 1000,
    messages: [
      { id: 'm0', role: Role.USER, type: MessageType.TEXT, content: 'Let us review deployment', timestamp: now - 1000 },
    ],
  },
  {
    id: 'sess_same_project_match',
    title: 'Firebase Push Notification Checklist',
    mode: 'chat',
    projectId: 'proj_alpha',
    createdAt: now - 5000,
    updatedAt: now - 5000,
    messages: [
      { id: 'm1', role: Role.USER, type: MessageType.TEXT, content: 'How do we configure APNs keys?', timestamp: now - 5000 },
      { id: 'm2', role: Role.MODEL, type: MessageType.TEXT, content: 'Upload the .p8 APNs auth key into Firebase Cloud Messaging and enable push capabilities.', timestamp: now - 4000 },
    ],
  },
  {
    id: 'sess_other_project_match',
    title: 'APNs Token Expiry Notes',
    mode: 'chat',
    projectId: 'proj_beta',
    createdAt: now - 20000,
    updatedAt: now - 20000,
    messages: [
      { id: 'm3', role: Role.USER, type: MessageType.TEXT, content: 'Do APNs keys expire?', timestamp: now - 20000 },
    ],
  },
  {
    id: 'sess_greeting_only',
    title: 'Empty Greeting Thread',
    mode: 'chat',
    projectId: 'proj_alpha',
    createdAt: now - 3000,
    updatedAt: now - 3000,
    messages: [
      { id: 'm4', role: Role.MODEL, type: MessageType.TEXT, content: 'Hello Partner!', timestamp: now - 3000 },
    ],
  },
  {
    id: 'sess_archived',
    title: 'Archived APNs Thread',
    mode: 'chat',
    archived: true,
    projectId: 'proj_alpha',
    createdAt: now - 2000,
    updatedAt: now - 2000,
    messages: [
      { id: 'm5', role: Role.USER, type: MessageType.TEXT, content: 'APNs archived chat', timestamp: now - 2000 },
    ],
  },
];

test('extractQueryKeywords removes stopwords and duplicates', () => {
  const keywords = extractQueryKeywords('How do I configure the APNs push key for iOS?');
  assert.ok(keywords.includes('configure'));
  assert.ok(keywords.includes('apns'));
  assert.ok(keywords.includes('push'));
  assert.ok(!keywords.includes('the'));
});

test('findWorkspaceRecallMatches boosts same-project threads and excludes current/empty/archived', () => {
  const matches = findWorkspaceRecallMatches({
    currentSessionId: 'sess_current',
    currentProjectId: 'proj_alpha',
    query: 'Did we document the APNs key setup?',
    sessions: sampleSessions,
    projects: sampleProjects,
    now,
  });

  assert.equal(matches.length, 2);
  assert.equal(matches[0].sessionId, 'sess_same_project_match');
  assert.equal(matches[0].sameProject, true);
  assert.equal(matches[0].projectName, 'Alpha Mobile');
  assert.ok(!matches.some((m) => m.sessionId === 'sess_current'));
  assert.ok(!matches.some((m) => m.sessionId === 'sess_greeting_only'));
  assert.ok(!matches.some((m) => m.sessionId === 'sess_archived'));
});

test('buildWorkspaceRecallContext respects maxChars budget and formats scoped excerpts', () => {
  const context = buildWorkspaceRecallContext({
    currentSessionId: 'sess_current',
    currentProjectId: 'proj_alpha',
    query: 'APNs push notification setup',
    sessions: sampleSessions,
    projects: sampleProjects,
    maxChars: 240,
  });

  assert.ok(context);
  assert.ok(context.length <= 240);
  assert.ok(context.includes('[Same Project: Alpha Mobile]'));
});

test('findWorkspaceRecallMatches prioritizes threads sharing currentTags across folders', () => {
  const taggedSessions: Session[] = [
    {
      id: 'curr',
      title: 'Current Career Chat',
      mode: 'chat',
      tags: ['career', 'job-search'],
      createdAt: now - 1000,
      updatedAt: now - 1000,
      messages: [{ id: 'c1', role: Role.USER, type: MessageType.TEXT, content: 'Help', timestamp: now - 1000 }],
    },
    {
      id: 'unrelated_ops',
      title: 'General Portfolio Update',
      mode: 'chat',
      tags: ['creative'],
      createdAt: now - 2000,
      updatedAt: now - 2000,
      messages: [{ id: 'u1', role: Role.USER, type: MessageType.TEXT, content: 'Update summary bio for site', timestamp: now - 2000 }],
    },
    {
      id: 'shared_career',
      title: 'Marketplace Operations Summary',
      mode: 'chat',
      tags: ['career', 'operations'],
      createdAt: now - 3000,
      updatedAt: now - 3000,
      messages: [{ id: 's1', role: Role.USER, type: MessageType.TEXT, content: 'Update summary metrics from Hungry Artisan', timestamp: now - 3000 }],
    },
  ];

  const matches = findWorkspaceRecallMatches({
    currentSessionId: 'curr',
    currentTags: ['career', 'job-search'],
    query: 'Update summary',
    sessions: taggedSessions,
    now,
  });

  assert.equal(matches[0].sessionId, 'shared_career');
});

