import { defineComponent } from "@openuidev/react-lang";
import { z } from "zod";

import { I18nOverride } from "@/lib/i18n/context";

import { LatestNewsView } from "./latest-news-view";

/**
 * OpenUI component: "Kabar terbaru / Latest news" panel. Loads recent news and popular YouTube
 * videos about the topic from Monid (through /api/news), so the model never writes headlines itself.
 * Hidden entirely when Monid has nothing or is unavailable.
 *
 * Prop order is the positional order in OpenUI Lang. Only append new props at the end.
 */
export const LatestNews = defineComponent({
  name: "LatestNews",
  description:
    "Panel of 3-5 recent news articles and popular YouTube videos about a research topic, fetched live through Monid " +
    "(web/news search). topic is the English search_terms used for the research tool. topicLabel is the topic in the " +
    "user's language. lang is the language of the user's question. Put it last in the answer, below the chart.",
  props: z.object({
    topic: z.string().describe("English topic keywords, the same search_terms passed to the research tool"),
    topicLabel: z.string().optional().describe("Topic in the user's language"),
    lang: z.enum(["en", "id"]).optional().describe('Language of the user\'s question ("en" or "id")'),
  }),
  component: ({ props }) => (
    <I18nOverride lang={props.lang}>
      <LatestNewsView topic={props.topic} topicLabel={props.topicLabel} />
    </I18nOverride>
  ),
});
