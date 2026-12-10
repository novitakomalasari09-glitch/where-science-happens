"use client";

/**
 * Per-card controls shared by every research chart:
 *  - useRefFilters + <FilterBar>: year-range and open-access chips. A chip writes a new data_ref
 *    (same topic and countries, other years / access) and the card refetches it through the same
 *    /api/research route, with the session cache in useResearchData. No model round trip.
 *  - <CsvButton>: downloads exactly the numbers the card shows, with source and query rows on top.
 */
import { useMemo, useState } from "react";

import { DownloadIcon } from "@/components/ui/icons";
import { useI18n } from "@/lib/i18n/context";
import { readRef, withFilters, type ReadRef, type RefFilters } from "@/lib/openalex/ref-client";

import { yearRange } from "./research-caption";

const SPANS = [5, 10, 20] as const;
const MIN_YEAR = 1900;

type YearOption = { key: string; from: number; to: number; span: number | null };

export type RefFiltersState = {
  /** The ref to load: the model's ref, or the one the chips produced. */
  ref: string;
  base: ReadRef | null;
  value: RefFilters | null;
  changed: boolean;
  options: YearOption[];
  set: (patch: Partial<RefFilters>) => void;
  reset: () => void;
};

/** Year options anchored on the ref's last year: the model's own range first (when it is not a preset), then 5 / 10 / 20 years. */
function yearOptions(base: ReadRef): YearOption[] {
  const to = base.to;
  // A range that ends in the current (incomplete) year gets n full years plus that year.
  const partial = to >= new Date().getFullYear() ? 1 : 0;
  const presets = SPANS.map((n) => ({ key: `${n}y`, from: Math.max(MIN_YEAR, to - n + 1 - partial), to, span: n }));
  const isPreset = presets.some((p) => p.from === base.from && p.to === base.to);
  return isPreset ? presets : [{ key: "orig", from: base.from, to: base.to, span: null }, ...presets];
}

export function useRefFilters(dataRef: string | null | undefined): RefFiltersState {
  const source = (dataRef ?? "").trim();
  const base = useMemo(() => readRef(source), [source]);
  const [override, setOverride] = useState<(RefFilters & { source: string }) | null>(null);
  const active = override && override.source === source ? override : null;
  const value: RefFilters | null = active ?? (base ? { from: base.from, to: base.to, oa: base.oa } : null);
  const changed = !!(base && active && (active.from !== base.from || active.to !== base.to || active.oa !== base.oa));
  const ref = base && active && changed ? withFilters(base, active) : source;
  const options = useMemo(() => (base ? yearOptions(base) : []), [base]);
  return {
    ref,
    base,
    value,
    changed,
    options,
    set: (patch) => value && setOverride({ ...value, ...patch, source }),
    reset: () => setOverride(null),
  };
}

/** Chips row: years (one of) and access (one of). Toggle buttons with aria-pressed; arrow keys are not needed because each chip is its own tab stop. */
export function FilterBar({ filters, refreshing }: { filters: RefFiltersState; refreshing?: boolean }) {
  const { t } = useI18n();
  const { value, options } = filters;
  if (!value || options.length === 0) return null;
  const range = yearRange(value.from, value.to);
  return (
    <div className="prd-filters" role="group" aria-label={t.filters.label}>
      <div className="prd-filters__group" role="group" aria-label={t.filters.years}>
        <span className="prd-filters__label" aria-hidden="true">
          {t.filters.years}
        </span>
        {options.map((o) => {
          const on = o.from === value.from && o.to === value.to;
          const r = yearRange(o.from, o.to);
          return (
            <button
              key={o.key}
              type="button"
              className="prd-chip"
              aria-pressed={on}
              aria-label={o.span ? t.filters.lastAria(o.span, r) : t.filters.originalAria(r)}
              title={r}
              onClick={() => filters.set({ from: o.from, to: o.to })}
            >
              {o.span ? t.filters.last(o.span) : r}
            </button>
          );
        })}
      </div>
      <div className="prd-filters__group" role="group" aria-label={t.filters.access}>
        <span className="prd-filters__label" aria-hidden="true">
          {t.filters.access}
        </span>
        <button type="button" className="prd-chip" aria-pressed={!value.oa} onClick={() => filters.set({ oa: false })}>
          {t.filters.all}
        </button>
        <button type="button" className="prd-chip" aria-pressed={value.oa} onClick={() => filters.set({ oa: true })}>
          {t.filters.openAccess}
        </button>
      </div>
      {filters.changed && (
        <button type="button" className="prd-chip prd-chip--ghost" onClick={filters.reset}>
          {t.filters.reset}
        </button>
      )}
      <span className="prd-filters__status" role="status" aria-live="polite">
        {refreshing ? (
          <>
            <span className="prd-spinner" aria-hidden="true" />
            {t.filters.updating}
          </>
        ) : filters.changed ? (
          <span className="prd-sr-only">{t.filters.showing(range, value.oa ? t.filters.openAccess : t.filters.all)}</span>
        ) : null}
      </span>
    </div>
  );
}

// ── CSV ─────────────────────────────────────────────────────────────────────

export type CsvCell = string | number | null | undefined;
export type CsvRow = CsvCell[];

function cell(v: CsvCell): string {
  if (v === null || v === undefined) return "";
  const s = typeof v === "number" ? (Number.isFinite(v) ? String(v) : "") : v;
  return /[",\n\r;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(rows: CsvRow[]): string {
  return rows.map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
}

function slug(s: string): string {
  const out = s
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/g, "");
  return out || "data";
}

function today(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** where-science-happens-<topic>-<view>-<YYYY-MM-DD>.csv */
export function csvFilename(topic: string, view: string): string {
  return `where-science-happens-${slug(topic)}-${view}-${today()}.csv`;
}

/** Rounds a 0–1 share to a percentage with one decimal, as a number (21.0 -> 21). */
export function sharePct(share: number): number {
  return Math.round(share * 1000) / 10;
}

export type CsvMeta = {
  view: string;
  title: string;
  topic: string;
  from: number;
  to: number;
  openAccess: boolean;
  countries?: string;
  sourceUrls: string[];
  fetchedAt: string;
  notes?: string[];
};

/** Header rows: app, view, title, query, source URL(s), retrieval date, notes; then a blank row. */
export function useCsvHeader() {
  const { t, date } = useI18n();
  return (m: CsvMeta): CsvRow[] => [
    [t.csv.app, m.view],
    [t.csv.title, m.title],
    [t.csv.topic, m.topic],
    [t.csv.years, yearRange(m.from, m.to)],
    [t.csv.access, m.openAccess ? t.filters.openAccess : t.filters.all],
    ...(m.countries ? [[t.csv.countries, m.countries]] : []),
    [t.csv.source, "OpenAlex (https://openalex.org)"],
    ...m.sourceUrls.map((u) => [t.csv.queryUrl, u]),
    [t.csv.retrieved, `${date(m.fetchedAt)} (${m.fetchedAt})`],
    ...(m.notes ?? []).map((n) => [t.csv.note, n]),
    [],
  ];
}

export function downloadCsv(filename: string, rows: CsvRow[]) {
  // BOM so Excel opens UTF-8 (country names, en dashes) correctly.
  const blob = new Blob(["\uFEFF" + toCsv(rows)], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function CsvButton({ title, build, disabled }: { title: string; build: () => { filename: string; rows: CsvRow[] }; disabled?: boolean }) {
  const { t } = useI18n();
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="prd-csv"
      disabled={disabled}
      aria-label={t.csv.downloadAria(title)}
      title={t.csv.downloadAria(title)}
      onClick={() => {
        const { filename, rows } = build();
        downloadCsv(filename, rows);
        setDone(true);
        setTimeout(() => setDone(false), 1800);
      }}
    >
      <DownloadIcon />
      <span>{done ? t.csv.done : t.csv.download}</span>
    </button>
  );
}
