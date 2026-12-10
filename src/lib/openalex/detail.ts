import { openAlexGet, OpenAlexError, openAlexUrl } from "./client";
import { getResearchByCountry } from "./countryMap";
import { detailParamsSchema, type DetailParams, type DetailParamsInput } from "./params";
import { getResearchTrend } from "./trend";
import type { CitedPaper, NamedCount, ResearchCountryDetail } from "./types";

export type { ResearchCountryDetail } from "./types";

type Group = { key?: string; key_display_name?: string; count?: number };
type GroupByResponse = { meta?: { count?: number }; group_by?: Group[] };
type WorksResponse = {
  meta?: { count?: number };
  results?: Array<{
    id?: string;
    doi?: string | null;
    display_name?: string | null;
    publication_year?: number | null;
    cited_by_count?: number | null;
    primary_location?: { source?: { display_name?: string | null } | null } | null;
  }>;
};
type InstitutionsResponse = { results?: Array<{ id?: string; display_name?: string; country_code?: string | null }> };

const TOP_FIELDS = 6;
const TOP_INSTITUTIONS = 6;
/** Institution groups fetched before keeping only those located in the country (co-authors abroad are mixed in). */
const INSTITUTION_CANDIDATES = 40;

const shortId = (key: string | undefined) => (key ?? "").split("/").pop() ?? "";

function baseFilters(p: DetailParams): string[] {
  const filters = [
    "title_and_abstract.search:" + encodeURIComponent(p.search_terms),
    "publication_year:" + p.from_year + "-" + p.to_year,
  ];
  if (p.open_access_only) filters.push("open_access.is_oa:true");
  return filters;
}

const countryFilter = (p: DetailParams) => "authorships.countries:" + p.country.toLowerCase();

export function buildDetailPaths(p: DetailParams) {
  const base = baseFilters(p);
  const inCountry = [...base, countryFilter(p)].join(",");
  return {
    fields: "/works?filter=" + inCountry + "&group_by=primary_topic.field.id&per_page=50",
    // Institutions on papers whose authors include an institution in the country; filtered again below.
    institutions:
      "/works?filter=" +
      [...base, "authorships.institutions.country_code:" + p.country.toLowerCase()].join(",") +
      "&group_by=authorships.institutions.id&per_page=" +
      INSTITUTION_CANDIDATES,
    papers:
      "/works?filter=" +
      inCountry +
      "&sort=cited_by_count:desc&per_page=5&select=id,doi,display_name,publication_year,cited_by_count,primary_location",
    works: "/works?filter=" + inCountry,
  };
}

/**
 * One country's profile for a topic: rank/share among countries, top fields, top institutions located in the
 * country, the 5 most-cited papers and papers per year. All from OpenAlex, in parallel, cached per URL.
 */
export async function getCountryDetail(
  input: DetailParamsInput,
  signal?: AbortSignal,
): Promise<ResearchCountryDetail & { from_cache: boolean }> {
  const p = detailParamsSchema.parse(input);
  const paths = buildDetailPaths(p);

  const [byCountry, fieldsRes, instRes, papersRes, trend] = await Promise.all([
    getResearchByCountry({ search_terms: p.search_terms, from_year: p.from_year, to_year: p.to_year, open_access_only: p.open_access_only }, signal),
    openAlexGet<GroupByResponse>(paths.fields, signal),
    openAlexGet<GroupByResponse>(paths.institutions, signal),
    openAlexGet<WorksResponse>(paths.papers, signal),
    getResearchTrend(
      { search_terms: p.search_terms, country: p.country, from_year: p.from_year, to_year: p.to_year, open_access_only: p.open_access_only },
      signal,
    ),
  ]);

  if (!Array.isArray(fieldsRes.data?.group_by) || !Array.isArray(instRes.data?.group_by) || !Array.isArray(papersRes.data?.results)) {
    throw new OpenAlexError("invalid_response", "Format jawaban OpenAlex tidak dikenal.");
  }

  const fields: NamedCount[] = fieldsRes.data.group_by
    .filter((g) => typeof g.count === "number" && g.count > 0 && shortId(g.key) && shortId(g.key) !== "unknown")
    .slice(0, TOP_FIELDS)
    .map((g) => ({ id: shortId(g.key), name: g.key_display_name || shortId(g.key), count: g.count as number }));

  // Keep only institutions located in the country: one cheap list lookup of the candidates' country codes.
  const candidates = instRes.data.group_by
    .filter((g) => typeof g.count === "number" && g.count > 0 && /^I\d+$/.test(shortId(g.key)))
    .map((g) => ({ id: shortId(g.key), name: g.key_display_name || shortId(g.key), count: g.count as number }));
  let institutions: NamedCount[] = [];
  if (candidates.length) {
    const lookup = await openAlexGet<InstitutionsResponse>(
      "/institutions?filter=openalex:" + candidates.map((c) => c.id).join("|") + "&select=id,display_name,country_code&per_page=50",
      signal,
    );
    const countryOf = new Map<string, { code: string; name: string }>();
    for (const r of lookup.data?.results ?? []) {
      countryOf.set(shortId(r.id), { code: (r.country_code ?? "").toUpperCase(), name: r.display_name ?? "" });
    }
    institutions = candidates
      .filter((c) => countryOf.get(c.id)?.code === p.country)
      .slice(0, TOP_INSTITUTIONS)
      .map((c) => ({ ...c, name: countryOf.get(c.id)?.name || c.name }));
  }

  const top_papers: CitedPaper[] = papersRes.data.results
    .filter((w) => w.id)
    .map((w) => {
      const id = shortId(w.id ?? "");
      const doi = w.doi || null;
      return {
        id,
        title: (w.display_name || "").trim() || id,
        year: typeof w.publication_year === "number" ? w.publication_year : null,
        cited_by_count: typeof w.cited_by_count === "number" ? w.cited_by_count : 0,
        venue: w.primary_location?.source?.display_name || null,
        doi,
        url: doi && /^https?:\/\//.test(doi) ? doi : "https://openalex.org/" + id,
      };
    });

  const idx = byCountry.countries.findIndex((c) => c.iso2 === p.country);
  const entry = idx >= 0 ? byCountry.countries[idx] : null;
  const country_papers = entry?.count ?? 0;

  const fetchedTimes = [byCountry.fetched_at, fieldsRes.fetchedAt, instRes.fetchedAt, papersRes.fetchedAt, trend.fetched_at].sort();

  return {
    query: { country: p.country, search_terms: p.search_terms, from_year: p.from_year, to_year: p.to_year, open_access_only: p.open_access_only },
    country_papers,
    rank: entry ? idx + 1 : null,
    countries_count: byCountry.countries.length,
    share_of_known: byCountry.known_country_papers > 0 ? country_papers / byCountry.known_country_papers : 0,
    topic_total_papers: byCountry.total_papers,
    topic_known_share: byCountry.known_share,
    fields,
    institutions,
    top_papers,
    sparkline: trend.years,
    fetched_at: fetchedTimes[0],
    source_url: openAlexUrl(paths.works),
    no_data: country_papers === 0,
    from_cache: byCountry.from_cache && fieldsRes.fromCache && instRes.fromCache && papersRes.fromCache && trend.from_cache,
  };
}
