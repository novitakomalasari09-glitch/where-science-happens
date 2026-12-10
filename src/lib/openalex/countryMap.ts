import { openAlexGet, OpenAlexError, openAlexUrl } from "./client";
import { researchParamsSchema, type ResearchParams, type ResearchParamsInput } from "./params";
import type { CountryCount, ResearchByCountry } from "./types";

export type { ResearchByCountry } from "./types";

type GroupByResponse = {
  meta?: { count?: number; groups_count?: number | null };
  group_by?: Array<{ key?: string; key_display_name?: string; count?: number }>;
};

const UNKNOWN_SUFFIX = "/countries/UNKNOWN";
const MULTI_COUNTRY_NOTE =
  "Papers with authors from several countries are counted once for each country, so country counts can add up to more than total_papers.";

/** OpenAlex path for the grouped works query. Only the search terms need escaping. */
export function buildCountryMapPath(p: ResearchParams): string {
  const filters = [
    `title_and_abstract.search:${encodeURIComponent(p.search_terms)}`,
    `publication_year:${p.from_year}-${p.to_year}`,
  ];
  if (p.open_access_only) filters.push("open_access.is_oa:true");
  if (p.countries?.length) filters.push(`authorships.countries:${p.countries.map((c) => c.toLowerCase()).join("|")}`);
  return `/works?filter=${filters.join(",")}&group_by=authorships.countries:include_unknown&per_page=200`;
}

/**
 * Paper counts per author country for a keyword search (title + abstract) in OpenAlex.
 * Throws a ZodError on bad params and an OpenAlexError when OpenAlex fails.
 */
export async function getResearchByCountry(
  input: ResearchParamsInput,
  signal?: AbortSignal,
): Promise<ResearchByCountry & { from_cache: boolean }> {
  const query = researchParamsSchema.parse(input);
  const path = buildCountryMapPath(query);
  const { data, fetchedAt, fromCache } = await openAlexGet<GroupByResponse>(path, signal);

  if (!data || typeof data.meta?.count !== "number" || !Array.isArray(data.group_by)) {
    throw new OpenAlexError("invalid_response", "Format jawaban OpenAlex tidak dikenal.");
  }

  const total = data.meta.count;
  let unknown = 0;
  const countries: CountryCount[] = [];
  for (const group of data.group_by) {
    const key = group.key ?? "";
    const count = typeof group.count === "number" ? group.count : 0;
    if (key.endsWith(UNKNOWN_SUFFIX)) {
      unknown += count;
      continue;
    }
    const iso2 = key.split("/").pop()?.toUpperCase() ?? "";
    if (!/^[A-Z]{2}$/.test(iso2) || count <= 0) continue;
    countries.push({ iso2, name: group.key_display_name || iso2, count });
  }
  countries.sort((a, b) => b.count - a.count || a.iso2.localeCompare(b.iso2));

  const known = Math.max(total - unknown, 0);
  return {
    query,
    total_papers: total,
    unknown_country_papers: unknown,
    known_country_papers: known,
    known_share: total > 0 ? known / total : 0,
    countries,
    groups_count: data.meta.groups_count ?? data.group_by.length,
    fetched_at: fetchedAt,
    source_url: openAlexUrl(path),
    no_data: total === 0 || countries.length === 0,
    note: MULTI_COUNTRY_NOTE,
    from_cache: fromCache,
  };
}
