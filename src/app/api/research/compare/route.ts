import { rateLimit } from "@/lib/rate-limit";
import { researchErrorResponse, CACHE_HEADERS } from "@/lib/openalex/api-response";
import { getCompare } from "@/lib/openalex/compare";
import { decodeCompareRef } from "@/lib/openalex/ref";
import type { ResearchCompare } from "@/lib/openalex/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/research/compare?ref=<data_ref> -> OpenAlex data for the card (cached 24 h per URL). */
export async function GET(req: Request) {
  // Protects the OpenAlex budget: 60 uncached lookups per 10 minutes per IP (CDN cache hits do not count).
  const limited = rateLimit(req, "research", 60);
  if (limited) return limited;
  const ref = new URL(req.url).searchParams.get("ref") ?? "";
  try {
    const { from_cache: _fromCache, ...data } = await getCompare(decodeCompareRef(ref), req.signal);
    void _fromCache;
    const body: ResearchCompare = data;
    return Response.json(body, { headers: CACHE_HEADERS });
  } catch (error) {
    return researchErrorResponse(error, "/api/research/compare");
  }
}
