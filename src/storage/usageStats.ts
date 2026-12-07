import type { TokenUsageBucket, UsageDelta } from '../llm/types';
import { EMPTY_USAGE } from './settings';

const SESSION_USAGE_KEY = 'subtext:usage:session';
const LIFETIME_USAGE_KEY = 'subtext:usage:lifetime';

export async function recordUsage(delta: {
  usage?: UsageDelta;
  requests?: number;
  itemsDistilled?: number;
  cacheHits?: number;
}): Promise<void> {
  const stored = await browser.storage.local.get([SESSION_USAGE_KEY, LIFETIME_USAGE_KEY]);
  const session: TokenUsageBucket = {
    ...EMPTY_USAGE,
    ...((stored[SESSION_USAGE_KEY] as Partial<TokenUsageBucket> | undefined) ?? {}),
  };
  const lifetime: TokenUsageBucket = {
    ...EMPTY_USAGE,
    ...((stored[LIFETIME_USAGE_KEY] as Partial<TokenUsageBucket> | undefined) ?? {}),
  };

  const apply = (bucket: TokenUsageBucket): TokenUsageBucket => ({
    inputTokens: bucket.inputTokens + (delta.usage?.inputTokens ?? 0),
    outputTokens: bucket.outputTokens + (delta.usage?.outputTokens ?? 0),
    reasoningTokens: bucket.reasoningTokens + (delta.usage?.reasoningTokens ?? 0),
    requests: bucket.requests + (delta.requests ?? 0),
    itemsDistilled: bucket.itemsDistilled + (delta.itemsDistilled ?? 0),
    cacheHits: bucket.cacheHits + (delta.cacheHits ?? 0),
  });

  await browser.storage.local.set({
    [SESSION_USAGE_KEY]: apply(session),
    [LIFETIME_USAGE_KEY]: apply(lifetime),
  });
}
