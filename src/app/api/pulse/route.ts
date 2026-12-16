import { getDiscussionPulse, monidConfigured } from "@/lib/monid/client";
import { rateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * GET /api/pulse?topic=<english topic> -> who is talking about the topic (Reddit threads + X posts) via
 * Monid's free social endpoints. Always 200; available=false hides the card.
 */
export async function GET(req: Request) {
  const limited = rateLimit(req, "pulse", 60);
  if (limited) return limited;
  const topic = (new URL(req.url).searchParams.get("topic") ?? "").trim().slice(0, 120);
  const empty = { available: false, topic, reddit: [], communities: [], x: [], sources: [], receipts: [] };
  if (!topic || !monidConfigured()) return Response.json(empty, { headers: { "cache-control": "no-store" } });
  const data = await getDiscussionPulse(topic);
  if (!data) return Response.json(empty, { headers: { "cache-control": "public, max-age=60" } });
  return Response.json({ available: true, ...data }, { headers: { "cache-control": data.receipts.every((r) => r.ok) ? "public, s-maxage=3600, stale-while-revalidate=86400" : "public, s-maxage=600" } });
}
