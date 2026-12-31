import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';

const PORT = 4317;
const baseUrl = `http://127.0.0.1:${PORT}`;

function startServer(logs: string[]): ChildProcess {
  const child = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      NODE_ENV: 'production',
      PORT: String(PORT),
      GEMINI_API_KEY: 'ci-smoke-test-key',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  child.stdout?.on('data', (chunk) => logs.push(String(chunk)));
  child.stderr?.on('data', (chunk) => logs.push(String(chunk)));
  return child;
}

async function waitForHealth(child: ChildProcess): Promise<Response> {
  const deadline = Date.now() + 15_000;
  let lastError: unknown;

  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`Server exited before becoming healthy with code ${child.exitCode}`);
    }

    try {
      return await fetch(`${baseUrl}/healthz`);
    } catch (error) {
      lastError = error;
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }

  throw new Error(`Server did not become healthy: ${String(lastError)}`);
}

test('production server exposes healthz, structured request IDs, validation, and SSE guards', async (t) => {
  const distDir = path.join(process.cwd(), 'dist');
  const distIndexPath = path.join(distDir, 'index.html');
  const rootIndexPath = path.join(process.cwd(), 'index.html');
  const hadDistDir = existsSync(distDir);
  const hadDistIndex = existsSync(distIndexPath);

  if (!hadDistIndex && existsSync(rootIndexPath)) {
    if (!hadDistDir) {
      mkdirSync(distDir, { recursive: true });
    }
    copyFileSync(rootIndexPath, distIndexPath);
    t.after(() => {
      if (!hadDistDir) {
        rmSync(distDir, { recursive: true, force: true });
      } else {
        rmSync(distIndexPath, { force: true });
      }
    });
  }

  const logs: string[] = [];
  const child = startServer(logs);
  t.after(() => child.kill());

  // 1. Health check + generated x-request-id
  const healthRes = await waitForHealth(child);
  assert.equal(healthRes.status, 200);
  const generatedId = healthRes.headers.get('x-request-id');
  assert.ok(generatedId && generatedId.length >= 8);
  assert.deepEqual(await healthRes.json(), {
    status: 'ok',
    geminiConfigured: true,
  });

  // 2. Preserves safe caller-supplied correlation ID & rejects CRLF/invalid ones
  const passthroughRes = await fetch(`${baseUrl}/healthz`, {
    headers: { 'x-request-id': 'smoke-trace-42' },
  });
  assert.equal(passthroughRes.headers.get('x-request-id'), 'smoke-trace-42');

  const badIdRes = await fetch(`${baseUrl}/healthz`, {
    headers: { 'x-request-id': 'bad id with spaces' },
  });
  assert.notEqual(badIdRes.headers.get('x-request-id'), 'bad id with spaces');
  assert.ok(badIdRes.headers.get('x-request-id'));

  // 3. Unknown /api route returns JSON 404
  const notFoundRes = await fetch(`${baseUrl}/api/does-not-exist`);
  assert.equal(notFoundRes.status, 404);
  assert.deepEqual(await notFoundRes.json(), { error: 'Not found' });

  // 3b. Public crawler routes (/robots.txt, /sitemap.xml, /) return 200 and allow indexing
  const robotsRes = await fetch(`${baseUrl}/robots.txt`);
  assert.equal(robotsRes.status, 200);
  assert.match(robotsRes.headers.get('content-type') || '', /text\/plain/i);
  const robotsTxt = await robotsRes.text();
  assert.ok(robotsTxt.includes('Allow: /'));
  assert.ok(robotsTxt.includes('Disallow: /api/'));
  assert.equal(/^Disallow:\s*\/\s*$/m.test(robotsTxt), false);

  const sitemapRes = await fetch(`${baseUrl}/sitemap.xml`);
  assert.equal(sitemapRes.status, 200);
  assert.match(sitemapRes.headers.get('content-type') || '', /application\/xml/i);
  const sitemapXml = await sitemapRes.text();
  assert.ok(sitemapXml.includes('/vscode-extension'));
  assert.equal(sitemapXml.includes('/vscode-extention'), false);

  const homeRes = await fetch(`${baseUrl}/`);
  assert.equal(homeRes.status, 200);
  const homeHtml = await homeRes.text();
  assert.equal(/name=["']robots["'][^>]*noindex/i.test(homeHtml), false);

  // 4. Admin access & model override reject unauthenticated callers cleanly
  const adminRes = await fetch(`${baseUrl}/api/admin/access`);
  assert.equal(adminRes.status, 401);

  const adminModelRes = await fetch(`${baseUrl}/api/admin/gemini-model`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: 'gemini-3.5-flash-lite' }),
  });
  assert.equal(adminModelRes.status, 401);

  // 5. Chat stream validation rejects empty prompt with 400 (no paid API call)
  const emptyStreamRes = await fetch(`${baseUrl}/api/gemini/chat/stream`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ newMessage: '', attachments: [] }),
  });
  assert.equal(emptyStreamRes.status, 400);

  // 6. Decision batch validation enforces 2-15 non-empty items and valid questions
  const badBatchCountRes = await fetch(`${baseUrl}/api/gemini/decide/batch`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      questions: [{ key: 'fit', prompt: 'Good fit?', type: 'boolean' }],
      items: [{ id: 'only-one', label: 'Only One', input: 'Some text' }],
    }),
  });
  assert.equal(badBatchCountRes.status, 400);

  const emptyItemRes = await fetch(`${baseUrl}/api/gemini/decide/batch`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      questions: [{ key: 'fit', prompt: 'Good fit?', type: 'boolean' }],
      items: [
        { id: 'a', label: 'Alpha', input: 'Valid text' },
        { id: 'b', label: 'Beta', input: '   ' },
      ],
    }),
  });
  assert.equal(emptyItemRes.status, 400);

  // 7. Auto skill router rejects empty prompts / missing candidates with 400 (no paid API call)
  const badSkillRouteRes = await fetch(`${baseUrl}/api/gemini/skills/route`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt: '', candidates: [] }),
  });
  assert.equal(badSkillRouteRes.status, 400);

  const autoSentinelRouteRes = await fetch(`${baseUrl}/api/gemini/skills/route`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      prompt: 'Review this component',
      candidates: [{ id: 'auto', name: 'Auto' }],
    }),
  });
  assert.equal(autoSentinelRouteRes.status, 400);

  // 7. Verify structured JSON request logs were emitted with our correlation ID and no raw query leaks
  await new Promise((resolve) => setTimeout(resolve, 100));
  const parsedEvents = logs
    .join('')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.startsWith('{') && line.endsWith('}'))
    .map((line) => {
      try {
        return JSON.parse(line);
      } catch {
        return null;
      }
    })
    .filter(Boolean);

  assert.ok(parsedEvents.some((e) => e.event === 'server_started'));
  assert.ok(
    parsedEvents.some(
      (e) =>
        e.event === 'http_request' &&
        e.requestId === 'smoke-trace-42' &&
        e.path === '/healthz' &&
        e.status === 200
    )
  );
  assert.ok(
    parsedEvents.some(
      (e) =>
        e.event === 'http_request' &&
        e.path === '/api/admin/access' &&
        e.status === 401 &&
        e.level === 'warn'
    )
  );
});
