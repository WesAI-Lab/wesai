import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';
import {
  createCompatRoutes,
  resolveOpenAiModelSelection,
} from '../server/routes/compatRoutes';

function startTestApp(opts?: { streamErrorAfterFirstChunk?: boolean }) {
  const app = express();
  app.use(express.json());
  const { openaiRouter, mcpHandler } = createCompatRoutes(
    {
      runAdminTextCompletion: async () => ({
        text: 'Hello from completion',
        model: 'gemini-helium',
        inputTokens: 10,
        outputTokens: 5,
        totalTokens: 15,
      }),
      async *streamAdminTextCompletion() {
        yield { type: 'delta', text: 'Hel', model: 'gemini-helium' };
        if (opts?.streamErrorAfterFirstChunk) {
          throw new Error('Upstream dropped');
        }
        yield { type: 'delta', text: 'lo!', model: 'gemini-helium' };
        yield {
          type: 'done',
          text: 'Hello!',
          model: 'gemini-helium',
          inputTokens: 5,
          outputTokens: 2,
          totalTokens: 7,
        };
      },
    },
    {
      requireAdminApiKeyScope: () => ({ keyId: 'ak_0123456789abcdef' }),
    }
  );
  app.use('/v1', openaiRouter);
  app.post('/api/mcp', mcpHandler);

  return new Promise<{ server: http.Server; baseUrl: string }>((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      assert.ok(addr && typeof addr === 'object');
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

test('resolveOpenAiModelSelection validates catalog and rejects unknown models', () => {
  assert.equal(resolveOpenAiModelSelection(undefined).ok, true);
  assert.equal(resolveOpenAiModelSelection('wesai-thinking').ok, true);
  const bad = resolveOpenAiModelSelection('gpt-99');
  assert.equal(bad.ok, false);
  if (!bad.ok) {
    assert.equal(bad.error.code, 'model_not_found');
    assert.ok(bad.error.message.includes('wesai-chat'));
    assert.ok(bad.error.message.includes('wesai-thinking'));
    assert.ok(bad.error.message.includes('wesai-fast'));
  }
});

test('/v1/chat/completions rejects unknown model with 400 and streams incremental SSE deltas', async () => {
  const { server, baseUrl } = await startTestApp();
  try {
    const badResp = await fetch(`${baseUrl}/v1/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'unknown-model',
        messages: [{ role: 'user', content: 'Hi' }],
      }),
    });
    assert.equal(badResp.status, 400);
    const badJson = (await badResp.json()) as { error: { code: string; message: string } };
    assert.equal(badJson.error.code, 'model_not_found');
    assert.ok(badJson.error.message.includes('wesai-fast'));

    const sseResp = await fetch(`${baseUrl}/v1/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'wesai-chat',
        stream: true,
        messages: [{ role: 'user', content: 'Say hello' }],
      }),
    });
    assert.equal(sseResp.status, 200);
    assert.ok(sseResp.headers.get('content-type')?.includes('text/event-stream'));
    const raw = await sseResp.text();
    const frames = raw
      .split('\n\n')
      .map((f) => f.trim())
      .filter((f) => f.startsWith('data:'))
      .map((f) => f.slice(5).trim());

    assert.equal(frames[frames.length - 1], '[DONE]');
    const parsed = frames.slice(0, -1).map((f) => JSON.parse(f));
    const deltas = parsed
      .map((p) => p.choices?.[0]?.delta?.content)
      .filter((c): c is string => typeof c === 'string');
    assert.deepEqual(deltas, ['Hel', 'lo!']);
    assert.equal(parsed[0].choices[0].delta.role, 'assistant');
    assert.equal(parsed[parsed.length - 1].choices[0].finish_reason, 'stop');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('/v1/chat/completions emits SSE error frame if upstream breaks mid-stream', async () => {
  const { server, baseUrl } = await startTestApp({ streamErrorAfterFirstChunk: true });
  try {
    const resp = await fetch(`${baseUrl}/v1/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'wesai-fast',
        stream: true,
        messages: [{ role: 'user', content: 'Break' }],
      }),
    });
    const raw = await resp.text();
    assert.ok(raw.includes('"Hel"'));
    assert.ok(raw.includes('Upstream dropped'));
    assert.ok(raw.includes('data: [DONE]'));
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
