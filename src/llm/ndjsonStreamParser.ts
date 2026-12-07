export interface ParsedDistillLine {
  id: string;
  text: string;
}

const FENCE_RE = /^```[a-zA-Z0-9_-]*$/;

/**
 * Incremental tolerant NDJSON parser for streaming LLM distillation outputs.
 * - Ignores blank lines and markdown code fences
 * - Filters strictly to `expectedIds` (ignoring hallucinated or context_only IDs)
 * - Deduplicates already-emitted IDs
 * - Applies a defensive regex fallback if a JSON line is slightly malformed
 */
export class NdjsonStreamParser {
  private buffer = '';
  private readonly expectedIds: Set<string>;
  private readonly receivedIds = new Set<string>();

  constructor(expectedIds: Iterable<string>) {
    this.expectedIds = new Set(expectedIds);
  }

  push(chunk: string): ParsedDistillLine[] {
    if (!chunk) return [];
    this.buffer += chunk;
    const results: ParsedDistillLine[] = [];

    let nlIdx = this.buffer.indexOf('\n');
    while (nlIdx !== -1) {
      const line = this.buffer.slice(0, nlIdx);
      this.buffer = this.buffer.slice(nlIdx + 1);
      const parsed = this.parseLine(line);
      if (parsed) results.push(parsed);
      nlIdx = this.buffer.indexOf('\n');
    }
    return results;
  }

  flush(): ParsedDistillLine[] {
    if (!this.buffer.trim()) {
      this.buffer = '';
      return [];
    }
    const line = this.buffer;
    this.buffer = '';
    const parsed = this.parseLine(line);
    return parsed ? [parsed] : [];
  }

  getMissingIds(): string[] {
    const missing: string[] = [];
    for (const id of this.expectedIds) {
      if (!this.receivedIds.has(id)) missing.push(id);
    }
    return missing;
  }

  getReceivedCount(): number {
    return this.receivedIds.size;
  }

  private parseLine(rawLine: string): ParsedDistillLine | null {
    const trimmed = rawLine.trim();
    if (!trimmed || FENCE_RE.test(trimmed)) return null;

    // 1. Primary JSON.parse path
    let candidate = this.tryJsonParse(trimmed);

    // 2. Fallback: extract first {...} object if model prepended/appended noise
    if (!candidate) {
      const firstBrace = trimmed.indexOf('{');
      const lastBrace = trimmed.lastIndexOf('}');
      if (firstBrace !== -1 && lastBrace > firstBrace) {
        candidate = this.tryJsonParse(trimmed.slice(firstBrace, lastBrace + 1));
      }
    }

    // 3. Defensive regex fallback for malformed JSON containing a known expectedId
    if (!candidate) {
      candidate = this.tryRegexFallback(trimmed);
    }

    if (!candidate) return null;
    if (!this.expectedIds.has(candidate.id)) return null;
    if (this.receivedIds.has(candidate.id)) return null;

    const cleanText = candidate.text.replace(/\s+/g, ' ').trim();
    if (!cleanText) return null;

    this.receivedIds.add(candidate.id);
    return { id: candidate.id, text: cleanText };
  }

  private tryJsonParse(str: string): ParsedDistillLine | null {
    try {
      const obj = JSON.parse(str) as unknown;
      if (
        typeof obj === 'object' &&
        obj !== null &&
        typeof (obj as Record<string, unknown>).id === 'string' &&
        typeof (obj as Record<string, unknown>).text === 'string'
      ) {
        return {
          id: (obj as { id: string }).id,
          text: (obj as { text: string }).text,
        };
      }
    } catch {
      // fall through
    }
    return null;
  }

  private tryRegexFallback(line: string): ParsedDistillLine | null {
    const idMatch = line.match(/"id"\s*:\s*"([^"]+)"/);
    if (!idMatch || !this.expectedIds.has(idMatch[1])) return null;

    const textMatch = line.match(/"text"\s*:\s*"((?:[^"\\]|\\.)*)"/);
    if (!textMatch) return null;

    const unescaped = textMatch[1]
      .replace(/\\"/g, '"')
      .replace(/\\n/g, ' ')
      .replace(/\\\\/g, '\\');
    return { id: idMatch[1], text: unescaped };
  }
}
