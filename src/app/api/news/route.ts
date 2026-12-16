import { getLatestNews, monidConfigured } from "@/lib/monid/client";
import { rateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/news?topic=<english topic> -> { available, topic, news[], videos[], sources[] } via Monid.
 * Used by the LatestNews card. Always 200: when Monid is not configured, fails or finds nothing,
 * available=false and the card hides itself.
 */
export async function GET(req: Request) {
  const limited = rateLimit(req, "news", 60);
  if (limited) return limited;
  const topic = (new URL(req.url).searchParams.get("topic") ?? "").trim().slice(0, 120);
  const empty = { available: false, topic, news: [], videos: [], sources: [] };
  if (!topic || !monidConfigured()) return Response.json(empty, { headers: { "cache-control": "no-store" } });
  const data = await getLatestNews(topic);
  if (!data) return Response.json(empty, { headers: { "cache-control": "public, max-age=60" } });
  return Response.json(
    { available: true, ...data },
    // CDN cache ~1 h per topic, so repeated views do not spend Monid balance.
    { headers: { "cache-control": "public, s-maxage=3600, stale-while-revalidate=86400" } },
  );
}
