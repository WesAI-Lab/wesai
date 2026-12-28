import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  GROQ_COOLDOWN_MS,
  GROQ_DEFAULT_MODEL,
  buildGroqMessages,
  getGroqModel,
  getGroqStatusSnapshot,
  isGroqConfigured,
  isGroqInCooldown,
  isGroqTextMode,
  parseGroqSseLine,
  parseGroqSsePayload,
  probeGroqHealth,
  recordGroqFailure,
  recordGroqSuccess,
  resetGroqState,
  streamGroqChat,
} from './groqClient';
import { redactSensitiveData, redactStringSecrets } from './requestLogger';

function makeSseResponse(chunks: string[], status = 200): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(encoder.encode(chunk));
      }
      controller.close();
    },
  });
  return new Response(stream, {
    status,
    headers: { 'Content-Type': 'text/event-stream' },
  });
}

describe('groqClient', () => {
  beforeEach(() => {
    resetGroqState();
  });

  it('checks configuration and defaults model cleanly', () => {
    assert.equal(isGroqConfigured({}), false);
    assert.equal(isGroqConfigured({ GROQ_API_KEY: '   ' }), false);
    assert.equal(isGroqConfigured({ GROQ_API_KEY: 'gsk_test_123' }), true);

    assert.equal(getGroqModel({}), GROQ_DEFAULT_MODEL);
    assert.equal(getGroqModel({ GROQ_MODEL: '  openai/gpt-oss-120b  ' }), 'openai/gpt-oss-120b');
  });

  it('allows only text-capable modes', () => {
    assert.equal(isGroqTextMode('chat'), true);
    assert.equal(isGroqTextMode('fast'), true);
    assert.equal(isGroqTextMode('thinking'), true);
    assert.equal(isGroqTextMode('search'), true);
    assert.equal(isGroqTextMode('image'), false);
    assert.equal(isGroqTextMode('live'), false);
    assert.equal(isGroqTextMode('decisions'), false);
  });

  it('tracks 429 cooldown, call counters, tokens, and latency without leaking secrets', () => {
    const now = 1_000_000;
    assert.equal(isGroqInCooldown(now), false);

    recordGroqFailure(
      { status: 429, message: 'Rate limit exceeded for key gsk_1234567890abcdefghijklmnop' },
      { now, latencyMs: 120 }
    );
    assert.equal(isGroqInCooldown(now + 1000), true);
    assert.equal(isGroqInCooldown(now + GROQ_COOLDOWN_MS + 1), false);

    const snap = getGroqStatusSnapshot({ GROQ_API_KEY: 'gsk_secret' }, now + 5000);
    assert.equal(snap.configured, true);
    assert.equal(snap.inCooldown, true);
    assert.equal(snap.cooldownRemainingSec, 55);
    assert.equal(snap.calls, 1);
    assert.equal(snap.quotaErrors429, 1);
    assert.equal(snap.avgLatencyMs, 120);
    assert.ok(!snap.lastError?.includes('gsk_1234567890'));
    assert.ok(!('apiKey' in snap));

    recordGroqSuccess({
      now: now + 6000,
      latencyMs: 280,
      usage: { inputTokens: 100, outputTokens: 50, totalTokens: 150 },
    });
    const after = getGroqStatusSnapshot({ GROQ_API_KEY: 'gsk_secret' }, now + 6000);
    assert.equal(after.inCooldown, false);
    assert.equal(after.lastError, undefined);
    assert.equal(after.calls, 2);
    assert.equal(after.successes, 1);
    assert.equal(after.quotaErrors429, 1);
    assert.equal(after.avgLatencyMs, 200);
    assert.equal(after.inputTokens, 100);
    assert.equal(after.outputTokens, 50);
    assert.equal(after.totalTokens, 150);
    assert.equal(after.lastUsedAt, now + 6000);
  });

  it('does not enter cooldown on non-quota server errors', () => {
    const now = 1_000_000;
    recordGroqFailure({ status: 502, message: 'Bad gateway' }, now);
    assert.equal(isGroqInCooldown(now), false);
    const snap = getGroqStatusSnapshot({}, now);
    assert.equal(snap.otherErrors, 1);
    assert.equal(snap.lastError, 'Bad gateway');
  });

  it('caps history and system context to fit Groq free-tier TPM budget', () => {
    const messages = buildGroqMessages({
      systemInstruction: 'S'.repeat(800),
      history: [
        { role: 'user', content: 'old turn '.repeat(40) },
        { role: 'assistant', content: 'old reply '.repeat(40) },
        { role: 'user', content: 'recent question' },
        { role: 'assistant', content: 'recent answer' },
      ],
      newMessage: 'latest prompt',
      maxSystemChars: 100,
      maxHistoryChars: 60,
      maxMessageChars: 200,
      maxTotalChars: 220,
    });

    assert.equal(messages[0].role, 'system');
    assert.equal(messages[0].content.length, 100);
    assert.equal(messages[messages.length - 1].role, 'user');
    assert.equal(messages[messages.length - 1].content, 'latest prompt');
    assert.deepEqual(
      messages.slice(1, -1),
      [
        { role: 'user', content: 'recent question' },
        { role: 'assistant', content: 'recent answer' },
      ]
    );
  });

  it('parses OpenAI-compatible SSE lines and usage payloads cleanly', () => {
    assert.equal(parseGroqSseLine(': keepalive'), null);
    assert.deepEqual(parseGroqSseLine('data: [DONE]'), { done: true });
    assert.deepEqual(
      parseGroqSseLine('data: {"choices":[{"delta":{"content":"Hello"}}]}'),
      { done: false, delta: 'Hello' }
    );
    assert.deepEqual(
      parseGroqSsePayload(
        'data: {"choices":[],"usage":{"prompt_tokens":42,"completion_tokens":18,"total_tokens":60}}'
      ),
      { done: false, usage: { inputTokens: 42, outputTokens: 18, totalTokens: 60 } }
    );
    assert.equal(parseGroqSseLine('data: {invalid json'), null);
  });

  it('streams multi-chunk SSE responses including lines split across chunks and final usage', async () => {
    const deltas: string[] = [];
    const mockFetch: typeof fetch = async () =>
      makeSseResponse([
        'data: {"choices":[{"delta":{"content":"Hello "}}]}\n',
        'data: {"choices":[{"delta":',
        '{"content":"world!"}}]}\n',
        'data: {"choices":[],"usage":{"prompt_tokens":12,"completion_tokens":5,"total_tokens":17}}\n\n',
        'data: [DONE]\n',
      ]);

    const result = await streamGroqChat({
      apiKey: 'gsk_test_key_value_123456',
      model: 'openai/gpt-oss-20b',
      messages: [{ role: 'user', content: 'Hi' }],
      fetchImpl: mockFetch,
      onDelta: (full) => deltas.push(full),
    });

    assert.equal(result.text, 'Hello world!');
    assert.equal(result.model, 'openai/gpt-oss-20b');
    assert.deepEqual(result.usage, { inputTokens: 12, outputTokens: 5, totalTokens: 17 });
    assert.ok(result.latencyMs >= 0);
    assert.deepEqual(deltas, ['Hello ', 'Hello world!']);
  });

  it('marks 429 HTTP errors as quota and redacts inline Groq keys', async () => {
    const mockFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          error: { message: 'Limit reached for gsk_abcdefghij0123456789xyz' },
        }),
        { status: 429, headers: { 'Content-Type': 'application/json' } }
      );

    await assert.rejects(
      () =>
        streamGroqChat({
          apiKey: 'gsk_abcdefghij0123456789xyz',
          messages: [{ role: 'user', content: 'Hi' }],
          fetchImpl: mockFetch,
        }),
      (err: any) => {
        assert.equal(err.status, 429);
        assert.equal(err.isQuota, true);
        assert.ok(!err.message.includes('gsk_abcdefghij'));
        return true;
      }
    );
  });

  it('runs probeGroqHealth for unconfigured, healthy, and 429 responses', async () => {
    const unconfigured = await probeGroqHealth({ env: {}, now: 1000 });
    assert.equal(unconfigured.status, 'unconfigured');
    assert.equal(getGroqStatusSnapshot({}, 1000).calls, 0);

    const healthy = await probeGroqHealth({
      apiKey: 'gsk_valid_key_value_123456',
      model: 'openai/gpt-oss-20b',
      now: 2000,
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            choices: [{ message: { content: 'OK' } }],
            usage: { prompt_tokens: 5, completion_tokens: 1, total_tokens: 6 },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        ),
    });
    assert.equal(healthy.status, 'available');
    const afterOk = getGroqStatusSnapshot({ GROQ_API_KEY: 'gsk_valid_key_value_123456' }, 2000);
    assert.equal(afterOk.calls, 1);
    assert.equal(afterOk.successes, 1);
    assert.equal(afterOk.totalTokens, 6);
    assert.equal(afterOk.lastProbe?.status, 'available');

    const limited = await probeGroqHealth({
      apiKey: 'gsk_valid_key_value_123456',
      model: 'openai/gpt-oss-20b',
      now: 3000,
      fetchImpl: async () =>
        new Response(
          JSON.stringify({ error: { message: 'Rate limited gsk_abcdefghij0123456789xyz' } }),
          { status: 429, headers: { 'Content-Type': 'application/json' } }
        ),
    });
    assert.equal(limited.status, 'quota_limited');
    assert.ok(!limited.detail.includes('gsk_abcdefghij'));
    const after429 = getGroqStatusSnapshot({ GROQ_API_KEY: 'gsk_valid_key_value_123456' }, 3000);
    assert.equal(after429.inCooldown, true);
    assert.equal(after429.quotaErrors429, 1);
    assert.equal(after429.lastProbe?.status, 'quota_limited');
  });

  it('redacts groq_api_key fields and gsk_ tokens in requestLogger', () => {
    assert.equal(
      redactStringSecrets('key=gsk_abcdefghij0123456789xyz'),
      'key=[REDACTED_API_KEY]'
    );
    assert.deepEqual(
      redactSensitiveData({ groq_api_key: 'secret', ok: true }),
      { groq_api_key: '[REDACTED]', ok: true }
    );
  });
});
