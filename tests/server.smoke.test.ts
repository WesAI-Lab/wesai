import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';

const PORT = 4317;
const baseUrl = `http://127.0.0.1:${PORT}`;

function startServer(): ChildProcess {
  return spawn(process.execPath, ['--import', 'tsx', 'server.ts'], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      NODE_ENV: 'production',
      PORT: String(PORT),
      GEMINI_API_KEY: 'ci-smoke-test-key',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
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

test('production server starts and exposes a health check', async (t) => {
  const child = startServer();
  t.after(() => child.kill());

  const response = await waitForHealth(child);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    status: 'ok',
    geminiConfigured: true,
  });
});
