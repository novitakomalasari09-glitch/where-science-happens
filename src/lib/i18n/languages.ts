/** UI / answer languages. Server-safe (no React). */
export const LANGS = ["en", "id"] as const;
export type Lang = (typeof LANGS)[number];

export const DEFAULT_LANG: Lang = "en";

/** BCP 47 locale used for numbers and dates. */
export const LOCALES: Record<Lang, string> = { en: "en-US", id: "id-ID" };

export function isLang(value: unknown): value is Lang {
  return value === "en" || value === "id";
}

/** "id", "id-ID", "in" (legacy Indonesian code) -> "id"; anything else -> "en". */
export function langFromLocale(locale: string | null | undefined): Lang {
  const l = (locale ?? "").toLowerCase();
  return l.startsWith("id") || l === "in" || l.startsWith("in-") ? "id" : "en";
}
