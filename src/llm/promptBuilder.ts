import type { ContextStub, DistillItem, PagePayload } from './types';

export interface BuiltPrompt {
  userPrompt: string;
  expectedIds: string[];
}

export function truncateText(text: string, maxChars: number): string {
  const normalized = text.replace(/\r\n/g, '\n').trim();
  if (normalized.length <= maxChars) return normalized;
  return `${normalized.slice(0, Math.max(0, maxChars - 1)).trimEnd()}…`;
}

/**
 * Maps raw Reddit usernames to compact per-thread aliases (OP, MOD, AutoMod, u1, u2...)
 * to save tokens and avoid sending raw handles unnecessarily.
 */
export function createAuthorAliaser(opUsername?: string) {
  const map = new Map<string, string>();
  let nextIdx = 1;

  return (rawAuthor: string, role?: 'OP' | 'MOD' | 'AutoMod' | null): string => {
    const clean = rawAuthor.replace(/^u\//i, '').trim();
    if (role === 'AutoMod' || clean.toLowerCase() === 'automoderator') return 'AutoMod';
    if (role === 'OP' || (opUsername && clean && clean.toLowerCase() === opUsername.toLowerCase())) {
      return 'OP';
    }
    if (role === 'MOD') return 'MOD';
    if (!clean) return 'u?';

    const key = clean.toLowerCase();
    const existing = map.get(key);
    if (existing) return existing;
    const alias = `u${nextIdx++}`;
    map.set(key, alias);
    return alias;
  };
}

export function buildUserPrompt(
  payload: PagePayload,
  targetItems: DistillItem[],
  options: { maxItemChars: number; contextOnly?: ContextStub[]; hasImage?: boolean },
): BuiltPrompt {
  const expectedIds = targetItems.map((i) => i.id);
  const contextOnly = options.contextOnly ?? payload.contextOnly ?? [];

  const structured: Record<string, unknown> = {
    pageType: payload.pageType,
    subreddit: payload.subreddit ?? null,
    flair: payload.flair ?? null,
    postType: payload.postType ?? null,
    score: payload.score ?? null,
    age: payload.age ?? null,
    domain: payload.domain ?? null,
    hasImage: Boolean(options.hasImage),
  };

  if (contextOnly.length > 0) {
    structured.context_only = contextOnly.map((c) => ({
      id: c.id,
      kind: c.kind,
      ...(c.relation ? { relation: c.relation } : {}),
      author: c.author,
      text: truncateText(
        c.text,
        c.relation === 'child_reply'
          ? Math.min(options.maxItemChars, 180)
          : Math.min(options.maxItemChars, 360),
      ),
    }));
  }

  structured.targets = targetItems.map((item) => ({
    id: item.id,
    kind: item.kind,
    ...(item.subreddit ? { subreddit: item.subreddit } : {}),
    ...(item.flair ? { flair: item.flair } : {}),
    ...(item.parentId ? { parentId: item.parentId } : {}),
    ...(typeof item.depth === 'number' ? { depth: item.depth } : {}),
    author: item.author,
    ...(item.role ? { role: item.role } : {}),
    ...(item.score !== undefined ? { score: item.score } : {}),
    ...(item.age ? { age: item.age } : {}),
    ...(item.domain ? { domain: item.domain } : {}),
    ...(item.wordCount && item.wordCount >= 40 ? { words: item.wordCount } : {}),
    ...(item.paragraphCount && item.paragraphCount > 1 ? { paragraphs: item.paragraphCount } : {}),
    ...(item.hasEdit ? { hasEdit: true } : {}),
    text: truncateText(item.text, options.maxItemChars),
  }));

  const instructions = [
    'Distill EVERY item in "targets" into one crisp sentence/phrase blending the literal point with the candid subtext (normal sentence case).',
    'Detect unmarked sarcasm using *italics*, ~~strikethrough~~, ^superscript, exaggeration, subreddit tone, and any child_reply reactions.',
    'Vary sentence openings across items; never start with thread-position or generic labels ("Top commenter", "Parent commenter", "Child reply", "User", "Someone").',
    contextOnly.length > 0
      ? 'Use "context_only" strictly for background understanding—DO NOT emit output lines for context_only IDs.'
      : null,
    'Output ONLY raw NDJSON lines: {"id":"<target_id>","text":"<distilled_line>"} in order.',
  ]
    .filter(Boolean)
    .join('\n');

  return {
    userPrompt: `${instructions}\n\n${JSON.stringify(structured)}`,
    expectedIds,
  };
}
