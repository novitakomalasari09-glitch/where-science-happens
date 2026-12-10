/**
 * Building blocks for "published chart" cards (map now; ranking, trend and compare in later steps):
 *
 *   <ChartCard kicker="Peta · OpenAlex" title="…" subtitle="…" stats={<StatChips …/>} caption={<ChartCaption …/>}>
 *     …chart…
 *   </ChartCard>
 *
 * Styles: src/styles/chart-card.css (global, because genui components are bundled by
 * `openui generate`, which cannot load CSS imports).
 */
import type { ReactNode } from "react";

import { useCountUp } from "@/lib/design/use-count-up";

export type ChartCardProps = {
  /** Small uppercase label above the title, e.g. "Peta · OpenAlex" (rendered as a tinted pill). */
  kicker?: ReactNode;
  title: ReactNode;
  /** A line of text, or <MetaChips> for topic / years / access. */
  subtitle?: ReactNode;
  /** Usually a <StatChips>. */
  stats?: ReactNode;
  /** Optional controls aligned with the header (e.g. a view toggle). */
  toolbar?: ReactNode;
  /** Usually a <ChartCaption>: source line and fine print. */
  caption?: ReactNode;
  /** Filter chips row under the header (see genui/card-controls.tsx). */
  filters?: ReactNode;
  /** New data for a filter change is loading; the current numbers stay visible, dimmed. */
  refreshing?: boolean;
  /** Marks the card busy for assistive tech while data loads. */
  busy?: boolean;
  className?: string;
  children?: ReactNode;
};

export function ChartCard({ kicker, title, subtitle, stats, toolbar, caption, filters, refreshing, busy, className, children }: ChartCardProps) {
  const classes = ["prd-card", "prd-enter", refreshing ? "prd-card--refreshing" : "", className ?? ""].filter(Boolean).join(" ");
  return (
    <article className={classes} aria-busy={busy || refreshing || undefined}>
      <header className="prd-card__header">
        <div className="prd-card__heading">
          {kicker && <p className="prd-kicker prd-kicker--pill">{kicker}</p>}
          <h3 className="prd-card__title prd-serif">{title}</h3>
          {subtitle && (typeof subtitle === "string" ? <p className="prd-card__subtitle">{subtitle}</p> : subtitle)}
        </div>
        {toolbar && <div className="prd-card__toolbar">{toolbar}</div>}
      </header>
      {filters}
      {stats}
      <div className="prd-card__body">{children}</div>
      {caption}
    </article>
  );
}

export type StatChipProps = {
  label: ReactNode;
  value: ReactNode;
  /** Short qualifier under the value, e.g. "dari 12.345 paper". */
  hint?: ReactNode;
  /** Small decoration in the chip's top-right corner built from the same data (MiniSpark / MiniRing). Hidden in narrow cards. */
  accessory?: ReactNode;
};

export function StatChip({ label, value, hint, accessory, index }: StatChipProps & { index?: number }) {
  return (
    <div className="prd-stat prd-enter" style={index ? { ["--prd-enter-index" as string]: index } : undefined}>
      {accessory && (
        <span className="prd-stat__acc" aria-hidden="true">
          {accessory}
        </span>
      )}
      <dt className="prd-stat__label">{label}</dt>
      <dd className="prd-stat__value prd-tabular">{value}</dd>
      {hint && <dd className="prd-stat__hint">{hint}</dd>}
    </div>
  );
}

export function StatChips({ items }: { items: StatChipProps[] }) {
  return (
    <dl className="prd-stats">
      {items.map((item, i) => (
        <StatChip key={i} {...item} index={i + 1} />
      ))}
    </dl>
  );
}

/** A number that counts up on mount (see useCountUp); `format` renders both the frames and the final value. */
export function CountUp({ value, format, durationMs }: { value: number; format: (n: number) => string; durationMs?: number }) {
  const shown = useCountUp(value, durationMs);
  // Screen readers get the final value only, not every frame.
  return (
    <>
      <span aria-hidden="true">{format(shown)}</span>
      <span className="prd-sr-only">{format(value)}</span>
    </>
  );
}

export type MetaChip = { label: ReactNode; icon?: ReactNode; accent?: boolean };

/** Pills for chart meta info (topic, years, access) under the title. */
export function MetaChips({ items }: { items: MetaChip[] }) {
  return (
    <ul className="prd-meta">
      {items.map((item, i) => (
        <li key={i} className={item.accent ? "prd-meta__chip prd-meta__chip--accent" : "prd-meta__chip"}>
          {item.icon}
          {item.label}
        </li>
      ))}
    </ul>
  );
}

/** Fine-print footer: source line first, then notes. */
export function ChartCaption({ source, notes }: { source: ReactNode; notes?: ReactNode[] }) {
  return (
    <footer className="prd-caption">
      <p className="prd-caption__source">{source}</p>
      {notes?.filter(Boolean).map((note, i) => (
        <p key={i} className="prd-caption__note">
          {note}
        </p>
      ))}
    </footer>
  );
}

/** Loading placeholder with a shimmer (static under prefers-reduced-motion). */
export function ChartSkeleton({ variant = "map", label = "Memuat data" }: { variant?: "map" | "bars"; label?: string }) {
  return (
    <div className={`prd-skeleton prd-skeleton--${variant}`} role="status" aria-label={label}>
      <div className="prd-skeleton__stats">
        <span className="prd-skeleton__block" />
        <span className="prd-skeleton__block" />
        <span className="prd-skeleton__block" />
      </div>
      {variant === "map" && <span className="prd-skeleton__block prd-skeleton__map" />}
      <div className="prd-skeleton__rows">
        {[92, 74, 61, 48, 37].map((w) => (
          <span key={w} className="prd-skeleton__block prd-skeleton__row" style={{ width: `${w}%` }} />
        ))}
      </div>
    </div>
  );
}

/** Empty or error message inside a card body. */
export function ChartState({ tone = "empty", children }: { tone?: "empty" | "error"; children: ReactNode }) {
  return (
    <p className={`prd-state prd-state--${tone}`} role={tone === "error" ? "alert" : undefined}>
      {children}
    </p>
  );
}

/**
 * Tiny line chart for a stat chip or a country card: the line draws itself once, then rests.
 * values are the real numbers behind the card; a dash pattern keeps series apart without colour.
 */
export function MiniSpark({ values, dash, width = 64, height = 24 }: { values: number[]; dash?: string; width?: number; height?: number }) {
  if (values.length < 2) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const pad = 3;
  const pts = values.map((v, i) => [pad + (i / (values.length - 1)) * (width - pad * 2), height - pad - ((v - min) / span) * (height - pad * 2)] as const);
  const d = pts.map(([x, y], i) => (i ? "L" : "M") + x.toFixed(1) + " " + y.toFixed(1)).join(" ");
  const [lx, ly] = pts[pts.length - 1];
  return (
    <svg className="prd-minispark" viewBox={"0 0 " + width + " " + height} width={width} height={height} focusable="false">
      <path className="prd-minispark__area" d={d + " L" + lx.toFixed(1) + " " + height + " L" + pts[0][0].toFixed(1) + " " + height + " Z"} />
      <path className="prd-minispark__line" d={d} pathLength={100} strokeDasharray={dash} />
      <circle className="prd-minispark__dot" cx={lx} cy={ly} r={2.4} />
    </svg>
  );
}

/** Tiny progress ring for a 0–1 share; the arc sweeps in once. */
export function MiniRing({ value, size = 28 }: { value: number; size?: number }) {
  const v = Math.max(0, Math.min(1, value));
  const r = (size - 6) / 2;
  const c = size / 2;
  return (
    <svg className="prd-miniring" viewBox={"0 0 " + size + " " + size} width={size} height={size} focusable="false">
      <circle className="prd-miniring__track" cx={c} cy={c} r={r} />
      <circle className="prd-miniring__arc" cx={c} cy={c} r={r} pathLength={100} strokeDasharray={(v * 100).toFixed(1) + " 100"} transform={"rotate(-90 " + c + " " + c + ")"} />
    </svg>
  );
}
