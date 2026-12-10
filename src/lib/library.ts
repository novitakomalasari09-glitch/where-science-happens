/**
 * The one component library, used by the browser (AgentInterface, dev preview) and, through
 * `openui generate src/lib/library.ts --spec`, by the server prompt (src/generated/spec.json).
 */
import type { PromptOptions } from "@openuidev/lang-core";
import {
  library as baseLibrary,
  promptOptions as basePromptOptions,
} from "@openuidev/intelligent-ui-library";

import { WorldMap } from "@/components/genui/world-map";

// No `slots`: intelligent-ui types every `children` prop as `Node` (z.any()), so any component,
// WorldMap included, is already allowed in Col/Row/Card/Box/Grid. `extend` rejects slots on such props
// ("Col has no content slot"), so WorldMap is added as a plain component.
export const library = baseLibrary.extend({
  components: { add: [WorldMap] },
});

const researchRules: string[] = [
  "Answer research questions in the user's language (default Bahasa Indonesia).",
  "For 'where/which country' research questions: call research_by_country first with English search_terms, then render WorldMap(dataRef, title, topicLabel) with the exact data_ref from the tool result.",
  "Never write numbers that are not in a tool result. Prefer letting WorldMap show the numbers. If you mention numbers in text, copy them from headline_id or the tool result verbatim.",
  "If the tool returns no_data or error, say so plainly; do not guess.",
  "Keep text short: one Title, at most one short Text line, then the WorldMap.",
];

// Uses a real data_ref (renewable energy, 2020-2025). In answers, always use the ref from this turn's tool result.
const researchExample = `root = Col([title, intro, map])
title = Title("Riset energi terbarukan per negara")
intro = Text("Negara dengan warna lebih gelap menerbitkan lebih banyak paper tentang energi terbarukan.", "sm")
map = WorldMap("WzEsInJlbmV3YWJsZSBlbmVyZ3kiLDIwMjAsMjAyNSwwXQ", "Paper energi terbarukan per negara, 2020-2025", "energi terbarukan")`;

// TEMPORARY (until step 3 adds ranking/trend/compare views): delete this array and its spread below.
const interimRules: string[] = [
  "Ranking ('siapa memimpin'), trend ('bagaimana tren') and compare ('bandingkan') views are not built yet. For such questions still call research_by_country and render WorldMap (for a single-country trend question, map the topic worldwide), then add exactly one short Text line saying that ranking/trend/compare views are coming soon, e.g. \"Tampilan peringkat, tren, dan perbandingan segera hadir.\"",
];

export const promptOptions: PromptOptions = {
  ...basePromptOptions,
  additionalRules: [...researchRules, ...interimRules, ...(basePromptOptions.additionalRules ?? [])],
  examples: [researchExample, ...(basePromptOptions.examples ?? [])],
};
