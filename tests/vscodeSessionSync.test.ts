import test from 'node:test';
import assert from 'node:assert/strict';
import {
  deriveSessionTitleFromPrompt,
  isValidFirestoreDocId,
  listUserFirestoreSessionMessages,
  listUserFirestoreSessions,
  saveUserFirestoreChatTurn,
} from '../utils/userFirestoreSessions';

test('deriveSessionTitleFromPrompt strips code fences and normalizes length', () => {
  assert.equal(
    deriveSessionTitleFromPrompt('Explain auth flow ```ts\nconst a = 1;\n```'),
    'Explain auth flow'
  );
  assert.equal(deriveSessionTitleFromPrompt('   '), 'VS Code Chat');
  assert.equal(isValidFirestoreDocId('vsc_12345_abc-def'), true);
  assert.equal(isValidFirestoreDocId('../bad/id'), false);
});

test('listUserFirestoreSessions and listUserFirestoreSessionMessages enforce userId == uid filters and sort cleanly', async () => {
  const seenQueries: Array<{ url: string; body: any }> = [];
  const mockFetch: typeof fetch = async (url, init) => {
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) : null;
    seenQueries.push({ url: String(url), body });

    if (body?.structuredQuery?.from?.[0]?.collectionId === 'sessions') {
      return new Response(
        JSON.stringify([
          {
            document: {
              name: 'projects/p/databases/d/documents/users/u1/sessions/s-old',
              fields: {
                id: { stringValue: 's-old' },
                title: { stringValue: 'Older Chat' },
                mode: { stringValue: 'chat' },
                updatedAt: { integerValue: '100' },
                createdAt: { integerValue: '50' },
              },
            },
          },
          {
            document: {
              name: 'projects/p/databases/d/documents/users/u1/sessions/s-new',
              fields: {
                id: { stringValue: 's-new' },
                title: { stringValue: 'Newer VS Code Chat' },
                mode: { stringValue: 'thinking' },
                tags: { arrayValue: { values: [{ stringValue: 'vscode' }] } },
                updatedAt: { integerValue: '500' },
                createdAt: { integerValue: '400' },
              },
            },
          },
          {
            document: {
              name: 'projects/p/databases/d/documents/users/u1/sessions/s-arch',
              fields: {
                id: { stringValue: 's-arch' },
                title: { stringValue: 'Archived Chat' },
                mode: { stringValue: 'chat' },
                archived: { booleanValue: true },
                updatedAt: { integerValue: '999' },
                createdAt: { integerValue: '900' },
              },
            },
          },
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (body?.structuredQuery?.from?.[0]?.collectionId === 'messages') {
      return new Response(
        JSON.stringify([
          {
            document: {
              name: 'projects/p/databases/d/documents/users/u1/sessions/s-new/messages/m2',
              fields: {
                role: { stringValue: 'model' },
                type: { stringValue: 'text' },
                content: { stringValue: 'Second answer' },
                timestamp: { integerValue: '2000' },
              },
            },
          },
          {
            document: {
              name: 'projects/p/databases/d/documents/users/u1/sessions/s-new/messages/m1',
              fields: {
                role: { stringValue: 'user' },
                type: { stringValue: 'text' },
                content: { stringValue: 'First question' },
                timestamp: { integerValue: '1000' },
              },
            },
          },
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    return new Response('Not found', { status: 404 });
  };

  const sessions = await listUserFirestoreSessions({
    idToken: 'tok',
    uid: 'u1',
    projectId: 'p',
    firestoreDatabaseId: 'd',
    fetchFn: mockFetch,
  });

  assert.equal(sessions.length, 2, 'Archived sessions must be filtered out');
  assert.equal(sessions[0].id, 's-new');
  assert.equal(sessions[1].id, 's-old');

  const messages = await listUserFirestoreSessionMessages({
    idToken: 'tok',
    uid: 'u1',
    sessionId: 's-new',
    projectId: 'p',
    firestoreDatabaseId: 'd',
    fetchFn: mockFetch,
  });

  assert.equal(messages.length, 2);
  assert.equal(messages[0].content, 'First question');
  assert.equal(messages[1].content, 'Second answer');

  for (const q of seenQueries) {
    assert.equal(q.body.structuredQuery.where.fieldFilter.field.fieldPath, 'userId');
    assert.equal(q.body.structuredQuery.where.fieldFilter.value.stringValue, 'u1');
  }
});

test('saveUserFirestoreChatTurn creates new session and messages atomically with REQUEST_TIME transforms', async () => {
  let capturedCommit: any = null;
  const mockFetch: typeof fetch = async (url, init) => {
    const urlStr = String(url);
    if (init?.method === 'GET') {
      return new Response('Not Found', { status: 404 });
    }
    if (urlStr.endsWith(':commit')) {
      capturedCommit = JSON.parse(String(init?.body));
      return new Response(JSON.stringify({ writeResults: [{}, {}, {}] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    return new Response('Unexpected', { status: 500 });
  };

  const result = await saveUserFirestoreChatTurn({
    idToken: 'tok',
    uid: 'uid-42',
    projectId: 'proj-p',
    firestoreDatabaseId: 'db-main',
    sessionId: 'vsc_session_abc',
    mode: 'thinking',
    userMessage: 'How does auth refresh work?',
    assistantMessage: 'It uses securetoken.',
    timestamp: 123456,
    fetchFn: mockFetch,
  });

  assert.equal(result.createdSession, true);
  assert.equal(result.session.id, 'vsc_session_abc');
  assert.equal(result.session.mode, 'thinking');
  assert.ok(capturedCommit);
  assert.equal(capturedCommit.writes.length, 3);

  const sessionWrite = capturedCommit.writes[0];
  assert.equal(sessionWrite.currentDocument.exists, false);
  assert.equal(sessionWrite.update.fields.userId.stringValue, 'uid-42');
  assert.equal(sessionWrite.update.fields.mode.stringValue, 'thinking');
  assert.deepEqual(sessionWrite.updateTransforms, [
    { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
    { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
  ]);

  const userMsgWrite = capturedCommit.writes[1];
  const modelMsgWrite = capturedCommit.writes[2];
  assert.equal(userMsgWrite.update.fields.role.stringValue, 'user');
  assert.equal(modelMsgWrite.update.fields.role.stringValue, 'model');
  assert.equal(modelMsgWrite.update.fields.timestamp.integerValue, '123457');
});
