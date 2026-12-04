import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { query } from '@/db/pool';
import { getCurrentSessionUser } from '@/lib/security/auth';
import { validateSameOrigin } from '@/lib/security/csrf';
import { authorizeBudgetedOperation, getBudgetPolicy } from '@/lib/budget/controller';

const budgetCheckSchema = z.object({
  operationKind: z.enum([
    'ai_inference',
    'video_generation',
    'hosting_upgrade',
    'social_publish',
    'storage',
    'worker_execution',
  ]),
  department: z.string().min(1).max(60),
  serviceName: z.string().min(1).max(80),
  platform: z.string().max(40).optional(),
  isPaidOperation: z.boolean(),
  estimatedCostNgn: z.number().min(0).optional(),
});

export async function GET(request: NextRequest) {
  const user = await getCurrentSessionUser(request);
  if (!user) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  const [policy, quotasRes] = await Promise.all([
    getBudgetPolicy(user.id),
    query<{
      service_name: string;
      quota_window: string;
      used_count: number;
      limit_count: number;
      is_exhausted: boolean;
    }>(
      `SELECT service_name, quota_window, used_count, limit_count, is_exhausted
       FROM quota_usage WHERE owner_user_id = $1 ORDER BY updated_at DESC`,
      [user.id],
    ),
  ]);

  return NextResponse.json({ policy, quotas: quotasRes.rows });
}

export async function POST(request: NextRequest) {
  if (!validateSameOrigin(request)) {
    return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  }
  const user = await getCurrentSessionUser(request);
  if (!user) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  let body: z.infer<typeof budgetCheckSchema>;
  try {
    body = budgetCheckSchema.parse(await request.json());
  } catch {
    return NextResponse.json({ error: 'Invalid budget evaluation payload.' }, { status: 400 });
  }

  const decision = await authorizeBudgetedOperation({
    ownerUserId: user.id,
    ...body,
  });

  return NextResponse.json(decision, { status: decision.allowed ? 200 : 402 });
}
