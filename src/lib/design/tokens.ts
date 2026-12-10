/**
 * Design tokens for JS (charts, maps, OpenUI themes). The CSS source of truth is
 * src/styles/tokens.css; values here reference those CSS variables wherever the consumer
 * is CSS (OpenUI theme tokens become CSS variables), and repeat raw hex only where a
 * library needs a literal colour (e.g. SVG fills computed in JS). Keep both in sync.
 */
import type { Theme as IntelligentTheme } from "@openuidev/intelligent-ui-library";
import { createTheme } from "@openuidev/react-ui";

/** Raw colour values, mirroring tokens.css. */
export const colors = {
  ink: "#111836",
  inkHover: "#1d2550",
  inkPressed: "#0a0f24",
  onInk: "#ffffff",
  paper: "#f7f7fa",
  paperDeep: "#eeeef4",
  surface: "#ffffff",
  surfaceSunk: "#f4f4f8",
  indigo: "#4f46e5",
  indigoHover: "#4338ca",
  indigoText: "#4338ca",
  indigoSoft: "#eef0ff",
  violet: "#7c3aed",
  teal: "#0d9488",
  tealText: "#0f766e",
  amber: "#f59e0b",
  amberText: "#b45309",
  rose: "#e11d48",
  roseText: "#be123c",
  text: "#141a33",
  textSecondary: "#454b63",
  textMuted: "#5d6276",
  border: "#e2e2ea",
  borderStrong: "#cdcfdc",
  ocean: "#eef1f8",
  noData: "#dcdde6",
} as const;

/** Accent per question type (welcome bento, later ranking/trend/compare views). */
export const questionAccents = {
  map: { fill: colors.indigo, text: colors.indigoText, soft: "var(--prd-indigo-soft)" },
  ranking: { fill: colors.amber, text: colors.amberText, soft: "var(--prd-amber-soft)" },
  trend: { fill: colors.teal, text: colors.tealText, soft: "var(--prd-teal-soft)" },
  compare: { fill: colors.rose, text: colors.roseText, soft: "var(--prd-rose-soft)" },
} as const;

type RGB = [number, number, number];
const rgb = (hex: string): RGB => {
  const n = Number.parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};

/**
 * cobe globe colours (0–1 RGB). The globe is drawn in cobe's dark mode: a deep-ink sphere whose land
 * dots take the light indigo base colour, with an indigo rim glow; markers use the accent family.
 */
export const globeColors = {
  base: [0.45, 0.45, 1] as RGB,
  glow: [0.35, 0.3, 0.9] as RGB,
  marker: rgb(colors.amber),
  markerAlt: rgb("#2dd4bf"), // teal-400: readable on the dark sphere
  markerCool: [0.68, 0.66, 1] as RGB,
  arc: rgb(colors.amber),
} as const;

/** CSS variable references, for inline styles and theme tokens. */
export const cssVar = {
  fontSans: "var(--prd-font-sans)",
  fontSerif: "var(--prd-font-serif)",
  fontMono: "var(--prd-font-mono)",
  ink: "var(--prd-ink)",
  accent: "var(--prd-accent)",
  gradientBrand: "var(--prd-gradient-brand)",
  paper: "var(--prd-paper)",
  surface: "var(--prd-surface)",
  text: "var(--prd-text)",
  textMuted: "var(--prd-text-muted)",
  border: "var(--prd-border)",
  noData: "var(--prd-no-data)",
} as const;

export const radius = { xs: 4, sm: 6, md: 10, lg: 14, xl: 20 } as const;
export const space = { 1: 4, 2: 8, 3: 12, 4: 16, 5: 20, 6: 24, 8: 32, 10: 40, 12: 48 } as const;

/**
 * Okabe–Ito categorical palette (colour-blind safe), for future charts (ranking, trend,
 * compare). Order is chosen so the first few series stay distinct on paper; yellow and
 * black are last because they read poorly as lines/areas on a light background.
 */
export const okabeIto = {
  blue: "#0072B2",
  orange: "#E69F00",
  bluishGreen: "#009E73",
  vermilion: "#D55E00",
  skyBlue: "#56B4E9",
  reddishPurple: "#CC79A7",
  yellow: "#F0E442",
  black: "#000000",
} as const;

export const categoricalPalette: string[] = [
  okabeIto.blue,
  okabeIto.orange,
  okabeIto.bluishGreen,
  okabeIto.vermilion,
  okabeIto.skyBlue,
  okabeIto.reddishPurple,
  okabeIto.yellow,
  okabeIto.black,
];

/** The world map stays on cividis (perceptually uniform, colour-blind safe); see world-map-view.tsx. */
export const sequentialScheme = "cividis" as const;

// ── OpenUI themes ───────────────────────────────────────────────────────────

// Compound typography tokens name their font family literally ("Inter"), which does not match
// next/font's generated family, so they are rebuilt here on our font variables.
const SANS = "var(--prd-font-sans)";
const SERIF = "var(--prd-font-serif)";
const REGULAR = "400";
const MEDIUM = "560";

const sizes = { Xs: 12, Sm: 14, Default: 16, Lg: 18 } as const;
type SizeKey = keyof typeof sizes;

function bodyLike(prefix: "textBody" | "textLabel" | "textNumbers", lineHeight: number, family: string) {
  const out: Record<string, string> = {};
  for (const key of Object.keys(sizes) as SizeKey[]) {
    out[`${prefix}${key}`] = `${REGULAR} ${sizes[key]}px/${lineHeight} ${family}`;
    out[`${prefix}${key}Heavy`] = `${MEDIUM} ${sizes[key]}px/${lineHeight} ${family}`;
  }
  return out;
}

/**
 * react-components / react-ui theme (AgentInterface chrome and the built-in components).
 * Built once at module scope, as the theming guide asks.
 */
export const openuiLightTheme = createTheme({
  // Surfaces
  background: "var(--prd-paper-deep)",
  foreground: "var(--prd-paper)",
  popoverBackground: "var(--prd-surface)",
  sunkLight: "rgba(17, 24, 54, 0.02)",
  sunk: "rgba(17, 24, 54, 0.035)",
  sunkDeep: "rgba(17, 24, 54, 0.07)",
  highlightSubtle: "rgba(17, 24, 54, 0.025)",
  highlight: "rgba(17, 24, 54, 0.045)",
  highlightStrong: "rgba(17, 24, 54, 0.08)",
  invertedBackground: "var(--prd-ink)",
  // Text
  textNeutralPrimary: "var(--prd-text)",
  textNeutralSecondary: "var(--prd-text-muted)",
  textNeutralTertiary: "rgba(20, 26, 51, 0.38)",
  textNeutralLink: "var(--prd-link)",
  textBrand: "var(--prd-indigo-text)",
  textAccentPrimary: "var(--prd-on-ink)",
  // Interactive (indigo)
  interactiveAccentDefault: "var(--prd-indigo)",
  interactiveAccentHover: "var(--prd-indigo-hover)",
  interactiveAccentPressed: "#3730a3",
  interactiveAccentDisabled: "rgba(79, 70, 229, 0.32)",
  // Borders
  borderDefault: "var(--prd-border)",
  borderInteractive: "var(--prd-border)",
  borderInteractiveEmphasis: "var(--prd-border-strong)",
  borderInteractiveSelected: "var(--prd-indigo)",
  borderAccent: "var(--prd-indigo)",
  borderAccentEmphasis: "var(--prd-indigo)",
  borderAccentSelected: "var(--prd-indigo)",
  // Chat
  chatUserResponseBg: "var(--prd-ink)",
  chatUserResponseText: "var(--prd-on-ink)",
  // Charts (Okabe–Ito)
  defaultChartPalette: categoricalPalette,
  // Shape
  radiusS: "6px",
  radiusM: "8px",
  radiusL: "10px",
  radiusXl: "14px",
  shadowS: "var(--prd-shadow-sm)",
  shadowM: "var(--prd-shadow-md)",
  shadowL: "var(--prd-shadow-lg)",
  // Type
  fontBody: SANS,
  fontLabel: SANS,
  fontNumbers: SANS,
  fontHeading: SERIF,
  ...bodyLike("textBody", 1.5, SANS),
  ...bodyLike("textLabel", 1.25, SANS),
  ...bodyLike("textNumbers", 1.5, SANS),
  textHeadingXs: `600 16px/1.3 ${SERIF}`,
  textHeadingSm: `600 18px/1.3 ${SERIF}`,
  textHeadingMd: `600 24px/1.15 ${SERIF}`,
  textHeadingLg: `600 28px/1.1 ${SERIF}`,
  textHeadingXl: `600 32px/1.1 ${SERIF}`,
  textNumbersHeadingSm: `600 18px/1.25 ${SANS}`,
  textNumbersHeadingMd: `600 24px/1.1 ${SANS}`,
  textNumbersHeadingLg: `600 28px/1.1 ${SANS}`,
  textNumbersHeadingXl: `600 32px/1.1 ${SANS}`,
});

/** Intelligent UI library theme: the react-components keys above plus its own `intelligent*` keys. */
export const intelligentLightTheme: IntelligentTheme = {
  ...openuiLightTheme,
  intelligentFont: SANS,
  intelligentInk: "var(--prd-ink)",
  intelligentOnInk: "var(--prd-on-ink)",
  intelligentCanvas: "var(--prd-surface)",
  intelligentMuted: "var(--prd-text-muted)",
  intelligentFaint: "var(--prd-text-muted)",
  intelligentBorder: "var(--prd-border)",
  intelligentBorderStrong: "var(--prd-border-strong)",
  intelligentFocus: "var(--prd-indigo)",
  intelligentShadow: "var(--prd-shadow-md)",
  intelligentShadowSm: "var(--prd-shadow-sm)",
  intelligentChart1: okabeIto.blue,
  intelligentChart2: okabeIto.orange,
  intelligentChart3: okabeIto.bluishGreen,
  intelligentChart4: okabeIto.vermilion,
  intelligentChart5: okabeIto.skyBlue,
  intelligentChart6: okabeIto.reddishPurple,
  intelligentRadiusSm: "6px",
  intelligentRadiusMd: "10px",
  intelligentRadiusLg: "14px",
  intelligentRadiusXl: "16px",
};
