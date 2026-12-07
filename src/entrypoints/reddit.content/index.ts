import type { PortServerMessage } from '../../llm/types';
import { loadThemeSettings, onThemeSettingsChanged } from '../../storage/settings';
import { applyThemeTokensToElement, detectHostPolarity } from '../../theme/tokens';
import type { ThemeSettings } from '../../theme/types';
import {
  ensureBaseStylesheet,
  markPending,
  patchDistilledItem,
  revertPending,
} from './domPatcher';
import {
  extractCommentBranch,
  extractPostAndComments,
  extractSinglePost,
  extractVisibleFeedPosts,
  findCommentHeaderRow,
  findPostActionBar,
  findShredditComments,
  findShredditPosts,
  isPostDetailPage,
} from './shredditAdapter';
import type { ExtractedBundle } from './shredditAdapter';
import { createFloatingPill, createTriggerPill } from './ui/controls';

export default defineContentScript({
  matches: ['https://www.reddit.com/*', 'https://sh.reddit.com/*'],
  runAt: 'document_idle',

  async main(ctx) {
    ensureBaseStylesheet();
    let currentTheme: ThemeSettings = await loadThemeSettings();
    let activePort: ReturnType<typeof browser.runtime.connect> | null = null;
    let activeJobId: string | null = null;
    let distilledCount = 0;

    const getMode = (): 'distilled' | 'original' =>
      document.documentElement.dataset.subtextMode === 'original' ? 'original' : 'distilled';

    const syncTheme = (): void => {
      applyThemeTokensToElement(document.documentElement, currentTheme, detectHostPolarity());
    };

    if (!document.documentElement.dataset.subtextMode) {
      document.documentElement.dataset.subtextMode = 'distilled';
    }
    syncTheme();

    const pill = createFloatingPill({
      initialPosition: currentTheme.pillPosition,
      onToggleGlobal: () => toggleGlobalMode(),
      onCancel: () => cancelActiveJob(),
      onDistillVisible: () => {
        const bundle = isPostDetailPage()
          ? extractPostAndComments()
          : extractVisibleFeedPosts();
        if (bundle) startJob(bundle, false);
      },
    });

    const toggleGlobalMode = (): 'distilled' | 'original' => {
      const next = getMode() === 'original' ? 'distilled' : 'original';
      document.documentElement.dataset.subtextMode = next;
      pill.setIdle(distilledCount, next);
      return next;
    };

    const cancelActiveJob = (): void => {
      if (activePort && activeJobId) {
        try {
          activePort.postMessage({ type: 'CANCEL_JOB', jobId: activeJobId });
        } catch {
          // ignore
        }
        activePort.disconnect();
      }
      activePort = null;
      activeJobId = null;
      pill.setIdle(distilledCount, getMode());
    };

    const createSingleItemBundle = (
      source: ExtractedBundle,
      itemId: string,
    ): ExtractedBundle | null => {
      const targetItem = source.payload.items.find((i) => i.id === itemId);
      const targetEl = source.targets.get(itemId);
      if (!targetItem || !targetEl) return null;

      const contextOnly = [...(source.payload.contextOnly ?? [])];
      if (targetItem.kind !== 'post_title') {
        const titleItem = source.payload.items.find((i) => i.kind === 'post_title');
        if (titleItem && !contextOnly.some((c) => c.id === titleItem.id)) {
          contextOnly.push({
            id: titleItem.id,
            kind: titleItem.kind,
            author: titleItem.author,
            text: titleItem.text,
          });
        }
      }
      if (targetItem.kind === 'comment' && targetItem.parentId) {
        const parentItem = source.payload.items.find((i) => i.id === targetItem.parentId);
        if (parentItem && !contextOnly.some((c) => c.id === parentItem.id)) {
          contextOnly.push({
            id: parentItem.id,
            kind: parentItem.kind,
            author: parentItem.author,
            text: parentItem.text,
          });
        }
      }

      return {
        payload: {
          pageType: targetItem.kind === 'comment' ? 'branch' : source.payload.pageType,
          subreddit: source.payload.subreddit,
          flair: source.payload.flair,
          postType: source.payload.postType,
          score: source.payload.score,
          age: source.payload.age,
          domain: source.payload.domain,
          imageUrl: targetItem.kind === 'comment' ? null : source.payload.imageUrl,
          contextOnly,
          items: [targetItem],
        },
        targets: new Map([[itemId, targetEl]]),
      };
    };

    const startJob = (bundle: ExtractedBundle, bypassCache: boolean): void => {
      cancelActiveJob();
      const jobId = `job_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      activeJobId = jobId;

      for (const [id, el] of bundle.targets.entries()) {
        markPending(el, id);
      }

      const port = browser.runtime.connect({ name: 'distill-stream' });
      activePort = port;
      pill.setProgress(0, bundle.payload.items.length);

      const applyResult = (id: string, text: string): void => {
        const el = bundle.targets.get(id);
        if (!el) return;
        const wasPatched = el.dataset.subtextPatched === 'true';
        patchDistilledItem(el, id, text, currentTheme, () => {
          const single = createSingleItemBundle(bundle, id);
          if (single) startJob(single, true);
        });
        if (!wasPatched) distilledCount++;
      };

      port.onMessage.addListener((raw: unknown) => {
        const msg = raw as PortServerMessage;
        if (msg.jobId !== jobId) return;

        if (msg.type === 'CACHE_HITS') {
          for (const hit of msg.items) {
            applyResult(hit.id, hit.text);
          }
        } else if (msg.type === 'ITEM_RESULT') {
          applyResult(msg.id, msg.text);
        } else if (msg.type === 'BATCH_PROGRESS') {
          pill.setProgress(msg.completed, msg.total);
        } else if (msg.type === 'JOB_DONE') {
          for (const missingId of msg.missingIds) {
            const el = bundle.targets.get(missingId);
            if (el) revertPending(el, missingId);
          }
          activePort = null;
          activeJobId = null;
          pill.setIdle(distilledCount, getMode());
          port.disconnect();
        } else if (msg.type === 'JOB_ERROR') {
          for (const [id, el] of bundle.targets.entries()) revertPending(el, id);
          activePort = null;
          activeJobId = null;
          pill.setError(msg.message);
          port.disconnect();
        }
      });

      port.postMessage({
        type: 'START_JOB',
        jobId,
        payload: bundle.payload,
        bypassCache,
      });
    };

    // Attach unobtrusive manual trigger buttons inline in the post & comment action bars
    const attachTriggers = (): void => {
      for (const post of findShredditPosts(document)) {
        if (post.dataset.subtextBtnAttached === 'true') continue;
        const mount = findPostActionBar(post);
        if (!mount) continue;
        post.dataset.subtextBtnAttached = 'true';

        const label = isPostDetailPage() ? 'Distill thread' : 'Distill';
        const btn = createTriggerPill(
          label,
          (ev) => {
            const bundle = isPostDetailPage()
              ? extractPostAndComments()
              : extractSinglePost(post);
            if (bundle) startJob(bundle, ev.shiftKey);
          },
          mount.placement,
        );
        mount.container.appendChild(btn);
      }

      if (isPostDetailPage()) {
        for (const comment of findShredditComments(document)) {
          if (comment.dataset.subtextBtnAttached === 'true') continue;
          const headerRow = findCommentHeaderRow(comment);
          if (!headerRow) continue;
          comment.dataset.subtextBtnAttached = 'true';

          const btn = createTriggerPill(
            'Distill branch',
            (ev) => {
              const bundle = extractCommentBranch(comment);
              if (bundle) startJob(bundle, ev.shiftKey);
            },
            'credit',
          );
          headerRow.appendChild(btn);
        }
      }
    };

    attachTriggers();

    const domObserver = new MutationObserver(() => attachTriggers());
    domObserver.observe(document.body, { childList: true, subtree: true });

    const unsubscribeTheme = onThemeSettingsChanged((nextTheme) => {
      currentTheme = nextTheme;
      syncTheme();
      pill.setPosition(nextTheme.pillPosition);
    });

    const polarityObserver = new MutationObserver(() => {
      if (currentTheme.polarity === 'auto') syncTheme();
    });
    polarityObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class', 'data-theme'],
    });

    const messageListener = (
      message: unknown,
      _sender: unknown,
      sendResponse: (response?: unknown) => void,
    ): boolean | void => {
      if (typeof message !== 'object' || message === null || !('type' in message)) return;
      const msg = message as { type: string };
      if (msg.type === 'SUBTEXT_TOGGLE_GLOBAL') {
        sendResponse({ mode: toggleGlobalMode() });
        return true;
      }
      if (msg.type === 'SUBTEXT_GET_MODE') {
        sendResponse({ mode: getMode() });
        return true;
      }
    };
    browser.runtime.onMessage.addListener(messageListener);

    ctx.addEventListener(window, 'wxt:locationchange', () => {
      cancelActiveJob();
      distilledCount = 0;
      pill.setIdle(0, getMode());
      syncTheme();
      attachTriggers();
    });

    ctx.onInvalidated(() => {
      cancelActiveJob();
      pill.destroy();
      domObserver.disconnect();
      polarityObserver.disconnect();
      unsubscribeTheme();
      browser.runtime.onMessage.removeListener(messageListener);
    });
  },
});
