import { compareParamsSchema, type CompareParamsInput } from "./params";
import { getResearchTrend } from "./trend";
import type { ResearchCompare } from "./types";

export type { ResearchCompare } from "./types";

/**
 * Papers per year for 2–4 countries: one OpenAlex group_by=publication_year call per country, in parallel,
 * reusing the trend function and its cache. Growth is over full years only.
 */
export async function getCompare(input: CompareParamsInput, signal?: AbortSignal): Promise<ResearchCompare & { from_cache: boolean }> {
  const p = compareParamsSchema.parse(input);
  const trends = await Promise.all(
    p.countries.map((country) =>
      getResearchTrend(
        { search_terms: p.search_terms, country, from_year: p.from_year, to_year: p.to_year, open_access_only: p.open_access_only },
        signal,
      ),
    ),
  );
  return {
    query: { countries: p.countries, search_terms: p.search_terms, from_year: p.from_year, to_year: p.to_year, open_access_only: p.open_access_only },
    series: trends.map((t, i) => ({
      country: p.countries[i],
      total_papers: t.total_papers,
      years: t.years,
      first_full_year: t.first_full_year,
      last_full_year: t.last_full_year,
      growth_percent: t.growth_percent,
      peak_year: t.peak_year,
      peak_count: t.peak_count,
      source_url: t.source_url,
    })),
    incomplete_year: trends[0]?.incomplete_year ?? null,
    fetched_at: trends.map((t) => t.fetched_at).sort()[0] ?? new Date().toISOString(),
    no_data: trends.every((t) => t.no_data),
    from_cache: trends.every((t) => t.from_cache),
  };
}
