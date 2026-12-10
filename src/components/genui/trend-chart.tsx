import { defineComponent } from "@openuidev/react-lang";
import { z } from "zod";

import { I18nOverride } from "@/lib/i18n/context";

import { TrendChartView } from "./trend-chart-view";

/**
 * OpenUI component: papers per year as an area/line chart. The model only passes the data_ref from
 * research_trend; the numbers load from /api/research/trend. Styles: src/styles/charts.css.
 *
 * Prop order is the positional order in OpenUI Lang. Only append new props at the end.
 */
export const TrendChart = defineComponent({
  name: "TrendChart",
  description:
    "Line/area chart of papers per year for a topic (how it changed / trend / over time / growth), worldwide or for one " +
    "country. Data is loaded from OpenAlex by dataRef; never pass numbers. dataRef is the data_ref returned by " +
    "research_trend, copied exactly (a research_by_country ref does not work here). title is a short title in the " +
    "user's language; topicLabel is the topic in the user's language.",
  props: z.object({
    dataRef: z.string().describe("data_ref from the research_trend tool result, copied exactly"),
    title: z.string().describe("Short title in the user's language"),
    topicLabel: z.string().optional().describe("Topic in the user's language, e.g. \"perubahan iklim\""),
    lang: z
      .enum(["en", "id"])
      .optional()
      .describe("Language of the user's question (\"en\" or \"id\"): the card's labels, numbers and country names use it"),
  }),
  component: ({ props }) => (
    <I18nOverride lang={props.lang}>
      <TrendChartView dataRef={props.dataRef} title={props.title} topicLabel={props.topicLabel} />
    </I18nOverride>
  ),
});
