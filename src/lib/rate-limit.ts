/**
 * Tiny per-IP limiter (in memory, best effort). On Vercel each server instance keeps its own counter,
 * so this stops casual abuse of the LLM and OpenAlex budget, not a determined attacker.
 */
type Bucket = { count: number; resetAt: number };

const store = globalThis as typeof globalThis & { __rateBuckets?: Map<string, Bucket> };
const buckets = (store.__rateBuckets ??= new Map());

export const WINDOW_MS = 10 * 60 * 1000;

export function clientIp(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for");
  return (fwd?.split(",")[0] || req.headers.get("x-real-ip") || "unknown").trim();
}

/** Returns null when allowed, or a 429 JSON Response with a friendly message when over the limit. */
export function rateLimit(req: Request, scope: string, limit: number): Response | null {
  const now = Date.now();
  if (buckets.size > 5000) {
    for (const [key, b] of buckets) if (b.resetAt <= now) buckets.delete(key);
  }
  const key = `${scope}:${clientIp(req)}`;
  let bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    bucket = { count: 0, resetAt: now + WINDOW_MS };
    buckets.set(key, bucket);
  }
  bucket.count += 1;
  if (bucket.count <= limit) return null;

  const retryAfter = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
  const minutes = Math.ceil(retryAfter / 60);
  return Response.json(
    {
      error: {
        code: "rate_limited",
        message: `You're asking very quickly. To keep this free demo available for everyone, please wait about ${minutes} minute(s) and try again. / Mohon tunggu sekitar ${minutes} menit lalu coba lagi.`,
      },
    },
    { status: 429, headers: { "Retry-After": String(retryAfter) } },
  );
}
