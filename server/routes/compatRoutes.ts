import express from 'express';
import type { GeminiCore } from '../geminiCore';
import type { AuthAndQuotaService } from '../authAndQuota';
import { handleMcpRpcMessage } from '../../utils/mcpProtocolUtils';

export const OPENAI_MODEL_CATALOG = [
  { id: 'wesai-chat', mode: 'chat' as const },
  { id: 'wesai-thinking', mode: 'thinking' as const },
  { id: 'wesai-fast', mode: 'fast' as const },
];

export type OpenAiModelEntry = (typeof OPENAI_MODEL_CATALOG)[number];

export function resolveOpenAiModelSelection(
  rawModel: unknown
):
  | { ok: true; model: OpenAiModelEntry }
  | { ok: false; error: { message: string; type: string; param: string; code: string } } {
  if (rawModel === undefined || rawModel === null || (typeof rawModel === 'string' && !rawModel.trim())) {
    return { ok: true, model: OPENAI_MODEL_CATALOG[0] };
  }
  const requestedModel = typeof rawModel === 'string' ? rawModel.trim() : '';
  const matched = OPENAI_MODEL_CATALOG.find((m) => m.id === requestedModel);
  if (!matched) {
    const supported = OPENAI_MODEL_CATALOG.map((m) => m.id).join(', ');
    return {
      ok: false,
      error: {
        message: `Unsupported model "${requestedModel || String(rawModel)}". Supported models: ${supported}.`,
        type: 'invalid_request_error',
        param: 'model',
        code: 'model_not_found',
      },
    };
  }
  return { ok: true, model: matched };
}

export function createCompatRoutes(
  geminiCore: Pick<GeminiCore, 'runAdminTextCompletion' | 'streamAdminTextCompletion'>,
  authQuota: Pick<AuthAndQuotaService, 'requireAdminApiKeyScope'>
) {
  const { runAdminTextCompletion, streamAdminTextCompletion } = geminiCore;
  const { requireAdminApiKeyScope } = authQuota;

  const openaiRouter = express.Router();

  openaiRouter.get('/models', (req, res) => {
    if (!requireAdminApiKeyScope(req, res, 'openai')) return;
    const created = Math.floor(Date.now() / 1000);
    res.json({
      object: 'list',
      data: OPENAI_MODEL_CATALOG.map((m) => ({
        id: m.id,
        object: 'model',
        created,
        owned_by: 'wesai',
      })),
    });
  });

  openaiRouter.post('/chat/completions', async (req, res) => {
    if (!requireAdminApiKeyScope(req, res, 'openai')) return;

    const body = req.body ?? {};
    const rawMessages = Array.isArray(body.messages) ? body.messages : [];
    if (rawMessages.length === 0) {
      res.status(400).json({
        error: { message: 'messages array is required.', type: 'invalid_request_error' },
      });
      return;
    }

    const modelSelection = resolveOpenAiModelSelection(body.model);
    if (!modelSelection.ok) {
      res.status(400).json({ error: modelSelection.error });
      return;
    }
    const matched = modelSelection.model;
    const stream = Boolean(body.stream);

    const systemParts: string[] = [];
    const transcriptParts: string[] = [];
    for (const m of rawMessages.slice(-40)) {
      const role = typeof m?.role === 'string' ? m.role : 'user';
      const content =
        typeof m?.content === 'string'
          ? m.content
          : Array.isArray(m?.content)
            ? m.content
                .map((part: any) => (typeof part?.text === 'string' ? part.text : ''))
                .filter(Boolean)
                .join('\n')
            : '';
      if (!content.trim()) continue;
      if (role === 'system' || role === 'developer') {
        systemParts.push(content.trim());
      } else {
        transcriptParts.push(`${role === 'assistant' ? 'Assistant' : 'User'}: ${content.trim()}`);
      }
    }

    const prompt = transcriptParts.join('\n\n');
    if (!prompt.trim()) {
      res.status(400).json({
        error: {
          message: 'At least one user or assistant message is required.',
          type: 'invalid_request_error',
        },
      });
      return;
    }

    const completionId = `chatcmpl-wesai-${Date.now()}`;
    const created = Math.floor(Date.now() / 1000);
    const completionParams = {
      prompt,
      systemInstruction: systemParts.join('\n\n') || undefined,
      mode: matched.mode,
      endpoint: 'openai-v1',
      temperature: typeof body.temperature === 'number' ? body.temperature : undefined,
      maxOutputTokens: typeof body.max_tokens === 'number' ? body.max_tokens : undefined,
    };

    if (stream) {
      const abortController = new AbortController();
      let clientClosed = false;
      const onClose = () => {
        if (!res.writableEnded) {
          clientClosed = true;
          abortController.abort();
        }
      };
      res.on('close', onClose);

      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');
      res.flushHeaders?.();

      const writeSse = (payload: Record<string, unknown> | '[DONE]') => {
        if (clientClosed || res.writableEnded) return;
        const data = payload === '[DONE]' ? '[DONE]' : JSON.stringify(payload);
        res.write(`data: ${data}\n\n`);
      };

      try {
        writeSse({
          id: completionId,
          object: 'chat.completion.chunk',
          created,
          model: matched.id,
          choices: [{ index: 0, delta: { role: 'assistant' }, finish_reason: null }],
        });

        for await (const evt of streamAdminTextCompletion({
          ...completionParams,
          signal: abortController.signal,
        })) {
          if (clientClosed) break;
          if (evt.type === 'delta' && evt.text) {
            writeSse({
              id: completionId,
              object: 'chat.completion.chunk',
              created,
              model: matched.id,
              choices: [{ index: 0, delta: { content: evt.text }, finish_reason: null }],
            });
          }
        }

        if (!clientClosed) {
          writeSse({
            id: completionId,
            object: 'chat.completion.chunk',
            created,
            model: matched.id,
            choices: [{ index: 0, delta: {}, finish_reason: 'stop' }],
          });
          writeSse('[DONE]');
          res.end();
        }
      } catch (err: any) {
        if (!clientClosed && !res.writableEnded) {
          writeSse({
            error: {
              message: err?.message || 'Upstream streaming error.',
              type: 'server_error',
            },
          });
          writeSse('[DONE]');
          res.end();
        }
      } finally {
        res.off('close', onClose);
      }
      return;
    }

    try {
      const result = await runAdminTextCompletion(completionParams);

      res.json({
        id: completionId,
        object: 'chat.completion',
        created,
        model: matched.id,
        choices: [
          {
            index: 0,
            message: { role: 'assistant', content: result.text },
            finish_reason: 'stop',
          },
        ],
        usage: {
          prompt_tokens: result.inputTokens,
          completion_tokens: result.outputTokens,
          total_tokens: result.totalTokens,
        },
      });
    } catch (err: any) {
      res.status(502).json({
        error: { message: err?.message || 'Upstream completion error.', type: 'server_error' },
      });
    }
  });

  const mcpHandler: express.RequestHandler = async (req, res) => {
    if (!requireAdminApiKeyScope(req, res, 'mcp')) return;

    const outcome = await handleMcpRpcMessage(req.body, async (toolName, args) => {
      if (toolName === 'wesai_chat') {
        const prompt = typeof args.prompt === 'string' ? args.prompt.trim() : '';
        if (!prompt) return { text: 'Missing required argument: prompt', isError: true };
        const context =
          typeof args.context === 'string' && args.context.trim()
            ? `\n\nContext:\n${args.context.trim()}`
            : '';
        const mode = args.mode === 'thinking' || args.mode === 'fast' ? args.mode : 'chat';
        const result = await runAdminTextCompletion({
          prompt: `${prompt}${context}`.slice(0, 80_000),
          mode,
          endpoint: 'mcp-tool',
        });
        return { text: result.text };
      }

      if (toolName === 'wesai_explain_code') {
        const code = typeof args.code === 'string' ? args.code : '';
        if (!code.trim()) return { text: 'Missing required argument: code', isError: true };
        const lang = typeof args.language === 'string' ? args.language : '';
        const question =
          typeof args.question === 'string' && args.question.trim()
            ? args.question.trim()
            : 'Explain how this code works, key edge cases, and potential risks.';
        const result = await runAdminTextCompletion({
          prompt: `${question}\n\n\`\`\`${lang}\n${code.slice(0, 60_000)}\n\`\`\``,
          mode: 'chat',
          endpoint: 'mcp-tool',
        });
        return { text: result.text };
      }

      if (toolName === 'wesai_fix_errors') {
        const code = typeof args.code === 'string' ? args.code : '';
        const errors = typeof args.errors === 'string' ? args.errors : '';
        if (!code.trim() || !errors.trim()) {
          return { text: 'Missing required arguments: code and errors', isError: true };
        }
        const lang = typeof args.language === 'string' ? args.language : '';
        const result = await runAdminTextCompletion({
          prompt: `Diagnose and provide a minimal, exact fix for the errors below.\n\nErrors:\n${errors.slice(0, 12_000)}\n\nCode:\n\`\`\`${lang}\n${code.slice(0, 60_000)}\n\`\`\``,
          mode: 'thinking',
          endpoint: 'mcp-tool',
        });
        return { text: result.text };
      }

      return { text: `Unsupported tool: ${toolName}`, isError: true };
    });

    if (outcome.body === null) {
      res.status(outcome.status).end();
      return;
    }
    res.status(outcome.status).json(outcome.body);
  };

  return { openaiRouter, mcpHandler };
}
