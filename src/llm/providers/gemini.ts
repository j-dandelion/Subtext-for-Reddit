import { parseSseStream } from '../sse.ts';
import type {
  DistillRequest,
  ModelInfo,
  ProviderAdapter,
  ProviderConfig,
  ReasoningLevel,
  StreamEvent,
} from '../types';

const GEMINI_THINKING_BUDGETS: Record<ReasoningLevel, number> = {
  off: 0,
  low: 1024,
  medium: 4096,
  high: 10240,
};

export const geminiAdapter: ProviderAdapter = {
  id: 'gemini',

  async listModels(config: ProviderConfig): Promise<ModelInfo[]> {
    const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models', {
      headers: { 'x-goog-api-key': config.apiKey },
    });
    if (!res.ok) throw new Error(`Gemini /models failed (${res.status})`);
    const json = (await res.json()) as {
      models?: Array<{ name: string; displayName?: string; supportedGenerationMethods?: string[] }>;
    };
    return (json.models ?? [])
      .filter((m) => m.supportedGenerationMethods?.includes('generateContent'))
      .map((m) => {
        const id = m.name.replace(/^models\//, '');
        return { id, label: m.displayName || id };
      });
  },

  async *streamDistill(req: DistillRequest, signal: AbortSignal): AsyncGenerator<StreamEvent> {
    const parts: Array<Record<string, unknown>> = [];
    if (req.image) {
      parts.push({
        inlineData: {
          mimeType: req.image.mimeType,
          data: req.image.base64,
        },
      });
    }
    parts.push({ text: req.userPrompt });

    const body: Record<string, unknown> = {
      systemInstruction: { parts: [{ text: req.systemPrompt }] },
      contents: [{ role: 'user', parts }],
      generationConfig: {
        thinkingConfig: {
          thinkingBudget: GEMINI_THINKING_BUDGETS[req.reasoningLevel],
        },
      },
    };

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      req.model,
    )}:streamGenerateContent?alt=sse`;

    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': req.config.apiKey,
      },
      body: JSON.stringify(body),
      signal,
    });

    if (!res.ok || !res.body) {
      const errText = await res.text().catch(() => '');
      throw new Error(`Gemini API error (${res.status}): ${errText.slice(0, 240)}`);
    }

    let lastUsage: { inputTokens: number; outputTokens: number; reasoningTokens: number } | null =
      null;

    for await (const ev of parseSseStream(res.body, signal)) {
      if (!ev.data) continue;
      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(ev.data) as Record<string, unknown>;
      } catch {
        continue;
      }

      const candidates = parsed.candidates as
        | Array<{ content?: { parts?: Array<{ text?: string; thought?: boolean }> } }>
        | undefined;
      const outParts = candidates?.[0]?.content?.parts ?? [];
      for (const part of outParts) {
        if (part.thought) continue;
        if (typeof part.text === 'string' && part.text.length > 0) {
          yield { type: 'text_delta', delta: part.text };
        }
      }

      const usageMeta = parsed.usageMetadata as Record<string, unknown> | undefined;
      if (usageMeta) {
        lastUsage = {
          inputTokens: Number(usageMeta.promptTokenCount ?? 0),
          outputTokens: Number(usageMeta.candidatesTokenCount ?? 0),
          reasoningTokens: Number(usageMeta.thoughtsTokenCount ?? 0),
        };
      }
    }

    if (lastUsage) {
      yield { type: 'usage', usage: lastUsage };
    }
  },
};
