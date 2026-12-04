import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { query } from '@/db/pool';
import { getClientIp, getCurrentSessionUser, hasPermission } from '@/lib/security/auth';
import { validateSameOrigin } from '@/lib/security/csrf';
import { recordAuditLog } from '@/lib/security/audit';
import { createProject } from '@/lib/work/service';

const projectSchema = z.object({
  name: z.string().min(2).max(120),
  description: z.string().max(1000).optional(),
  slug: z.string().min(2).max(80).optional(),
});

export async function GET(request: NextRequest) {
  const user = await getCurrentSessionUser(request);
  if (!user) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  const res = await query<{
    id: string;
    name: string;
    slug: string;
    description: string | null;
    status: string;
    framework: string | null;
    language: string | null;
    database_engine: string | null;
    deployment_method: string | null;
    last_inspected_at: string | null;
    repository_id: string | null;
    repo_owner: string | null;
    repo_name: string | null;
  }>(
    `SELECT p.id, p.name, p.slug, p.description, p.status, pp.framework, pp.language,
            pp.database_engine, pp.deployment_method, pp.last_inspected_at,
            r.id AS repository_id, r.repo_owner, r.repo_name
     FROM projects p
     LEFT JOIN project_profiles pp ON pp.project_id = p.id
     LEFT JOIN LATERAL (
       SELECT id, repo_owner, repo_name
       FROM repositories
       WHERE project_id = p.id
       ORDER BY created_at ASC
       LIMIT 1
     ) r ON TRUE
     WHERE p.owner_user_id = $1
     ORDER BY p.updated_at DESC`,
    [user.id],
  );

  return NextResponse.json({ projects: res.rows });
}

export async function POST(request: NextRequest) {
  if (!validateSameOrigin(request)) {
    return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  }
  const user = await getCurrentSessionUser(request);
  if (!user) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }
  if (!hasPermission(user, 'work.repo.read')) {
    return NextResponse.json({ error: 'Permission denied.' }, { status: 403 });
  }

  let body: z.infer<typeof projectSchema>;
  try {
    body = projectSchema.parse(await request.json());
  } catch {
    return NextResponse.json({ error: 'Project name must be 2–120 characters.' }, { status: 400 });
  }

  const project = await createProject({
    ownerUserId: user.id,
    name: body.name,
    description: body.description,
    slug: body.slug,
  });

  await recordAuditLog({
    actorUserId: user.id,
    action: 'project.create',
    resourceType: 'project',
    resourceId: project.id,
    outcome: 'allowed',
    ipAddress: getClientIp(request),
    details: { slug: project.slug },
  });

  return NextResponse.json({ project }, { status: 201 });
}
