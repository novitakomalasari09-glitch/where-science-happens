import {
  compareParamsSchema,
  detailParamsSchema,
  researchParamsSchema,
  type CompareParams,
  type CompareParamsInput,
  type DetailParams,
  type DetailParamsInput,
  trendParamsSchema,
  type ResearchParams,
  type ResearchParamsInput,
  type TrendParams,
  type TrendParamsInput,
} from "./params";

/**
 * A compact, URL-safe, deterministic reference to a query, so any server instance can re-fetch
 * the same data (no shared memory needed). Format: base64url(JSON array).
 *
 *   v1 (country counts, still decoded; no longer emitted):
 *     [1, search_terms, from_year, to_year, oa 0|1, countries?]
 *   v2 (kind discriminator in slot 1):
 *     [2, "country", search_terms, from_year, to_year, oa 0|1, countries?]   WorldMap, RankingChart
 *     [2, "trend",   search_terms, from_year, to_year, oa 0|1, country?]     TrendChart
 *     [2, "detail",  search_terms, from_year, to_year, oa 0|1, country]      CountryDetail
 *     [2, "compare", search_terms, from_year, to_year, oa 0|1, countries[]]  CompareCountries
 *
 * Typical refs are 50-80 characters.
 */
const V1 = 1;
const V2 = 2;
const MAX_REF_LENGTH = 400;

export type DataRefKind = "country" | "trend" | "detail" | "compare";

export type DecodedDataRef =
  | { kind: "country"; params: ResearchParams }
  | { kind: "trend"; params: TrendParams }
  | { kind: "detail"; params: DetailParams }
  | { kind: "compare"; params: CompareParams };

export class InvalidDataRefError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidDataRefError";
  }
}

const pack = (value: unknown[]) => Buffer.from(JSON.stringify(value), "utf8").toString("base64url");

/** data_ref for per-country counts (WorldMap, RankingChart). */
export function encodeDataRef(params: ResearchParamsInput): string {
  const p = researchParamsSchema.parse(params);
  const base = [V2, "country", p.search_terms, p.from_year, p.to_year, p.open_access_only ? 1 : 0];
  return pack(p.countries ? [...base, p.countries] : base);
}

/** data_ref for papers per year (TrendChart). */
export function encodeTrendRef(params: TrendParamsInput): string {
  const p = trendParamsSchema.parse(params);
  const base = [V2, "trend", p.search_terms, p.from_year, p.to_year, p.open_access_only ? 1 : 0];
  return pack(p.country ? [...base, p.country] : base);
}

/** data_ref for one country's detail card (CountryDetail). */
export function encodeDetailRef(params: DetailParamsInput): string {
  const p = detailParamsSchema.parse(params);
  return pack([V2, "detail", p.search_terms, p.from_year, p.to_year, p.open_access_only ? 1 : 0, p.country]);
}

/** data_ref for a 2–4 country comparison over time (CompareCountries). */
export function encodeCompareRef(params: CompareParamsInput): string {
  const p = compareParamsSchema.parse(params);
  return pack([V2, "compare", p.search_terms, p.from_year, p.to_year, p.open_access_only ? 1 : 0, p.countries]);
}

/** Decodes any ref (v1 or v2) into its kind and validated params. */
export function decodeAnyRef(ref: string): DecodedDataRef {
  if (!ref || ref.length > MAX_REF_LENGTH || !/^[A-Za-z0-9_-]+$/.test(ref)) {
    throw new InvalidDataRefError("data_ref tidak valid.");
  }
  let packed: unknown;
  try {
    packed = JSON.parse(Buffer.from(ref, "base64url").toString("utf8"));
  } catch {
    throw new InvalidDataRefError("data_ref tidak dapat dibaca.");
  }
  if (!Array.isArray(packed)) throw new InvalidDataRefError("data_ref tidak dapat dibaca.");

  let kind: unknown;
  let fields: unknown[];
  if (packed[0] === V1) {
    kind = "country";
    fields = packed.slice(1);
  } else if (packed[0] === V2) {
    kind = packed[1];
    fields = packed.slice(2);
  } else {
    throw new InvalidDataRefError("Versi data_ref tidak dikenal.");
  }

  const [search_terms, from_year, to_year, oa, extra] = fields;
  const invalid = (issues: { message: string }[]) =>
    new InvalidDataRefError(`data_ref tidak valid: ${issues.map((i) => i.message).join("; ")}`);

  if (kind === "country") {
    const parsed = researchParamsSchema.safeParse({
      search_terms,
      from_year,
      to_year,
      open_access_only: oa === 1,
      countries: extra === undefined ? undefined : extra,
    });
    if (!parsed.success) throw invalid(parsed.error.issues);
    return { kind, params: parsed.data };
  }
  if (kind === "trend") {
    const parsed = trendParamsSchema.safeParse({
      search_terms,
      from_year,
      to_year,
      open_access_only: oa === 1,
      country: extra === undefined ? undefined : extra,
    });
    if (!parsed.success) throw invalid(parsed.error.issues);
    return { kind, params: parsed.data };
  }
  if (kind === "detail") {
    const parsed = detailParamsSchema.safeParse({ search_terms, from_year, to_year, open_access_only: oa === 1, country: extra });
    if (!parsed.success) throw invalid(parsed.error.issues);
    return { kind, params: parsed.data };
  }
  if (kind === "compare") {
    const parsed = compareParamsSchema.safeParse({ search_terms, from_year, to_year, open_access_only: oa === 1, countries: extra });
    if (!parsed.success) throw invalid(parsed.error.issues);
    return { kind, params: parsed.data };
  }
  throw new InvalidDataRefError("Jenis data_ref tidak dikenal.");
}

/** Country-count params from a ref; throws if the ref is of another kind (e.g. a trend ref passed to WorldMap). */
export function decodeDataRef(ref: string): ResearchParams {
  const decoded = decodeAnyRef(ref);
  if (decoded.kind !== "country") {
    throw new InvalidDataRefError("data_ref ini untuk grafik tren, bukan untuk data per negara.");
  }
  return decoded.params;
}

/** Trend params from a ref; throws if the ref is of another kind. */
export function decodeTrendRef(ref: string): TrendParams {
  const decoded = decodeAnyRef(ref);
  if (decoded.kind !== "trend") {
    throw new InvalidDataRefError("data_ref ini untuk data per negara, bukan untuk grafik tren.");
  }
  return decoded.params;
}

/** Country-detail params from a ref; throws if the ref is of another kind. */
export function decodeDetailRef(ref: string): DetailParams {
  const decoded = decodeAnyRef(ref);
  if (decoded.kind !== "detail") throw new InvalidDataRefError("data_ref ini bukan untuk detail negara.");
  return decoded.params;
}

/** Compare params from a ref; throws if the ref is of another kind. */
export function decodeCompareRef(ref: string): CompareParams {
  const decoded = decodeAnyRef(ref);
  if (decoded.kind !== "compare") throw new InvalidDataRefError("data_ref ini bukan untuk perbandingan negara.");
  return decoded.params;
}
