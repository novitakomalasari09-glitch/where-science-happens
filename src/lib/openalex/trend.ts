import { openAlexGet, OpenAlexError, openAlexUrl } from "./client";
import { currentYear, trendParamsSchema, type TrendParams, type TrendParamsInput } from "./params";
import type { ResearchTrend, YearCount } from "./types";

export type { ResearchTrend } from "./types";

type GroupByResponse = {
  meta?: { count?: number };
  group_by?: Array<{ key?: string; count?: number }>;
};

/** OpenAlex path for papers per publication year. Only the search terms need escaping. */
export function buildTrendPath(p: TrendParams): string {
  const filters = [
    `title_and_abstract.search:${encodeURIComponent(p.search_terms)}`,
    `publication_year:${p.from_year}-${p.to_year}`,
  ];
  if (p.country) filters.push(`authorships.countries:${p.country.toLowerCase()}`);
  if (p.open_access_only) filters.push("open_access.is_oa:true");
  return `/works?filter=${filters.join(",")}&group_by=publication_year&per_page=200`;
}

/**
 * Papers per publication year for a keyword search (title + abstract), optionally for one author country.
 * Missing years are filled with 0. Growth is computed over full years only (the current year is partial).
 * Throws a ZodError on bad params and an OpenAlexError when OpenAlex fails.
 */
export async function getResearchTrend(
  input: TrendParamsInput,
  signal?: AbortSignal,
): Promise<ResearchTrend & { from_cache: boolean }> {
  const query = trendParamsSchema.parse(input);
  const path = buildTrendPath(query);
  const { data, fetchedAt, fromCache } = await openAlexGet<GroupByResponse>(path, signal);

  if (!data || typeof data.meta?.count !== "number" || !Array.isArray(data.group_by)) {
    throw new OpenAlexError("invalid_response", "Format jawaban OpenAlex tidak dikenal.");
  }

  const byYear = new Map<number, number>();
  for (const group of data.group_by) {
    const year = Number(group.key);
    if (Number.isInteger(year) && typeof group.count === "number") byYear.set(year, group.count);
  }

  const thisYear = currentYear();
  const years: YearCount[] = [];
  for (let y = query.from_year; y <= query.to_year; y++) {
    years.push({ year: y, count: byYear.get(y) ?? 0, incomplete: y >= thisYear });
  }

  const full = years.filter((y) => !y.incomplete);
  const first = full[0] ?? null;
  const last = full.at(-1) ?? null;
  const growth =
    first && last && first.year !== last.year && first.count > 0
      ? Math.round(((last.count - first.count) / first.count) * 1000) / 10
      : null;
  const peak = full.reduce<YearCount | null>((best, y) => (y.count > 0 && (!best || y.count > best.count) ? y : best), null);

  return {
    query: {
      search_terms: query.search_terms,
      ...(query.country ? { country: query.country } : {}),
      from_year: query.from_year,
      to_year: query.to_year,
      open_access_only: query.open_access_only,
    },
    years,
    total_papers: data.meta.count,
    incomplete_year: years.some((y) => y.incomplete) ? thisYear : null,
    first_full_year: first?.year ?? null,
    last_full_year: last?.year ?? null,
    first_full_year_count: first?.count ?? null,
    last_full_year_count: last?.count ?? null,
    growth_percent: growth,
    peak_year: peak?.year ?? null,
    peak_count: peak?.count ?? null,
    fetched_at: fetchedAt,
    source_url: openAlexUrl(path),
    no_data: data.meta.count === 0,
    from_cache: fromCache,
  };
}
