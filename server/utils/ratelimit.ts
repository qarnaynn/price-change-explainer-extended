type Bucket = { hits: number[] };

const buckets = new Map<string, Bucket>();
let lastSweep = Date.now();

export function hit(key: string, limit: number, windowMs: number, now: number = Date.now()): { ok: boolean; retryAfter: number } {
  if (now - lastSweep > 60000) {
    lastSweep = now;
    for (const [k, b] of buckets) {
      if (b.hits.length === 0 || b.hits[b.hits.length - 1] < now - 3600000) buckets.delete(k);
    }
  }
  let b = buckets.get(key);
  if (!b) {
    b = { hits: [] };
    buckets.set(key, b);
  }
  const from = now - windowMs;
  while (b.hits.length && b.hits[0] <= from) b.hits.shift();
  if (b.hits.length >= limit) {
    return { ok: false, retryAfter: Math.max(1, Math.ceil((b.hits[0] + windowMs - now) / 1000)) };
  }
  b.hits.push(now);
  return { ok: true, retryAfter: 0 };
}

export function resetLimits(): void {
  buckets.clear();
}
