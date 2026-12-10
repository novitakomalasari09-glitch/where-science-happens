"use client";

/**
 * UI language: a tiny external store (so non-React code, e.g. the chat request body, can read it)
 * plus a React hook. The choice is saved in a cookie (and localStorage), so the server renders the
 * page in that language (see lib/i18n/server.ts) and there is no EN -> ID flash after hydration.
 * Without a saved choice both sides use the browser language (Accept-Language / navigator.language).
 */
import { createContext, useContext, useEffect, useMemo, useSyncExternalStore, type ReactNode } from "react";

import { formatCompact, formatDate, formatNumber, formatPercent, formatSignedPercent } from "@/lib/format";
import { countryName } from "@/lib/geo/countries";

import { getDictionary, type Dictionary } from "./dictionary";
import { DEFAULT_LANG, isLang, langFromLocale, LOCALES, type Lang } from "./languages";

const STORAGE_KEY = "prd-lang";
const COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

function readCookie(): string | null {
  const m = document.cookie.match(/(?:^|;\s*)prd-lang=([^;]*)/);
  return m ? decodeURIComponent(m[1]) : null;
}

function writeCookie(lang: Lang) {
  document.cookie = `${STORAGE_KEY}=${lang}; path=/; max-age=${COOKIE_MAX_AGE}; samesite=lax`;
}

let current: Lang | null = null;
const listeners = new Set<() => void>();

function readInitial(): Lang {
  const cookie = readCookie();
  if (isLang(cookie)) return cookie;
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (isLang(saved)) return saved;
  } catch {
    // storage blocked (private mode etc.)
  }
  return langFromLocale(window.navigator.language);
}

/** Current UI language (browser only; "en" on the server). */
export function getUiLanguage(): Lang {
  if (typeof window === "undefined") return DEFAULT_LANG;
  return (current ??= readInitial());
}

export function setUiLanguage(lang: Lang): void {
  current = lang;
  writeCookie(lang);
  try {
    window.localStorage.setItem(STORAGE_KEY, lang);
  } catch {
    // not persisted; still applied for this session
  }
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  // Another tab changed the language.
  const onStorage = (e: StorageEvent) => {
    if (e.key === STORAGE_KEY && isLang(e.newValue)) {
      current = e.newValue;
      listener();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

export type I18n = {
  lang: Lang;
  locale: string;
  setLang: (lang: Lang) => void;
  t: Dictionary;
  num: (n: number) => string;
  pct: (share: number) => string;
  signedPct: (percent: number) => string;
  compact: (n: number) => string;
  date: (iso: string) => string;
  country: (iso2: string, fallback?: string) => string;
};

function buildI18n(lang: Lang): I18n {
  return {
    lang,
    locale: LOCALES[lang],
    setLang: setUiLanguage,
    t: getDictionary(lang),
    num: (n) => formatNumber(n, lang),
    pct: (s) => formatPercent(s, lang),
    signedPct: (p) => formatSignedPercent(p, lang),
    compact: (n) => formatCompact(n, lang),
    date: (iso) => formatDate(iso, lang),
    country: (iso2, fallback) => countryName(iso2, lang, fallback),
  };
}

const I18nContext = createContext<I18n | null>(null);

/**
 * Provides the UI language and keeps <html lang> and the cookie in sync with it. initialLang is the
 * language the server rendered (from the cookie or Accept-Language), used for hydration.
 */
export function LanguageProvider({ children, initialLang = DEFAULT_LANG }: { children: ReactNode; initialLang?: Lang }) {
  const lang = useSyncExternalStore(subscribe, getUiLanguage, () => initialLang);
  const value = useMemo(() => buildI18n(lang), [lang]);

  useEffect(() => {
    document.documentElement.lang = lang;
    if (readCookie() !== lang) writeCookie(lang);
  }, [lang]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

const fallbackI18n = buildI18n(DEFAULT_LANG);

/** Dictionary, formatters and the language switch. Outside a provider it falls back to English. */
export function useI18n(): I18n {
  return useContext(I18nContext) ?? fallbackI18n;
}

/**
 * Overrides the language for one subtree (a chart card) when the model passed an explicit lang prop:
 * labels, numbers, dates and country names then follow the language of the user's question, while the
 * rest of the UI keeps following the EN/ID toggle. Without lang it renders children unchanged.
 */
/**
 * Cards follow the EN/ID toggle in the header, so switching the language also re-labels cards that
 * were already generated. The lang prop (the language of the user's question, written by the model)
 * is kept for compatibility but no longer pins a card to that language.
 */
export function I18nOverride({ children }: { lang?: Lang | null; children: ReactNode }) {
  return <>{children}</>;
}
