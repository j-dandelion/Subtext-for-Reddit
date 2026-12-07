import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { anthropicAdapter } from '../src/llm/providers/anthropic.ts';
import { geminiAdapter } from '../src/llm/providers/gemini.ts';
import { openaiAdapter } from '../src/llm/providers/openai.ts';
import { openaiCompatibleAdapter } from '../src/llm/providers/openaiCompatible.ts';
import type { DistillRequest, StreamEvent } from '../src/llm/types.ts';

function sseResponse(frames: string[]): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const f of frames) controller.enqueue(encoder.encode(f));
      controller.close();
    },
  });
  return new Response(stream, {
    status: 200,
    headers: { 'Content-Type': 'text/event-stream' },
  });
}

async function collect(gen: AsyncGenerator<StreamEvent>): Promise<StreamEvent[]> {
  const out: StreamEvent[] = [];
  for await (const ev of gen) out.push(ev);
  return out;
}

const baseReq: Omit<DistillRequest, 'provider'> = {
  config: { apiKey: 'test-key', model: 'test-model', customModelId: '' },
  model: 'test-model',
  reasoningLevel: 'low',
  systemPrompt: 'sys',
  userPrompt: 'usr',
};

describe('Provider SSE Adapters', () => {
  it('OpenAI adapter streams output_text deltas and extracts reasoning usage', async () => {
    const origFetch = globalThis.fetch;
    globalThis.fetch = async () =>
      sseResponse([
        'data: {"type":"response.output_text.delta","delta":"{\\"id\\":\\"t1\\",\\"text\\":\\"ok\\"}\\n"}\n\n',
        'data: {"type":"response.completed","response":{"usage":{"input_tokens":120,"output_tokens":30,"output_tokens_details":{"reasoning_tokens":12}}}}\n\n',
      ]);
    try {
      const events = await collect(
        openaiAdapter.streamDistill({ ...baseReq, provider: 'openai' }, new AbortController().signal),
      );
      assert.equal(events.length, 2);
      assert.equal(events[0].type, 'text_delta');
      assert.deepEqual(events[1], {
        type: 'usage',
        usage: { inputTokens: 120, outputTokens: 30, reasoningTokens: 12 },
      });
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('Anthropic adapter filters out thinking_delta and keeps text_delta', async () => {
    const origFetch = globalThis.fetch;
    globalThis.fetch = async () =>
      sseResponse([
        'data: {"type":"message_start","message":{"usage":{"input_tokens":90}}}\n\n',
        'data: {"type":"content_block_delta","delta":{"type":"thinking_delta","thinking":"secret chain of thought"}}\n\n',
        'data: {"type":"content_block_delta","delta":{"type":"text_delta","text":"visible line"}}\n\n',
        'data: {"type":"message_delta","usage":{"output_tokens":15}}\n\n',
      ]);
    try {
      const events = await collect(
        anthropicAdapter.streamDistill(
          { ...baseReq, provider: 'anthropic' },
          new AbortController().signal,
        ),
      );
      assert.deepEqual(events, [
        { type: 'text_delta', delta: 'visible line' },
        { type: 'usage', usage: { inputTokens: 90, outputTokens: 15, reasoningTokens: 0 } },
      ]);
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('Gemini adapter filters out thought:true parts and reports usageMetadata', async () => {
    const origFetch = globalThis.fetch;
    globalThis.fetch = async () =>
      sseResponse([
        'data: {"candidates":[{"content":{"parts":[{"text":"internal thought","thought":true},{"text":"clean output"}]}}],"usageMetadata":{"promptTokenCount":80,"candidatesTokenCount":20,"thoughtsTokenCount":14}}\n\n',
      ]);
    try {
      const events = await collect(
        geminiAdapter.streamDistill({ ...baseReq, provider: 'gemini' }, new AbortController().signal),
      );
      assert.deepEqual(events, [
        { type: 'text_delta', delta: 'clean output' },
        { type: 'usage', usage: { inputTokens: 80, outputTokens: 20, reasoningTokens: 14 } },
      ]);
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('OpenAI-compatible adapter ignores reasoning_content and emits content deltas', async () => {
    const origFetch = globalThis.fetch;
    globalThis.fetch = async () =>
      sseResponse([
        'data: {"choices":[{"delta":{"reasoning_content":"hidden"}}]}\n\n',
        'data: {"choices":[{"delta":{"content":"hello"}}]}\n\n',
        'data: {"choices":[],"usage":{"prompt_tokens":50,"completion_tokens":10}}\n\n',
        'data: [DONE]\n\n',
      ]);
    try {
      const events = await collect(
        openaiCompatibleAdapter.streamDistill(
          { ...baseReq, provider: 'custom' },
          new AbortController().signal,
        ),
      );
      assert.deepEqual(events, [
        { type: 'text_delta', delta: 'hello' },
        { type: 'usage', usage: { inputTokens: 50, outputTokens: 10, reasoningTokens: 0 } },
      ]);
    } finally {
      globalThis.fetch = origFetch;
    }
  });
});
