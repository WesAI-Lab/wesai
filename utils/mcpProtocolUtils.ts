/**
 * Lightweight, dependency-free JSON-RPC 2.0 handler for the WesAI remote MCP server.
 */

export const MCP_PROTOCOL_VERSION = '2025-03-26';

export interface McpToolDefinition {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export const MCP_TOOLS: readonly McpToolDefinition[] = [
  {
    name: 'wesai_chat',
    description: 'Send a prompt (and optional code context) to WesAI and return its response.',
    inputSchema: {
      type: 'object',
      properties: {
        prompt: { type: 'string', description: 'The question or instruction for WesAI.' },
        context: { type: 'string', description: 'Optional code or reference text.' },
        mode: {
          type: 'string',
          enum: ['chat', 'thinking', 'fast'],
          description: 'Optional reasoning mode (defaults to chat).',
        },
      },
      required: ['prompt'],
    },
  },
  {
    name: 'wesai_explain_code',
    description: 'Explain a code snippet clearly, highlighting logic, edge cases, and risks.',
    inputSchema: {
      type: 'object',
      properties: {
        code: { type: 'string', description: 'Source code snippet to explain.' },
        language: { type: 'string', description: 'Optional language identifier (e.g., ts, py).' },
        question: { type: 'string', description: 'Optional specific question about the code.' },
      },
      required: ['code'],
    },
  },
  {
    name: 'wesai_fix_errors',
    description: 'Diagnose and propose a minimal fix for code accompanied by compiler or runtime errors.',
    inputSchema: {
      type: 'object',
      properties: {
        code: { type: 'string', description: 'Broken source code.' },
        errors: { type: 'string', description: 'Error messages, stack trace, or diagnostics.' },
        language: { type: 'string', description: 'Optional language identifier.' },
      },
      required: ['code', 'errors'],
    },
  },
];

export interface JsonRpcResponse {
  jsonrpc: '2.0';
  id: string | number | null;
  result?: unknown;
  error?: { code: number; message: string; data?: unknown };
}

export type McpToolExecutor = (
  name: string,
  args: Record<string, unknown>
) => Promise<{ text: string; isError?: boolean }>;

function rpcError(
  id: string | number | null,
  code: number,
  message: string
): JsonRpcResponse {
  return { jsonrpc: '2.0', id, error: { code, message } };
}

export async function handleMcpRpcMessage(
  rawBody: unknown,
  executeTool: McpToolExecutor
): Promise<{ status: number; body: JsonRpcResponse | null }> {
  if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
    return { status: 400, body: rpcError(null, -32600, 'Invalid JSON-RPC request object.') };
  }

  const msg = rawBody as Record<string, unknown>;
  const id: string | number | null =
    typeof msg.id === 'string' || typeof msg.id === 'number' ? msg.id : null;
  const method = typeof msg.method === 'string' ? msg.method : '';

  if (msg.jsonrpc !== '2.0' || !method) {
    return { status: 400, body: rpcError(id, -32600, 'Request must specify jsonrpc "2.0" and method.') };
  }

  // Notifications carry no response body
  if (method.startsWith('notifications/') || (msg.id === undefined && method === 'initialized')) {
    return { status: 202, body: null };
  }

  if (method === 'ping') {
    return { status: 200, body: { jsonrpc: '2.0', id, result: {} } };
  }

  if (method === 'initialize') {
    return {
      status: 200,
      body: {
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: MCP_PROTOCOL_VERSION,
          capabilities: {
            tools: { listChanged: false },
          },
          serverInfo: {
            name: 'wesai-mcp',
            version: '1.0.0',
          },
        },
      },
    };
  }

  if (method === 'tools/list') {
    return {
      status: 200,
      body: {
        jsonrpc: '2.0',
        id,
        result: { tools: MCP_TOOLS },
      },
    };
  }

  if (method === 'tools/call') {
    const params =
      msg.params && typeof msg.params === 'object' && !Array.isArray(msg.params)
        ? (msg.params as Record<string, unknown>)
        : null;
    const toolName = typeof params?.name === 'string' ? params.name.trim() : '';
    const toolArgs =
      params?.arguments && typeof params.arguments === 'object' && !Array.isArray(params.arguments)
        ? (params.arguments as Record<string, unknown>)
        : {};

    if (!toolName) {
      return { status: 400, body: rpcError(id, -32602, 'Tool name is required.') };
    }
    const known = MCP_TOOLS.some((t) => t.name === toolName);
    if (!known) {
      return { status: 200, body: rpcError(id, -32602, `Unknown tool: ${toolName}`) };
    }

    try {
      const output = await executeTool(toolName, toolArgs);
      return {
        status: 200,
        body: {
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: output.text }],
            isError: Boolean(output.isError),
          },
        },
      };
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Tool execution failed.';
      return {
        status: 200,
        body: {
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: message }],
            isError: true,
          },
        },
      };
    }
  }

  return { status: 200, body: rpcError(id, -32601, `Method not found: ${method}`) };
}
