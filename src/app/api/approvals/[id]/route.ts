import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { withTransaction } from '@/db/pool';
import { getClientIp, getCurrentSessionUser, hasPermission } from '@/lib/security/auth';
import { validateSameOrigin } from '@/lib/security/csrf';
import { recordAuditLog } from '@/lib/security/audit';

const decisionSchema = z.object({
  decision: z.enum(['approved', 'rejected']),
  note: z.string().max(500).optional(),
});

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  if (!validateSameOrigin(request)) {
    return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  }
  const user = await getCurrentSessionUser(request);
  if (!user) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }
  if (!hasPermission(user, 'system.approvals.decide')) {
    return NextResponse.json({ error: 'Permission denied.' }, { status: 403 });
  }

  const { id } = await context.params;
  let body: z.infer<typeof decisionSchema>;
  try {
    body = decisionSchema.parse(await request.json());
  } catch {
    return NextResponse.json({ error: 'Invalid approval decision payload.' }, { status: 400 });
  }

  const updated = await withTransaction(async (client) => {
    const res = await client.query<{ id: string; task_id: string | null }>(
      `UPDATE approvals
       SET status = $1, decided_by = $2, decision_note = $3, decided_at = NOW()
       WHERE id = $4 AND owner_user_id = $2 AND status = 'pending'
       RETURNING id, task_id`,
      [body.decision, user.id, body.note ?? null, id],
    );
    const row = res.rows[0];
    if (!row) return null;

    if (row.task_id) {
      await client.query(
        `UPDATE tasks
         SET status = $1, updated_at = NOW()
         WHERE id = $2 AND owner_user_id = $3 AND status = 'awaiting_approval'`,
        [body.decision === 'approved' ? 'queued' : 'cancelled', row.task_id, user.id],
      );
    }

    return row;
  });

  if (!updated) {
    return NextResponse.json({ error: 'Pending approval not found.' }, { status: 404 });
  }

  await recordAuditLog({
    actorUserId: user.id,
    action: `approval.${body.decision}`,
    resourceType: 'approval',
    resourceId: updated.id,
    outcome: 'allowed',
    ipAddress: getClientIp(request),
    details: { note: body.note ?? null },
  });

  return NextResponse.json({ ok: true, id: updated.id, status: body.decision });
}
