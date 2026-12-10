import type { ComponentType } from "react";

import { CompareIcon, MapIcon, RankingIcon, TrendIcon } from "@/components/ui/icons";

// Faceless globe mark; used in the sidebar and as the favicon-like logo.
export const APP_LOGO = "/globe.svg";

export type StarterKind = "map" | "ranking" | "trend" | "compare";

export type Starter = {
  kind: StarterKind;
  Icon: ComponentType<{ className?: string }>;
};

/**
 * Welcome-screen starters, one per question type. Labels and prompts live in the i18n dictionary
 * (`starters.<kind>`), so the prompt is sent in the chosen UI language.
 */
export const STARTERS: Starter[] = [
  { kind: "map", Icon: MapIcon },
  { kind: "ranking", Icon: RankingIcon },
  { kind: "trend", Icon: TrendIcon },
  { kind: "compare", Icon: CompareIcon },
];
