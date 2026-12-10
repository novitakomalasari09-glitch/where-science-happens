import { defineComponent } from "@openuidev/react-lang";
import { z } from "zod";

import { I18nOverride } from "@/lib/i18n/context";

import { WorldMapView } from "./world-map-view";

/**
 * OpenUI component: the model only passes a data_ref; the numbers are loaded from OpenAlex
 * through /api/research/map, so the model can never type them. Styles live in globals.css (.prd-*)
 * because `openui generate` bundles this file and cannot load CSS imports.
 *
 * Prop order is the positional order in OpenUI Lang. Only append new props at the end.
 */
export const WorldMap = defineComponent({
  name: "WorldMap",
  description:
    "Choropleth world map of paper counts per country. Data is loaded from OpenAlex by dataRef; never pass numbers. " +
    "dataRef is the data_ref string returned by the research_by_country tool, copied exactly. " +
    "title is a short title in the user's language. topicLabel is the topic in the user's language (used for follow-up questions).",
  props: z.object({
    dataRef: z.string().describe("data_ref from the research_by_country tool result, copied exactly"),
    title: z.string().describe("Short title in the user's language"),
    topicLabel: z.string().optional().describe("Topic in the user's language, e.g. \"renewable energy\" or \"energi terbarukan\""),
    lang: z
      .enum(["en", "id"])
      .optional()
      .describe("Language of the user's question (\"en\" or \"id\"): the card's labels, numbers and country names use it"),
  }),
  component: ({ props }) => (
    <I18nOverride lang={props.lang}>
      <WorldMapView dataRef={props.dataRef} title={props.title} topicLabel={props.topicLabel} />
    </I18nOverride>
  ),
});
