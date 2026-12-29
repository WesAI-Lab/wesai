import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { removeSingleModelMessage, removeUserMessageWithReply, hasPairedModelReply } from './messageUtils.ts';
import { Message, MessageType, Role } from '../types.ts';

function msg(id: string, role: Role, content: string): Message {
  return {
    id,
    role,
    type: MessageType.TEXT,
    content,
    timestamp: 1000,
  };
}

describe('messageUtils', () => {
  it('removes a user message and its immediate model reply while preserving later turns', () => {
    const messages = [
      msg('g1', Role.MODEL, 'Hi!'),
      msg('u1', Role.USER, 'First question'),
      msg('a1', Role.MODEL, 'First answer'),
      msg('u2', Role.USER, 'Second question'),
      msg('a2', Role.MODEL, 'Second answer'),
    ];

    assert.equal(hasPairedModelReply(messages, 'u1'), true);
    const result = removeUserMessageWithReply(messages, 'u1');
    assert.equal(result.removedReply, true);
    assert.equal(result.removedCount, 2);
    assert.deepEqual(
      result.nextMessages.map((m) => m.id),
      ['g1', 'u2', 'a2']
    );
  });

  it('removes only the user message when no model reply follows', () => {
    const messages = [
      msg('u1', Role.USER, 'Prompt 1'),
      msg('u2', Role.USER, 'Prompt 2'),
    ];

    assert.equal(hasPairedModelReply(messages, 'u1'), false);
    const result = removeUserMessageWithReply(messages, 'u1');
    assert.equal(result.removedReply, false);
    assert.equal(result.removedCount, 1);
    assert.deepEqual(result.nextMessages.map((m) => m.id), ['u2']);
  });

  it('leaves messages untouched for missing or non-user IDs', () => {
    const messages = [
      msg('u1', Role.USER, 'Hello'),
      msg('a1', Role.MODEL, 'World'),
    ];

    assert.deepEqual(removeUserMessageWithReply(messages, 'missing'), {
      nextMessages: messages,
      removedReply: false,
      removedCount: 0,
    });
    assert.deepEqual(removeUserMessageWithReply(messages, 'a1'), {
      nextMessages: messages,
      removedReply: false,
      removedCount: 0,
    });
  });

  it('removes only the trailing user prompt or stops before a system alert message', () => {
    const trailing = [msg('u1', Role.USER, 'Only prompt')];
    assert.equal(hasPairedModelReply(trailing, 'u1'), false);
    assert.deepEqual(removeUserMessageWithReply(trailing, 'u1'), {
      nextMessages: [],
      removedReply: false,
      removedCount: 1,
    });

    const withSystem = [
      msg('u1', Role.USER, 'Prompt'),
      msg('s1', Role.SYSTEM, 'Alert'),
      msg('a1', Role.MODEL, 'Later reply'),
    ];
    assert.equal(hasPairedModelReply(withSystem, 'u1'), false);
    assert.deepEqual(
      removeUserMessageWithReply(withSystem, 'u1').nextMessages.map((m) => m.id),
      ['s1', 'a1']
    );
  });

  it('removes only a single model message while keeping the prompt and later messages intact', () => {
    const messages = [
      msg('u1', Role.USER, 'First question'),
      msg('a1', Role.MODEL, 'First answer'),
      msg('u2', Role.USER, 'Second question'),
      msg('a2', Role.MODEL, 'Second answer'),
    ];

    const result = removeSingleModelMessage(messages, 'a1');
    assert.equal(result.removedReply, false);
    assert.equal(result.removedCount, 1);
    assert.deepEqual(
      result.nextMessages.map((m) => m.id),
      ['u1', 'u2', 'a2']
    );
  });

  it('leaves messages untouched when removeSingleModelMessage targets a missing or non-model message', () => {
    const messages = [
      msg('u1', Role.USER, 'Hello'),
      msg('a1', Role.MODEL, 'World'),
    ];

    assert.deepEqual(removeSingleModelMessage(messages, 'u1'), {
      nextMessages: messages,
      removedReply: false,
      removedCount: 0,
    });
    assert.deepEqual(removeSingleModelMessage(messages, 'missing'), {
      nextMessages: messages,
      removedReply: false,
      removedCount: 0,
    });
  });
});
