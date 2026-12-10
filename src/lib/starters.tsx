import type { ComponentType } from "react";

import { CompareIcon, MapIcon, RankingIcon, TrendIcon } from "@/components/ui/icons";

// Faceless globe mark; used in the sidebar and as the favicon-like logo.
export const APP_LOGO = "/globe.svg";

export type StarterKind = "map" | "ranking" | "trend" | "compare";

export type Starter = {
  kind: StarterKind;
  /** Question type, shown as the card's label. */
  label: string;
  prompt: string;
  Icon: ComponentType<{ className?: string }>;
};

/** Welcome-screen starters, one per question type. */
export const STARTERS: Starter[] = [
  {
    kind: "map",
    label: "Di mana…",
    prompt: "Di mana riset energi terbarukan paling banyak dilakukan?",
    Icon: MapIcon,
  },
  {
    kind: "ranking",
    label: "Siapa memimpin…",
    prompt: "Siapa yang memimpin riset kecerdasan buatan?",
    Icon: RankingIcon,
  },
  {
    kind: "trend",
    label: "Bagaimana tren…",
    prompt: "Bagaimana tren riset perubahan iklim di Indonesia?",
    Icon: TrendIcon,
  },
  {
    kind: "compare",
    label: "Bandingkan…",
    prompt: "Bandingkan riset malaria Indonesia, Malaysia, dan Vietnam",
    Icon: CompareIcon,
  },
];
