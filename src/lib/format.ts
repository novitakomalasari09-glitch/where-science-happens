/**
 * Locale-aware formatting (en-US / id-ID), safe on server and client. A fixed time zone keeps SSR and
 * browser output equal. Formatters are created once per locale.
 */
import { DEFAULT_LANG, LOCALES, type Lang } from "@/lib/i18n/languages";

type Formatters = {
  number: Intl.NumberFormat;
  percent: Intl.NumberFormat;
  compact: Intl.NumberFormat;
  date: Intl.DateTimeFormat;
};

const cache = new Map<Lang, Formatters>();

function fmt(lang: Lang): Formatters {
  let f = cache.get(lang);
  if (!f) {
    const locale = LOCALES[lang];
    f = {
      number: new Intl.NumberFormat(locale),
      percent: new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 1 }),
      compact: new Intl.NumberFormat(locale, { notation: "compact", maximumFractionDigits: 1 }),
      date: new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Jakarta" }),
    };
    cache.set(lang, f);
  }
  return f;
}

/** 1234567 -> "1,234,567" (en) / "1.234.567" (id) */
export function formatNumber(n: number, lang: Lang = DEFAULT_LANG): string {
  return fmt(lang).number.format(n);
}

/** 0.723 -> "72.3%" (en) / "72,3%" (id) */
export function formatPercent(share: number, lang: Lang = DEFAULT_LANG): string {
  return fmt(lang).percent.format(share);
}

/** 12500 -> "12.5K" (en) / "12,5 rb" (id) */
export function formatCompact(n: number, lang: Lang = DEFAULT_LANG): string {
  return fmt(lang).compact.format(n);
}

/** ISO time -> "December 10, 2026" (en) / "10 Desember 2026" (id) */
export function formatDate(iso: string, lang: Lang = DEFAULT_LANG): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : fmt(lang).date.format(d);
}

/** Signed percentage from a percent number: 42.5 -> "+42.5%" / "+42,5%"; -3 -> "−3%". */
export function formatSignedPercent(percent: number, lang: Lang = DEFAULT_LANG): string {
  const body = formatPercent(Math.abs(percent) / 100, lang);
  return percent > 0 ? `+${body}` : percent < 0 ? `−${body}` : body;
}

// Indonesian shorthands kept for older call sites and scripts.
export const formatNumberId = (n: number) => formatNumber(n, "id");
export const formatPercentId = (share: number) => formatPercent(share, "id");
export const formatDateId = (iso: string) => formatDate(iso, "id");
export const formatCompactId = (n: number) => formatCompact(n, "id");
