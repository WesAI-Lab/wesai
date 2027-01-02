import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import {
  attachLiveBridge,
  isTransientGeminiError,
  retryWithBackoff,
  runStreamWithFallback,
  runWithConcurrency,
  type LiveUpstreamSessionLike,
} from './runtimeReliability';

describe('isTransientGeminiError', () => {
  it('retries transient 429/503/network errors and fails fast on auth/billing/400 errors', () => {
    assert.equal(isTransientGeminiError({ status: 429, message: 'Too many requests' }), true);
    assert.equal(isTransientGeminiError({ status: 503, message: 'Service unavailable' }), true);
    assert.equal(isTransientGeminiError(new Error('fetch failed due to timeout')), true);
    assert.equal(isTransientGeminiError(new Error('RESOURCE_EXHAUSTED')), true);

    assert.equal(isTransientGeminiError({ status: 400, message: 'Bad request' }), false);
    assert.equal(isTransientGeminiError({ status: 401, message: 'Unauthorized' }), false);
    assert.equal(isTransientGeminiError({ status: 403, message: 'Forbidden' }), false);
    assert.equal(isTransientGeminiError(new Error('BILLING_ERROR: enable billing')), false);
    assert.equal(isTransientGeminiError(new Error('PROTOCOL_ERROR: missing key')), false);
  });
});

describe('retryWithBackoff & runWithConcurrency (decide/batch)', () => {
  it('recovers from transient 429/503 errors using exponential backoff', async () => {
    const delays: number[] = [];
    let calls = 0;

    const result = await retryWithBackoff(
      async () => {
        calls += 1;
        if (calls === 1) throw Object.assign(new Error('Rate limited'), { status: 429 });
        if (calls === 2) throw Object.assign(new Error('Overloaded'), { status: 503 });
        return 'ok';
      },
      {
        maxRetries: 2,
        baseDelayMs: 250,
        maxDelayMs: 2000,
        jitterRatio: 0,
        isRetryable: isTransientGeminiError,
        onRetry: ({ delayMs }) => delays.push(delayMs),
        sleepFn: async () => {},
      }
    );

    assert.equal(result.value, 'ok');
    assert.equal(result.attempts, 3);
    assert.deepEqual(delays, [250, 500]);
  });

  it('does not retry non-transient errors', async () => {
    let calls = 0;
    await assert.rejects(
      () =>
        retryWithBackoff(
          async () => {
            calls += 1;
            throw Object.assign(new Error('INVALID_ARGUMENT'), { status: 400 });
          },
          {
            maxRetries: 2,
            baseDelayMs: 100,
            isRetryable: isTransientGeminiError,
            sleepFn: async () => {},
          }
        ),
      /INVALID_ARGUMENT/
    );
    assert.equal(calls, 1);
  });

  it('caps batch worker concurrency at 4 while preserving input order', async () => {
    const items = Array.from({ length: 10 }, (_, i) => i);
    let inFlight = 0;
    let maxInFlight = 0;

    const out = await runWithConcurrency(items, 4, async (item) => {
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      // Finish earlier items slower to verify output order matches input order
      await new Promise((r) => setTimeout(r, (10 - item) * 2));
      inFlight -= 1;
      return `res-${item}`;
    });

    assert.ok(maxInFlight <= 4, `Expected maxInFlight <= 4, got ${maxInFlight}`);
    assert.equal(maxInFlight, 4);
    assert.deepEqual(
      out,
      items.map((i) => `res-${i}`)
    );
  });

  it('aborts pending retry immediately when client disconnects', async () => {
    const controller = new AbortController();
    let calls = 0;

    await assert.rejects(
      () =>
        retryWithBackoff(
          async () => {
            calls += 1;
            controller.abort();
            throw Object.assign(new Error('Temporary 429'), { status: 429 });
          },
          {
            maxRetries: 2,
            baseDelayMs: 5000,
            signal: controller.signal,
            isRetryable: isTransientGeminiError,
          }
        ),
      /Temporary 429|Abort/
    );
    assert.equal(calls, 1);
  });
});

describe('runStreamWithFallback (SSE cancellation & fallback)', () => {
  it('stops iterating mid-stream on client abort without firing done, error, or fallback', async () => {
    const controller = new AbortController();
    const chunks: string[] = [];
    const openedModels: string[] = [];
    const fallbacks: Array<{ fromModel: string; toModel: string }> = [];
    let completed = 0;
    let errors = 0;
    let fatalErrors = 0;

    const result = await runStreamWithFallback<string>({
      models: ['primary', 'fallback'],
      signal: controller.signal,
      retry: { maxRetries: 1, baseDelayMs: 5, sleepFn: async () => {} },
      openStream: async (model) => {
        openedModels.push(model);
        return (async function* () {
          yield 'chunk-1';
          controller.abort();
          yield 'chunk-2-should-not-emit';
        })();
      },
      onChunk: (chunk) => chunks.push(chunk),
      onComplete: () => {
        completed += 1;
      },
      onError: () => {
        errors += 1;
      },
      onFallback: ({ fromModel, toModel }) => {
        fallbacks.push({ fromModel, toModel });
      },
      onFatalError: () => {
        fatalErrors += 1;
      },
    });

    assert.equal(result.aborted, true);
    assert.equal(result.completed, false);
    assert.deepEqual(chunks, ['chunk-1']);
    assert.deepEqual(openedModels, ['primary']);
    assert.equal(fallbacks.length, 0);
    assert.equal(completed, 0);
    assert.equal(errors, 0);
    assert.equal(fatalErrors, 0);
  });

  it('falls back to secondary model after primary exhausts retries and emits onFallback', async () => {
    const opened: string[] = [];
    const errors: string[] = [];
    const fallbacks: Array<{ fromModel: string; toModel: string }> = [];
    const chunks: string[] = [];
    let completedModel = '';

    const result = await runStreamWithFallback<string>({
      models: ['primary', 'fallback'],
      signal: new AbortController().signal,
      retry: { maxRetries: 1, baseDelayMs: 1, sleepFn: async () => {} },
      openStream: async (model) => {
        opened.push(model);
        if (model === 'primary') {
          throw Object.assign(new Error('429 quota'), { status: 429 });
        }
        return (async function* () {
          yield 'hello';
          yield ' world';
        })();
      },
      onChunk: (c) => chunks.push(c),
      onComplete: (m) => {
        completedModel = m;
      },
      onError: (m) => errors.push(m),
      onFallback: ({ fromModel, toModel }) => {
        fallbacks.push({ fromModel, toModel });
      },
      onFatalError: () => {
        assert.fail('Should not call onFatalError when fallback succeeds');
      },
    });

    assert.equal(result.completed, true);
    assert.equal(completedModel, 'fallback');
    assert.deepEqual(opened, ['primary', 'primary', 'fallback']);
    assert.deepEqual(errors, ['primary']);
    assert.deepEqual(fallbacks, [{ fromModel: 'primary', toModel: 'fallback' }]);
    assert.equal(chunks.join(''), 'hello world');
  });

  it('fails over immediately without retrying the same model when isRetryable skips on hasNextTarget', async () => {
    const opened: string[] = [];
    const fallbacks: Array<{ fromModel: string; toModel: string }> = [];

    const result = await runStreamWithFallback<string>({
      models: ['primary', 'fallback'],
      signal: new AbortController().signal,
      retry: { maxRetries: 2, baseDelayMs: 1, sleepFn: async () => {} },
      isRetryable: (err, hasNextTarget) => isTransientGeminiError(err) && !hasNextTarget,
      openStream: async (model) => {
        opened.push(model);
        if (model === 'primary') {
          throw Object.assign(new Error('429 RESOURCE_EXHAUSTED'), { status: 429 });
        }
        return (async function* () {
          yield 'switched immediately';
        })();
      },
      onChunk: () => {},
      onComplete: () => {},
      onError: () => {},
      onFallback: ({ fromModel, toModel }) => fallbacks.push({ fromModel, toModel }),
      onFatalError: () => assert.fail('Should not call onFatalError'),
    });

    assert.equal(result.completed, true);
    assert.deepEqual(opened, ['primary', 'fallback']);
    assert.deepEqual(fallbacks, [{ fromModel: 'primary', toModel: 'fallback' }]);
  });
});

describe('attachLiveBridge (Live WS cleanup & resilience)', () => {
  function createMockClientWs() {
    const sent: any[] = [];
    let closeCalls = 0;
    const ws = Object.assign(new EventEmitter(), {
      readyState: 1,
      send: (raw: string) => sent.push(JSON.parse(raw)),
      close: () => {
        closeCalls += 1;
        ws.readyState = 3;
      },
    });
    return { ws, sent, getCloseCalls: () => closeCalls };
  }

  function createMockUpstream() {
    const forwarded: Record<string, unknown>[] = [];
    let closeCalls = 0;
    const session: LiveUpstreamSessionLike = {
      sendRealtimeInput: (input) => forwarded.push(input),
      close: () => {
        closeCalls += 1;
      },
    };
    return { session, forwarded, getCloseCalls: () => closeCalls };
  }

  it('closes upstream exactly once across duplicate close/error events and ignores malformed frames', async () => {
    const client = createMockClientWs();
    const upstream = createMockUpstream();
    let capturedCallbacks: any;

    const bridge = await attachLiveBridge({
      clientWs: client.ws,
      connectUpstream: async (callbacks) => {
        capturedCallbacks = callbacks;
        return upstream.session;
      },
    });

    // Valid audio frame forwards; malformed JSON frame does not crash
    client.ws.emit('message', Buffer.from('not-valid-json'));
    client.ws.emit('message', JSON.stringify({ audio: 'pcm123' }));
    assert.equal(upstream.forwarded.length, 1);

    // Upstream emits audio + interrupted
    capturedCallbacks.onmessage({
      serverContent: { modelTurn: { parts: [{ inlineData: { data: 'out-audio' } }] }, interrupted: true },
    });
    assert.ok(client.sent.some((m) => m.type === 'audio' && m.audio === 'out-audio'));
    assert.ok(client.sent.some((m) => m.type === 'interrupted'));

    // Trigger redundant teardown events
    capturedCallbacks.onerror(new Error('upstream boom'));
    capturedCallbacks.onclose();
    client.ws.emit('close');
    client.ws.emit('error', new Error('client err'));
    bridge.cleanup();

    assert.equal(bridge.isClosed(), true);
    assert.equal(upstream.getCloseCalls(), 1);
  });

  it('immediately closes upstream session if client disconnects before connect resolves', async () => {
    const client = createMockClientWs();
    const upstream = createMockUpstream();
    let resolveConnect!: (s: LiveUpstreamSessionLike) => void;

    const bridgePromise = attachLiveBridge({
      clientWs: client.ws,
      connectUpstream: () =>
        new Promise<LiveUpstreamSessionLike>((resolve) => {
          resolveConnect = resolve;
        }),
    });

    // Client hangs up while upstream connect() is still in flight
    client.ws.emit('close');
    resolveConnect(upstream.session);
    const bridge = await bridgePromise;

    assert.equal(bridge.isClosed(), true);
    assert.equal(upstream.getCloseCalls(), 1);
    assert.equal(client.sent.length, 0);
  });

  it('notifies client and closes socket when upstream connect fails', async () => {
    const client = createMockClientWs();
    await attachLiveBridge({
      clientWs: client.ws,
      connectUpstream: async () => {
        throw new Error('upstream down');
      },
    });

    assert.equal(client.sent[0].type, 'error');
    assert.equal(client.sent[0].error, 'upstream down');
    assert.equal(client.getCloseCalls(), 1);
  });
});
