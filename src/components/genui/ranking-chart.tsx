import { defineComponent } from "@openuidev/react-lang";
import { z } from "zod";

import { I18nOverride } from "@/lib/i18n/context";

import { RankingChartView } from "./ranking-chart-view";

/**
 * OpenUI component: top-10 countries as horizontal bars. Like WorldMap, the model only passes the
 * data_ref from research_by_country; the numbers load from /api/research/map. Styles: src/styles/charts.css.
 *
 * Prop order is the positional order in OpenUI Lang. Only append new props at the end.
 */
export const RankingChart = defineComponent({
  name: "RankingChart",
  description:
    "Horizontal bar chart of the top 10 countries by paper count (who leads / ranking / most). Data is loaded from " +
    "OpenAlex by dataRef; never pass numbers. dataRef is the data_ref returned by research_by_country, copied exactly " +
    "(the same ref WorldMap takes). title is a short title in the user's language; topicLabel is the topic in the user's language.",
  props: z.object({
    dataRef: z.string().describe("data_ref from the research_by_country tool result, copied exactly"),
    title: z.string().describe("Short title in the user's language"),
    topicLabel: z.string().optional().describe("Topic in the user's language, e.g. \"artificial intelligence\""),
    lang: z
      .enum(["en", "id"])
      .optional()
      .describe("Language of the user's question (\"en\" or \"id\"): the card's labels, numbers and country names use it"),
  }),
  component: ({ props }) => (
    <I18nOverride lang={props.lang}>
      <RankingChartView dataRef={props.dataRef} title={props.title} topicLabel={props.topicLabel} />
    </I18nOverride>
  ),
});
