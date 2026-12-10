/**
 * Live smoke test for step 3 against OpenAlex (no LLM needed):  npx tsx scripts/test-trend.ts
 * - research_trend for "climate change" in Indonesia (ID), headline in Indonesian and English
 * - research_by_country top 5 for "artificial intelligence" (the RankingChart data)
 * Uses OPENALEX_API_KEY from the environment if set (never printed).
 */
import { formatNumber, formatPercent } from "../src/lib/format";
import { getResearchByCountry } from "../src/lib/openalex/countryMap";
import { decodeAnyRef } from "../src/lib/openalex/ref";
import { getResearchTrend } from "../src/lib/openalex/trend";
import { executeResearchByCountry, executeResearchTrend } from "../src/lib/tools";

async function main() {
  console.log(`OpenAlex key: ${process.env.OPENALEX_API_KEY ? "set (Authorization header)" : "not set (keyless)"}`);

  console.log("\n── Trend: “climate change”, country ID (Indonesia)");
  const trend = await getResearchTrend({ search_terms: "climate change", country: "ID" });
  console.log("query:", JSON.stringify(trend.query));
  for (const y of trend.years) {
    console.log(`  ${y.year}  ${formatNumber(y.count, "id").padStart(7)}${y.incomplete ? "  (tahun belum lengkap)" : ""}`);
  }
  console.log("total_papers:", formatNumber(trend.total_papers, "id"));
  console.log(
    `growth ${trend.first_full_year} → ${trend.last_full_year}:`,
    trend.growth_percent === null ? "n/a" : `${trend.growth_percent}%`,
    `(${trend.first_full_year_count} → ${trend.last_full_year_count})`,
  );
  console.log("peak:", trend.peak_year, trend.peak_count, "| incomplete_year:", trend.incomplete_year);
  console.log("source_url:", trend.source_url);

  const toolId = await executeResearchTrend({ search_terms: "climate change", country: "ID", language: "id" });
  const toolEn = await executeResearchTrend({ search_terms: "climate change", country: "ID", language: "en" });
  console.log("\nresearch_trend tool (id):", JSON.stringify(toolId, null, 2));
  console.log("headline (en):", toolEn.headline);
  if (toolId.data_ref) console.log("data_ref decodes to:", JSON.stringify(decodeAnyRef(toolId.data_ref)));

  const world = await executeResearchTrend({ search_terms: "climate change", language: "en" });
  console.log("worldwide headline (en):", world.headline);

  console.log("\n── Ranking: “artificial intelligence” (2020–2025), top 5");
  const ai = await getResearchByCountry({ search_terms: "artificial intelligence" });
  ai.countries.slice(0, 5).forEach((c, i) => {
    const share = ai.known_country_papers > 0 ? c.count / ai.known_country_papers : 0;
    console.log(`  ${i + 1}. ${c.iso2} ${c.name.padEnd(16)} ${formatNumber(c.count, "en").padStart(9)}  ${formatPercent(share, "en")} of known-country papers`);
  });
  console.log(
    `total ${formatNumber(ai.total_papers, "en")}, known country ${formatPercent(ai.known_share, "en")}, countries ${ai.countries.length}`,
  );
  const rankEn = await executeResearchByCountry({ search_terms: "artificial intelligence", language: "en" });
  const rankId = await executeResearchByCountry({ search_terms: "artificial intelligence", language: "id" });
  console.log("headline (en):", rankEn.headline);
  console.log("headline (id):", rankId.headline);
  console.log("data_ref:", rankEn.data_ref);

  console.log("\n── Empty search:");
  console.log(JSON.stringify(await executeResearchTrend({ search_terms: "qwxzzv plorbtangle", language: "en" })));
}

main().catch((error) => {
  console.error("FAILED:", error instanceof Error ? error.message : error);
  process.exit(1);
});
