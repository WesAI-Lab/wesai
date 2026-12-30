import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { MCP_TOOLS, handleMcpRpcMessage } from './mcpProtocolUtils';

describe('mcpProtocolUtils', () => {
  const dummyExecutor = async (name: string, args: Record<string, unknown>) => ({
    text: `ran:${name}:${String(args.prompt ?? args.code ?? '')}`,
  });

  it('handles initialize, notifications, ping, and tools/list', async () => {
    const init = await handleMcpRpcMessage(
      { jsonrpc: '2.0', id: 1, method: 'initialize', params: {} },
      dummyExecutor
    );
    assert.equal(init.status, 200);
    assert.equal((init.body?.result as any)?.serverInfo?.name, 'wesai-mcp');

    const notif = await handleMcpRpcMessage(
      { jsonrpc: '2.0', method: 'notifications/initialized' },
      dummyExecutor
    );
    assert.equal(notif.status, 202);
    assert.equal(notif.body, null);

    const ping = await handleMcpRpcMessage({ jsonrpc: '2.0', id: 2, method: 'ping' }, dummyExecutor);
    assert.equal(ping.status, 200);
    assert.deepEqual(ping.body?.result, {});

    const list = await handleMcpRpcMessage(
      { jsonrpc: '2.0', id: 3, method: 'tools/list' },
      dummyExecutor
    );
    assert.equal((list.body?.result as any)?.tools?.length, MCP_TOOLS.length);
  });

  it('executes known tools and returns JSON-RPC errors for invalid calls', async () => {
    const call = await handleMcpRpcMessage(
      {
        jsonrpc: '2.0',
        id: 't1',
        method: 'tools/call',
        params: { name: 'wesai_chat', arguments: { prompt: 'hello' } },
      },
      dummyExecutor
    );
    assert.equal(call.status, 200);
    assert.equal((call.body?.result as any)?.isError, false);
    assert.equal((call.body?.result as any)?.content?.[0]?.text, 'ran:wesai_chat:hello');

    const unknownTool = await handleMcpRpcMessage(
      {
        jsonrpc: '2.0',
        id: 't2',
        method: 'tools/call',
        params: { name: 'not_a_tool', arguments: {} },
      },
      dummyExecutor
    );
    assert.equal(unknownTool.body?.error?.code, -32602);

    const unknownMethod = await handleMcpRpcMessage(
      { jsonrpc: '2.0', id: 't3', method: 'resources/list' },
      dummyExecutor
    );
    assert.equal(unknownMethod.body?.error?.code, -32601);

    const invalid = await handleMcpRpcMessage({ foo: 'bar' }, dummyExecutor);
    assert.equal(invalid.status, 400);
    assert.equal(invalid.body?.error?.code, -32600);
  });
});
