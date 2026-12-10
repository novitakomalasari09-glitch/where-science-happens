import { tool } from "ai";
import { z } from "zod";

import { formatNumber, formatPercent } from "@/lib/format";
import { countryName } from "@/lib/geo/countries";
import { getDictionary } from "@/lib/i18n/dictionary";
import { DEFAULT_LANG, type Lang } from "@/lib/i18n/languages";
import { OpenAlexError } from "@/lib/openalex/client";
import { getResearchByCountry, type ResearchByCountry } from "@/lib/openalex/countryMap";
import { currentYear, DEFAULT_FROM_YEAR, DEFAULT_TO_YEAR } from "@/lib/openalex/params";
import { encodeDataRef, encodeTrendRef } from "@/lib/openalex/ref";
import { getResearchTrend, type ResearchTrend } from "@/lib/openalex/trend";

// ── Shared ──────────────────────────────────────────────────────────────────

const languageInput = z
  .enum(["en", "id"])
  .optional()
  .describe('Language of the user\'s question: "id" for Indonesian, "en" for English. Sets the headline language.');

const searchTermsInput = z
  .string()
  .min(2)
  .max(120)
  .describe('English keywords searched in titles and abstracts, e.g. "renewable energy". No commas.');

const SEARCH_TERMS_HELP =
  "search_terms MUST be English keywords: translate Indonesian (or any other language) topics first, " +
  'e.g. "energi terbarukan" -> "renewable energy", "kecerdasan buatan" -> "artificial intelligence", ' +
  '"perubahan iklim" -> "climate change". ';

function errorMessage(error: unknown, tool: string): string {
  if (error instanceof OpenAlexError) return error.message;
  if (error instanceof z.ZodError) return `Invalid parameters: ${error.issues.map((i) => i.message).join("; ")}`;
  console.error(`${tool} failed:`, error instanceof Error ? error.message : error);
  return "Something went wrong while fetching OpenAlex data.";
}

// ── research_by_country ─────────────────────────────────────────────────────

/** Compact result the model sees. Every number here comes from OpenAlex, never from the model. */
export type ResearchByCountryToolResult = {
  data_ref: string | null;
  total_papers: number | null;
  known_share_percent: number | null;
  top_countries: { iso2: string; name: string; count: number }[];
  headline: string | null;
  no_data: boolean;
  error: string | null;
};

/** One ready-made sentence, e.g. "China leads with 198,356 papers, followed by United States (56,579) and India (55,068)." */
export function buildCountryHeadline(data: ResearchByCountry, lang: Lang): string {
  const h = getDictionary(lang).headline;
  if (data.no_data) return h.countryNoData;
  const [first, ...rest] = data.countries;
  const lead = h.countryLead(countryName(first.iso2, lang, first.name), formatNumber(first.count, lang));
  const followers = rest
    .slice(0, 2)
    .map((c) => `${countryName(c.iso2, lang, c.name)} (${formatNumber(c.count, lang)})`);
  return `${lead}${followers.length ? h.countryFollowers(followers) : ""}.`;
}

export async function executeResearchByCountry(
  input: { search_terms: string; from_year?: number; to_year?: number; open_access_only?: boolean; language?: Lang },
  signal?: AbortSignal,
): Promise<ResearchByCountryToolResult> {
  const lang = input.language ?? DEFAULT_LANG;
  try {
    const data = await getResearchByCountry(input, signal);
    return {
      data_ref: encodeDataRef(data.query),
      total_papers: data.total_papers,
      known_share_percent: Math.round(data.known_share * 1000) / 10,
      top_countries: data.countries.slice(0, 10).map((c) => ({
        iso2: c.iso2,
        name: countryName(c.iso2, lang, c.name),
        count: c.count,
      })),
      headline: buildCountryHeadline(data, lang),
      no_data: data.no_data,
      error: null,
    };
  } catch (error) {
    return {
      data_ref: null,
      total_papers: null,
      known_share_percent: null,
      top_countries: [],
      headline: null,
      no_data: false,
      error: errorMessage(error, "research_by_country"),
    };
  }
}

const researchByCountry = tool({
  description:
    "Count scholarly papers per author country in OpenAlex for a research topic. Use it for WHERE research on a topic " +
    "happens, WHICH countries publish most, WHO leads, rankings and comparisons between countries. " +
    SEARCH_TERMS_HELP +
    "Returns data_ref (pass it unchanged to WorldMap or RankingChart), totals, the top 10 countries and headline, " +
    "a ready sentence in the requested language that you may quote verbatim.",
  inputSchema: z.object({
    search_terms: searchTermsInput,
    from_year: z.number().int().optional().describe(`First publication year (default ${DEFAULT_FROM_YEAR}).`),
    to_year: z.number().int().optional().describe(`Last publication year (default ${DEFAULT_TO_YEAR}).`),
    open_access_only: z
      .boolean()
      .optional()
      .describe("Only open-access papers (default false). Set true when the user asks for open access."),
    language: languageInput,
  }),
  execute: (input, { abortSignal }) => executeResearchByCountry(input, abortSignal),
});

// ── research_trend ──────────────────────────────────────────────────────────

export type ResearchTrendToolResult = {
  data_ref: string | null;
  total_papers: number | null;
  from_year: number | null;
  to_year: number | null;
  country: { iso2: string; name: string } | null;
  first_full_year: number | null;
  first_full_year_count: number | null;
  last_full_year: number | null;
  last_full_year_count: number | null;
  /** First full year -> last full year, computed in code. */
  growth_percent: number | null;
  peak_year: number | null;
  /** The current year, whose count is partial (null if outside the range). */
  incomplete_year: number | null;
  headline: string | null;
  no_data: boolean;
  error: string | null;
};

/** e.g. "In Indonesia, papers on this topic grew 312.4% from 2011 to 2025 (1,023 → 4,219 papers per year). The peak was 2025 with 4,219 papers. 2026 is still incomplete." */
export function buildTrendHeadline(data: ResearchTrend, lang: Lang): string {
  const h = getDictionary(lang).headline;
  if (data.no_data) return h.trendNoData;
  const place = h.trendPlace(data.query.country ? countryName(data.query.country, lang) : null);
  const n = (v: number) => formatNumber(v, lang);
  let text: string;
  if (
    data.growth_percent !== null &&
    data.first_full_year !== null &&
    data.last_full_year !== null &&
    data.first_full_year_count !== null &&
    data.last_full_year_count !== null
  ) {
    const verb = data.growth_percent > 0 ? "grew" : data.growth_percent < 0 ? "fell" : "flat";
    const pct = formatPercent(Math.abs(data.growth_percent) / 100, lang);
    text = h.trendChange(
      place,
      verb,
      pct,
      data.first_full_year,
      data.last_full_year,
      n(data.first_full_year_count),
      n(data.last_full_year_count),
    );
  } else {
    text = h.trendNoGrowth(place, data.query.from_year, data.query.to_year, n(data.total_papers));
  }
  if (data.peak_year !== null && data.peak_count !== null) text += h.trendPeak(data.peak_year, n(data.peak_count));
  if (data.incomplete_year !== null) text += h.trendIncomplete(data.incomplete_year);
  return text;
}

export async function executeResearchTrend(
  input: {
    search_terms: string;
    country?: string;
    from_year?: number;
    to_year?: number;
    open_access_only?: boolean;
    language?: Lang;
  },
  signal?: AbortSignal,
): Promise<ResearchTrendToolResult> {
  const lang = input.language ?? DEFAULT_LANG;
  try {
    const data = await getResearchTrend(input, signal);
    const iso2 = data.query.country;
    return {
      data_ref: encodeTrendRef(data.query),
      total_papers: data.total_papers,
      from_year: data.query.from_year,
      to_year: data.query.to_year,
      country: iso2 ? { iso2, name: countryName(iso2, lang) } : null,
      first_full_year: data.first_full_year,
      first_full_year_count: data.first_full_year_count,
      last_full_year: data.last_full_year,
      last_full_year_count: data.last_full_year_count,
      growth_percent: data.growth_percent,
      peak_year: data.peak_year,
      incomplete_year: data.incomplete_year,
      headline: buildTrendHeadline(data, lang),
      no_data: data.no_data,
      error: null,
    };
  } catch (error) {
    return {
      data_ref: null,
      total_papers: null,
      from_year: null,
      to_year: null,
      country: null,
      first_full_year: null,
      first_full_year_count: null,
      last_full_year: null,
      last_full_year_count: null,
      growth_percent: null,
      peak_year: null,
      incomplete_year: null,
      headline: null,
      no_data: false,
      error: errorMessage(error, "research_trend"),
    };
  }
}

const researchTrend = tool({
  description:
    "Count scholarly papers per publication year in OpenAlex for a research topic, worldwide or for ONE author country. " +
    "Use it for HOW research on a topic has CHANGED, trends, growth, or anything over time. " +
    SEARCH_TERMS_HELP +
    "Returns data_ref (pass it unchanged to TrendChart), totals, growth_percent over full years, the incomplete " +
    "current year, and headline, a ready sentence in the requested language that you may quote verbatim.",
  inputSchema: z.object({
    search_terms: searchTermsInput,
    country: z
      .string()
      .regex(/^[A-Za-z]{2}$/)
      .optional()
      .describe('ISO 3166-1 alpha-2 code when the user names ONE country, e.g. "ID" for Indonesia. Omit for worldwide.'),
    from_year: z
      .number()
      .int()
      .optional()
      .describe(`First publication year (default ${currentYear() - 15}).`),
    to_year: z
      .number()
      .int()
      .optional()
      .describe(`Last publication year (default ${currentYear()}, the current, incomplete year).`),
    open_access_only: z
      .boolean()
      .optional()
      .describe("Only open-access papers (default false). Set true when the user asks for open access."),
    language: languageInput,
  }),
  execute: (input, { abortSignal }) => executeResearchTrend(input, abortSignal),
});

/** Tools that run on our own server and work with any LLM provider. OpenAlex is the only data source. */
export const ownTools = {
  research_by_country: researchByCountry,
  research_trend: researchTrend,
} as const;

/** Gateway mode uses the same tools (no hosted search: OpenAlex is the only data source). */
export const appTools = ownTools;

export const appToolNames = new Set(Object.keys(appTools));
