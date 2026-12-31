import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCombinedSearchArtifacts,
  countPrivateArtifactsByProject,
  filterPrivateArtifactsByProject,
  isValidPrivateArtifactId,
  normalizePrivateArtifactKind,
  PRIVATE_ARTIFACT_MAX_CONTENT_LEN,
  PRIVATE_ARTIFACT_MAX_FILENAME_LEN,
  PRIVATE_ARTIFACT_MAX_NOTE_LEN,
  PRIVATE_ARTIFACT_MAX_TITLE_LEN,
  privateArtifactToArtifactItem,
  privateArtifactToLibraryItem,
  privateArtifactToLoadableTemplate,
  sanitizePrivateArtifactInput,
  upsertPrivateArtifactList,
  type PrivateArtifactRecord,
} from './privateArtifactUtils';
import type { LibraryArtifactItem } from './artifactExtractor';

const SAMPLE_RECORD: PrivateArtifactRecord = {
  id: 'pa_123456',
  userId: 'user_abc',
  artifactKey: 'pa_key_123456',
  title: 'Quarterly Revenue App',
  fileName: 'revenue-dashboard.html',
  kind: 'html',
  language: 'html',
  content: '<!doctype html><html><body><h1>Revenue</h1></body></html>',
  note: 'Final board-ready v3',
  sourceSessionId: 'session_99',
  sourceSessionTitle: 'Q4 Finance Review',
  createdAt: 1000,
  updatedAt: 2000,
};

test('sanitizePrivateArtifactInput trims, bounds, and preserves valid metadata', () => {
  const sanitized = sanitizePrivateArtifactInput({
    title: '  My Dashboard  ',
    fileName: 'dash.html',
    kind: 'html',
    language: 'html',
    content: '<h1>Hello</h1>',
    note: '  Final release  ',
    sourceSessionId: 'sess_1',
    sourceSessionTitle: 'Sprint Planning',
  });

  assert.equal(sanitized.title, 'My Dashboard');
  assert.equal(sanitized.fileName, 'dash.html');
  assert.equal(sanitized.kind, 'html');
  assert.equal(sanitized.language, 'html');
  assert.equal(sanitized.content, '<h1>Hello</h1>');
  assert.equal(sanitized.note, 'Final release');
  assert.equal(sanitized.sourceSessionId, 'sess_1');
  assert.equal(sanitized.sourceSessionTitle, 'Sprint Planning');
});

test('sanitizePrivateArtifactInput rejects empty content and drops invalid sourceSessionId', () => {
  assert.throws(() => sanitizePrivateArtifactInput({ content: '   \n  ', title: 'Empty' }), {
    message: /empty artifact/i,
  });

  const out = sanitizePrivateArtifactInput({
    title: 'A'.repeat(PRIVATE_ARTIFACT_MAX_TITLE_LEN + 25),
    fileName: 'B'.repeat(PRIVATE_ARTIFACT_MAX_FILENAME_LEN + 25),
    note: 'N'.repeat(PRIVATE_ARTIFACT_MAX_NOTE_LEN + 25),
    content: 'C'.repeat(PRIVATE_ARTIFACT_MAX_CONTENT_LEN + 50),
    sourceSessionId: 'bad$session/id',
  });

  assert.equal(out.title.length, PRIVATE_ARTIFACT_MAX_TITLE_LEN);
  assert.equal(out.fileName.length, PRIVATE_ARTIFACT_MAX_FILENAME_LEN);
  assert.equal(out.note?.length, PRIVATE_ARTIFACT_MAX_NOTE_LEN);
  assert.equal(out.content.length, PRIVATE_ARTIFACT_MAX_CONTENT_LEN);
  assert.equal(out.sourceSessionId, undefined);
});

test('normalizePrivateArtifactKind falls back safely for unknown or pdf kinds', () => {
  assert.equal(normalizePrivateArtifactKind('svg'), 'svg');
  assert.equal(normalizePrivateArtifactKind('pdf'), 'code');
  assert.equal(normalizePrivateArtifactKind('unknown'), 'code');
});

test('isValidPrivateArtifactId validates length and character whitelist', () => {
  assert.equal(isValidPrivateArtifactId('pa_abc-123_XYZ'), true);
  assert.equal(isValidPrivateArtifactId(''), false);
  assert.equal(isValidPrivateArtifactId('bad/id'), false);
  assert.equal(isValidPrivateArtifactId('a'.repeat(129)), false);
});

test('private artifact remains intact and convertible even when source chat sessions are deleted', () => {
  const savedItem = privateArtifactToLibraryItem(SAMPLE_RECORD);
  assert.equal(savedItem.privateArtifactId, SAMPLE_RECORD.id);
  assert.equal(savedItem.isPrivateSaved, true);
  assert.equal(savedItem.content, SAMPLE_RECORD.content);

  // Simulate source chat deleted -> empty session artifacts list
  const combinedAfterChatDelete = buildCombinedSearchArtifacts([], [SAMPLE_RECORD]);
  assert.equal(combinedAfterChatDelete.length, 1);
  assert.equal(combinedAfterChatDelete[0].title, 'Quarterly Revenue App');
  assert.equal(combinedAfterChatDelete[0].privateArtifactId, 'pa_123456');

  // Opening the private artifact in the panel attaches privateArtifactId and omits live sessionId
  // so edits stay standalone instead of targeting a deleted session.
  const panelItem = privateArtifactToArtifactItem(SAMPLE_RECORD);
  assert.equal(panelItem.privateArtifactId, 'pa_123456');
  assert.equal(panelItem.artifactKey, 'pa_key_123456');
  assert.equal(panelItem.sessionId, undefined);
  assert.equal(panelItem.initialView, 'preview');
});

test('privateArtifactToLoadableTemplate prepares an independent template starter for chat reuse', () => {
  const tpl = privateArtifactToLoadableTemplate(SAMPLE_RECORD);
  assert.equal(tpl.title, SAMPLE_RECORD.title);
  assert.equal(tpl.fileName, SAMPLE_RECORD.fileName);
  assert.equal(tpl.kind, 'html');
  assert.equal(tpl.category, 'dashboards');
  assert.equal(tpl.content, SAMPLE_RECORD.content);
  assert.equal(tpl.visibility, 'private');
  assert.match(tpl.summary, /Final board-ready v3/);
});

test('upsertPrivateArtifactList updates existing record in place and sorts newest first', () => {
  const older: PrivateArtifactRecord = {
    ...SAMPLE_RECORD,
    id: 'pa_older',
    updatedAt: 500,
  };
  const updatedSample: PrivateArtifactRecord = {
    ...SAMPLE_RECORD,
    content: '<h1>Updated</h1>',
    updatedAt: 5000,
  };

  const merged = upsertPrivateArtifactList([SAMPLE_RECORD, older], updatedSample);
  assert.equal(merged.length, 2);
  assert.equal(merged[0].id, 'pa_123456');
  assert.equal(merged[0].content, '<h1>Updated</h1>');
  assert.equal(merged[1].id, 'pa_older');
});

test('buildCombinedSearchArtifacts merges saved private artifacts with chat artifacts sorted by timestamp', () => {
  const chatArtifact: LibraryArtifactItem = {
    id: 'chat-art-1',
    title: 'Quick Script',
    language: 'python',
    kind: 'code',
    content: 'print(1)',
    sessionId: 'sess-2',
    sessionTitle: 'Python Help',
    messageId: 'msg-1',
    timestamp: 3000,
  };

  const merged = buildCombinedSearchArtifacts([chatArtifact], [SAMPLE_RECORD]);
  assert.equal(merged.length, 2);
  assert.equal(merged[0].id, 'chat-art-1');
  assert.equal(merged[1].privateArtifactId, 'pa_123456');
});

test('projectId is validated, propagated to panel/library items, counted, and filtered accurately', () => {
  const sanitizedValid = sanitizePrivateArtifactInput({
    title: 'Project App',
    content: '<div>ok</div>',
    kind: 'html',
    projectId: 'proj_launch-2026',
  });
  assert.equal(sanitizedValid.projectId, 'proj_launch-2026');

  const sanitizedInvalid = sanitizePrivateArtifactInput({
    title: 'Bad Project',
    content: '<div>ok</div>',
    projectId: 'bad/proj$id',
  });
  assert.equal(sanitizedInvalid.projectId, undefined);

  const inProjA: PrivateArtifactRecord = { ...SAMPLE_RECORD, id: 'pa_a', projectId: 'proj_a' };
  const inProjA2: PrivateArtifactRecord = { ...SAMPLE_RECORD, id: 'pa_a2', projectId: 'proj_a' };
  const unassigned: PrivateArtifactRecord = { ...SAMPLE_RECORD, id: 'pa_none' };

  assert.equal(privateArtifactToArtifactItem(inProjA).projectId, 'proj_a');
  assert.equal(privateArtifactToLibraryItem(inProjA).projectId, 'proj_a');
  assert.equal(privateArtifactToLibraryItem(unassigned).projectId, undefined);

  const counts = countPrivateArtifactsByProject([inProjA, inProjA2, unassigned]);
  assert.equal(counts.get('proj_a'), 2);
  assert.equal(counts.size, 1);

  assert.equal(filterPrivateArtifactsByProject([inProjA, inProjA2, unassigned], 'all').length, 3);
  assert.deepEqual(
    filterPrivateArtifactsByProject([inProjA, inProjA2, unassigned], 'unassigned').map((i) => i.id),
    ['pa_none']
  );
  assert.deepEqual(
    filterPrivateArtifactsByProject([inProjA, inProjA2, unassigned], 'proj_a').map((i) => i.id),
    ['pa_a', 'pa_a2']
  );
});
