/**
 * Live smoke test against OpenAlex (no LLM needed):  npx tsx scripts/test-openalex.ts
 * Uses OPENALEX_API_KEY from the environment if set (never printed).
 */
import { formatNumberId, formatPercentId } from "../src/lib/format";
import { getResearchByCountry } from "../src/lib/openalex/countryMap";
import { decodeDataRef, encodeDataRef } from "../src/lib/openalex/ref";
import { executeResearchByCountry } from "../src/lib/tools";

async function main() {
  const params = { search_terms: "renewable energy", from_year: 2020, to_year: 2025 };
  console.log(`OpenAlex key: ${process.env.OPENALEX_API_KEY ? "set (Authorization header)" : "not set (keyless)"}`);

  for (const run of [1, 2]) {
    const t0 = performance.now();
    const data = await getResearchByCountry(params);
    const ms = Math.round(performance.now() - t0);
    console.log(`\n── Run ${run}: ${data.from_cache ? "served from cache" : "fetched from OpenAlex"} in ${ms} ms`);
    if (run === 2) continue;
    console.log("query:", JSON.stringify(data.query));
    console.log("total_papers:", formatNumberId(data.total_papers));
    console.log("unknown_country_papers:", formatNumberId(data.unknown_country_papers));
    console.log("known_country_papers:", formatNumberId(data.known_country_papers));
    console.log("known_share:", formatPercentId(data.known_share), `(${data.known_share.toFixed(4)})`);
    console.log("countries:", data.countries.length, "groups_count:", data.groups_count, "no_data:", data.no_data);
    console.log("top 5:");
    data.countries.slice(0, 5).forEach((c, i) => console.log(`  ${i + 1}. ${c.iso2} ${c.name}: ${formatNumberId(c.count)}`));
    console.log("source_url:", data.source_url);
    console.log("fetched_at:", data.fetched_at);
  }

  const ref = encodeDataRef(params);
  console.log(`\ndata_ref: ${ref} (${ref.length} chars) -> ${JSON.stringify(decodeDataRef(ref))}`);

  console.log("\n── Tool execute output (research_by_country):");
  console.log(JSON.stringify(await executeResearchByCountry(params), null, 2));

  console.log("\n── Tool with an empty result:");
  console.log(JSON.stringify(await executeResearchByCountry({ search_terms: "qwxzzv plorbtangle" })));
}

main().catch((error) => {
  console.error("FAILED:", error instanceof Error ? error.message : error);
  process.exit(1);
});
