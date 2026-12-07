import { parseSseStream } from '../sse.ts';
import type {
  DistillRequest,
  ModelInfo,
  ProviderAdapter,
  ProviderConfig,
  ReasoningLevel,
  StreamEvent,
} from '../types';

const THINKING_BUDGETS: Record<Exclude<ReasoningLevel, 'off'>, number> = {
  low: 1024,
  medium: 4096,
  high: 10240,
};

export const anthropicAdapter: ProviderAdapter = {
  id: 'anthropic',

  async listModels(config: ProviderConfig): Promise<ModelInfo[]> {
    const res = await fetch('https://api.anthropic.com/v1/models', {
      headers: {
        'x-api-key': config.apiKey,
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true',
      },
    });
    if (!res.ok) throw new Error(`Anthropic /models failed (${res.status})`);
    const json = (await res.json()) as { data?: Array<{ id: string; display_name?: string }> };
    return (json.data ?? []).map((m) => ({ id: m.id, label: m.display_name || m.id }));
  },

  async *streamDistill(req: DistillRequest, signal: AbortSignal): AsyncGenerator<StreamEvent> {
    const content: Array<Record<string, unknown>> = [];
    if (req.image) {
      content.push({
        type: 'image',
        source: {
          type: 'base64',
          media_type: req.image.mimeType,
          data: req.image.base64,
        },
      });
    }
    content.push({ type: 'text', text: req.userPrompt });

    const budget = req.reasoningLevel === 'off' ? 0 : THINKING_BUDGETS[req.reasoningLevel];
    const body: Record<string, unknown> = {
      model: req.model,
      max_tokens: budget > 0 ? budget + 2048 : 2048,
      system: req.systemPrompt,
      messages: [{ role: 'user', content }],
      stream: true,
    };

    if (budget > 0) {
      body.thinking = { type: 'enabled', budget_tokens: budget };
    }

    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': req.config.apiKey,
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true',
      },
      body: JSON.stringify(body),
      signal,
    });

    if (!res.ok || !res.body) {
      const errText = await res.text().catch(() => '');
      throw new Error(`Anthropic API error (${res.status}): ${errText.slice(0, 240)}`);
    }

    let inputTokens = 0;
    let outputTokens = 0;

    for await (const ev of parseSseStream(res.body, signal)) {
      if (!ev.data) continue;
      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(ev.data) as Record<string, unknown>;
      } catch {
        continue;
      }

      if (parsed.type === 'message_start') {
        const msg = parsed.message as Record<string, unknown> | undefined;
        const usage = msg?.usage as Record<string, unknown> | undefined;
        if (usage?.input_tokens) inputTokens = Number(usage.input_tokens);
      } else if (parsed.type === 'content_block_delta') {
        const delta = parsed.delta as Record<string, unknown> | undefined;
        // Strictly ignore thinking_delta; only emit visible text_delta
        if (delta?.type === 'text_delta' && typeof delta.text === 'string') {
          yield { type: 'text_delta', delta: delta.text };
        }
      } else if (parsed.type === 'message_delta') {
        const usage = parsed.usage as Record<string, unknown> | undefined;
        if (usage?.output_tokens) outputTokens = Number(usage.output_tokens);
      }
    }

    if (inputTokens > 0 || outputTokens > 0) {
      yield {
        type: 'usage',
        usage: { inputTokens, outputTokens, reasoningTokens: 0 },
      };
    }
  },
};
