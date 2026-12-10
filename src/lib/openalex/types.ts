/** Shapes shared by the server (OpenAlex layer, API route) and the browser (WorldMap). Types only. */

export type CountryCount = {
  /** ISO 3166-1 alpha-2, upper case (OpenAlex country key). */
  iso2: string;
  /** OpenAlex display name (English). */
  name: string;
  count: number;
};

export type ResearchByCountryQuery = {
  search_terms: string;
  from_year: number;
  to_year: number;
  open_access_only: boolean;
  countries?: string[];
};

export type ResearchByCountry = {
  query: ResearchByCountryQuery;
  /** Works matching the filter (meta.count). */
  total_papers: number;
  /** Works with no known author country (the OpenAlex "unknown" bucket). */
  unknown_country_papers: number;
  known_country_papers: number;
  /** known_country_papers / total_papers, 0..1 (0 when there are no papers). */
  known_share: number;
  /** Sorted by count, descending. A paper with authors in several countries counts once per country. */
  countries: CountryCount[];
  groups_count: number;
  fetched_at: string;
  /** Public OpenAlex URL of the request (never contains a key). */
  source_url: string;
  no_data: boolean;
  note: string;
};

export type ResearchTrendQuery = {
  search_terms: string;
  /** ISO alpha-2, upper case, when the trend is limited to one author country. */
  country?: string;
  from_year: number;
  to_year: number;
  open_access_only: boolean;
};

export type YearCount = {
  year: number;
  count: number;
  /** True for the current calendar year: OpenAlex is still indexing it. */
  incomplete: boolean;
};

export type ResearchTrend = {
  query: ResearchTrendQuery;
  /** Every year from from_year to to_year, ascending; years OpenAlex did not return are 0. */
  years: YearCount[];
  /** Works matching the filter in the whole range (meta.count). */
  total_papers: number;
  /** The current year when it is inside the range (partial data), else null. */
  incomplete_year: number | null;
  /** Full-year span used for growth (null when the range has no full year). */
  first_full_year: number | null;
  last_full_year: number | null;
  first_full_year_count: number | null;
  last_full_year_count: number | null;
  /** (last - first) / first * 100, one decimal; null if fewer than 2 full years or the first is 0. */
  growth_percent: number | null;
  /** Full year with the most papers (null when every full year is 0). */
  peak_year: number | null;
  peak_count: number | null;
  fetched_at: string;
  /** Public OpenAlex URL of the request (never contains a key). */
  source_url: string;
  no_data: boolean;
};

export type NamedCount = {
  /** OpenAlex short id, e.g. "21" (field) or "I99065089" (institution). */
  id: string;
  /** OpenAlex display name (English). */
  name: string;
  count: number;
};

export type CitedPaper = {
  /** OpenAlex work id, e.g. "W4220934237". */
  id: string;
  title: string;
  year: number | null;
  cited_by_count: number;
  venue: string | null;
  doi: string | null;
  /** DOI URL when present, else the OpenAlex work page. */
  url: string;
};

export type ResearchCountryDetailQuery = {
  country: string;
  search_terms: string;
  from_year: number;
  to_year: number;
  open_access_only: boolean;
};

export type ResearchCountryDetail = {
  query: ResearchCountryDetailQuery;
  /** Papers on the topic with at least one author from the country. */
  country_papers: number;
  /** Rank among countries for the same topic/years (null when the country has no papers). */
  rank: number | null;
  countries_count: number;
  /** country_papers / papers with a known author country, 0..1. */
  share_of_known: number;
  /** All papers on the topic worldwide (same filter, no country). */
  topic_total_papers: number;
  topic_known_share: number;
  /** Top fields (OpenAlex primary_topic.field), at most 6. */
  fields: NamedCount[];
  /** Top institutions located in the country, at most 6. */
  institutions: NamedCount[];
  /** Top 5 most-cited papers with an author from the country. */
  top_papers: CitedPaper[];
  /** Papers per year for the country in the same range (full years flagged). */
  sparkline: YearCount[];
  fetched_at: string;
  /** Public OpenAlex URL of the country-filtered works (never contains a key). */
  source_url: string;
  no_data: boolean;
};

export type CompareSeries = {
  country: string;
  total_papers: number;
  years: YearCount[];
  first_full_year: number | null;
  last_full_year: number | null;
  growth_percent: number | null;
  peak_year: number | null;
  peak_count: number | null;
  source_url: string;
};

export type ResearchCompare = {
  query: { countries: string[]; search_terms: string; from_year: number; to_year: number; open_access_only: boolean };
  series: CompareSeries[];
  incomplete_year: number | null;
  fetched_at: string;
  no_data: boolean;
};

/** Error body of the /api/research/* routes. `code` lets the UI show a localized message. */
export type ResearchApiError = {
  error: { message: string; code: "invalid_ref" | "timeout" | "rate_limited" | "http" | "network" | "invalid_response" | "unknown" };
};
