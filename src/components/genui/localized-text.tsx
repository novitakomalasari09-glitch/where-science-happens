"use client";

/**
 * Overrides for the library's Title and Text so answer headings and the headline sentence that the
 * model wrote in the question's language follow the EN/ID toggle (see topic-lang.ts). Same schema,
 * same look: only the displayed string is rewritten when it matches a known pattern.
 */
import { defineComponent } from "@openuidev/react-lang";
import { library as baseLibrary } from "@openuidev/intelligent-ui-library";
import type { ReactNode } from "react";

import { useI18n } from "@/lib/i18n/context";
import { localizeAnyTitle, localizeHeadline } from "@/lib/i18n/topic-lang";

type RenderArgs = { props: Record<string, unknown>; renderNode: (node: unknown) => ReactNode };
type Renderer = (args: RenderArgs) => ReactNode;

const baseTitle = baseLibrary.components.Title;
const baseText = baseLibrary.components.Text;
const renderTitle = baseTitle.component as unknown as Renderer;
const renderText = baseText.component as unknown as Renderer;

function LocalizedTitle(args: RenderArgs) {
  const { lang } = useI18n();
  const text = args.props.text;
  const next = typeof text === "string" ? localizeAnyTitle(text, lang) : text;
  return renderTitle({ ...args, props: { ...args.props, text: next } });
}

function LocalizedText(args: RenderArgs) {
  const { lang } = useI18n();
  const text = args.props.text;
  const next = typeof text === "string" ? localizeHeadline(text, lang) : text;
  return renderText({ ...args, props: { ...args.props, text: next } });
}

export const LocalizedTitleComponent = defineComponent({
  name: "Title",
  props: baseTitle.props,
  description: baseTitle.description,
  component: LocalizedTitle as unknown as typeof baseTitle.component,
});

export const LocalizedTextComponent = defineComponent({
  name: "Text",
  props: baseText.props,
  description: baseText.description,
  component: LocalizedText as unknown as typeof baseText.component,
});

