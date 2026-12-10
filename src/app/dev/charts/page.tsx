import "@openuidev/react-ui/styles/index.css";

import { notFound } from "next/navigation";

import { getResearchByCountry } from "@/lib/openalex/countryMap";
import { getCompare } from "@/lib/openalex/compare";
import { getCountryDetail } from "@/lib/openalex/detail";
import { encodeCompareRef, encodeDataRef, encodeDetailRef, encodeTrendRef } from "@/lib/openalex/ref";
import { getResearchTrend } from "@/lib/openalex/trend";

import { ProgramPreview } from "../program-preview";

export const dynamic = "force-dynamic";

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/**
 * Dev-only preview of WorldMap, RankingChart and TrendChart through the OpenUI Renderer with real
 * OpenAlex refs, no LLM needed. Gated like /dev/map (ENABLE_DEV_PAGES=1 in production).
 *
 *   /dev/charts?q=artificial+intelligence&trend=climate+change&country=ID&only=ranking|trend|map|detail|compare
 *     &detail=CN&detailq=renewable+energy&compare=ID,MY,VN&compareq=malaria&lang=en|id
 */
export default async function DevChartsPage(props: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (process.env.NODE_ENV === "production" && process.env.ENABLE_DEV_PAGES !== "1") notFound();

  const sp = await props.searchParams;
  const q = one(sp.q)?.trim() || "artificial intelligence";
  const trendQ = one(sp.trend)?.trim() || "climate change";
  const country = one(sp.country)?.trim() || "ID";
  const only = one(sp.only)?.trim();
  const detailCountry = (one(sp.detail)?.trim() || "CN").toUpperCase();
  const detailQ = one(sp.detailq)?.trim() || "renewable energy";
  const compareList = (one(sp.compare)?.trim() || "ID,MY,VN").split(",").map((c) => c.trim().toUpperCase()).filter(Boolean);
  const compareQ = one(sp.compareq)?.trim() || "malaria";
  const langArg = one(sp.lang) === "id" || one(sp.lang) === "en" ? one(sp.lang) : null;
  const wants = (id: string) => !only || only === id;

  let countryRef = "";
  let trendRef = "";
  let detailRef = "";
  let compareRef = "";
  const errors: string[] = [];
  // Warms the server cache and proves the params are valid; the components re-fetch by ref.
  await Promise.all([
    getResearchByCountry({ search_terms: q })
      .then((d) => (countryRef = encodeDataRef(d.query)))
      .catch((e: unknown) => errors.push(e instanceof Error ? e.message : String(e))),
    getResearchTrend({ search_terms: trendQ, country: country === "world" ? undefined : country })
      .then((d) => (trendRef = encodeTrendRef(d.query)))
      .catch((e: unknown) => errors.push(e instanceof Error ? e.message : String(e))),
    wants("detail")
      ? getCountryDetail({ country: detailCountry, search_terms: detailQ })
          .then((d) => (detailRef = encodeDetailRef(d.query)))
          .catch((e: unknown) => errors.push(e instanceof Error ? e.message : String(e)))
      : null,
    wants("compare")
      ? getCompare({ countries: compareList, search_terms: compareQ })
          .then((d) => (compareRef = encodeCompareRef(d.query)))
          .catch((e: unknown) => errors.push(e instanceof Error ? e.message : String(e)))
      : null,
  ]);

  const s = (text: string) => JSON.stringify(text); // OpenUI Lang strings use JSON escaping
  const parts: { id: string; line: string }[] = [
    { id: "ranking", line: `ranking = RankingChart(${s(countryRef)}, ${s(`Who leads ${q} research?`)}, ${s(q)}${langArg ? ", " + s(langArg) : ""})` },
    {
      id: "trend",
      line: `trend = TrendChart(${s(trendRef)}, ${s(`${trendQ} research over time`)}, ${s(trendQ)}${langArg ? ", " + s(langArg) : ""})`,
    },
    { id: "map", line: `map = WorldMap(${s(countryRef)}, ${s(`Where ${q} research happens`)}, ${s(q)}${langArg ? ", " + s(langArg) : ""})` },
    {
      id: "detail",
      line: `detail = CountryDetail(${s(detailRef)}, null, ${s(detailQ)}${langArg ? ", " + s(langArg) : ""})`,
    },
    {
      id: "compare",
      line: `compare = CompareCountries(${s(compareRef)}, ${s(`${compareQ}: ${compareList.join(", ")}`)}, ${s(compareQ)}${langArg ? ", " + s(langArg) : ""})`,
    },
  ].filter((p) => wants(p.id));

  const program = [
    `root = Col([title, ${parts.map((p) => p.id).join(", ")}])`,
    `title = Title("Charts preview")`,
    ...parts.map((p) => p.line),
  ].join("\n");

  return <ProgramPreview program={program} error={errors.length ? errors.join("; ") : null} />;
}
