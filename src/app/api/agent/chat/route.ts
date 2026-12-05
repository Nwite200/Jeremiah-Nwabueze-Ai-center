import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getClientIp, getCurrentSessionUser } from '@/lib/security/auth';
import { validateSameOrigin } from '@/lib/security/csrf';
import { checkRateLimit } from '@/lib/security/rate-limit';
import { recordAuditLog } from '@/lib/security/audit';
import { listAgentMessages, respondToOwner } from '@/lib/agent/conversation';

const messageSchema = z.object({
  message: z.string().trim().min(1).max(2000),
  projectId: z.string().uuid().optional(),
});

export async function POST(request: NextRequest) {
  if (!validateSameOrigin(request)) {
    return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  }

  const user = await getCurrentSessionUser(request);
  if (!user) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  const limit = checkRateLimit({
    key: `agent-chat:${user.id}`,
    limit: 30,
    windowMs: 60_000,
  });
  if (!limit.allowed) {
    return NextResponse.json(
      { error: `Please wait ${limit.retryAfterSeconds}s before sending another message.` },
      { status: 429 },
    );
  }

  let body: z.infer<typeof messageSchema>;
  try {
    body = messageSchema.parse(await request.json());
  } catch {
    return NextResponse.json({ error: 'Message must be 1–2000 characters.' }, { status: 400 });
  }

  try {
    const turn = await respondToOwner({
      ownerUserId: user.id,
      message: body.message,
      projectId: body.projectId,
    });

    if (turn.agentMessage.meta && 'taskStatus' in turn.agentMessage.meta) {
      await recordAuditLog({
        actorUserId: user.id,
        action: 'agent.command',
        resourceType: 'task',
        resourceId: turn.agentMessage.taskId ?? undefined,
        outcome: 'allowed',
        ipAddress: getClientIp(request),
        details: {
          department: turn.agentMessage.meta.department,
          provider: turn.agentMessage.meta.provider,
        },
      });
    }

    return NextResponse.json({
      threadId: turn.threadId,
      userMessage: turn.userMessage,
      agentMessage: turn.agentMessage,
    });
  } catch (err) {
    // The owner must always receive a reply, even when persistence fails.
    console.error('[ARIA] conversation failure', err);
    return NextResponse.json({
      degraded: true,
      agentMessage: {
        id: `local-${Date.now()}`,
        role: 'agent',
        content:
          'I am still here, but the core could not store that turn. Nothing was executed. Please retry, or check the database connection from Settings.',
        taskId: null,
        meta: { kind: 'error', degraded: true },
        createdAt: new Date().toISOString(),
      },
    });
  }
}

export async function GET(request: NextRequest) {
  const user = await getCurrentSessionUser(request);
  if (!user) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  const messages = await listAgentMessages(user.id);
  return NextResponse.json({ messages });
}
