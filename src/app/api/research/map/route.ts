import { z } from "zod";

import { OpenAlexError } from "@/lib/openalex/client";
import { getResearchByCountry } from "@/lib/openalex/countryMap";
import { decodeDataRef, InvalidDataRefError } from "@/lib/openalex/ref";
import type { ResearchByCountry } from "@/lib/openalex/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/research/map?ref=<data_ref> -> per-country paper counts from OpenAlex (cached 10 min per URL). */
export async function GET(req: Request) {
  const ref = new URL(req.url).searchParams.get("ref") ?? "";

  let params;
  try {
    params = decodeDataRef(ref);
  } catch (error) {
    const message = error instanceof InvalidDataRefError ? error.message : "data_ref tidak valid.";
    return Response.json({ error: { message } }, { status: 400 });
  }

  try {
    const { from_cache: _fromCache, ...data } = await getResearchByCountry(params, req.signal);
    void _fromCache;
    const body: ResearchByCountry = data;
    return Response.json(body, {
      headers: { "Cache-Control": "public, max-age=300, s-maxage=600, stale-while-revalidate=600" },
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return Response.json({ error: { message: "data_ref tidak valid." } }, { status: 400 });
    }
    const message =
      error instanceof OpenAlexError ? error.message : "Terjadi kesalahan saat mengambil data OpenAlex.";
    if (!(error instanceof OpenAlexError)) {
      console.error("/api/research/map failed:", error instanceof Error ? error.message : error);
    }
    return Response.json({ error: { message } }, { status: 502 });
  }
}
