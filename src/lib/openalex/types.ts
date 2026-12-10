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
