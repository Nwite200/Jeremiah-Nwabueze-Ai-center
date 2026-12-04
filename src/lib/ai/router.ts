import { query } from '@/db/pool';
import { authorizeBudgetedOperation } from '@/lib/budget/controller';
import { readEncryptedSecret } from '@/lib/security/vault';
import { GeminiAdapter } from './providers/gemini';
import { OpenAIAdapter } from './providers/openai';
import { AnthropicAdapter } from './providers/anthropic';
import type { AIInferenceRequest, AIProviderAdapter, AIProviderSlug } from './types';

const ADAPTER_REGISTRY: Record<AIProviderSlug, AIProviderAdapter> = {
  gemini: GeminiAdapter,
  openai: OpenAIAdapter,
  anthropic: AnthropicAdapter,
};

export function getAIAdapter(slug: AIProviderSlug): AIProviderAdapter {
  return ADAPTER_REGISTRY[slug];
}

export interface RoutedInferenceResult {
  usedProvider: AIProviderSlug | 'local_deterministic_planner';
  model: string;
  text: string;
  isLiveRemoteCall: boolean;
  inputTokens: number;
  outputTokens: number;
  budgetMessage: string;
}

export async function runBudgetedAIInference(params: {
  ownerUserId: string;
  department: string;
  taskId?: string;
  request: AIInferenceRequest;
  deterministicFallbackSummary: string;
}): Promise<RoutedInferenceResult> {
  const providersRes = await query<{
    id: string;
    slug: AIProviderSlug;
    is_free_tier_eligible: boolean;
    is_enabled: boolean;
    secret_id: string | null;
  }>(
    `SELECT id, slug, is_free_tier_eligible, is_enabled, secret_id
     FROM ai_providers
     WHERE owner_user_id = $1 AND is_enabled = TRUE
     ORDER BY is_free_tier_eligible DESC, slug ASC`,
    [params.ownerUserId],
  );

  for (const row of providersRes.rows) {
    const adapter = ADAPTER_REGISTRY[row.slug];
    if (!adapter) continue;

    const isPaid = !row.is_free_tier_eligible;
    const budgetDecision = await authorizeBudgetedOperation({
      ownerUserId: params.ownerUserId,
      operationKind: 'ai_inference',
      department: params.department,
      serviceName: `ai-${row.slug}`,
      isPaidOperation: isPaid,
      estimatedCostNgn: isPaid ? 1 : 0,
    });

    if (!budgetDecision.allowed) {
      await query(
        `INSERT INTO ai_usage (owner_user_id, provider_id, task_id, department, status)
         VALUES ($1, $2, $3, $4, $5)`,
        [
          params.ownerUserId,
          row.id,
          params.taskId ?? null,
          params.department,
          budgetDecision.reasonCode === 'blocked_quota_exhausted' ? 'blocked_quota' : 'blocked_budget',
        ],
      );
      continue;
    }

    if (!row.secret_id) continue;

    try {
      const secret = await readEncryptedSecret({
        secretId: row.secret_id,
        ownerUserId: params.ownerUserId,
      });
      const response = await adapter.generate(params.request, secret.plaintext);

      await query(
        `INSERT INTO ai_usage (
           owner_user_id, provider_id, task_id, department,
           input_tokens, output_tokens, estimated_cost_ngn, status
         ) VALUES ($1, $2, $3, $4, $5, $6, 0, 'completed')`,
        [
          params.ownerUserId,
          row.id,
          params.taskId ?? null,
          params.department,
          response.inputTokens,
          response.outputTokens,
        ],
      );

      return {
        usedProvider: response.provider,
        model: response.model,
        text: response.text,
        isLiveRemoteCall: true,
        inputTokens: response.inputTokens,
        outputTokens: response.outputTokens,
        budgetMessage: budgetDecision.message,
      };
    } catch (err) {
      await query(
        `INSERT INTO ai_usage (owner_user_id, provider_id, task_id, department, status)
         VALUES ($1, $2, $3, $4, 'failed')`,
        [params.ownerUserId, row.id, params.taskId ?? null, params.department],
      );
      // Do NOT silently fall back to paid providers. Break or try next free provider only.
      console.warn(`[AI Router] Provider ${row.slug} call failed:`, err);
    }
  }

  // Zero-budget deterministic local planner fallback (zero cost, no paid silent fallback)
  return {
    usedProvider: 'local_deterministic_planner',
    model: 'rule-planner-v1',
    text: params.deterministicFallbackSummary,
    isLiveRemoteCall: false,
    inputTokens: 0,
    outputTokens: 0,
    budgetMessage: 'Executed via local zero-cost deterministic planner (no external paid API used).',
  };
}
