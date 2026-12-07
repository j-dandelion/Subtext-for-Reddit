import { NdjsonStreamParser } from '../llm/ndjsonStreamParser';
import { buildUserPrompt } from '../llm/promptBuilder';
import { PROVIDER_ADAPTERS } from '../llm/providers';
import type {
  ContextStub,
  DistillItem,
  ImageAttachment,
  PagePayload,
  PortClientMessage,
  PortServerMessage,
  UsageDelta,
} from '../llm/types';
import { getCachedEntry, pruneCache, putCachedEntry } from '../storage/cacheDb';
import { loadSettings } from '../storage/settings';
import { recordUsage } from '../storage/usageStats';
import { buildDistillCacheKey, sha256Hex } from '../utils/hash';
import { fetchAndDownscaleImage } from '../utils/imageResize';

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  if (ms <= 0 || signal.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
  });
}

function chunkArray<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  const step = Math.max(1, size);
  for (let i = 0; i < items.length; i += step) {
    out.push(items.slice(i, i + step));
  }
  return out;
}

export default defineBackground(() => {
  // Periodic lightweight cache hygiene on startup
  void loadSettings().then((s) => pruneCache(s.cache.ttlDays, s.cache.maxEntries).catch(() => {}));

  // Forward Alt+Shift+D command to active Reddit tab
  browser.commands?.onCommand.addListener(async (command) => {
    if (command !== 'toggle-distilled') return;
    const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
    if (tab?.id) {
      browser.tabs.sendMessage(tab.id, { type: 'SUBTEXT_TOGGLE_GLOBAL' }).catch(() => {});
    }
  });

  // Persistent streaming port per distillation job
  browser.runtime.onConnect.addListener((port) => {
    if (port.name !== 'distill-stream') return;

    const controllers = new Map<string, AbortController>();

    const post = (msg: PortServerMessage): void => {
      try {
        port.postMessage(msg);
      } catch {
        // Port closed by tab navigation
      }
    };

    port.onDisconnect.addListener(() => {
      for (const ctrl of controllers.values()) ctrl.abort();
      controllers.clear();
    });

    port.onMessage.addListener((raw: unknown) => {
      const msg = raw as PortClientMessage;
      if (msg.type === 'CANCEL_JOB') {
        controllers.get(msg.jobId)?.abort();
        controllers.delete(msg.jobId);
        return;
      }

      if (msg.type === 'START_JOB') {
        const controller = new AbortController();
        controllers.set(msg.jobId, controller);
        void runJob(msg.jobId, msg.payload, Boolean(msg.bypassCache), controller.signal, post).finally(
          () => {
            controllers.delete(msg.jobId);
          },
        );
      }
    });
  });
});

async function runJob(
  jobId: string,
  payload: PagePayload,
  bypassCache: boolean,
  signal: AbortSignal,
  post: (msg: PortServerMessage) => void,
): Promise<void> {
  const settings = await loadSettings();
  const providerCfg = settings.providers[settings.activeProvider];
  const model = (providerCfg.customModelId || providerCfg.model).trim();

  if (!providerCfg.apiKey && !providerCfg.baseUrl?.includes('localhost') && !providerCfg.baseUrl?.includes('127.0.0.1')) {
    post({
      type: 'JOB_ERROR',
      jobId,
      message: `Missing API key for ${settings.activeProvider}. Open Subtext Options to configure your key.`,
      retryable: false,
    });
    return;
  }

  const adapter = PROVIDER_ADAPTERS[settings.activeProvider];
  const promptHash = await sha256Hex(settings.systemPrompt);
  const useImage =
    Boolean(payload.imageUrl) &&
    ((payload.pageType === 'post' && settings.multimodal.enabledForPost) ||
      (payload.pageType === 'feed' && settings.multimodal.enabledForFeed));

  // 1. Resolve cache keys and return instant cache hits
  const cacheKeys = new Map<string, string>();
  const cacheHits: Array<{ id: string; text: string }> = [];
  const pendingItems: DistillItem[] = [];
  const distilledById = new Map<string, string>();

  for (const item of payload.items) {
    const contentHash = await sha256Hex(item.text);
    const cacheKey = await buildDistillCacheKey({
      thingId: item.id,
      contentHash,
      modelId: model,
      reasoningLevel: settings.reasoningLevel,
      promptHash,
      imageFlag: useImage && item.kind !== 'comment',
    });
    cacheKeys.set(item.id, cacheKey);

    if (!bypassCache) {
      const hit = await getCachedEntry(cacheKey, settings.cache.ttlDays).catch(() => null);
      if (hit) {
        cacheHits.push({ id: item.id, text: hit.text });
        distilledById.set(item.id, hit.text);
        continue;
      }
    }
    pendingItems.push(item);
  }

  let completed = cacheHits.length;
  const total = payload.items.length;

  if (cacheHits.length > 0) {
    post({ type: 'CACHE_HITS', jobId, items: cacheHits });
    await recordUsage({ cacheHits: cacheHits.length });
  }

  if (pendingItems.length === 0) {
    post({
      type: 'JOB_DONE',
      jobId,
      usage: { inputTokens: 0, outputTokens: 0, reasoningTokens: 0 },
      missingIds: [],
    });
    return;
  }

  // 2. Optionally fetch & downscale post image once for Batch 1
  let imageAttachment: ImageAttachment | null = null;
  if (useImage && payload.imageUrl) {
    imageAttachment = await fetchAndDownscaleImage(
      payload.imageUrl,
      settings.multimodal.maxImageDimension,
      signal,
    );
  }

  // 3. Split pending items into batches
  const batchSize =
    payload.pageType === 'feed' ? settings.limits.maxFeedBatch : settings.limits.batchSize;
  const batches = chunkArray(pendingItems, batchSize);
  const totalUsage: UsageDelta = { inputTokens: 0, outputTokens: 0, reasoningTokens: 0 };
  const allMissing: string[] = [];

  try {
    for (let batchIndex = 0; batchIndex < batches.length; batchIndex++) {
      if (signal.aborted) break;
      if (batchIndex > 0 && settings.limits.interBatchDelayMs > 0) {
        await sleep(settings.limits.interBatchDelayMs, signal);
        if (signal.aborted) break;
      }

      const batchItems = batches[batchIndex];
      const contextOnly: ContextStub[] = [...(payload.contextOnly ?? [])];

      // For Batch 2+, pass already-distilled post title/body as compact context_only
      if (batchIndex > 0) {
        for (const item of payload.items) {
          if (item.kind === 'post_title' || item.kind === 'post_body') {
            contextOnly.push({
              id: item.id,
              kind: item.kind,
              relation: item.kind,
              author: item.author,
              text: distilledById.get(item.id) ?? item.text,
            });
          }
        }
      }

      const runStreamPass = async (
        itemsToRun: DistillItem[],
        attachImage: boolean,
      ): Promise<string[]> => {
        const { userPrompt, expectedIds } = buildUserPrompt(payload, itemsToRun, {
          maxItemChars: settings.limits.maxItemChars,
          contextOnly,
          hasImage: attachImage,
        });

        const parser = new NdjsonStreamParser(expectedIds);
        let passUsage: UsageDelta = { inputTokens: 0, outputTokens: 0, reasoningTokens: 0 };

        const stream = adapter.streamDistill(
          {
            provider: settings.activeProvider,
            config: providerCfg,
            model,
            reasoningLevel: settings.reasoningLevel,
            systemPrompt: settings.systemPrompt,
            userPrompt,
            image: attachImage ? imageAttachment : null,
          },
          signal,
        );

        for await (const ev of stream) {
          if (signal.aborted) break;
          if (ev.type === 'text_delta') {
            const lines = parser.push(ev.delta);
            for (const line of lines) {
              completed++;
              distilledById.set(line.id, line.text);
              post({ type: 'ITEM_RESULT', jobId, id: line.id, text: line.text, fromCache: false });
              const key = cacheKeys.get(line.id);
              if (key) {
                void putCachedEntry({
                  cacheKey: key,
                  thingId: line.id,
                  text: line.text,
                  modelId: model,
                });
              }
            }
          } else if (ev.type === 'usage') {
            passUsage = ev.usage;
          }
        }

        if (!signal.aborted) {
          for (const line of parser.flush()) {
            completed++;
            distilledById.set(line.id, line.text);
            post({ type: 'ITEM_RESULT', jobId, id: line.id, text: line.text, fromCache: false });
            const key = cacheKeys.get(line.id);
            if (key) {
              void putCachedEntry({
                cacheKey: key,
                thingId: line.id,
                text: line.text,
                modelId: model,
              });
            }
          }
        }

        totalUsage.inputTokens += passUsage.inputTokens;
        totalUsage.outputTokens += passUsage.outputTokens;
        totalUsage.reasoningTokens += passUsage.reasoningTokens;

        await recordUsage({
          usage: passUsage,
          requests: 1,
          itemsDistilled: parser.getReceivedCount(),
        });

        return parser.getMissingIds();
      };

      post({
        type: 'BATCH_PROGRESS',
        jobId,
        completed,
        total,
        batchIndex,
        batchCount: batches.length,
      });

      let batchMissing = await runStreamPass(batchItems, batchIndex === 0 && Boolean(imageAttachment));

      // 1-shot silent reconciliation if a small number of items were dropped by the model
      if (!signal.aborted && batchMissing.length > 0 && batchMissing.length <= 8) {
        const missingSet = new Set(batchMissing);
        const retryItems = batchItems.filter((item) => missingSet.has(item.id));
        if (retryItems.length > 0) {
          batchMissing = await runStreamPass(retryItems, false);
        }
      }

      allMissing.push(...batchMissing);
      post({
        type: 'BATCH_PROGRESS',
        jobId,
        completed,
        total,
        batchIndex: batchIndex + 1,
        batchCount: batches.length,
      });
    }

    post({ type: 'JOB_DONE', jobId, usage: totalUsage, missingIds: allMissing });
  } catch (err) {
    if (signal.aborted) {
      post({ type: 'JOB_DONE', jobId, usage: totalUsage, missingIds: allMissing });
      return;
    }
    const message = err instanceof Error ? err.message : String(err);
    post({
      type: 'JOB_ERROR',
      jobId,
      message,
      retryable: !/401|403|Missing API key/i.test(message),
    });
  }
}
