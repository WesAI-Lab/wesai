import test from 'node:test';
import assert from 'node:assert/strict';
import { AppMode } from '../types';
import {
  executeWithLocalFallback,
  formatFallbackAttribution,
  isLocalFallbackCapableMode,
  isLocalPrimaryCapableMode,
  isLoopbackHostname,
  normalizeGeneratedChatTitle,
  parseMemorySuggestionList,
} from './localFallbackRouting';

test('mode capabilities allow local fallback for Search while keeping Chat/Fast/Think for local primary', () => {
  assert.equal(isLocalPrimaryCapableMode(AppMode.CHAT), true);
  assert.equal(isLocalPrimaryCapableMode(AppMode.FAST), true);
  assert.equal(isLocalPrimaryCapableMode(AppMode.THINKING), true);
  assert.equal(isLocalPrimaryCapableMode(AppMode.SEARCH), false);
  assert.equal(isLocalPrimaryCapableMode(AppMode.IMAGE), false);

  assert.equal(isLocalFallbackCapableMode(AppMode.CHAT), true);
  assert.equal(isLocalFallbackCapableMode(AppMode.FAST), true);
  assert.equal(isLocalFallbackCapableMode(AppMode.THINKING), true);
  assert.equal(isLocalFallbackCapableMode(AppMode.SEARCH), true);
  assert.equal(isLocalFallbackCapableMode(AppMode.IMAGE), false);
  assert.equal(isLocalFallbackCapableMode(AppMode.VIDEO), false);
  assert.equal(isLocalFallbackCapableMode(AppMode.LIVE), false);
});

test('executeWithLocalFallback uses Gemini first when local AI is not preferred and falls back to local AI on remote failure', async () => {
  let remoteCalls = 0;
  let localCalls = 0;

  const successRemote = await executeWithLocalFallback({
    preferLocal: false,
    isOnline: true,
    allowLocalPrimary: true,
    allowLocalFallback: true,
    runRemote: async () => {
      remoteCalls += 1;
      return 'gemini-answer';
    },
    runLocal: async () => {
      localCalls += 1;
      return 'local-answer';
    },
  });

  assert.equal(successRemote.route, 'remote');
  assert.equal(successRemote.result, 'gemini-answer');
  assert.equal(remoteCalls, 1);
  assert.equal(localCalls, 0);

  const fallbackResult = await executeWithLocalFallback({
    preferLocal: false,
    isOnline: true,
    allowLocalPrimary: false,
    allowLocalFallback: true,
    runRemote: async () => {
      remoteCalls += 1;
      throw new Error('QUOTA_ERROR: 429 rate limited');
    },
    runLocal: async () => {
      localCalls += 1;
      return 'local-fallback-answer';
    },
  });

  assert.equal(fallbackResult.route, 'local_fallback');
  assert.equal(fallbackResult.result, 'local-fallback-answer');
  assert.equal(remoteCalls, 2);
  assert.equal(localCalls, 1);
});

test('executeWithLocalFallback preserves remote error when local AI fallback is unavailable', async () => {
  await assert.rejects(
    () =>
      executeWithLocalFallback({
        preferLocal: false,
        isOnline: true,
        allowLocalPrimary: true,
        allowLocalFallback: true,
        runRemote: async () => {
          throw new Error('Gemini quota exhausted');
        },
        runLocal: async () => {
          throw new Error('ECONNREFUSED http://localhost:9931');
        },
      }),
    /Gemini quota exhausted/
  );
});

test('executeWithLocalFallback never retries local twice when preferLocal failed and remote also fails', async () => {
  let localCalls = 0;
  let remoteCalls = 0;

  await assert.rejects(
    () =>
      executeWithLocalFallback({
        preferLocal: true,
        isOnline: true,
        allowLocalPrimary: true,
        allowLocalFallback: true,
        runLocal: async () => {
          localCalls += 1;
          throw new Error('Local server offline');
        },
        runRemote: async () => {
          remoteCalls += 1;
          throw new Error('Remote Gemini error');
        },
      }),
    /Remote Gemini error/
  );

  assert.equal(localCalls, 1);
  assert.equal(remoteCalls, 1);
});

test('executeWithLocalFallback does not trigger local fallback after caller abort', async () => {
  const controller = new AbortController();
  let localCalls = 0;

  await assert.rejects(
    () =>
      executeWithLocalFallback({
        preferLocal: false,
        isOnline: true,
        allowLocalPrimary: true,
        allowLocalFallback: true,
        signal: controller.signal,
        runRemote: async () => {
          controller.abort();
          const err = new Error('Aborted');
          err.name = 'AbortError';
          throw err;
        },
        runLocal: async () => {
          localCalls += 1;
          return 'should-not-run';
        },
      }),
    /Aborted/
  );

  assert.equal(localCalls, 0);
});

test('normalizeGeneratedChatTitle and parseMemorySuggestionList sanitize local outputs safely', () => {
  assert.equal(
    normalizeGeneratedChatTitle('Title: "React & TypeScript Setup Guide."\nExtra line'),
    'React & TypeScript Setup Guide'
  );

  const suggestions = parseMemorySuggestionList(
    '```json\n{"suggestions": ["Builds React apps with TypeScript", "Prefers concise answers", "ok", "Prefers dark mode"]}\n```',
    ['prefers dark mode']
  );

  assert.deepEqual(suggestions, [
    'Builds React apps with TypeScript',
    'Prefers concise answers',
  ]);
});

test('isLoopbackHostname permits localhost origins and rejects remote production hosts', () => {
  assert.equal(isLoopbackHostname('localhost'), true);
  assert.equal(isLoopbackHostname('LOCALHOST'), true);
  assert.equal(isLoopbackHostname('127.0.0.1'), true);
  assert.equal(isLoopbackHostname('::1'), true);
  assert.equal(isLoopbackHostname('[::1]'), true);

  assert.equal(isLoopbackHostname('wesai.onrender.com'), false);
  assert.equal(isLoopbackHostname('localhost.evil.com'), false);
  assert.equal(isLoopbackHostname(''), false);
  assert.equal(isLoopbackHostname(null), false);
});

test('formatFallbackAttribution formats human-readable per-message fallback labels', () => {
  assert.equal(formatFallbackAttribution(null), null);
  assert.equal(formatFallbackAttribution(undefined), null);

  const quota = formatFallbackAttribution({
    reason: 'quota_cooldown',
    fromModel: 'gemini-helium',
    toModel: 'gemini-3.5-flash-lite',
  });
  assert.equal(quota?.label, 'Rate-limit backup · gemini-3.5-flash-lite');
  assert.match(quota?.title || '', /gemini-helium.*gemini-3.5-flash-lite/);

  const local = formatFallbackAttribution({ reason: 'local_fallback' });
  assert.equal(local?.label, 'Local llama.cpp (localhost)');

  const groq = formatFallbackAttribution({
    reason: 'groq_fallback',
    toModel: 'llama-3.3-70b-versatile',
  });
  assert.equal(groq?.label, 'Backup route · llama-3.3-70b-versatile');

  const keyRot = formatFallbackAttribution({
    reason: 'key_rotation',
    toModel: 'gemini-helium',
  });
  assert.equal(keyRot?.label, 'Key rotation · gemini-helium');
});

