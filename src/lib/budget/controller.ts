import { query, withTransaction } from '@/db/pool';

export type BudgetOperationKind =
  | 'ai_inference'
  | 'video_generation'
  | 'hosting_upgrade'
  | 'social_publish'
  | 'storage'
  | 'worker_execution';

export interface BudgetPolicyState {
  monthlyLimitNgn: number;
  currentMonthSpendNgn: number;
  blockPaidAiFallbacks: boolean;
  blockPaidVideoGeneration: boolean;
  blockPaidHostingUpgrades: boolean;
  blockXApiPublishing: boolean;
  warnAtQuotaPercent: number;
}

export interface BudgetAuthorizationRequest {
  ownerUserId: string;
  operationKind: BudgetOperationKind;
  department: string;
  serviceName: string;
  platform?: string;
  isPaidOperation: boolean;
  estimatedCostNgn?: number;
  quotaWindow?: string;
}

export interface BudgetAuthorizationDecision {
  allowed: boolean;
  reasonCode:
    | 'allowed_free_tier'
    | 'allowed_within_budget'
    | 'blocked_zero_budget'
    | 'blocked_paid_ai_fallback'
    | 'blocked_paid_video_generation'
    | 'blocked_paid_hosting_upgrade'
    | 'blocked_x_api_policy'
    | 'blocked_quota_exhausted';
  message: string;
  quotaWarning: boolean;
  policy: BudgetPolicyState;
}

export async function getBudgetPolicy(ownerUserId: string): Promise<BudgetPolicyState> {
  const res = await query<{
    monthly_limit_ngn: string;
    current_month_spend_ngn: string;
    block_paid_ai_fallbacks: boolean;
    block_paid_video_generation: boolean;
    block_paid_hosting_upgrades: boolean;
    block_x_api_publishing: boolean;
    warn_at_quota_percent: number;
  }>(
    `SELECT monthly_limit_ngn, current_month_spend_ngn,
            block_paid_ai_fallbacks, block_paid_video_generation,
            block_paid_hosting_upgrades, block_x_api_publishing,
            warn_at_quota_percent
     FROM budget_policies
     WHERE owner_user_id = $1`,
    [ownerUserId],
  );

  const row = res.rows[0];
  if (!row) {
    return {
      monthlyLimitNgn: 0,
      currentMonthSpendNgn: 0,
      blockPaidAiFallbacks: true,
      blockPaidVideoGeneration: true,
      blockPaidHostingUpgrades: true,
      blockXApiPublishing: true,
      warnAtQuotaPercent: 80,
    };
  }

  return {
    monthlyLimitNgn: Number(row.monthly_limit_ngn),
    currentMonthSpendNgn: Number(row.current_month_spend_ngn),
    blockPaidAiFallbacks: row.block_paid_ai_fallbacks,
    blockPaidVideoGeneration: row.block_paid_video_generation,
    blockPaidHostingUpgrades: row.block_paid_hosting_upgrades,
    blockXApiPublishing: row.block_x_api_publishing,
    warnAtQuotaPercent: row.warn_at_quota_percent,
  };
}

export async function authorizeBudgetedOperation(
  req: BudgetAuthorizationRequest,
): Promise<BudgetAuthorizationDecision> {
  const policy = await getBudgetPolicy(req.ownerUserId);
  const estimatedCost = req.estimatedCostNgn ?? 0;

  if (req.operationKind === 'social_publish' && req.platform?.toLowerCase() === 'x' && policy.blockXApiPublishing) {
    await logBudgetBlock(req, 'blocked_x_api_policy', 'X API publishing is disabled under the ₦0 budget policy.');
    return {
      allowed: false,
      reasonCode: 'blocked_x_api_policy',
      message: 'X API publishing is disabled until separately authorised.',
      quotaWarning: false,
      policy,
    };
  }

  if (req.operationKind === 'ai_inference' && req.isPaidOperation && policy.blockPaidAiFallbacks) {
    await logBudgetBlock(req, 'blocked_paid_ai_fallback', 'Paid AI fallback blocked under zero-budget policy.');
    return {
      allowed: false,
      reasonCode: 'blocked_paid_ai_fallback',
      message: 'Paid AI fallback is blocked. Only eligible free-tier providers may be used.',
      quotaWarning: false,
      policy,
    };
  }

  if (req.operationKind === 'video_generation' && req.isPaidOperation && policy.blockPaidVideoGeneration) {
    await logBudgetBlock(req, 'blocked_paid_video_generation', 'Paid video generation blocked under zero-budget policy.');
    return {
      allowed: false,
      reasonCode: 'blocked_paid_video_generation',
      message: 'Paid video generation is disabled. Produce scripts, storyboards, and FFmpeg packages instead.',
      quotaWarning: false,
      policy,
    };
  }

  if (req.operationKind === 'hosting_upgrade' && req.isPaidOperation && policy.blockPaidHostingUpgrades) {
    await logBudgetBlock(req, 'blocked_paid_hosting_upgrade', 'Paid hosting upgrade blocked under zero-budget policy.');
    return {
      allowed: false,
      reasonCode: 'blocked_paid_hosting_upgrade',
      message: 'Paid hosting upgrades are blocked without explicit owner approval.',
      quotaWarning: false,
      policy,
    };
  }

  if (req.isPaidOperation || estimatedCost > 0) {
    if (policy.currentMonthSpendNgn + estimatedCost > policy.monthlyLimitNgn) {
      await logBudgetBlock(
        req,
        'blocked_zero_budget',
        `Operation cost ₦${estimatedCost} exceeds remaining monthly budget (limit ₦${policy.monthlyLimitNgn}).`,
      );
      return {
        allowed: false,
        reasonCode: 'blocked_zero_budget',
        message: `Blocked: monthly budget cap is ₦${policy.monthlyLimitNgn}. No silent charges permitted.`,
        quotaWarning: false,
        policy,
      };
    }
  }

  // Check service quota window if tracked
  let quotaWarning = false;
  const quotaWindow = req.quotaWindow ?? new Date().toISOString().slice(0, 10);
  const quotaRes = await query<{
    used_count: number;
    limit_count: number;
    is_exhausted: boolean;
  }>(
    `SELECT used_count, limit_count, is_exhausted
     FROM quota_usage
     WHERE owner_user_id = $1 AND service_name = $2 AND quota_window = $3`,
    [req.ownerUserId, req.serviceName, quotaWindow],
  );

  const quota = quotaRes.rows[0];
  if (quota) {
    if (quota.is_exhausted || quota.used_count >= quota.limit_count) {
      await logBudgetBlock(req, 'blocked_quota_exhausted', `Free quota exhausted for ${req.serviceName} (${quotaWindow}).`);
      return {
        allowed: false,
        reasonCode: 'blocked_quota_exhausted',
        message: `Free allowance exhausted for ${req.serviceName}. Task paused cleanly to avoid charges.`,
        quotaWarning: true,
        policy,
      };
    }
    const pct = quota.limit_count > 0 ? ((quota.used_count + 1) / quota.limit_count) * 100 : 0;
    if (pct >= policy.warnAtQuotaPercent) {
      quotaWarning = true;
      await query(
        `INSERT INTO notifications (owner_user_id, department, severity, title, body, action_url)
         VALUES ($1, $2, 'warning', $3, $4, '/settings')`,
        [
          req.ownerUserId,
          req.department,
          `Quota warning: ${req.serviceName}`,
          `${req.serviceName} is at ${Math.round(pct)}% of its ${quotaWindow} free allowance.`,
        ],
      );
    }
  }

  return {
    allowed: true,
    reasonCode: req.isPaidOperation ? 'allowed_within_budget' : 'allowed_free_tier',
    message: 'Operation permitted under active budget policy.',
    quotaWarning,
    policy,
  };
}

async function logBudgetBlock(
  req: BudgetAuthorizationRequest,
  reasonCode: string,
  summary: string,
): Promise<void> {
  await withTransaction(async (client) => {
    await client.query(
      `INSERT INTO infrastructure_events (event_type, severity, component, message, metadata)
       VALUES ('budget_guard_block', 'warning', 'budget_controller', $1, $2::jsonb)`,
      [
        summary,
        JSON.stringify({
          reasonCode,
          department: req.department,
          serviceName: req.serviceName,
          operationKind: req.operationKind,
          platform: req.platform ?? null,
        }),
      ],
    );

    await client.query(
      `INSERT INTO notifications (owner_user_id, department, severity, title, body, action_url)
       VALUES ($1, $2, 'urgent', $3, $4, '/settings')`,
      [req.ownerUserId, req.department, `Budget Guard Blocked: ${req.serviceName}`, summary],
    );
  });
}
