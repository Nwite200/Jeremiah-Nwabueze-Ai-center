import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getClientIp, getCurrentSessionUser } from '@/lib/security/auth';
import { validateSameOrigin } from '@/lib/security/csrf';
import { recordAuditLog } from '@/lib/security/audit';
import { deleteMemoryEntry, listMemories, saveMemoryEntry } from '@/lib/orchestration/memory';

const createMemorySchema = z.object({
  memoryScope: z.enum([
    'brand_identity',
    'project_context',
    'meeting_context',
    'academy_curriculum',
    'execution_learning',
  ]),
  memoryKey: z.string().min(2).max(120),
  content: z.string().min(4).max(4000),
  sourceRef: z.string().max(300).optional(),
  isVerified: z.boolean().optional(),
});

export async function GET(request: NextRequest) {
  const user = await getCurrentSessionUser(request);
  if (!user) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  const scope = request.nextUrl.searchParams.get('scope') ?? undefined;
  const memories = await listMemories({ ownerUserId: user.id, scope, limit: 40 });
  return NextResponse.json({ memories });
}

export async function POST(request: NextRequest) {
  if (!validateSameOrigin(request)) {
    return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  }
  const user = await getCurrentSessionUser(request);
  if (!user) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  let body: z.infer<typeof createMemorySchema>;
  try {
    body = createMemorySchema.parse(await request.json());
  } catch {
    return NextResponse.json({ error: 'Invalid memory entry payload.' }, { status: 400 });
  }

  const record = await saveMemoryEntry({
    ownerUserId: user.id,
    ...body,
  });

  await recordAuditLog({
    actorUserId: user.id,
    action: 'memory.create',
    resourceType: 'agent_memory',
    resourceId: record.id,
    outcome: 'allowed',
    ipAddress: getClientIp(request),
    details: { scope: record.memoryScope, key: record.memoryKey },
  });

  return NextResponse.json({ memory: record }, { status: 201 });
}

export async function DELETE(request: NextRequest) {
  if (!validateSameOrigin(request)) {
    return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  }
  const user = await getCurrentSessionUser(request);
  if (!user) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  const id = request.nextUrl.searchParams.get('id');
  if (!id) {
    return NextResponse.json({ error: 'Memory id required.' }, { status: 400 });
  }

  const deleted = await deleteMemoryEntry(id, user.id);
  return NextResponse.json({ ok: deleted }, { status: deleted ? 200 : 404 });
}
