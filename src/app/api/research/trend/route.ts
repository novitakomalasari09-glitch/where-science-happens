import { researchErrorResponse, CACHE_HEADERS } from "@/lib/openalex/api-response";
import { decodeTrendRef } from "@/lib/openalex/ref";
import { getResearchTrend } from "@/lib/openalex/trend";
import type { ResearchTrend } from "@/lib/openalex/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/research/trend?ref=<data_ref> -> papers per publication year from OpenAlex (cached 10 min per URL). */
export async function GET(req: Request) {
  const ref = new URL(req.url).searchParams.get("ref") ?? "";
  try {
    const { from_cache: _fromCache, ...data } = await getResearchTrend(decodeTrendRef(ref), req.signal);
    void _fromCache;
    const body: ResearchTrend = data;
    return Response.json(body, { headers: CACHE_HEADERS });
  } catch (error) {
    return researchErrorResponse(error, "/api/research/trend");
  }
}
