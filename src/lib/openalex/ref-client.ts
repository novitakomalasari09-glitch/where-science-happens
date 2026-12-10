/**
 * Browser-side helpers for data_refs (see ref.ts for the format). The filter chips on each card
 * read the years / open-access slots of a ref and write a new ref with different values; the server
 * still validates every ref it receives, so a bad edit just yields an "invalid_ref" error.
 */
export type RefKind = "country" | "trend" | "detail" | "compare";

export type RefFilters = { from: number; to: number; oa: boolean };

export type ReadRef = RefFilters & { kind: RefKind; terms: string; extra: unknown };

function fromBase64Url(s: string): string {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

function toBase64Url(s: string): string {
  const bytes = new TextEncoder().encode(s);
  let bin = "";
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

const KINDS: RefKind[] = ["country", "trend", "detail", "compare"];

/** Reads a ref's kind and filters, or null when it cannot be read (the card then shows no chips). */
export function readRef(ref: string | null | undefined): ReadRef | null {
  if (!ref) return null;
  try {
    const packed: unknown = JSON.parse(fromBase64Url(ref.trim()));
    if (!Array.isArray(packed)) return null;
    let kind: unknown;
    let fields: unknown[];
    if (packed[0] === 1) {
      kind = "country";
      fields = packed.slice(1);
    } else if (packed[0] === 2) {
      kind = packed[1];
      fields = packed.slice(2);
    } else return null;
    const [terms, from, to, oa, extra] = fields;
    if (!KINDS.includes(kind as RefKind) || typeof terms !== "string") return null;
    if (typeof from !== "number" || typeof to !== "number") return null;
    return { kind: kind as RefKind, terms, from, to, oa: oa === 1, extra };
  } catch {
    return null;
  }
}

/** The same query with other years / access, as a v2 ref. */
export function withFilters(base: ReadRef, f: RefFilters): string {
  const packed: unknown[] = [2, base.kind, base.terms, f.from, f.to, f.oa ? 1 : 0];
  if (base.extra !== undefined) packed.push(base.extra);
  return toBase64Url(JSON.stringify(packed));
}
