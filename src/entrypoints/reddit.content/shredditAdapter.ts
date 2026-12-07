import { createAuthorAliaser } from '../../llm/promptBuilder';
import type { ContextStub, DistillItem, PagePayload } from '../../llm/types';

export interface ExtractedTarget {
  item: DistillItem;
  domElement: HTMLElement;
}

export interface ExtractedBundle {
  payload: PagePayload;
  targets: Map<string, HTMLElement>;
}

const DELETED_RE = /^\s*\[(deleted|removed)\]\s*$/i;
const NOT_SUBTEXT = ':not(.subtext-node):not(.subtext-peek-return)';
let fallbackUidCounter = 1;

function getStableThingId(el: HTMLElement, prefix: 't3' | 't1'): string {
  const native =
    el.getAttribute('thingid') ||
    el.getAttribute('id') ||
    el.getAttribute('data-thingid');
  if (native) return native;
  if (!el.dataset.subtextUid) {
    el.dataset.subtextUid = `${prefix}_uid_${fallbackUidCounter++}`;
  }
  return el.dataset.subtextUid;
}

function getPostTitleElement(post: HTMLElement): HTMLElement | null {
  return (
    post.querySelector<HTMLElement>(`[slot="title"]${NOT_SUBTEXT}`) ??
    post.querySelector<HTMLElement>(`h1[id^="post-title-"]${NOT_SUBTEXT}`) ??
    post.querySelector<HTMLElement>(`a[slot="title"]${NOT_SUBTEXT}`)
  );
}

function getPostBodyElement(post: HTMLElement): HTMLElement | null {
  return (
    post.querySelector<HTMLElement>(`[slot="text-body"]${NOT_SUBTEXT}`) ??
    post.querySelector<HTMLElement>(`[data-click-id="text"]${NOT_SUBTEXT}`)
  );
}

function getCommentBodyElement(comment: HTMLElement): HTMLElement | null {
  return (
    comment.querySelector<HTMLElement>(`:scope > [slot="comment"]${NOT_SUBTEXT}`) ??
    comment.querySelector<HTMLElement>(`[slot="comment"]${NOT_SUBTEXT}`)
  );
}

const EDIT_MARKER_RE = /(?:^|\n)\s*(?:edit|update)\s*(?:\d*)?\s*[:\-–—]/i;

function serializeInlineMarkdown(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) {
    return node.textContent ?? '';
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return '';
  const el = node as HTMLElement;
  const tag = el.tagName;
  if (tag === 'BR') return ' ';
  const inner = Array.from(el.childNodes).map(serializeInlineMarkdown).join('');
  const trimmed = inner.trim();
  if (!trimmed) return inner;

  if (tag === 'EM' || tag === 'I') return `*${trimmed}*`;
  if (tag === 'STRONG' || tag === 'B') return `**${trimmed}**`;
  if (tag === 'DEL' || tag === 'S' || tag === 'STRIKE') return `~~${trimmed}~~`;
  if (tag === 'SUP') return `^(${trimmed})`;
  return inner;
}

function extractStructuredText(el: HTMLElement): {
  text: string;
  wordCount: number;
  paragraphCount: number;
  hasEdit: boolean;
} {
  const blocks = Array.from(el.querySelectorAll<HTMLElement>('p, blockquote, li'));
  let text = '';
  let paragraphCount = 0;

  if (blocks.length > 0) {
    const lines: string[] = [];
    for (const block of blocks) {
      // Skip <p> nested inside <blockquote> so quoted text is not duplicated
      if (block.tagName === 'P' && block.closest('blockquote')) continue;
      const raw = serializeInlineMarkdown(block).replace(/\s+/g, ' ').trim();
      if (!raw) continue;
      if (block.tagName === 'BLOCKQUOTE') {
        lines.push(`> ${raw}`);
      } else {
        lines.push(raw);
        paragraphCount++;
      }
    }
    text = lines.join('\n').trim();
  }

  if (!text) {
    text = serializeInlineMarkdown(el).replace(/\s+/g, ' ').trim();
    paragraphCount = text ? text.split(/\n{2,}/).filter((p) => p.trim()).length : 0;
  }

  const wordCount = text ? text.split(/\s+/).filter(Boolean).length : 0;
  const hasEdit = EDIT_MARKER_RE.test(text);
  return { text, wordCount, paragraphCount, hasEdit };
}

function getPostImageUrl(post: HTMLElement): string | null {
  const img =
    post.querySelector<HTMLImageElement>('img#post-image') ??
    post.querySelector<HTMLImageElement>('[slot="post-media-container"] img') ??
    post.querySelector<HTMLImageElement>('img[src*="redd.it"]');
  return img?.currentSrc || img?.src || null;
}

function detectCommentRole(comment: HTMLElement, opAuthor?: string): 'OP' | 'MOD' | 'AutoMod' | null {
  const author = (comment.getAttribute('author') ?? '').trim();
  if (author.toLowerCase() === 'automoderator') return 'AutoMod';
  if (comment.hasAttribute('is-op') || (opAuthor && author.toLowerCase() === opAuthor.toLowerCase())) {
    return 'OP';
  }
  const flairText = comment.getAttribute('author-flair') ?? '';
  if (comment.hasAttribute('is-mod') || /\bmod\b/i.test(flairText)) return 'MOD';
  return null;
}

export function isPostDetailPage(pathname: string = window.location.pathname): boolean {
  return /\/r\/[^/]+\/comments\/[^/]+/.test(pathname);
}

export function findShredditPosts(root: ParentNode = document): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>('shreddit-post'));
}

export function findShredditComments(root: ParentNode = document): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>('shreddit-comment'));
}

export interface PostTriggerMount {
  container: HTMLElement;
  placement: 'action' | 'credit';
}

/**
 * Locates the horizontal bottom action row of a `<shreddit-post>` (alongside
 * votes, comments, Repost, Award, Share, Save) inside its open Shadow DOM,
 * falling back to an inline flex row in the credit-bar so the Distill button
 * matches the exact height of neighboring pills (`32px` action bar vs `24px` Join pill).
 */
export function findPostActionBar(post: HTMLElement): PostTriggerMount | null {
  const sr = post.shadowRoot;
  if (sr) {
    // 1. Direct bottom-bar container selectors used by sh.reddit
    const direct = sr.querySelector<HTMLElement>(
      '[data-testid="post-bottom-bar"], .shreddit-post-container [data-testid="action-row"]',
    );
    if (direct) return { container: direct, placement: 'action' };

    // 2. Locate via comments or share button inside the Shadow DOM action strip
    const anchor = sr.querySelector<HTMLElement>(
      'a[data-post-click-location="comments-button"], button[name="comments-action-button"], slot[name="share-button"], faceplate-tracker[noun="share"]',
    );
    if (anchor?.parentElement) {
      return { container: anchor.parentElement, placement: 'action' };
    }
  }

  // 3. Fallback: inline flex row inside credit-bar (24px height to match Reddit's Join pill)
  const creditBar = post.querySelector<HTMLElement>('[slot="credit-bar"]');
  if (creditBar) {
    const inlineRow = creditBar.querySelector<HTMLElement>('span, .flex');
    return { container: inlineRow ?? creditBar, placement: 'credit' };
  }

  return null;
}

/**
 * Locates the inline metadata header row of a `<shreddit-comment>` (next to the
 * commenter's username and timestamp) so `Distill branch` sits inline on the same row.
 */
export function findCommentHeaderRow(comment: HTMLElement): HTMLElement | null {
  const metaSlot = comment.querySelector<HTMLElement>(':scope > [slot="commentMeta"]');
  if (metaSlot) {
    const timeago = metaSlot.querySelector<HTMLElement>('faceplate-timeago, time');
    if (timeago?.parentElement) {
      return timeago.parentElement;
    }
    const flexRow = metaSlot.querySelector<HTMLElement>('.flex, span');
    return flexRow ?? metaSlot;
  }

  const sr = comment.shadowRoot;
  if (sr) {
    const header = sr.querySelector<HTMLElement>('slot[name="commentMeta"]')?.parentElement;
    if (header) return header;
  }

  return comment.querySelector<HTMLElement>(':scope > [slot="actionRow"]');
}

export function extractSinglePost(post: HTMLElement): ExtractedBundle | null {
  const postId = getStableThingId(post, 't3');
  const subreddit = post.getAttribute('subreddit-prefixed-name') || undefined;
  const score = post.getAttribute('score') ?? undefined;
  const postType = post.getAttribute('post-type') ?? 'text';
  const domain = post.getAttribute('domain') ?? null;
  const flair = post.querySelector('shreddit-post-flair')?.textContent?.trim() ?? null;

  const targets = new Map<string, HTMLElement>();
  const items: DistillItem[] = [];

  const titleEl = getPostTitleElement(post);
  const titleText = (titleEl?.textContent || post.getAttribute('post-title') || '').trim();
  if (titleEl && titleText) {
    const id = `${postId}:title`;
    targets.set(id, titleEl);
    items.push({
      id,
      kind: 'post_title',
      author: 'OP',
      role: 'OP',
      subreddit,
      flair,
      score,
      postType,
      domain,
      text: titleText,
    });
  }

  const bodyEl = getPostBodyElement(post);
  if (bodyEl) {
    const bodyStats = extractStructuredText(bodyEl);
    if (bodyStats.text && !DELETED_RE.test(bodyStats.text)) {
      const id = `${postId}:body`;
      targets.set(id, bodyEl);
      items.push({
        id,
        kind: 'post_body',
        parentId: postId,
        author: 'OP',
        role: 'OP',
        subreddit,
        wordCount: bodyStats.wordCount,
        paragraphCount: bodyStats.paragraphCount,
        hasEdit: bodyStats.hasEdit,
        text: bodyStats.text,
      });
    }
  }

  if (items.length === 0) return null;

  return {
    payload: {
      pageType: 'post',
      subreddit,
      flair,
      postType,
      score,
      domain,
      imageUrl: getPostImageUrl(post),
      items,
    },
    targets,
  };
}

export function extractPostAndComments(
  maxComments = 50,
  includeAutoMod = true,
): ExtractedBundle | null {
  const post = document.querySelector<HTMLElement>('shreddit-post');
  if (!post) return null;

  const postBundle = extractSinglePost(post);
  if (!postBundle) return null;

  const opAuthor = post.getAttribute('author') ?? undefined;
  const aliasAuthor = createAuthorAliaser(opAuthor);

  const comments = findShredditComments(document);
  let added = 0;

  for (const comment of comments) {
    if (added >= maxComments) break;
    // Skip collapsed comments so users don't spend tokens on hidden threads
    if (comment.hasAttribute('collapsed')) continue;

    const bodyEl = getCommentBodyElement(comment);
    if (!bodyEl) continue;
    const stats = extractStructuredText(bodyEl);
    if (!stats.text || DELETED_RE.test(stats.text)) continue;

    const role = detectCommentRole(comment, opAuthor);
    if (role === 'AutoMod' && !includeAutoMod) continue;

    const thingId = getStableThingId(comment, 't1');
    if (postBundle.targets.has(thingId)) continue;

    const parentId = comment.getAttribute('parentid') ?? undefined;
    const depth = Number(comment.getAttribute('depth') ?? 0);
    const rawAuthor = comment.getAttribute('author') ?? '';
    const score = comment.getAttribute('score') ?? undefined;

    postBundle.targets.set(thingId, bodyEl);
    postBundle.payload.items.push({
      id: thingId,
      kind: 'comment',
      parentId,
      depth,
      author: aliasAuthor(rawAuthor, role),
      role,
      score,
      wordCount: stats.wordCount,
      paragraphCount: stats.paragraphCount,
      hasEdit: stats.hasEdit,
      text: stats.text,
    });
    added++;
  }

  return postBundle;
}

function collectThreadContextForComment(
  targetComment: HTMLElement,
  options: { maxAncestors?: number; maxChildReplies?: number } = {},
): ContextStub[] {
  const maxAncestors = options.maxAncestors ?? 4;
  const maxChildReplies = options.maxChildReplies ?? 0;

  const post = document.querySelector<HTMLElement>('shreddit-post');
  const opAuthor = post?.getAttribute('author') ?? undefined;
  const aliasAuthor = createAuthorAliaser(opAuthor);
  const contextOnly: ContextStub[] = [];

  if (post) {
    const postId = getStableThingId(post, 't3');
    const title = post.getAttribute('post-title') || getPostTitleElement(post)?.textContent?.trim();
    if (title) {
      contextOnly.push({
        id: `${postId}:title`,
        kind: 'post_title',
        relation: 'post_title',
        author: 'OP',
        text: title,
      });
    }
    const bodyEl = getPostBodyElement(post);
    if (bodyEl) {
      const bodyStats = extractStructuredText(bodyEl);
      if (bodyStats.text && !DELETED_RE.test(bodyStats.text)) {
        contextOnly.push({
          id: `${postId}:body`,
          kind: 'post_body',
          relation: 'post_body',
          author: 'OP',
          text: bodyStats.text,
        });
      }
    }
  }

  // Walk up to maxAncestors parent <shreddit-comment> nodes and order top-down
  const ancestors: HTMLElement[] = [];
  let cursor = targetComment.parentElement?.closest<HTMLElement>('shreddit-comment') ?? null;
  while (cursor && cursor !== targetComment && ancestors.length < maxAncestors) {
    ancestors.push(cursor);
    cursor = cursor.parentElement?.closest<HTMLElement>('shreddit-comment') ?? null;
  }
  ancestors.reverse();

  for (const anc of ancestors) {
    const bodyEl = getCommentBodyElement(anc);
    if (!bodyEl) continue;
    const stats = extractStructuredText(bodyEl);
    if (!stats.text || DELETED_RE.test(stats.text)) continue;
    const role = detectCommentRole(anc, opAuthor);
    contextOnly.push({
      id: getStableThingId(anc, 't1'),
      kind: 'comment',
      relation: 'ancestor',
      author: aliasAuthor(anc.getAttribute('author') ?? '', role),
      text: stats.text,
    });
  }

  // Optionally include 1–2 direct child replies (strong signal for unmarked sarcasm)
  if (maxChildReplies > 0) {
    const directChildren = Array.from(
      targetComment.querySelectorAll<HTMLElement>('shreddit-comment'),
    ).filter(
      (child) =>
        child !== targetComment &&
        child.parentElement?.closest<HTMLElement>('shreddit-comment') === targetComment,
    );

    let addedReplies = 0;
    for (const child of directChildren) {
      if (addedReplies >= maxChildReplies) break;
      if (child.hasAttribute('collapsed')) continue;
      const bodyEl = getCommentBodyElement(child);
      if (!bodyEl) continue;
      const stats = extractStructuredText(bodyEl);
      if (!stats.text || DELETED_RE.test(stats.text)) continue;
      const role = detectCommentRole(child, opAuthor);
      contextOnly.push({
        id: getStableThingId(child, 't1'),
        kind: 'comment',
        relation: 'child_reply',
        author: aliasAuthor(child.getAttribute('author') ?? '', role),
        text: stats.text,
      });
      addedReplies++;
    }
  }

  return contextOnly;
}

/**
 * Extracts full read-only conversational context (post title/body, up to 4 ancestors,
 * and up to 2 direct child replies) for a single comment DOM element.
 */
export function extractSingleCommentContext(targetEl: HTMLElement): ContextStub[] {
  const commentEl = targetEl.closest<HTMLElement>('shreddit-comment');
  if (!commentEl) return [];
  return collectThreadContextForComment(commentEl, {
    maxAncestors: 4,
    maxChildReplies: 2,
  });
}

export function extractCommentBranch(
  rootComment: HTMLElement,
  maxItems = 30,
  includeAutoMod = true,
): ExtractedBundle | null {
  const post = document.querySelector<HTMLElement>('shreddit-post');
  const opAuthor = post?.getAttribute('author') ?? undefined;
  const aliasAuthor = createAuthorAliaser(opAuthor);

  const contextOnly = collectThreadContextForComment(rootComment, {
    maxAncestors: 3,
    maxChildReplies: 0,
  });

  const branchComments = [rootComment, ...findShredditComments(rootComment)];
  const targets = new Map<string, HTMLElement>();
  const items: DistillItem[] = [];

  for (const comment of branchComments) {
    if (items.length >= maxItems) break;
    if (comment !== rootComment && comment.hasAttribute('collapsed')) continue;

    const bodyEl = getCommentBodyElement(comment);
    if (!bodyEl) continue;
    const stats = extractStructuredText(bodyEl);
    if (!stats.text || DELETED_RE.test(stats.text)) continue;

    const role = detectCommentRole(comment, opAuthor);
    if (role === 'AutoMod' && !includeAutoMod) continue;

    const thingId = getStableThingId(comment, 't1');
    if (targets.has(thingId)) continue;

    targets.set(thingId, bodyEl);
    items.push({
      id: thingId,
      kind: 'comment',
      parentId: comment.getAttribute('parentid') ?? undefined,
      depth: Number(comment.getAttribute('depth') ?? 0),
      author: aliasAuthor(comment.getAttribute('author') ?? '', role),
      role,
      score: comment.getAttribute('score') ?? undefined,
      wordCount: stats.wordCount,
      paragraphCount: stats.paragraphCount,
      hasEdit: stats.hasEdit,
      text: stats.text,
    });
  }

  if (items.length === 0) return null;

  return {
    payload: {
      pageType: 'branch',
      subreddit: post?.getAttribute('subreddit-prefixed-name') ?? undefined,
      contextOnly,
      items,
    },
    targets,
  };
}

export function extractVisibleFeedPosts(maxFeedBatch = 20): ExtractedBundle | null {
  const posts = findShredditPosts(document);
  const targets = new Map<string, HTMLElement>();
  const items: DistillItem[] = [];

  for (const post of posts) {
    if (items.length >= maxFeedBatch) break;
    const titleEl = getPostTitleElement(post);
    if (!titleEl || titleEl.dataset.subtextPatched === 'true') continue;

    const rect = post.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) continue;

    const postId = getStableThingId(post, 't3');
    const titleText = (titleEl.textContent || post.getAttribute('post-title') || '').trim();
    if (!titleText) continue;

    const id = `${postId}:title`;
    if (targets.has(id)) continue;

    targets.set(id, titleEl);
    items.push({
      id,
      kind: 'post_title',
      author: 'OP',
      role: 'OP',
      subreddit: post.getAttribute('subreddit-prefixed-name') ?? undefined,
      flair: post.querySelector('shreddit-post-flair')?.textContent?.trim() ?? null,
      score: post.getAttribute('score') ?? undefined,
      postType: post.getAttribute('post-type') ?? 'text',
      domain: post.getAttribute('domain') ?? null,
      text: titleText,
    });
  }

  if (items.length === 0) return null;

  return {
    payload: {
      pageType: 'feed',
      items,
    },
    targets,
  };
}
