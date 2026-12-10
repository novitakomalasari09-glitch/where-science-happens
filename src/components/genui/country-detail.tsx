import { defineComponent } from "@openuidev/react-lang";
import { z } from "zod";

import { I18nOverride } from "@/lib/i18n/context";

import { CountryDetailView } from "./country-detail-view";

/**
 * OpenUI component: one country's research profile for a topic (rank/share, top fields, top institutions in
 * the country, most-cited papers, papers per year). The model only passes the data_ref from
 * research_country_detail; the numbers load from /api/research/detail. Styles: src/styles/charts.css.
 *
 * Prop order is the positional order in OpenUI Lang. Only append new props at the end.
 */
export const CountryDetail = defineComponent({
  name: "CountryDetail",
  description:
    "Country research profile card for one country and topic: paper count, rank and share among countries, top fields, " +
    "top institutions in that country, the 5 most-cited papers (with links) and papers per year. Data is loaded from " +
    "OpenAlex by dataRef; never pass numbers. dataRef is the data_ref returned by research_country_detail, copied exactly.",
  props: z.object({
    dataRef: z.string().describe("data_ref from the research_country_detail tool result, copied exactly"),
    title: z.string().optional().describe("Short title in the user's language (default: the country name)"),
    topicLabel: z.string().optional().describe("Topic in the user's language"),
    lang: z
      .enum(["en", "id"])
      .optional()
      .describe("Language of the user's question (\"en\" or \"id\"): the card's labels, numbers and country names use it"),
  }),
  component: ({ props }) => (
    <I18nOverride lang={props.lang}>
      <CountryDetailView dataRef={props.dataRef} title={props.title} topicLabel={props.topicLabel} />
    </I18nOverride>
  ),
});
