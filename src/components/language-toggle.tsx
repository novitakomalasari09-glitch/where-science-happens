"use client";

import { useI18n } from "@/lib/i18n/context";
import { LANGS } from "@/lib/i18n/languages";

/** EN / ID segmented toggle. The choice is remembered in localStorage (see src/lib/i18n/context.tsx). */
export function LanguageToggle({ className }: { className?: string }) {
  const { lang, setLang, t } = useI18n();
  return (
    <div className={className ? `prd-lang ${className}` : "prd-lang"} role="group" aria-label={t.lang.groupLabel}>
      {LANGS.map((code) => (
        <button
          key={code}
          type="button"
          className="prd-lang__option"
          aria-pressed={lang === code}
          lang={code}
          title={t.lang[code].long}
          onClick={() => setLang(code)}
        >
          <span aria-hidden="true">{t.lang[code].short}</span>
          <span className="prd-sr-only">{t.lang[code].long}</span>
        </button>
      ))}
    </div>
  );
}
