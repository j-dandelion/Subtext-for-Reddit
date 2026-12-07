export type ProviderId = 'openai' | 'anthropic' | 'gemini' | 'custom';

export type ReasoningLevel = 'off' | 'low' | 'medium' | 'high';

export interface ProviderConfig {
  apiKey: string;
  model: string;
  customModelId: string;
  baseUrl?: string;
  customHeadersJson?: string;
}

export interface TokenUsageBucket {
  inputTokens: number;
  outputTokens: number;
  reasoningTokens: number;
  requests: number;
  itemsDistilled: number;
  cacheHits: number;
}

export interface UsageDelta {
  inputTokens: number;
  outputTokens: number;
  reasoningTokens: number;
}

export interface ModelInfo {
  id: string;
  label: string;
  supportsVision?: boolean;
  supportsReasoning?: boolean;
}

export type DistillItemKind = 'post_title' | 'post_body' | 'comment';

export interface DistillItem {
  id: string;
  kind: DistillItemKind;
  parentId?: string;
  depth?: number;
  author: string;
  role?: 'OP' | 'MOD' | 'AutoMod' | null;
  score?: number | string;
  age?: string;
  subreddit?: string;
  flair?: string | null;
  postType?: string;
  domain?: string | null;
  wordCount?: number;
  paragraphCount?: number;
  hasEdit?: boolean;
  text: string;
}

export interface ContextStub {
  id: string;
  kind: DistillItemKind;
  relation?: 'post_title' | 'post_body' | 'ancestor' | 'child_reply';
  author: string;
  text: string;
}

export interface ImageAttachment {
  mimeType: string;
  base64: string;
}

export interface DistillRequest {
  provider: ProviderId;
  config: ProviderConfig;
  model: string;
  reasoningLevel: ReasoningLevel;
  systemPrompt: string;
  userPrompt: string;
  image?: ImageAttachment | null;
}

export type StreamEvent =
  | { type: 'text_delta'; delta: string }
  | { type: 'usage'; usage: UsageDelta };

export interface ProviderAdapter {
  readonly id: ProviderId;
  listModels(config: ProviderConfig): Promise<ModelInfo[]>;
  streamDistill(req: DistillRequest, signal: AbortSignal): AsyncGenerator<StreamEvent>;
}

export interface PagePayload {
  pageType: 'feed' | 'post' | 'branch';
  subreddit?: string;
  flair?: string | null;
  postType?: string;
  score?: number | string;
  age?: string;
  domain?: string | null;
  imageUrl?: string | null;
  contextOnly?: ContextStub[];
  items: DistillItem[];
}

export type PortClientMessage =
  | {
      type: 'START_JOB';
      jobId: string;
      payload: PagePayload;
      bypassCache?: boolean;
    }
  | {
      type: 'CANCEL_JOB';
      jobId: string;
    };

export type PortServerMessage =
  | {
      type: 'CACHE_HITS';
      jobId: string;
      items: Array<{ id: string; text: string }>;
    }
  | {
      type: 'ITEM_RESULT';
      jobId: string;
      id: string;
      text: string;
      fromCache: boolean;
    }
  | {
      type: 'BATCH_PROGRESS';
      jobId: string;
      completed: number;
      total: number;
      batchIndex: number;
      batchCount: number;
    }
  | {
      type: 'JOB_DONE';
      jobId: string;
      usage: UsageDelta;
      missingIds: string[];
    }
  | {
      type: 'JOB_ERROR';
      jobId: string;
      message: string;
      retryable: boolean;
    };
