import { tool } from "ai";
import { z } from "zod";

import { formatNumber, formatPercent, formatSignedPercent } from "@/lib/format";
import { COUNTRIES, countryName } from "@/lib/geo/countries";
import { getDictionary } from "@/lib/i18n/dictionary";
import { DEFAULT_LANG, type Lang } from "@/lib/i18n/languages";
import { OpenAlexError } from "@/lib/openalex/client";
import { getResearchByCountry, type ResearchByCountry } from "@/lib/openalex/countryMap";
import { currentYear, DEFAULT_FROM_YEAR, DEFAULT_TO_YEAR } from "@/lib/openalex/params";
import { getCompare, type ResearchCompare } from "@/lib/openalex/compare";
import { getCountryDetail, type ResearchCountryDetail } from "@/lib/openalex/detail";
import { encodeCompareRef, encodeDataRef, encodeDetailRef, encodeTrendRef } from "@/lib/openalex/ref";
import { getResearchTrend, type ResearchTrend } from "@/lib/openalex/trend";
import { getDiscussionPulse, getLatestNews } from "@/lib/monid/client";
import { within } from "@/lib/monid/core";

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
  /** How many countries have at least one paper. WorldMap colours all of them; RankingChart can list all of them. */
  countries_with_data: number | null;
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
      countries_with_data: data.countries.length,
      top_countries: data.countries.slice(0, 20).map((c) => ({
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
      countries_with_data: null,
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
    "happens, WHICH countries publish most, WHO leads and rankings. " +
    SEARCH_TERMS_HELP +
    "Returns data_ref (pass it unchanged to WorldMap or RankingChart), totals, countries_with_data, the top 20 countries and headline, " +
    "(WorldMap and RankingChart load and show every country with data, not only these 20), " +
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

// ── research_country_detail ─────────────────────────────────────────────────

export type ResearchCountryDetailToolResult = {
  data_ref: string | null;
  country: { iso2: string; name: string } | null;
  country_papers: number | null;
  rank: number | null;
  countries_count: number | null;
  share_of_known_percent: number | null;
  top_fields: string[];
  top_institutions: string[];
  top_paper: { title: string; year: number | null; cited_by_count: number } | null;
  headline: string | null;
  no_data: boolean;
  error: string | null;
};

export function buildDetailHeadline(data: ResearchCountryDetail, lang: Lang): string {
  const h = getDictionary(lang).headline;
  const name = countryName(data.query.country, lang);
  if (data.no_data || data.rank === null) return h.detailNoData(name);
  let text = h.detailLead(
    name,
    formatNumber(data.country_papers, lang),
    data.rank,
    formatNumber(data.countries_count, lang),
    formatPercent(data.share_of_known, lang),
  );
  if (data.institutions[0]) text += h.detailTopInstitution(data.institutions[0].name);
  return text;
}

export async function executeResearchCountryDetail(
  input: { country: string; search_terms: string; from_year?: number; to_year?: number; open_access_only?: boolean; language?: Lang },
  signal?: AbortSignal,
): Promise<ResearchCountryDetailToolResult> {
  const lang = input.language ?? DEFAULT_LANG;
  try {
    const data = await getCountryDetail(input, signal);
    const iso2 = data.query.country;
    return {
      data_ref: encodeDetailRef(data.query),
      country: { iso2, name: countryName(iso2, lang) },
      country_papers: data.country_papers,
      rank: data.rank,
      countries_count: data.countries_count,
      share_of_known_percent: Math.round(data.share_of_known * 1000) / 10,
      top_fields: data.fields.map((f) => f.name),
      top_institutions: data.institutions.map((i) => i.name),
      top_paper: data.top_papers[0]
        ? { title: data.top_papers[0].title, year: data.top_papers[0].year, cited_by_count: data.top_papers[0].cited_by_count }
        : null,
      headline: buildDetailHeadline(data, lang),
      no_data: data.no_data,
      error: null,
    };
  } catch (error) {
    return {
      data_ref: null,
      country: null,
      country_papers: null,
      rank: null,
      countries_count: null,
      share_of_known_percent: null,
      top_fields: [],
      top_institutions: [],
      top_paper: null,
      headline: null,
      no_data: false,
      error: errorMessage(error, "research_country_detail"),
    };
  }
}

const iso2Input = z.string().regex(/^[A-Za-z]{2}$/);

const researchCountryDetail = tool({
  description:
    "Profile of ONE country's research on a topic in OpenAlex: its paper count, rank and share among countries, top fields, " +
    "top institutions located in that country, the 5 most-cited papers and papers per year. Use it for 'tell me about " +
    "<country>'s <topic> research', country details/profiles, and when the user clicked 'View details' on a map or ranking " +
    "(the message context then carries country, search_terms, from_year, to_year and open_access_only: pass them unchanged). " +
    SEARCH_TERMS_HELP +
    "Returns data_ref (pass it unchanged to CountryDetail) and headline, a ready sentence you may quote verbatim.",
  inputSchema: z.object({
    country: iso2Input.describe('ISO 3166-1 alpha-2 code, e.g. "ID" for Indonesia, "CN" for China.'),
    search_terms: searchTermsInput,
    from_year: z.number().int().optional().describe(`First publication year (default ${DEFAULT_FROM_YEAR}).`),
    to_year: z.number().int().optional().describe(`Last publication year (default ${DEFAULT_TO_YEAR}).`),
    open_access_only: z.boolean().optional().describe("Only open-access papers (default false)."),
    language: languageInput,
  }),
  execute: (input, { abortSignal }) => executeResearchCountryDetail(input, abortSignal),
});

// ── research_compare ────────────────────────────────────────────────────────

export type ResearchCompareToolResult = {
  data_ref: string | null;
  countries: { iso2: string; name: string; total_papers: number; growth_percent: number | null; peak_year: number | null }[];
  unknown_countries: string[];
  from_year: number | null;
  to_year: number | null;
  incomplete_year: number | null;
  headline: string | null;
  no_data: boolean;
  error: string | null;
};

export function buildCompareHeadline(data: ResearchCompare, lang: Lang): string {
  const h = getDictionary(lang).headline;
  if (data.no_data) return h.compareNoData;
  const list = data.series.map((s) => `${countryName(s.country, lang)} ${formatNumber(s.total_papers, lang)}`);
  let text = h.compareLead(list);
  const best = data.series
    .filter((s) => s.growth_percent !== null)
    .sort((a, b) => (b.growth_percent ?? 0) - (a.growth_percent ?? 0))[0];
  if (best && best.growth_percent !== null && best.growth_percent > 0) {
    text += h.compareGrowth(countryName(best.country, lang), formatSignedPercent(best.growth_percent, lang));
  }
  return text;
}

export async function executeResearchCompare(
  input: { countries: string[]; search_terms: string; from_year?: number; to_year?: number; open_access_only?: boolean; language?: Lang },
  signal?: AbortSignal,
): Promise<ResearchCompareToolResult> {
  const lang = input.language ?? DEFAULT_LANG;
  const requested = input.countries.map((c) => c.trim().toUpperCase());
  const valid = [...new Set(requested.filter((c) => COUNTRIES[c]))];
  const unknown = requested.filter((c) => !COUNTRIES[c]);
  const empty = (error: string): ResearchCompareToolResult => ({
    data_ref: null,
    countries: [],
    unknown_countries: unknown,
    from_year: null,
    to_year: null,
    incomplete_year: null,
    headline: null,
    no_data: false,
    error,
  });
  if (valid.length < 2) return empty("Need at least 2 known ISO 3166-1 alpha-2 country codes to compare.");
  try {
    const data = await getCompare({ ...input, countries: valid.slice(0, 4) }, signal);
    return {
      data_ref: encodeCompareRef(data.query),
      countries: data.series.map((s) => ({
        iso2: s.country,
        name: countryName(s.country, lang),
        total_papers: s.total_papers,
        growth_percent: s.growth_percent,
        peak_year: s.peak_year,
      })),
      unknown_countries: unknown,
      from_year: data.query.from_year,
      to_year: data.query.to_year,
      incomplete_year: data.incomplete_year,
      headline: buildCompareHeadline(data, lang),
      no_data: data.no_data,
      error: null,
    };
  } catch (error) {
    return empty(errorMessage(error, "research_compare"));
  }
}

const researchCompare = tool({
  description:
    "Compare 2–4 countries' research on a topic over time in OpenAlex (papers per year per country, growth over full " +
    "years, peak year). Use it for 'compare A, B and C' questions. countries MUST be ISO 3166-1 alpha-2 codes " +
    '(e.g. Indonesia "ID", Malaysia "MY", Vietnam "VN"). ' +
    SEARCH_TERMS_HELP +
    "Returns data_ref (pass it unchanged to CompareCountries), unknown_countries (codes that were dropped) and headline.",
  inputSchema: z.object({
    countries: z.array(iso2Input).min(2).max(4).describe("2–4 ISO alpha-2 codes, in the order the user named them."),
    search_terms: searchTermsInput,
    from_year: z.number().int().optional().describe(`First publication year (default ${currentYear() - 15}).`),
    to_year: z.number().int().optional().describe(`Last publication year (default ${currentYear()}, incomplete).`),
    open_access_only: z.boolean().optional().describe("Only open-access papers (default false)."),
    language: languageInput,
  }),
  execute: (input, { abortSignal }) => executeResearchCompare(input, abortSignal),
});

// ── latest_news (Monid) ─────────────────────────────────────────────────────

const latestNews = tool({
  description:
    "Get the latest news articles and popular YouTube videos about a research topic from the live web, through Monid " +
    "(agent tool gateway: news search + YouTube search). Call it once AFTER the research tool, with the same English " +
    "search_terms. For a one-country question also pass country (ISO2) to get local news from that country. " +
    "The LatestNews panel loads the items itself, so never copy headlines into the answer. " +
    "Returns available (false when Monid is unavailable; the panel then hides itself), news_count and video_count.",
  inputSchema: z.object({
    search_terms: searchTermsInput,
    country: z.string().optional().describe('Optional ISO2 country code for local news, e.g. "ID".'),
    language: languageInput,
  }),
  execute: async ({ search_terms, country }) => {
    const data = await within(getLatestNews(search_terms, country).catch(() => null), 12000);
    return {
      // undefined: Monid is still working; the panel loads the result itself (timeline shows "fetched", not "unavailable").
      pending: data === undefined,
      available: !!data,
      topic: search_terms,
      country: data?.country ?? null,
      news_count: data?.news.length ?? 0,
      video_count: data?.videos.length ?? 0,
      news_titles: (data?.news ?? []).slice(0, 5).map((n) => n.title),
      via: "Monid",
      sources: data?.sources ?? [],
    };
  },
});

// ── discussion_pulse (Monid) ────────────────────────────────────────────────

const discussionPulse = tool({
  description:
    "Find who is talking about a research topic right now: Reddit threads and communities plus the most-engaged X posts, " +
    "through Monid (free Reddit + X search). Call it once AFTER the research tool, with the same English search_terms. " +
    "The DiscussionPulse card loads the posts itself, so never copy posts into the answer. Returns counts and the top " +
    "communities (pending=true when Monid is still collecting; the card finishes loading on its own).",
  inputSchema: z.object({
    search_terms: searchTermsInput,
    language: languageInput,
  }),
  execute: async ({ search_terms }) => {
    // X search takes ~20 s; do not hold the answer for it. The card fetches the cached result later.
    const data = await within(getDiscussionPulse(search_terms).catch(() => null), 9000);
    return {
      available: data !== null,
      pending: data === undefined,
      topic: search_terms,
      reddit_threads: data?.reddit.length ?? 0,
      x_posts: data?.x.length ?? 0,
      communities: (data?.communities ?? []).map((c) => "r/" + c.name),
      via: "Monid",
      sources: data?.sources ?? [],
    };
  },
});

/** Tools that run on our own server and work with any LLM provider. OpenAlex is the only data source. */
export const ownTools = {
  research_by_country: researchByCountry,
  research_trend: researchTrend,
  research_country_detail: researchCountryDetail,
  research_compare: researchCompare,
  latest_news: latestNews,
  discussion_pulse: discussionPulse,
} as const;

/** Gateway mode uses the same tools (no hosted search: OpenAlex is the only data source). */
export const appTools = ownTools;

export const appToolNames = new Set(Object.keys(appTools));
