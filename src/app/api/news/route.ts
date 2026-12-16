import { getLatestNews, monidConfigured } from "@/lib/monid/client";
import { rateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * GET /api/news?topic=<english topic>[&country=<ISO2>] -> latest news (+ popular videos) via Monid.
 * With country: local news for a map drill-down (news only). Always 200: when Monid is not configured,
 * fails or finds nothing, available=false and the card hides itself.
 */
export async function GET(req: Request) {
  const limited = rateLimit(req, "news", 60);
  if (limited) return limited;
  const params = new URL(req.url).searchParams;
  const topic = (params.get("topic") ?? "").trim().slice(0, 120);
  const countryRaw = (params.get("country") ?? "").trim();
  const country = /^[A-Za-z]{2}$/.test(countryRaw) ? countryRaw.toUpperCase() : null;
  const empty = { available: false, topic, country, news: [], videos: [], sources: [], receipts: [] };
  if (!topic || !monidConfigured()) return Response.json(empty, { headers: { "cache-control": "no-store" } });
  const data = await getLatestNews(topic, country);
  if (!data) return Response.json(empty, { headers: { "cache-control": "public, max-age=60" } });
  return Response.json(
    { available: true, ...data },
    // CDN cache ~1 h per topic, so repeated views do not spend Monid balance.
    { headers: { "cache-control": "public, s-maxage=3600, stale-while-revalidate=86400" } },
  );
}
