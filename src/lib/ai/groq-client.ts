import Groq from 'groq-sdk';
import type { z } from 'zod';
import { getConfig } from '@/lib/config';

export type GroqModelTier = 'fast' | 'quality';

export interface GroqJsonCompletionOptions<T> {
  tier?: GroqModelTier;
  systemPrompt: string;
  userPrompt: string;
  schema: z.ZodType<T, z.ZodTypeDef, unknown>;
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
}

export interface GroqCompletionResult<T> {
  data: T;
  model: string;
  inferenceMs: number;
  tokensUsed: number;
}

let groqInstance: Groq | null = null;
let cachedApiKey: string | undefined;

export function isGroqConfigured(): boolean {
  const key = getConfig().groqApiKey;
  return Boolean(key && key !== 'your_groq_api_key_here');
}

export function getGroqClient(): Groq {
  const { groqApiKey } = getConfig();
  if (!groqApiKey || groqApiKey === 'your_groq_api_key_here') {
    throw new Error('GROQ_API_KEY is not configured');
  }

  if (!groqInstance || cachedApiKey !== groqApiKey) {
    groqInstance = new Groq({ apiKey: groqApiKey });
    cachedApiKey = groqApiKey;
  }

  return groqInstance;
}

function extractJsonBlock(text: string): string {
  const trimmed = text.trim();
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    return trimmed;
  }
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced?.[1]) {
    return fenced[1].trim();
  }
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }
  return trimmed;
}

export async function groqCompleteJson<T>(
  options: GroqJsonCompletionOptions<T>
): Promise<GroqCompletionResult<T>> {
  const config = getConfig();
  const model =
    options.tier === 'quality' ? config.groqModelQuality : config.groqModelFast;
  const client = getGroqClient();
  const startedAt = performance.now();
  const timeoutMs = options.timeoutMs ?? 12000;

  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await client.chat.completions.create(
        {
          model,
          temperature: options.temperature ?? 0.15,
          max_tokens: options.maxTokens ?? 1800,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: options.systemPrompt },
            { role: 'user', content: options.userPrompt },
          ],
        },
        { signal: controller.signal }
      );

      clearTimeout(timer);

      const content = response.choices[0]?.message?.content;
      if (!content) {
        throw new Error('Empty completion returned from Groq API');
      }

      const parsedJson = JSON.parse(extractJsonBlock(content));
      const validated = options.schema.parse(parsedJson);

      return {
        data: validated,
        model,
        inferenceMs: Math.round(performance.now() - startedAt),
        tokensUsed: response.usage?.total_tokens ?? 0,
      };
    } catch (err) {
      clearTimeout(timer);
      lastError = err;
      const status = (err as { status?: number })?.status;
      const isRetryable = status === 429 || (status !== undefined && status >= 500);
      if (!isRetryable || attempt === 1) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, 250 * (attempt + 1)));
    }
  }

  throw lastError;
}
