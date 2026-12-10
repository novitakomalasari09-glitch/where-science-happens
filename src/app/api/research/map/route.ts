import { researchErrorResponse, CACHE_HEADERS } from "@/lib/openalex/api-response";
import { getResearchByCountry } from "@/lib/openalex/countryMap";
import { rateLimit } from "@/lib/rate-limit";
import { decodeDataRef } from "@/lib/openalex/ref";
import type { ResearchByCountry } from "@/lib/openalex/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/research/map?ref=<data_ref> -> per-country paper counts from OpenAlex (cached 24 h per URL).
 * Used by WorldMap and RankingChart (same "country" ref).
 */
export async function GET(req: Request) {
  // Protects the OpenAlex budget: 60 uncached lookups per 10 minutes per IP (CDN cache hits do not count).
  const limited = rateLimit(req, "research", 60);
  if (limited) return limited;
  const ref = new URL(req.url).searchParams.get("ref") ?? "";
  try {
    const { from_cache: _fromCache, ...data } = await getResearchByCountry(decodeDataRef(ref), req.signal);
    void _fromCache;
    const body: ResearchByCountry = data;
    return Response.json(body, { headers: CACHE_HEADERS });
  } catch (error) {
    return researchErrorResponse(error, "/api/research/map");
  }
}
