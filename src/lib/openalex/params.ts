import { z } from "zod";

export const DEFAULT_FROM_YEAR = 2020;
export const DEFAULT_TO_YEAR = 2025;
const MIN_YEAR = 1900;
const MAX_YEAR = new Date().getUTCFullYear() + 1;

/** Commas separate OpenAlex filters and `|` means OR, so strip both; collapse whitespace; lower-case for stable cache keys. */
export function normalizeSearchTerms(raw: string): string {
  return raw.replace(/[,|]/g, " ").replace(/\s+/g, " ").trim().toLowerCase();
}

const year = z.number().int().min(MIN_YEAR).max(MAX_YEAR);

/** Parameters for a "research by country" query. The parsed output is the normalized form. */
export const researchParamsSchema = z
  .object({
    search_terms: z
      .string()
      .transform(normalizeSearchTerms)
      .pipe(z.string().min(2, "search_terms terlalu pendek").max(120, "search_terms terlalu panjang")),
    from_year: year.default(DEFAULT_FROM_YEAR),
    to_year: year.default(DEFAULT_TO_YEAR),
    open_access_only: z.boolean().default(false),
    countries: z
      .array(
        z
          .string()
          .trim()
          .toUpperCase()
          .regex(/^[A-Z]{2}$/, "kode negara harus ISO alpha-2"),
      )
      .max(20)
      .optional()
      // Sorted and de-duplicated so equal queries give equal refs and cache keys.
      .transform((list) => (list && list.length ? [...new Set(list)].sort() : undefined)),
  })
  .refine((p) => p.from_year <= p.to_year, { message: "from_year harus <= to_year", path: ["from_year"] });

export type ResearchParamsInput = z.input<typeof researchParamsSchema>;
export type ResearchParams = z.output<typeof researchParamsSchema>;

// ── Trend ("how has X changed") ─────────────────────────────────────────────

/** Current calendar year (UTC). Trends default to the last 15 full years plus this (incomplete) year. */
export function currentYear(): number {
  return new Date().getUTCFullYear();
}

const iso2 = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{2}$/, "kode negara harus ISO alpha-2");

/** Parameters for a "research trend" query (papers per publication year). Defaults are resolved at parse time. */
export const trendParamsSchema = z
  .object({
    search_terms: z
      .string()
      .transform(normalizeSearchTerms)
      .pipe(z.string().min(2, "search_terms terlalu pendek").max(120, "search_terms terlalu panjang")),
    country: iso2.optional(),
    from_year: year.optional(),
    to_year: year.optional(),
    open_access_only: z.boolean().default(false),
  })
  .transform((p) => {
    const to = Math.min(p.to_year ?? currentYear(), currentYear());
    return { ...p, to_year: to, from_year: p.from_year ?? to - 15 };
  })
  .refine((p) => p.from_year <= p.to_year, { message: "from_year harus <= to_year", path: ["from_year"] })
  .refine((p) => p.to_year - p.from_year <= 80, { message: "rentang tahun terlalu panjang", path: ["from_year"] });

export type TrendParamsInput = z.input<typeof trendParamsSchema>;
export type TrendParams = z.output<typeof trendParamsSchema>;

// ── Country detail ("tell me about <country>") ─────────────────────────────

/** Parameters for a country-detail query: one author country + the same topic/years/OA as research_by_country. */
export const detailParamsSchema = z
  .object({
    country: iso2,
    search_terms: z
      .string()
      .transform(normalizeSearchTerms)
      .pipe(z.string().min(2, "search_terms terlalu pendek").max(120, "search_terms terlalu panjang")),
    from_year: year.default(DEFAULT_FROM_YEAR),
    to_year: year.default(DEFAULT_TO_YEAR),
    open_access_only: z.boolean().default(false),
  })
  .refine((p) => p.from_year <= p.to_year, { message: "from_year harus <= to_year", path: ["from_year"] });

export type DetailParamsInput = z.input<typeof detailParamsSchema>;
export type DetailParams = z.output<typeof detailParamsSchema>;

// ── Compare 2–4 countries over time ─────────────────────────────────────────

/** Parameters for a compare query. Countries keep the user's order (de-duplicated) so colours follow the question. */
export const compareParamsSchema = z
  .object({
    countries: z
      .array(iso2)
      .transform((list) => [...new Set(list)])
      .pipe(z.array(z.string()).min(2, "minimal 2 negara").max(4, "maksimal 4 negara")),
    search_terms: z
      .string()
      .transform(normalizeSearchTerms)
      .pipe(z.string().min(2, "search_terms terlalu pendek").max(120, "search_terms terlalu panjang")),
    from_year: year.optional(),
    to_year: year.optional(),
    open_access_only: z.boolean().default(false),
  })
  .transform((p) => {
    const to = Math.min(p.to_year ?? currentYear(), currentYear());
    return { ...p, to_year: to, from_year: p.from_year ?? to - 15 };
  })
  .refine((p) => p.from_year <= p.to_year, { message: "from_year harus <= to_year", path: ["from_year"] })
  .refine((p) => p.to_year - p.from_year <= 80, { message: "rentang tahun terlalu panjang", path: ["from_year"] });

export type CompareParamsInput = z.input<typeof compareParamsSchema>;
export type CompareParams = z.output<typeof compareParamsSchema>;
