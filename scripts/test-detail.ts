/**
 * Live check of the step-4 OpenAlex layer (no LLM):
 *   npx tsx scripts/test-detail.ts
 * Prints China's "renewable energy" country detail and the Indonesia/Malaysia/Vietnam "malaria" comparison.
 */
import { existsSync } from "node:fs";

import { executeResearchCompare, executeResearchCountryDetail } from "../src/lib/tools";
import { getCompare } from "../src/lib/openalex/compare";
import { getCountryDetail } from "../src/lib/openalex/detail";

if (existsSync(".env")) process.loadEnvFile(".env");

async function main() {
  const d = await getCountryDetail({ country: "CN", search_terms: "renewable energy" });
  console.log("== CN renewable energy", `${d.query.from_year}-${d.query.to_year}`);
  console.log("papers", d.country_papers, "rank", d.rank, "of", d.countries_count, "share", (d.share_of_known * 100).toFixed(1) + "%");
  console.log("fields:", d.fields.map((f) => `${f.name} ${f.count}`).join(" | "));
  console.log("institutions:", d.institutions.map((i) => `${i.name} ${i.count}`).join(" | "));
  for (const p of d.top_papers) console.log(" paper:", p.year, p.cited_by_count, p.title.slice(0, 80), "|", p.venue, "|", p.url);
  console.log("sparkline:", d.sparkline.map((y) => `${y.year}:${y.count}`).join(" "));
  console.log("source:", d.source_url);
  const tool = await executeResearchCountryDetail({ country: "CN", search_terms: "renewable energy", language: "id" });
  console.log("tool headline (id):", tool.headline, "ref:", tool.data_ref);

  const c = await getCompare({ countries: ["ID", "MY", "VN"], search_terms: "malaria" });
  console.log("== malaria compare", `${c.query.from_year}-${c.query.to_year}`, "incomplete", c.incomplete_year);
  for (const s of c.series) console.log(s.country, "total", s.total_papers, "growth", s.growth_percent, "peak", s.peak_year, s.peak_count, "|", s.years.map((y) => y.count).join(","));
  const ct = await executeResearchCompare({ countries: ["ID", "MY", "VN", "XX"], search_terms: "malaria", language: "id" });
  console.log("tool headline (id):", ct.headline, "unknown:", ct.unknown_countries, "ref:", ct.data_ref);
  const bad = await executeResearchCompare({ countries: ["ID", "ZZ"], search_terms: "malaria" });
  console.log("one valid country ->", bad.error);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
