import { defineComponent } from "@openuidev/react-lang";
import { z } from "zod";

import { I18nOverride } from "@/lib/i18n/context";

import { DiscussionPulseView } from "./discussion-pulse-view";

/**
 * OpenUI component: "Who's talking about it?" Reddit threads + communities and the most-engaged X posts
 * about the topic, fetched live through Monid's free social endpoints (through /api/pulse).
 * Hidden when Monid has nothing or is unavailable.
 *
 * Prop order is the positional order in OpenUI Lang. Only append new props at the end.
 */
export const DiscussionPulse = defineComponent({
  name: "DiscussionPulse",
  description:
    "Discussion pulse card: which Reddit communities discuss the topic, the top threads, and the most-engaged X posts, " +
    "fetched live through Monid. topic is the English search_terms; topicLabel is the topic in the user's language; " +
    "lang is the language of the user's question. Put it after LatestNews.",
  props: z.object({
    topic: z.string().describe("English topic keywords, the same search_terms passed to the research tool"),
    topicLabel: z.string().optional().describe("Topic in the user's language"),
    lang: z.enum(["en", "id"]).optional().describe('Language of the user\'s question ("en" or "id")'),
  }),
  component: ({ props }) => (
    <I18nOverride lang={props.lang}>
      <DiscussionPulseView topic={props.topic} topicLabel={props.topicLabel} />
    </I18nOverride>
  ),
});
