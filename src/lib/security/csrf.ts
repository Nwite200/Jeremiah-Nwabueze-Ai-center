import type { NextRequest } from 'next/server';
import { getEnv } from '@/lib/env';

export function validateSameOrigin(request: NextRequest): boolean {
  const method = request.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return true;
  }

  const origin = request.headers.get('origin');
  const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host');
  const { appBaseUrl } = getEnv();

  if (!origin) {
    // Allow non-browser API clients only when explicitly using Bearer auth or no Origin in same-host dev curl
    const referer = request.headers.get('referer');
    if (!referer) {
      return request.headers.get('x-requested-with') === 'command-centre' || process.env.NODE_ENV !== 'production';
    }
    try {
      const refUrl = new URL(referer);
      return isAllowedOrigin(refUrl.origin, host, appBaseUrl);
    } catch {
      return false;
    }
  }

  return isAllowedOrigin(origin, host, appBaseUrl);
}

function isAllowedOrigin(origin: string, host: string | null, appBaseUrl: string): boolean {
  try {
    const parsedOrigin = new URL(origin);
    const configured = new URL(appBaseUrl);
    if (parsedOrigin.origin === configured.origin) {
      return true;
    }
    if (host && parsedOrigin.host === host) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}
