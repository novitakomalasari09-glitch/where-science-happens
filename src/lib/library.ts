/**
 * The one component library, used by the browser (AgentInterface, dev preview) and, through
 * `openui generate src/lib/library.ts --spec`, by the server prompt (src/generated/spec.json).
 */
import type { PromptOptions } from "@openuidev/lang-core";
import {
  library as baseLibrary,
  promptOptions as basePromptOptions,
} from "@openuidev/intelligent-ui-library";

import { RankingChart } from "@/components/genui/ranking-chart";
import { TrendChart } from "@/components/genui/trend-chart";
import { WorldMap } from "@/components/genui/world-map";

// No `slots`: intelligent-ui types every `children` prop as `Node` (z.any()), so any component is
// already allowed in Col/Row/Card/Box/Grid. `extend` rejects slots on such props
// ("Col has no content slot"), so our charts are added as plain components.
export const library = baseLibrary.extend({
  components: { add: [WorldMap, RankingChart, TrendChart] },
});

// ── Prompt rules: one line per rule, easy to edit. ──────────────────────────
const researchRules: string[] = [
  // Language
  "Reply in the language of the user's question (Indonesian or English). The UI language hint below is only a fallback when the question's language is unclear. Set the tools' language input to that same language (\"id\" or \"en\").",
  // Question type -> tool + component
  "WHERE / which countries / map questions: call research_by_country, then render WorldMap(dataRef, title, topicLabel).",
  "WHO LEADS / top / ranking / most questions: call research_by_country, then render RankingChart(dataRef, title, topicLabel).",
  "HOW HAS X CHANGED / trend / over time / growth questions: call research_trend (pass country as ISO2 when the user names one country, e.g. \"ID\"), then render TrendChart(dataRef, title, topicLabel).",
  // TEMPORARY until step 4 adds the compare view: replace this rule then.
  "COMPARE questions (for now): call research_by_country and render RankingChart, plus one short Text line saying a side-by-side compare view is coming soon.",
  // Honesty
  "Always pass the exact data_ref from the matching tool result (research_trend refs only for TrendChart; research_by_country refs for WorldMap and RankingChart).",
  "Never type numbers yourself; the charts show them. Numbers in text may only be copied verbatim from the tool's headline.",
  "If the tool returns no_data or error, say so plainly; do not guess.",
  "Keep text short: one Title, at most one short Text line (the headline is a good choice), then the chart.",
];

// Real data_refs and headlines (December 2026), so these examples render if copied; in answers always use
// the ref and headline from this turn's tool result.
const mapExample = `root = Col([title, intro, map])
title = Title("Riset energi terbarukan per negara")
intro = Text("Negara dengan warna lebih gelap menerbitkan lebih banyak paper tentang energi terbarukan.", "sm")
map = WorldMap("WzIsImNvdW50cnkiLCJyZW5ld2FibGUgZW5lcmd5IiwyMDIwLDIwMjUsMF0", "Paper energi terbarukan per negara, 2020-2025", "energi terbarukan")`;

const rankingExample = `root = Col([title, intro, chart])
title = Title("Who leads artificial intelligence research?")
intro = Text("United States leads with 80,903 papers, followed by China (77,413) and India (63,356).", "sm")
chart = RankingChart("WzIsImNvdW50cnkiLCJhcnRpZmljaWFsIGludGVsbGlnZW5jZSIsMjAyMCwyMDI1LDBd", "Top 10 countries in AI research, 2020-2025", "artificial intelligence")`;

const trendExample = `root = Col([title, intro, chart])
title = Title("Tren riset perubahan iklim di Indonesia")
intro = Text("Di Indonesia, jumlah paper tentang topik ini naik 4.947% dari 2011 ke 2025 (100 → 5.047 paper per tahun).", "sm")
chart = TrendChart("WzIsInRyZW5kIiwiY2xpbWF0ZSBjaGFuZ2UiLDIwMTEsMjAyNiwwLCJJRCJd", "Paper perubahan iklim di Indonesia per tahun", "perubahan iklim")`;

export const promptOptions: PromptOptions = {
  ...basePromptOptions,
  additionalRules: [...researchRules, ...(basePromptOptions.additionalRules ?? [])],
  examples: [mapExample, rankingExample, trendExample, ...(basePromptOptions.examples ?? [])],
};
