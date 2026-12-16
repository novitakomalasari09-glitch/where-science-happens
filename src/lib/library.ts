/**
 * The one component library, used by the browser (AgentInterface, dev preview) and, through
 * `openui generate src/lib/library.ts --spec`, by the server prompt (src/generated/spec.json).
 */
import type { PromptOptions } from "@openuidev/lang-core";
import {
  library as baseLibrary,
  promptOptions as basePromptOptions,
} from "@openuidev/intelligent-ui-library";

import { CompareCountries } from "@/components/genui/compare-countries";
import { CountryDetail } from "@/components/genui/country-detail";
import { RankingChart } from "@/components/genui/ranking-chart";
import { TrendChart } from "@/components/genui/trend-chart";
import { WorldMap } from "@/components/genui/world-map";
import { DiscussionPulse } from "@/components/genui/discussion-pulse";
import { LatestNews } from "@/components/genui/latest-news";
import { LocalizedTextComponent, LocalizedTitleComponent } from "@/components/genui/localized-text";

// No `slots`: intelligent-ui types every `children` prop as `Node` (z.any()), so any component is
// already allowed in Col/Row/Card/Box/Grid. `extend` rejects slots on such props
// ("Col has no content slot"), so our charts are added as plain components.
export const library = baseLibrary.extend({
  components: {
    add: [WorldMap, RankingChart, TrendChart, CountryDetail, CompareCountries, LatestNews, DiscussionPulse],
    override: [LocalizedTitleComponent, LocalizedTextComponent],
  },
});

// ── Prompt rules: one line per rule, easy to edit. ──────────────────────────
const researchRules: string[] = [
  // Language. ONE approach for chart labels: every research component takes an optional LAST prop lang
  // ("en" | "id"). The model sets it to the language of the user's question; the card then uses that
  // language for labels, numbers and country names. Without lang, a card follows the UI EN/ID toggle.
  "Reply in the language of the user's question (Indonesian or English). The UI language hint below is only a fallback when the question's language is unclear. Set the tools' language input to that same language (\"id\" or \"en\").",
  "Always pass the last prop lang (\"id\" or \"en\") = the language of the user's question to WorldMap, RankingChart, TrendChart, CountryDetail and CompareCountries.",
  // Question type -> tool + component
  "WHERE / which countries / map questions, and bare topic questions (e.g. \"fisheries research 2020-2025\"): call research_by_country, then render WorldMap(dataRef, title, topicLabel, lang).",
  "WHO LEADS / top / ranking / most questions: call research_by_country, then render RankingChart(dataRef, title, topicLabel, lang).",
  "HOW HAS X CHANGED / trend / over time / growth questions: call research_trend (pass country as ISO2 when the user names one country, e.g. \"ID\"), then render TrendChart(dataRef, title, topicLabel, lang).",
  "TELL ME ABOUT <country> / country detail / profile questions, and 'View details' clicks: call research_country_detail with the country ISO2 code, then render CountryDetail(dataRef, title, topicLabel, lang). A 'View details' click carries a context with action show_country_detail, country, search_terms, from_year, to_year and open_access_only: pass those values unchanged.",
  "COMPARE A, B (and C, D) questions: call research_compare with 2–4 ISO2 codes in the order the user named them, then render CompareCountries(dataRef, title, topicLabel, lang). If unknown_countries is not empty, say in one short line which ones were skipped.",
  // Honesty
  "Always pass the exact data_ref from the matching tool result: research_by_country refs for WorldMap and RankingChart, research_trend refs for TrendChart, research_country_detail refs for CountryDetail, research_compare refs for CompareCountries.",
  "Never type numbers yourself; the charts show them. Numbers in text may only be copied verbatim from the tool's headline.",
  "If the tool returns no_data or error, say so plainly; do not guess.",
  "Keep text short: one Title, at most one short Text line (the headline is a good choice), then the chart, then the LatestNews panel, then the DiscussionPulse card.",
  "LIVE WEB (Monid): after the research tool, also call latest_news and discussion_pulse once each with the same English search_terms (for a one-country question pass country to latest_news). Then, as the LAST items of the root Col, add news = LatestNews(topic, topicLabel, lang) and pulse = DiscussionPulse(topic, topicLabel, lang), where topic is the English search_terms (never translated) and topicLabel is the topic in the user's language; for a one-country question add the ISO2 country as the 4th LatestNews argument. If a Monid tool is unavailable, still add its card; it hides itself when there is nothing to show.",
];

// Real data_refs and headlines (December 2026), so these examples render if copied; in answers always use
// the ref and headline from this turn's tool result.
const mapExample = `root = Col([title, intro, map])
title = Title("Riset energi terbarukan per negara")
intro = Text("Negara dengan warna lebih gelap menerbitkan lebih banyak paper tentang energi terbarukan.", "sm")
map = WorldMap("WzIsImNvdW50cnkiLCJyZW5ld2FibGUgZW5lcmd5IiwyMDIwLDIwMjUsMF0", "Paper energi terbarukan per negara, 2020-2025", "energi terbarukan", "id")`;

const rankingExample = `root = Col([title, intro, chart])
title = Title("Who leads artificial intelligence research?")
intro = Text("United States leads with 80,903 papers, followed by China (77,413) and India (63,356).", "sm")
chart = RankingChart("WzIsImNvdW50cnkiLCJhcnRpZmljaWFsIGludGVsbGlnZW5jZSIsMjAyMCwyMDI1LDBd", "Top 10 countries in AI research, 2020-2025", "artificial intelligence", "en")`;

const trendExample = `root = Col([title, intro, chart])
title = Title("Tren riset perubahan iklim di Indonesia")
intro = Text("Di Indonesia, jumlah paper tentang topik ini naik 4.947% dari 2011 ke 2025 (100 → 5.047 paper per tahun).", "sm")
chart = TrendChart("WzIsInRyZW5kIiwiY2xpbWF0ZSBjaGFuZ2UiLDIwMTEsMjAyNiwwLCJJRCJd", "Paper perubahan iklim di Indonesia per tahun", "perubahan iklim", "id")`;

const detailExample = `root = Col([title, intro, card])
title = Title("China's renewable energy research")
intro = Text("China has 51,535 papers on this topic, rank 1 of 196 countries (21% of papers with a known country).", "sm")
card = CountryDetail("WzIsImRldGFpbCIsInJlbmV3YWJsZSBlbmVyZ3kiLDIwMjAsMjAyNSwwLCJDTiJd", "China · renewable energy, 2020-2025", "renewable energy", "en")`;

const compareExample = `root = Col([title, intro, chart])
title = Title("Perbandingan riset malaria")
intro = Text("Jumlah paper dalam rentang: Indonesia 5.213, Malaysia 1.550, Vietnam 558.", "sm")
chart = CompareCountries("WzIsImNvbXBhcmUiLCJtYWxhcmlhIiwyMDExLDIwMjYsMCxbIklEIiwiTVkiLCJWTiJdXQ", "Riset malaria: Indonesia, Malaysia, Vietnam", "malaria", "id")`;

export const promptOptions: PromptOptions = {
  ...basePromptOptions,
  additionalRules: [...researchRules, ...(basePromptOptions.additionalRules ?? [])],
  examples: [mapExample, rankingExample, trendExample, detailExample, compareExample, ...(basePromptOptions.examples ?? [])],
};
