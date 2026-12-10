// Faceless globe mark; reads on light and dark surfaces.
export const APP_LOGO = "/globe.svg";

// No icon: starters show the default lightbulb.
const PROMPTS = [
  "Negara mana yang paling banyak meneliti energi terbarukan?",
  "Di mana riset kecerdasan buatan paling banyak dilakukan?",
  "Negara mana yang memimpin riset malaria 2020-2025?",
  "Peta riset perubahan iklim (akses terbuka saja)",
];

export const STARTERS = PROMPTS.map((p) => ({ displayText: p, prompt: p }));
