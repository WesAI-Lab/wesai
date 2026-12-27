import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import {
  resolveRequestId,
  sanitizeLogPath,
  redactSensitiveData,
  redactStringSecrets,
  shouldLogRequestPath,
  createRequestLoggerMiddleware,
  REQUEST_ID_HEADER,
} from './requestLogger';

describe('requestLogger', () => {
  it('accepts safe correlation IDs and replaces invalid/injection-prone values', () => {
    assert.equal(resolveRequestId('req_abc-123.xyz'), 'req_abc-123.xyz');
    assert.equal(resolveRequestId(['first-valid-id', 'second']), 'first-valid-id');

    const crlf = resolveRequestId('bad\r\nid\ninjection');
    assert.notEqual(crlf, 'bad\r\nid\ninjection');
    assert.match(crlf, /^[0-9a-f\-]{36}$/i);

    const tooLong = resolveRequestId('a'.repeat(120));
    assert.match(tooLong, /^[0-9a-f\-]{36}$/i);

    const blank = resolveRequestId('   ');
    assert.match(blank, /^[0-9a-f\-]{36}$/i);
  });

  it('strips query parameters and hashes from logged paths', () => {
    assert.equal(sanitizeLogPath('/api/admin/overview?token=secret123#frag'), '/api/admin/overview');
    assert.equal(sanitizeLogPath('/healthz'), '/healthz');
    assert.equal(sanitizeLogPath('/' + 'x'.repeat(250)).length, 200);
  });

  it('redacts sensitive object keys and inline secret tokens', () => {
    const sample = {
      method: 'POST',
      authorization: 'Bearer eyJhbGciOiJIUzI1NiJ9.secret.sig',
      nested: {
        apiKey: 'AIzaSyTestFakeKeyValue1234567890abcd',
        note: 'Header was Bearer my_secret_token_value and key AIzaSyAnotherFakeKeyValue1234567890',
        safe: 'hello',
      },
      cookie: 'session=abc',
    };

    const redacted = redactSensitiveData(sample) as any;
    assert.equal(redacted.method, 'POST');
    assert.equal(redacted.authorization, '[REDACTED]');
    assert.equal(redacted.cookie, '[REDACTED]');
    assert.equal(redacted.nested.apiKey, '[REDACTED]');
    assert.equal(redacted.nested.safe, 'hello');
    assert.ok(!redacted.nested.note.includes('my_secret_token_value'));
    assert.ok(!redacted.nested.note.includes('AIzaSyAnotherFakeKeyValue1234567890'));
    assert.ok(redacted.nested.note.includes('[REDACTED]'));
    assert.equal(
      redactStringSecrets('Bearer abc.def.ghi'),
      'Bearer [REDACTED]'
    );
  });

  it('logs API and health routes while skipping static assets and Vite internals', () => {
    assert.equal(shouldLogRequestPath('/healthz'), true);
    assert.equal(shouldLogRequestPath('/api/gemini/chat/stream'), true);
    assert.equal(shouldLogRequestPath('/'), true);
    assert.equal(shouldLogRequestPath('/assets/index-123.js'), false);
    assert.equal(shouldLogRequestPath('/components/ErrorBoundary.tsx'), false);
    assert.equal(shouldLogRequestPath('/utils/helpers.ts'), false);
    assert.equal(shouldLogRequestPath('/logo.svg'), false);
    assert.equal(shouldLogRequestPath('/@vite/client'), false);
    assert.equal(shouldLogRequestPath('/node_modules/react/index.js'), false);
  });

  it('emits structured JSON with duration, level, and aborted flag', () => {
    const lines: string[] = [];
    let tick = 1_700_000_000_000;
    const middleware = createRequestLoggerMiddleware({
      write: (line) => lines.push(line),
      now: () => tick,
    });

    const makeMock = (url: string, headerId?: string) => {
      const headers: Record<string, string> = {};
      const res = Object.assign(new EventEmitter(), {
        statusCode: 200,
        writableEnded: false,
        locals: {} as Record<string, unknown>,
        setHeader: (k: string, v: string) => {
          headers[k.toLowerCase()] = v;
        },
        getHeader: (k: string) => headers[k.toLowerCase()],
      });
      const req = {
        method: 'POST',
        url,
        originalUrl: url,
        headers: headerId ? { [REQUEST_ID_HEADER]: headerId } : {},
      };
      return { req, res, headers };
    };

    // Normal finished 200 request
    const normal = makeMock('/api/gemini/decide?debug=secret', 'trace-001');
    let nextCalled = false;
    middleware(normal.req as any, normal.res as any, () => {
      nextCalled = true;
    });
    assert.equal(nextCalled, true);
    assert.equal(normal.headers[REQUEST_ID_HEADER], 'trace-001');
    tick += 42;
    normal.res.writableEnded = true;
    normal.res.emit('finish');

    // Aborted SSE stream (client closes before writableEnded)
    const aborted = makeMock('/api/gemini/chat/stream');
    middleware(aborted.req as any, aborted.res as any, () => {});
    tick += 120;
    aborted.res.emit('close');
    // Double-emit guard
    aborted.res.emit('finish');

    assert.equal(lines.length, 2);
    const first = JSON.parse(lines[0]);
    assert.equal(first.event, 'http_request');
    assert.equal(first.requestId, 'trace-001');
    assert.equal(first.path, '/api/gemini/decide');
    assert.equal(first.durationMs, 42);
    assert.equal(first.level, 'info');

    const second = JSON.parse(lines[1]);
    assert.equal(second.event, 'http_request');
    assert.equal(second.aborted, true);
    assert.equal(second.level, 'warn');
    assert.equal(second.durationMs, 120);
  });
});
