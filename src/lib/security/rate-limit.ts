interface RateLimitEntry {
  timestamps: number[];
}

const store = new Map<string, RateLimitEntry>();

export function checkRateLimit(params: {
  key: string;
  limit: number;
  windowMs: number;
  now?: number;
}): { allowed: boolean; remaining: number; retryAfterSeconds: number } {
  const now = params.now ?? Date.now();
  const cutoff = now - params.windowMs;
  const entry = store.get(params.key) ?? { timestamps: [] };
  entry.timestamps = entry.timestamps.filter((t) => t > cutoff);

  if (entry.timestamps.length >= params.limit) {
    const oldest = entry.timestamps[0] ?? now;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + params.windowMs - now) / 1000));
    store.set(params.key, entry);
    return { allowed: false, remaining: 0, retryAfterSeconds };
  }

  entry.timestamps.push(now);
  store.set(params.key, entry);
  return {
    allowed: true,
    remaining: Math.max(0, params.limit - entry.timestamps.length),
    retryAfterSeconds: 0,
  };
}

export function resetRateLimitsForTest(): void {
  store.clear();
}
