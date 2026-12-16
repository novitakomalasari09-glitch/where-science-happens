"use client";

import type { Receipt } from "@/lib/monid/core";
import { useI18n } from "@/lib/i18n/context";

/** "Monid calls: crawl4ai/google/news · $0.00012 · 2.6 s" chips, so the work Monid did is visible on every card. */
export function MonidReceipt({ receipts, cached }: { receipts: Receipt[]; cached?: boolean }) {
  const { t, lang } = useI18n();
  const shown = receipts.filter((r) => r.ok);
  if (!shown.length) return null;
  const total = shown.reduce((s, r) => s + r.priceUsd, 0);
  const sec = (ms: number) => (ms / 1000).toLocaleString(lang === "id" ? "id-ID" : "en-US", { maximumFractionDigits: 1 }) + " s";
  return (
    <div className="prd-receipt" aria-label={t.monid.receiptLabel}>
      <span className="prd-receipt__label">
        <a href="https://monid.ai" target="_blank" rel="noopener noreferrer">
          Monid
        </a>{" "}
        {t.monid.calls(shown.length)}
      </span>
      {shown.map((r, i) => (
        <span key={r.endpoint + i} className="prd-receipt__chip" title={t.monid.chipTitle}>
          <code>{r.endpoint}</code>
          <span>{r.priceUsd > 0 ? "$" + r.priceUsd.toFixed(5).replace(/0+$/, "") : t.monid.free}</span>
          <span>{sec(r.ms)}</span>
        </span>
      ))}
      <span className="prd-receipt__total">
        {cached ? t.monid.cached : t.monid.total(total > 0 ? "$" + total.toFixed(5).replace(/0+$/, "") : t.monid.free)}
      </span>
    </div>
  );
}
