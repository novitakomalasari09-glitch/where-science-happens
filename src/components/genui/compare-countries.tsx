import { defineComponent } from "@openuidev/react-lang";
import { z } from "zod";

import { I18nOverride } from "@/lib/i18n/context";

import { CompareCountriesView } from "./compare-countries-view";

/**
 * OpenUI component: 2–4 countries compared over time (multi-line chart + a stat row per country). The model
 * only passes the data_ref from research_compare; the numbers load from /api/research/compare.
 *
 * Prop order is the positional order in OpenUI Lang. Only append new props at the end.
 */
export const CompareCountries = defineComponent({
  name: "CompareCountries",
  description:
    "Side-by-side comparison of 2–4 countries for a topic: a multi-line chart of papers per year and per-country totals, " +
    "growth over full years and peak year. Data is loaded from OpenAlex by dataRef; never pass numbers. dataRef is the " +
    "data_ref returned by research_compare, copied exactly.",
  props: z.object({
    dataRef: z.string().describe("data_ref from the research_compare tool result, copied exactly"),
    title: z.string().optional().describe("Short title in the user's language"),
    topicLabel: z.string().optional().describe("Topic in the user's language"),
    lang: z
      .enum(["en", "id"])
      .optional()
      .describe("Language of the user's question (\"en\" or \"id\"): the card's labels, numbers and country names use it"),
  }),
  component: ({ props }) => (
    <I18nOverride lang={props.lang}>
      <CompareCountriesView dataRef={props.dataRef} title={props.title} topicLabel={props.topicLabel} />
    </I18nOverride>
  ),
});
