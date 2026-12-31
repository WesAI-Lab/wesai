import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Role } from '../types';
import { parseChatExportJson } from '../utils/chatExportParser';

describe('parseChatExportJson', () => {
  it('parses standard WesAI message arrays and normalizes roles', () => {
    const raw = JSON.stringify([
      {
        title: '  Design Review  ',
        messages: [
          { role: 'user', content: 'Hello', timestamp: 1000 },
          { role: 'system', content: 'Be brief', timestamp: 1500 },
          { role: 'assistant', content: 'Hi there!', timestamp: 2000 },
          { role: 'user', content: '   ' },
        ],
      },
    ]);

    const sessions = parseChatExportJson(raw);
    assert.equal(sessions.length, 1);
    assert.equal(sessions[0].title, 'Design Review');
    assert.equal(sessions[0].messages.length, 3);
    assert.deepEqual(
      sessions[0].messages.map((m) => m.role),
      [Role.USER, Role.SYSTEM, Role.MODEL]
    );
    assert.equal(sessions[0].createdAt, 1000);
    assert.equal(sessions[0].updatedAt, 2000);
  });

  it('parses ChatGPT conversations mapping format sorted by create_time', () => {
    const raw = JSON.stringify({
      conversations: [
        {
          title: 'GPT Thread',
          mapping: {
            n2: {
              message: {
                author: { role: 'assistant' },
                content: { parts: ['Answer line 1', 'Answer line 2'] },
                create_time: 20,
              },
            },
            n1: {
              message: {
                author: { role: 'user' },
                content: { parts: ['Question?'] },
                create_time: 10,
              },
            },
            n3: {
              message: {
                author: { role: 'system' },
                content: { parts: ['Ignored system node'] },
                create_time: 5,
              },
            },
          },
        },
      ],
    });

    const sessions = parseChatExportJson(raw);
    assert.equal(sessions.length, 1);
    assert.equal(sessions[0].title, 'GPT Thread');
    assert.equal(sessions[0].messages.length, 2);
    assert.equal(sessions[0].messages[0].role, Role.USER);
    assert.equal(sessions[0].messages[0].content, 'Question?');
    assert.equal(sessions[0].messages[0].timestamp, 10000);
    assert.equal(sessions[0].messages[1].role, Role.MODEL);
    assert.equal(sessions[0].messages[1].content, 'Answer line 1\nAnswer line 2');
    assert.equal(sessions[0].messages[1].timestamp, 20000);
  });

  it('skips empty conversations and caps session imports', () => {
    const items = Array.from({ length: 30 }, (_, idx) => ({
      title: `Session ${idx}`,
      messages: idx === 0 ? [] : [{ role: 'user', content: `msg ${idx}` }],
    }));

    const sessions = parseChatExportJson(JSON.stringify({ sessions: items }));
    assert.equal(sessions.length, 24);
  });
});
