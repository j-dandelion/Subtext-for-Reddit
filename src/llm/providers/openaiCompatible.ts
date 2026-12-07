import { parseSseStream } from '../sse.ts';
import type { DistillRequest, ModelInfo, ProviderAdapter, ProviderConfig, StreamEvent } from '../types';

function normalizeBaseUrl(raw?: string): string {
  const trimmed = (raw || 'https://openrouter.ai/api/v1').trim();
  return trimmed.replace(/\/+$/, '');
}

function parseCustomHeaders(rawJson?: string): Record<string, string> {
  if (!rawJson?.trim()) return {};
  try {
    const parsed = JSON.parse(rawJson) as unknown;
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return {};
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'string') out[k] = v;
    }
    return out;
  } catch {
    return {};
  }
}

export const openaiCompatibleAdapter: ProviderAdapter = {
  id: 'custom',

  async listModels(config: ProviderConfig): Promise<ModelInfo[]> {
    const baseUrl = normalizeBaseUrl(config.baseUrl);
    const headers: Record<string, string> = {
      ...parseCustomHeaders(config.customHeadersJson),
    };
    if (config.apiKey) headers.Authorization = `Bearer ${config.apiKey}`;

    const res = await fetch(`${baseUrl}/models`, { headers });
    if (!res.ok) throw new Error(`Custom /models failed (${res.status})`);
    const json = (await res.json()) as { data?: Array<{ id: string; name?: string }> };
    return (json.data ?? []).map((m) => ({ id: m.id, label: m.name || m.id }));
  },

  async *streamDistill(req: DistillRequest, signal: AbortSignal): AsyncGenerator<StreamEvent> {
    const baseUrl = normalizeBaseUrl(req.config.baseUrl);
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...parseCustomHeaders(req.config.customHeadersJson),
    };
    if (req.config.apiKey) headers.Authorization = `Bearer ${req.config.apiKey}`;

    const userContent: unknown = req.image
      ? [
          {
            type: 'image_url',
            image_url: { url: `data:${req.image.mimeType};base64,${req.image.base64}` },
          },
          { type: 'text', text: req.userPrompt },
        ]
      : req.userPrompt;

    const body: Record<string, unknown> = {
      model: req.model,
      messages: [
        { role: 'system', content: req.systemPrompt },
        { role: 'user', content: userContent },
      ],
      stream: true,
      stream_options: { include_usage: true },
    };

    if (req.reasoningLevel !== 'off') {
      body.reasoning_effort = req.reasoningLevel;
    }

    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal,
    });

    if (!res.ok || !res.body) {
      const errText = await res.text().catch(() => '');
      throw new Error(`Custom API error (${res.status}): ${errText.slice(0, 240)}`);
    }

    for await (const ev of parseSseStream(res.body, signal)) {
      if (!ev.data || ev.data === '[DONE]') continue;
      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(ev.data) as Record<string, unknown>;
      } catch {
        continue;
      }

      const choices = parsed.choices as
        | Array<{ delta?: { content?: string | null; reasoning_content?: string | null } }>
        | undefined;
      const content = choices?.[0]?.delta?.content;
      // Ignore reasoning_content / reasoning fields; emit visible content only
      if (typeof content === 'string' && content.length > 0) {
        yield { type: 'text_delta', delta: content };
      }

      const usage = parsed.usage as Record<string, unknown> | undefined;
      if (usage) {
        const compDetails = usage.completion_tokens_details as Record<string, unknown> | undefined;
        yield {
          type: 'usage',
          usage: {
            inputTokens: Number(usage.prompt_tokens ?? 0),
            outputTokens: Number(usage.completion_tokens ?? 0),
            reasoningTokens: Number(compDetails?.reasoning_tokens ?? 0),
          },
        };
      }
    }
  },
};
