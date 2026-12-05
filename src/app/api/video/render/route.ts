import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getClientIp, getCurrentSessionUser } from '@/lib/security/auth';
import { validateSameOrigin } from '@/lib/security/csrf';
import { checkRateLimit } from '@/lib/security/rate-limit';
import { recordAuditLog } from '@/lib/security/audit';
import { renderVideo } from '@/lib/video/render';

export const runtime = 'nodejs';
export const maxDuration = 120;

const schema = z.object({
  title: z.string().trim().min(3).max(90),
  script: z.string().trim().min(20).max(1200),
  voice: z.boolean().optional(),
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
    key: `video-render:${user.id}`,
    limit: 3,
    windowMs: 5 * 60_000,
  });
  if (!limit.allowed) {
    return NextResponse.json(
      { error: `Rendering is limited to 3 videos per 5 minutes. Try again in ${limit.retryAfterSeconds}s.` },
      { status: 429 },
    );
  }

  let body: z.infer<typeof schema>;
  try {
    body = schema.parse(await request.json());
  } catch {
    return NextResponse.json(
      { error: 'Title must be 3–90 characters and the script 20–1200 characters.' },
      { status: 400 },
    );
  }

  try {
    const video = await renderVideo({
      title: body.title,
      script: body.script,
      voice: body.voice ?? true,
    });

    await recordAuditLog({
      actorUserId: user.id,
      action: 'video.render',
      resourceType: 'video',
      resourceId: video.id,
      outcome: 'allowed',
      ipAddress: getClientIp(request),
      details: { duration: video.durationSeconds, voice: video.voice },
    });

    return NextResponse.json({ video }, { status: 201 });
  } catch (error) {
    console.error('[VideoStudio] render failed', error);
    const message = error instanceof Error ? error.message : 'Video render failed.';
    return NextResponse.json(
      {
        error:
          'The renderer could not produce this video. Check that FFmpeg is installed and try a shorter script.',
        detail: process.env.NODE_ENV === 'development' ? message.slice(0, 400) : undefined,
      },
      { status: 500 },
    );
  }
}
