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
