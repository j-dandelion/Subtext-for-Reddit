import { parseSseStream } from '../sse.ts';
import type { DistillRequest, ModelInfo, ProviderAdapter, ProviderConfig, StreamEvent } from '../types';

export const openaiAdapter: ProviderAdapter = {
  id: 'openai',

  async listModels(config: ProviderConfig): Promise<ModelInfo[]> {
    const res = await fetch('https://api.openai.com/v1/models', {
      headers: { Authorization: `Bearer ${config.apiKey}` },
    });
    if (!res.ok) throw new Error(`OpenAI /models failed (${res.status})`);
    const json = (await res.json()) as { data?: Array<{ id: string }> };
    return (json.data ?? [])
      .map((m) => ({ id: m.id, label: m.id }))
      .sort((a, b) => a.id.localeCompare(b.id));
  },

  async *streamDistill(req: DistillRequest, signal: AbortSignal): AsyncGenerator<StreamEvent> {
    const userContent: Array<Record<string, unknown>> = [];
    if (req.image) {
      userContent.push({
        type: 'input_image',
        image_url: `data:${req.image.mimeType};base64,${req.image.base64}`,
      });
    }
    userContent.push({ type: 'input_text', text: req.userPrompt });

    const body: Record<string, unknown> = {
      model: req.model,
      instructions: req.systemPrompt,
      input: [{ role: 'user', content: userContent }],
      stream: true,
    };

    if (req.reasoningLevel !== 'off') {
      body.reasoning = { effort: req.reasoningLevel };
    }

    const res = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${req.config.apiKey}`,
      },
      body: JSON.stringify(body),
      signal,
    });

    if (!res.ok || !res.body) {
      const errText = await res.text().catch(() => '');
      throw new Error(`OpenAI API error (${res.status}): ${errText.slice(0, 240)}`);
    }

    for await (const ev of parseSseStream(res.body, signal)) {
      if (!ev.data || ev.data === '[DONE]') continue;
      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(ev.data) as Record<string, unknown>;
      } catch {
        continue;
      }

      if (parsed.type === 'response.output_text.delta' && typeof parsed.delta === 'string') {
        yield { type: 'text_delta', delta: parsed.delta };
      } else if (parsed.type === 'response.completed') {
        const resp = parsed.response as Record<string, unknown> | undefined;
        const usage = resp?.usage as Record<string, unknown> | undefined;
        if (usage) {
          const outDetails = usage.output_tokens_details as Record<string, unknown> | undefined;
          yield {
            type: 'usage',
            usage: {
              inputTokens: Number(usage.input_tokens ?? 0),
              outputTokens: Number(usage.output_tokens ?? 0),
              reasoningTokens: Number(outDetails?.reasoning_tokens ?? 0),
            },
          };
        }
      }
    }
  },
};
