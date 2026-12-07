import type { ProviderAdapter, ProviderId } from '../types';
import { anthropicAdapter } from './anthropic';
import { geminiAdapter } from './gemini';
import { openaiAdapter } from './openai';
import { openaiCompatibleAdapter } from './openaiCompatible';

export const PROVIDER_ADAPTERS: Record<ProviderId, ProviderAdapter> = {
  openai: openaiAdapter,
  anthropic: anthropicAdapter,
  gemini: geminiAdapter,
  custom: openaiCompatibleAdapter,
};

export interface FreeTierPreset {
  id: string;
  label: string;
  provider: ProviderId;
  model: string;
  baseUrl?: string;
  interBatchDelayMs: number;
  signupUrl: string;
  notes: string;
}

export const FREE_TIER_PRESETS: FreeTierPreset[] = [
  {
    id: 'gemini-free',
    label: 'Google AI Studio (Free)',
    provider: 'gemini',
    model: 'gemini-2.5-flash',
    interBatchDelayMs: 1800,
    signupUrl: 'https://aistudio.google.com/apikey',
    notes: 'Fast, multimodal, generous free tier with RPM pacing.',
  },
  {
    id: 'openrouter-free',
    label: 'OpenRouter (:free)',
    provider: 'custom',
    model: 'meta-llama/llama-3.3-70b-instruct:free',
    baseUrl: 'https://openrouter.ai/api/v1',
    interBatchDelayMs: 2000,
    signupUrl: 'https://openrouter.ai/keys',
    notes: 'Free community models via OpenAI-compatible API.',
  },
  {
    id: 'groq-free',
    label: 'Groq Free Tier',
    provider: 'custom',
    model: 'llama-3.3-70b-versatile',
    baseUrl: 'https://api.groq.com/openai/v1',
    interBatchDelayMs: 1500,
    signupUrl: 'https://console.groq.com/keys',
    notes: 'Ultra-fast streaming inference on free tier.',
  },
  {
    id: 'ollama-local',
    label: 'Local Ollama',
    provider: 'custom',
    model: 'llama3.2',
    baseUrl: 'http://localhost:11434/v1',
    interBatchDelayMs: 0,
    signupUrl: 'https://ollama.com',
    notes: '100% local, zero API key needed.',
  },
];
