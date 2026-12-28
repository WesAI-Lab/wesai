# Groq Free-Tier Fallback — Implementation Guide

**Repo:** WesAI-Lab/wesai  
**Goal:** Optional server-side Groq text fallback when Gemini key/model pool is exhausted.  
**Rules:** Gemini stays primary. Groq is never preferred. Missing `GROQ_API_KEY` = no behavior change.

---

## 1. Scope

### In scope
- Text chat stream path: `POST /api/gemini/chat/stream` for modes `chat` | `fast` | `thinking` (and optionally `search` **without** Google Search grounding).
- Non-stream text helpers that already use the same remote path (title, memory extract) — **optional**, same priority.
- SSE `fallback` notice: `reason: 'groq_fallback'`.
- Admin overview: `groqConfigured`, cooldown, last error (no key material).
- Env docs: `.env.example`, `render.yaml` (optional key, `sync: false`).

### Out of scope
- Image generation, Live audio, Decisions API.
- Client-side Groq calls (key must stay server-only).
- Replacing local llama.cpp (keep localhost-only primary/fallback as today).
- Making Groq selectable in the model picker as a first-class peer to Gemini.

### Route order (text only)

```
1. Local primary     — preferLocal + localhost origin only
2. Gemini            — key pool + model chain (existing)
3. Groq              — if GROQ_API_KEY set and Gemini failed (quota/transient)
4. Local fallback    — localhost only, if still allowed
5. Surface error
```

---

## 2. Environment

### `.env.example`

```bash
# Optional free-tier text backup (OpenAI-compatible). Never preferred over Gemini.
GROQ_API_KEY=
# Default: openai/gpt-oss-20b (fast). Alternative: openai/gpt-oss-120b
GROQ_MODEL=openai/gpt-oss-20b
```

### Render

Add under `envVars` in `render.yaml` (do not commit secrets):

```yaml
- key: GROQ_API_KEY
  sync: false
- key: GROQ_MODEL
  sync: false
```

Set values in the Render dashboard. Omit or leave empty to disable.

### Free-tier limits (as of late Dec 2026)

Treat as soft documentation, not hard-coded logic:

| Limit | Typical free value |
|-------|--------------------|
| RPM | ~10 |
| RPD | ~100 |
| TPM | ~8,000 |
| TPD | ~200,000 |

Implement cooldown on 429 the same way as Gemini key pool (~60s). Do not invent higher limits in code.

---

## 3. New module: `utils/groqClient.ts`

Keep it small and server-only. No dependency on `@google/genai`.

### Responsibilities

1. `isGroqConfigured(env)` — true if `GROQ_API_KEY` non-empty.
2. `getGroqModel(env)` — `GROQ_MODEL` or default `openai/gpt-oss-20b`.
3. `streamGroqChat(params)` — OpenAI-compatible streaming chat.
4. Optional: simple in-module cooldown (`last429Until`) so repeated 429s don’t hammer the free tier.

### HTTP contract

```
POST https://api.groq.com/openai/v1/chat/completions
Authorization: Bearer ${GROQ_API_KEY}
Content-Type: application/json

{
  "model": "<GROQ_MODEL>",
  "stream": true,
  "messages": [
    { "role": "system", "content": "..." },
    { "role": "user", "content": "..." },
    ...
  ]
}
```

Parse SSE lines: `data: {...}` until `data: [DONE]`.  
Accumulate `choices[0].delta.content`.  
On non-OK response: throw with `status` and a short message. Classify 429 as quota for cooldown.

### Input shaping

- Build messages from the same history + system instruction the Gemini path already constructs, **or** pass a simplified text-only transcript from the route handler.
- **Attachments:** either skip Groq when any non-text attachment is present, or flatten already-extracted text only. Do not send raw binary/images to Groq on v1.
- Cap history length reasonably (e.g. last N turns / token budget) so free TPM is not burned on one request.

### Suggested exports

```ts
export const GROQ_DEFAULT_MODEL = 'openai/gpt-oss-20b';
export const GROQ_API_BASE = 'https://api.groq.com/openai/v1';

export function isGroqConfigured(env?: NodeJS.ProcessEnv): boolean;
export function getGroqModel(env?: NodeJS.ProcessEnv): string;

export interface GroqStreamParams {
  messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>;
  signal?: AbortSignal;
  model?: string;
  onDelta?: (fullText: string) => void;
}

export async function streamGroqChat(params: GroqStreamParams): Promise<{ text: string; model: string }>;

export function isGroqInCooldown(): boolean;
export function recordGroqSuccess(): void;
export function recordGroqFailure(err: unknown): void;
export function getGroqStatusSnapshot(): {
  configured: boolean;
  model: string;
  inCooldown: boolean;
  cooldownRemainingSec: number;
  lastError?: string;
};
```

### Tests: `utils/groqClient.test.ts`

- Empty key → `isGroqConfigured` false.
- Default model when `GROQ_MODEL` unset.
- Cooldown after simulated 429; success clears/does not block.
- Parser: multi-chunk SSE → concatenated text (mock `fetch`).

---

## 4. Server integration: `server.ts`

### Where

Inside `POST /api/gemini/chat/stream`, **after** `runStreamWithFallback` / Gemini attempt loop fully fails with a **retryable** failure (quota / transient), and **before** the final error response to the client.

Do **not** call Groq if:

- `abortController.signal.aborted`
- Failure was auth/billing/invalid-argument (non-retryable)
- Mode is not text-capable
- Request has attachments that cannot be reduced to text (your choice: hard skip is fine)
- `!isGroqConfigured()` or `isGroqInCooldown()`

### Flow sketch

```ts
// Pseudocode — adapt to existing sendEvent / aggregator style

try {
  await runStreamWithFallback({ /* existing Gemini attempts */ });
} catch (geminiError) {
  if (aborted) throw geminiError;

  const { isQuota } = classifyGeminiFailure(geminiError, ...);
  const canTryGroq =
    isGroqConfigured() &&
    !isGroqInCooldown() &&
    isTextMode(mode) &&
    !hasUnsupportedAttachments(attachments) &&
    (isQuota || isTransientGeminiError(geminiError));

  if (!canTryGroq) throw geminiError;

  sendEvent({ type: 'fallback', reason: 'groq_fallback' });

  try {
    const messages = buildGroqMessagesFromRequest({ history, newMessage, systemInstruction, ... });
    let lastEmit = 0;
    const { text, model } = await streamGroqChat({
      messages,
      signal: abortController.signal,
      onDelta: (fullText) => {
        const now = Date.now();
        if (now - lastEmit > STREAMING_UPDATE_INTERVAL_MS) {
          sendEvent({ type: 'chunk', text: fullText, metadata: [] });
          lastEmit = now;
        }
      },
    });
    recordGroqSuccess();
    sendEvent({ type: 'chunk', text, metadata: [] });
    sendEvent({ type: 'done', text, metadata: [], toolCalls: [], model, route: 'groq' });
    return;
  } catch (groqError) {
    recordGroqFailure(groqError);
    // Prefer original Gemini error for the client when both fail
    throw geminiError;
  }
}
```

### SSE event shapes (align with client)

Existing client already handles:

```ts
{ type: 'chunk', text, metadata? }
{ type: 'done', text, metadata?, toolCalls? }
{ type: 'fallback', reason }
{ type: 'error', error }
```

Extend `reason` to include `'groq_fallback'`. Optional on `done`:

```ts
{ type: 'done', text, metadata: [], toolCalls: [], model: string, route: 'groq' }
```

### Admin overview

Where you already report `geminiConfigured` / key pool snapshot, add:

```ts
groq: getGroqStatusSnapshot()
```

No API key in the payload.

---

## 5. Client wiring

### `services/geminiService.ts`

`StreamFallbackNotice.reason` currently:

```ts
'quota_cooldown' | 'key_rotation' | 'model_fallback' | 'local_fallback'
```

Add:

```ts
| 'groq_fallback'
```

In the SSE parse loop, map `event.type === 'fallback'` + `event.reason === 'groq_fallback'` through `onFallback`.

### `hooks/useChatHandler.ts`

In `handleFallbackNotice`, add a toast/message consistent with existing copy, e.g.:

- `model_fallback` → already handled  
- `local_fallback` → already handled  
- **`groq_fallback` → “Switched to backup model (high load).”** (or match your existing soft tone)

No routing change on the client: the server already completed the stream.

---

## 6. Modes and capabilities

| Mode | Gemini | Groq fallback |
|------|--------|----------------|
| chat | yes | yes (text) |
| fast | yes | yes |
| thinking | yes | yes (no special thinking budget on Groq — plain completion) |
| search | yes + grounding | optional: text-only, **no** search grounding |
| image | yes | no |
| live | yes | no |
| decisions | yes | no |

Document in admin notes: Groq thinking/search quality ≠ Gemini.

---

## 7. Security / privacy

- Key only in server env; never `VITE_` / never client.
- Log redaction: ensure request logger treats `GROQ_API_KEY` like other secrets (header/env patterns already cover `api_key` style names; verify).
- Same system/memory/project context rules as Gemini: if it goes to Gemini today, the same text may go to Groq on fallback — acceptable for single-user private workspace; note it in ops docs if you document providers.
- Do not write Groq responses into share artifacts differently than Gemini responses.

---

## 8. Tests & validation checklist

### Unit
- [ ] `groqClient` configure / default model / cooldown
- [ ] SSE delta parser with mocked fetch
- [ ] Client maps `groq_fallback` notice without throwing

### Integration (manual)
- [ ] No `GROQ_API_KEY` → chat identical to today
- [ ] With key + forced Gemini 429 (or all keys cooled) → SSE `fallback` then Groq chunks → `done`
- [ ] Abort mid-Groq stream cleans up
- [ ] Image / live routes never call Groq
- [ ] Admin shows configured flag without leaking key

### CI
- Existing `npm test` / typecheck / lint must pass with new tests included.

---

## 9. File change list (expected)

| File | Action |
|------|--------|
| `utils/groqClient.ts` | **Create** |
| `utils/groqClient.test.ts` | **Create** |
| `server.ts` | Wire post-Gemini fallback + admin snapshot |
| `services/geminiService.ts` | Extend `StreamFallbackNotice` + parse `groq_fallback` |
| `hooks/useChatHandler.ts` | Toast/copy for `groq_fallback` |
| `.env.example` | Document `GROQ_API_KEY`, `GROQ_MODEL` |
| `render.yaml` | Optional env keys |
| `docs/` or `AGENT.md` | One short paragraph under providers (optional) |

Avoid drive-by refactors of `geminiKeyPool` or local llama routing.

---

## 10. Implementation order

1. `utils/groqClient.ts` + unit tests (no server wire yet).  
2. Extend SSE reason types + client toast (harmless if server never sends it).  
3. Wire `server.ts` chat stream only.  
4. Admin snapshot.  
5. Manual 429 drill on Render staging / local with Gemini keys cooled.  
6. Optional: title / memory extract non-stream helpers using non-stream Groq completion (same module, `stream: false`).

---

## 11. Done definition

- Gemini path unchanged when Groq unset or in cooldown.  
- On Gemini quota/transient exhaustion with Groq configured: user still gets a streamed answer and a soft fallback notice.  
- Keys never leave the server.  
- Tests green; no new paid dependency required (native `fetch` is enough).
