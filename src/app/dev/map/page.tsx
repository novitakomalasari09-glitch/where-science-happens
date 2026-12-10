import "@openuidev/react-ui/styles/index.css";

import { notFound } from "next/navigation";

import { getResearchByCountry } from "@/lib/openalex/countryMap";
import { encodeDataRef } from "@/lib/openalex/ref";

import { ProgramPreview } from "../program-preview";

export const dynamic = "force-dynamic";

/**
 * Dev-only preview of the OpenUI parse/render path with real OpenAlex data, no LLM needed.
 * /dev/map?q=artificial+intelligence&label=kecerdasan+buatan&oa=1&from=2020&to=2025
 */
export default async function DevMapPage(props: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (process.env.NODE_ENV === "production" && process.env.ENABLE_DEV_PAGES !== "1") notFound();

  const sp = await props.searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const q = one(sp.q)?.trim() || "renewable energy";
  const label = one(sp.label)?.trim() || (q === "renewable energy" ? "energi terbarukan" : q);
  const from = Number(one(sp.from)) || undefined;
  const to = Number(one(sp.to)) || undefined;
  const oa = one(sp.oa) === "1";

  let dataRef: string;
  let error: string | null = null;
  try {
    // Warms the server cache and proves the params are valid; the component re-fetches by ref.
    const data = await getResearchByCountry({ search_terms: q, from_year: from, to_year: to, open_access_only: oa });
    dataRef = encodeDataRef(data.query);
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
    dataRef = "";
  }

  const years = `${from ?? 2020}-${to ?? 2025}`;
  const s = (text: string) => JSON.stringify(text); // OpenUI Lang strings use JSON escaping
  const program = [
    "root = Col([title, map])",
    `title = Title(${s(`Riset ${label} per negara`)})`,
    `map = WorldMap(${s(dataRef)}, ${s(`Paper ${label} per negara, ${years}`)}, ${s(label)})`,
  ].join("\n");

  return <ProgramPreview program={program} error={error} />;
}
