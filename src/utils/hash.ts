/**
 * Computes a lowercase hex SHA-256 digest using Web Crypto API
 * (available in MV3 service workers, content scripts, and Node 22).
 */
export async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function buildDistillCacheKey(parts: {
  thingId: string;
  contentHash: string;
  modelId: string;
  reasoningLevel: string;
  promptHash: string;
  imageFlag: boolean;
}): Promise<string> {
  const raw = [
    parts.thingId,
    parts.contentHash,
    parts.modelId,
    parts.reasoningLevel,
    parts.promptHash,
    parts.imageFlag ? '1' : '0',
  ].join('|');
  return sha256Hex(raw);
}
