import { tool } from "ai";
import { z } from "zod";

import { formatNumberId } from "@/lib/format";
import { countryNameId } from "@/lib/geo/countries";
import { getResearchByCountry, type ResearchByCountry } from "@/lib/openalex/countryMap";
import { OpenAlexError } from "@/lib/openalex/client";
import { DEFAULT_FROM_YEAR, DEFAULT_TO_YEAR } from "@/lib/openalex/params";
import { encodeDataRef } from "@/lib/openalex/ref";

/** Compact result the model sees. Every number here comes from OpenAlex, never from the model. */
export type ResearchByCountryToolResult = {
  data_ref: string | null;
  total_papers: number | null;
  known_share_percent: number | null;
  top_countries: { iso2: string; name: string; count: number }[];
  headline_id: string | null;
  no_data: boolean;
  error: string | null;
};

/** One ready-made Indonesian sentence, e.g. "Tiongkok memimpin dengan 198.356 paper, diikuti Amerika Serikat (56.579) dan India (55.068)." */
export function buildHeadlineId(data: ResearchByCountry): string {
  if (data.no_data) return "Tidak ada paper yang cocok untuk pencarian ini.";
  const [first, ...rest] = data.countries;
  const lead = `${countryNameId(first.iso2, first.name)} memimpin dengan ${formatNumberId(first.count)} paper`;
  const followers = rest.slice(0, 2).map((c) => `${countryNameId(c.iso2, c.name)} (${formatNumberId(c.count)})`);
  if (followers.length === 0) return `${lead}.`;
  return `${lead}, diikuti ${followers.join(" dan ")}.`;
}

export async function executeResearchByCountry(
  input: { search_terms: string; from_year?: number; to_year?: number; open_access_only?: boolean },
  signal?: AbortSignal,
): Promise<ResearchByCountryToolResult> {
  try {
    const data = await getResearchByCountry(input, signal);
    return {
      data_ref: encodeDataRef(data.query),
      total_papers: data.total_papers,
      known_share_percent: Math.round(data.known_share * 1000) / 10,
      top_countries: data.countries.slice(0, 10).map((c) => ({
        iso2: c.iso2,
        name: countryNameId(c.iso2, c.name),
        count: c.count,
      })),
      headline_id: buildHeadlineId(data),
      no_data: data.no_data,
      error: null,
    };
  } catch (error) {
    const message =
      error instanceof OpenAlexError
        ? error.message
        : error instanceof z.ZodError
          ? `Parameter tidak valid: ${error.issues.map((i) => i.message).join("; ")}`
          : "Terjadi kesalahan saat mengambil data OpenAlex.";
    if (!(error instanceof OpenAlexError) && !(error instanceof z.ZodError)) {
      console.error("research_by_country failed:", error instanceof Error ? error.message : error);
    }
    return {
      data_ref: null,
      total_papers: null,
      known_share_percent: null,
      top_countries: [],
      headline_id: null,
      no_data: false,
      error: message,
    };
  }
}

const researchByCountry = tool({
  description:
    "Count scholarly papers per author country in OpenAlex for a research topic. Use it for any question about " +
    "WHERE research on a topic happens or WHICH countries publish the most on it. " +
    "search_terms MUST be English keywords: translate Indonesian (or any other language) topics first, " +
    'e.g. "energi terbarukan" -> "renewable energy", "kecerdasan buatan" -> "artificial intelligence", ' +
    '"perubahan iklim" -> "climate change". Returns data_ref (pass it unchanged to WorldMap), totals, ' +
    "the top 10 countries and headline_id, a ready Indonesian sentence you may quote verbatim.",
  inputSchema: z.object({
    search_terms: z
      .string()
      .min(2)
      .max(120)
      .describe('English keywords searched in titles and abstracts, e.g. "renewable energy". No commas.'),
    from_year: z
      .number()
      .int()
      .optional()
      .describe(`First publication year (default ${DEFAULT_FROM_YEAR}).`),
    to_year: z
      .number()
      .int()
      .optional()
      .describe(`Last publication year (default ${DEFAULT_TO_YEAR}).`),
    open_access_only: z
      .boolean()
      .optional()
      .describe("Only open-access papers (default false). Set true when the user asks for open access."),
  }),
  execute: (input, { abortSignal }) => executeResearchByCountry(input, abortSignal),
});

/** Tools that run on our own server and work with any LLM provider. OpenAlex is the only data source. */
export const ownTools = {
  research_by_country: researchByCountry,
} as const;

/** Gateway mode uses the same tools (no hosted search: OpenAlex is the only data source). */
export const appTools = ownTools;

export const appToolNames = new Set(Object.keys(appTools));
