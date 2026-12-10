import { researchParamsSchema, type ResearchParams, type ResearchParamsInput } from "./params";

/**
 * A compact, URL-safe, deterministic reference to a query, so any server instance can re-fetch
 * the same data (no shared memory needed). Format: base64url(JSON array)
 *   [version, search_terms, from_year, to_year, open_access 0|1, countries?]
 * Refs stay under 120 characters for search terms up to ~60 characters (typical refs: 45-70).
 */
const VERSION = 1;
const MAX_REF_LENGTH = 400;

type Packed = [number, string, number, number, 0 | 1] | [number, string, number, number, 0 | 1, string[]];

export function encodeDataRef(params: ResearchParamsInput): string {
  const p = researchParamsSchema.parse(params);
  const packed: Packed = p.countries
    ? [VERSION, p.search_terms, p.from_year, p.to_year, p.open_access_only ? 1 : 0, p.countries]
    : [VERSION, p.search_terms, p.from_year, p.to_year, p.open_access_only ? 1 : 0];
  return Buffer.from(JSON.stringify(packed), "utf8").toString("base64url");
}

export class InvalidDataRefError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidDataRefError";
  }
}

export function decodeDataRef(ref: string): ResearchParams {
  if (!ref || ref.length > MAX_REF_LENGTH || !/^[A-Za-z0-9_-]+$/.test(ref)) {
    throw new InvalidDataRefError("data_ref tidak valid.");
  }
  let packed: unknown;
  try {
    packed = JSON.parse(Buffer.from(ref, "base64url").toString("utf8"));
  } catch {
    throw new InvalidDataRefError("data_ref tidak dapat dibaca.");
  }
  if (!Array.isArray(packed) || packed[0] !== VERSION) {
    throw new InvalidDataRefError("Versi data_ref tidak dikenal.");
  }
  const [, search_terms, from_year, to_year, oa, countries] = packed as unknown[];
  const parsed = researchParamsSchema.safeParse({
    search_terms,
    from_year,
    to_year,
    open_access_only: oa === 1,
    countries: countries === undefined ? undefined : countries,
  });
  if (!parsed.success) {
    throw new InvalidDataRefError(`data_ref tidak valid: ${parsed.error.issues.map((i) => i.message).join("; ")}`);
  }
  return parsed.data;
}
