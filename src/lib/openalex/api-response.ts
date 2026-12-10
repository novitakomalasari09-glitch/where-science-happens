import { z } from "zod";

import { OpenAlexError } from "./client";
import { InvalidDataRefError } from "./ref";
import type { ResearchApiError } from "./types";

export const CACHE_HEADERS = { "Cache-Control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400" };

/** Maps a failure in a /api/research/* route to a JSON error with a code the UI can localize. */
export function researchErrorResponse(error: unknown, route: string): Response {
  const body = (code: ResearchApiError["error"]["code"], message: string): ResearchApiError => ({ error: { code, message } });
  if (error instanceof InvalidDataRefError) return Response.json(body("invalid_ref", error.message), { status: 400 });
  if (error instanceof z.ZodError) return Response.json(body("invalid_ref", "data_ref tidak valid."), { status: 400 });
  if (error instanceof OpenAlexError) return Response.json(body(error.kind, error.message), { status: 502 });
  console.error(`${route} failed:`, error instanceof Error ? error.message : error);
  return Response.json(body("unknown", "Terjadi kesalahan saat mengambil data OpenAlex."), { status: 502 });
}
