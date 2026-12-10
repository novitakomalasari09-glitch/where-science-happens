"use client";

import { useMemo } from "react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { ChartCard, ChartSkeleton, ChartState, CountUp, MiniSpark, MetaChips } from "@/components/ui/chart-card";
import { okabeIto } from "@/lib/design/tokens";
import { flagEmoji } from "@/lib/geo/flag";
import { useI18n } from "@/lib/i18n/context";
import { localizeTitle, localizeTopic } from "@/lib/i18n/topic-lang";
import type { CompareSeries, ResearchCompare } from "@/lib/openalex/types";

import { ResearchCaption, ResearchError, yearRange } from "./research-caption";
import { useResearchData } from "./use-research-data";
import { CsvButton, csvFilename, FilterBar, useCsvHeader, useRefFilters } from "./card-controls";

export type CompareCountriesViewProps = {
  dataRef: string;
  title?: string | null;
  topicLabel?: string | null;
};

/** Okabe-Ito colour + a dash pattern + a marker shape per country, so the lines never rely on colour alone. */
const STYLES = [
  { color: okabeIto.blue, dash: undefined, shape: "circle" },
  { color: okabeIto.vermilion, dash: "7 4", shape: "square" },
  { color: okabeIto.bluishGreen, dash: "2 3", shape: "triangle" },
  { color: okabeIto.reddishPurple, dash: "10 3 2 3", shape: "diamond" },
] as const;

type Shape = (typeof STYLES)[number]["shape"];
type Row = Record<string, number | null> & { year: number };
type DotProps = { cx?: number; cy?: number; index?: number; payload?: Row };

function Marker({ shape, cx, cy, color, hollow }: { shape: Shape; cx: number; cy: number; color: string; hollow?: boolean }) {
  const fill = hollow ? "var(--prd-surface)" : color;
  const common = { fill, stroke: color, strokeWidth: hollow ? 2 : 1.5 };
  if (shape === "square") return <rect x={cx - 3.6} y={cy - 3.6} width={7.2} height={7.2} {...common} />;
  if (shape === "triangle") return <path d={`M${cx} ${cy - 4.6} L${cx + 4.4} ${cy + 3.4} L${cx - 4.4} ${cy + 3.4} Z`} {...common} />;
  if (shape === "diamond") return <path d={`M${cx} ${cy - 5} L${cx + 4.6} ${cy} L${cx} ${cy + 5} L${cx - 4.6} ${cy} Z`} {...common} />;
  return <circle cx={cx} cy={cy} r={3.8} {...common} />;
}

/** Legend swatch: a short line in the series' dash pattern with its marker. */
function Swatch({ i }: { i: number }) {
  const s = STYLES[i % STYLES.length];
  return (
    <svg className="prd-compare__swatch" width="30" height="12" viewBox="0 0 30 12" aria-hidden="true">
      <line x1="1" y1="6" x2="29" y2="6" stroke={s.color} strokeWidth="2.25" strokeDasharray={s.dash} />
      <Marker shape={s.shape} cx={15} cy={6} color={s.color} />
    </svg>
  );
}

/** Below this many papers in a country's first full year, its growth is flagged as "from a small base". */
const SMALL_BASE = 50;

function yearCount(s: CompareSeries, year: number | null): number | null {
  if (year === null) return null;
  return s.years.find((y) => y.year === year)?.count ?? null;
}
const firstCount = (s: CompareSeries) => yearCount(s, s.first_full_year);
const lastCount = (s: CompareSeries) => yearCount(s, s.last_full_year);

export function CompareCountriesView({ dataRef, title, topicLabel }: CompareCountriesViewProps) {
  const { t, num, compact, signedPct, country, lang } = useI18n();
  const filters = useRefFilters(dataRef);
  const csvHeader = useCsvHeader();
  const loaded = useResearchData<ResearchCompare>("compare", filters.ref);
  const refreshing = loaded.status === "ok" && !!loaded.refreshing;
  const filterBar = <FilterBar filters={filters} refreshing={refreshing} />;
  const data = loaded.status === "ok" ? loaded.data : null;
  const kicker = t.chart.kickerCompare;
  const topicText = localizeTopic(topicLabel?.trim() || (loaded.status === "ok" ? loaded.data.query.search_terms : ""), lang);
  const cardTitle = localizeTitle("compare", title, topicText, lang, t.compare.defaultTitle);

  const rows = useMemo<Row[]>(() => {
    if (!data) return [];
    const years = data.series[0]?.years ?? [];
    return years.map((y, idx) => {
      const row: Row = { year: y.year };
      for (const s of data.series) {
        const point = s.years[idx];
        const lastFull = s.last_full_year;
        row[s.country] = point && !point.incomplete ? point.count : null;
        // Dashed tail: last full year + the incomplete year.
        row[s.country + "__p"] = point && (point.incomplete || point.year === lastFull) ? point.count : null;
        row[s.country + "__v"] = point ? point.count : null;
      }
      return row;
    });
  }, [data]);

  if (loaded.status === "invalid" || loaded.status === "error") {
    return (
      <ChartCard kicker={kicker} title={cardTitle} filters={filters.changed ? filterBar : undefined}>
        <ResearchError code={loaded.status === "invalid" ? "invalid_ref" : loaded.code} />
      </ChartCard>
    );
  }
  if (!data) {
    return (
      <ChartCard kicker={kicker} title={cardTitle} subtitle={t.chart.loading} busy>
        <ChartSkeleton variant="map" label={t.chart.loadingLabel} />
      </ChartCard>
    );
  }

  const { query } = data;
  const subtitle = (
    <MetaChips
      items={[
        { label: topicText },
        { label: yearRange(query.from_year, query.to_year) },
        ...data.series.map((s) => ({
          label: country(s.country),
          icon: (
            <span className="prd-flag" aria-hidden="true">
              {flagEmoji(s.country)}
            </span>
          ),
        })),
        query.open_access_only ? { label: t.chart.openAccessOnly, accent: true } : { label: t.chart.allAccess },
      ]}
    />
  );
  // Countries whose growth starts from fewer than SMALL_BASE papers in the first full year.
  const smallBase = new Set(
    data.series
      .filter((s) => s.growth_percent !== null && (s.years.find((y) => y.year === s.first_full_year)?.count ?? 0) < SMALL_BASE)
      .map((s) => s.country),
  );
  const smallBaseNames = data.series.filter((s) => smallBase.has(s.country)).map((s) => country(s.country)).join(", ");
  const caption = (
    <ResearchCaption
      fetchedAt={data.fetched_at}
      sourceUrl={data.series[0]?.source_url ?? "https://openalex.org"}
      notes={[
        smallBase.size ? t.dataNotes.smallBaseCompare(smallBaseNames) : null,
        t.chart.notes.multiCountry,
        t.chart.notes.recentIndexing,
        data.incomplete_year !== null ? t.chart.notes.incompleteYear(data.incomplete_year) : null,
      ]}
    />
  );

  if (data.no_data) {
    return (
      <ChartCard kicker={kicker} title={cardTitle} subtitle={subtitle} caption={caption} filters={filterBar} refreshing={refreshing}>
        <ChartState>{t.compare.noData}</ChartState>
      </ChartCard>
    );
  }

  const names = Object.fromEntries(data.series.map((s) => [s.country, country(s.country)]));

  const csvButton = (
    <CsvButton
      title={cardTitle}
      build={() => ({
        filename: csvFilename(topicText + "-" + data.series.map((s) => s.country).join("-"), "compare"),
        rows: [
          ...csvHeader({
            view: t.csv.viewCompare,
            title: cardTitle,
            topic: topicText,
            from: query.from_year,
            to: query.to_year,
            openAccess: query.open_access_only,
            countries: data.series.map((s) => names[s.country] + " (" + s.country + ")").join("; "),
            sourceUrls: data.series.map((s) => s.source_url),
            fetchedAt: data.fetched_at,
            notes: [
              smallBase.size ? t.dataNotes.smallBaseCompare(smallBaseNames) : "",
              data.incomplete_year !== null ? t.chart.notes.incompleteYear(data.incomplete_year) : "",
            ].filter(Boolean),
          }),
          [t.csv.countryCode, t.csv.country, t.csv.totalPapers, t.csv.growthPct, t.csv.growthFrom, t.csv.growthTo, t.csv.peakYear],
          ...data.series.map((s) => [s.country, names[s.country], s.total_papers, s.growth_percent, s.first_full_year, s.last_full_year, s.peak_year]),
          [],
          [t.csv.year, ...data.series.map((s) => s.country), t.csv.incomplete],
          ...(data.series[0]?.years ?? []).map((y, idx) => [
            y.year,
            ...data.series.map((s) => s.years[idx]?.count ?? null),
            y.incomplete ? t.csv.yes : "",
          ]),
        ],
      })}
    />
  );

  return (
    <ChartCard
      kicker={kicker}
      title={cardTitle}
      subtitle={subtitle}
      caption={caption}
      filters={filterBar}
      refreshing={refreshing}
      toolbar={csvButton}
      className="prd-compare-card"
    >
      <ul className="prd-compare__stats">
        {data.series.map((s, i) => {
          const g = s.growth_percent;
          const tone = g === null || g === 0 ? "flat" : g > 0 ? "up" : "down";
          return (
            <li
              key={s.country}
              className="prd-compare__stat prd-enter"
              style={{ ["--prd-series" as string]: STYLES[i % STYLES.length].color, ["--prd-enter-index" as string]: i + 1 }}
            >
              <p className="prd-compare__name">
                <Swatch i={i} />
                <span className="prd-flag" aria-hidden="true">
                  {flagEmoji(s.country)}
                </span>
                <span>{names[s.country]}</span>
                <span className="prd-compare__spark" aria-hidden="true">
                  <MiniSpark values={s.years.filter((y) => !y.incomplete).map((y) => y.count)} dash={STYLES[i % STYLES.length].dash} />
                </span>
              </p>
              <dl className="prd-compare__facts">
                <div>
                  <dt>{t.compare.total}</dt>
                  <dd className="prd-tabular">
                    <CountUp value={s.total_papers} format={(n) => num(Math.round(n))} />
                  </dd>
                </div>
                <div>
                  <dt>{t.compare.growth}</dt>
                  <dd className={`prd-tabular prd-growth prd-growth--${tone}`}>
                    {g === null ? (
                      t.trend.stats.growthNone
                    ) : smallBase.has(s.country) && firstCount(s) !== null && lastCount(s) !== null ? (
                      <span className="prd-growth--counts">
                        <span>{num(firstCount(s) as number)}</span>
                        <span aria-hidden="true">→</span>
                        <span>{num(lastCount(s) as number)}</span>
                        <span className="prd-growth__unit">{t.chart.papersUnit}</span>
                      </span>
                    ) : (
                      <>
                        <span aria-hidden="true">{g > 0 ? "↑" : g < 0 ? "↓" : "→"}</span>
                        {signedPct(g)}
                      </>
                    )}
                  </dd>
                </div>
                <div>
                  <dt>{t.compare.peak}</dt>
                  <dd className="prd-tabular">{s.peak_year ?? "–"}</dd>
                </div>
              </dl>
              {s.first_full_year !== null && s.last_full_year !== null && (
                <p className="prd-compare__hint">
                  {t.compare.growthHint(data.query.from_year, data.query.to_year, s.first_full_year, s.last_full_year)}
                  {smallBase.has(s.country) && <span className="prd-tag">{t.dataNotes.smallBaseTag}</span>}
                </p>
              )}
            </li>
          );
        })}
      </ul>

      <ul className="prd-trend__legend prd-compare__legend">
        {data.series.map((s, i) => (
          <li key={s.country}>
            <Swatch i={i} />
            <span aria-hidden="true">{flagEmoji(s.country)}</span> {names[s.country]}
          </li>
        ))}
        {data.incomplete_year !== null && (
          <li>
            <span className="prd-trend__key prd-trend__key--dashed" />
            {t.compare.legendIncomplete(data.incomplete_year)}
          </li>
        )}
      </ul>

      <figure className="prd-trend prd-compare__plot" role="img" aria-label={t.compare.aria(cardTitle)}>
        <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 600, height: 300 }}>
          <LineChart data={rows} margin={{ top: 10, right: 12, bottom: 0, left: 0 }} accessibilityLayer>
            <CartesianGrid vertical={false} stroke="var(--prd-border-subtle)" strokeDasharray="2 4" />
            <XAxis
              dataKey="year"
              tickLine={false}
              axisLine={{ stroke: "var(--prd-border-strong)" }}
              tick={{ fill: "var(--prd-text-muted)", fontSize: 11 }}
              interval="preserveStartEnd"
              minTickGap={14}
              padding={{ left: 6, right: 6 }}
            />
            <YAxis
              tickFormatter={(v: number) => compact(v)}
              tickLine={false}
              axisLine={false}
              tick={{ fill: "var(--prd-text-muted)", fontSize: 11 }}
              width={44}
              allowDecimals={false}
              domain={[0, "auto"]}
            />
            <Tooltip
              cursor={{ stroke: "var(--prd-border-ink)", strokeDasharray: "3 3" }}
              isAnimationActive={false}
              content={
                <CompareTooltip
                  series={data.series.map((s, i) => ({ iso2: s.country, name: names[s.country], index: i }))}
                  papers={(n) => t.compare.tooltipPapers(num(n))}
                  incompleteYear={data.incomplete_year}
                  incompleteLabel={t.trend.incompleteYear}
                />
              }
            />
            {data.series.map((s, i) => {
              const st = STYLES[i % STYLES.length];
              return (
                <Line
                  key={s.country}
                  type="monotone"
                  dataKey={s.country}
                  name={names[s.country]}
                  stroke={st.color}
                  strokeWidth={2.25}
                  strokeDasharray={st.dash}
                  dot={(p: DotProps) =>
                    p.cx === undefined || p.cy === undefined || p.payload?.[s.country] == null ? (
                      <g key={`d-${s.country}-${p.index}`} />
                    ) : (
                      <g key={`d-${s.country}-${p.index}`}>
                        <Marker shape={st.shape} cx={p.cx} cy={p.cy} color={st.color} />
                      </g>
                    )
                  }
                  activeDot={false}
                  connectNulls={false}
                  isAnimationActive
                  animationDuration={900}
                  animationBegin={i * 120}
                />
              );
            })}
            {data.incomplete_year !== null &&
              data.series.map((s, i) => {
                const st = STYLES[i % STYLES.length];
                return (
                  <Line
                    key={s.country + "__p"}
                    type="monotone"
                    dataKey={s.country + "__p"}
                    legendType="none"
                    stroke={st.color}
                    strokeOpacity={0.7}
                    strokeWidth={1.75}
                    strokeDasharray="3 4"
                    dot={(p: DotProps) =>
                      p.cx === undefined || p.cy === undefined || p.payload?.year !== data.incomplete_year || p.payload?.[s.country + "__p"] == null ? (
                        <g key={`p-${s.country}-${p.index}`} />
                      ) : (
                        <g key={`p-${s.country}-${p.index}`}>
                          <Marker shape={st.shape} cx={p.cx} cy={p.cy} color={st.color} hollow />
                        </g>
                      )
                    }
                    activeDot={false}
                    connectNulls={false}
                    isAnimationActive
                    animationBegin={900}
                    animationDuration={400}
                  />
                );
              })}
          </LineChart>
        </ResponsiveContainer>
      </figure>
    </ChartCard>
  );
}

type TooltipEntry = { payload?: Row };

function CompareTooltip({
  active,
  payload,
  series,
  papers,
  incompleteYear,
  incompleteLabel,
}: {
  active?: boolean;
  payload?: readonly TooltipEntry[];
  series: { iso2: string; name: string; index: number }[];
  papers: (n: number) => string;
  incompleteYear: number | null;
  incompleteLabel: string;
}) {
  const row = payload?.find((e) => e.payload)?.payload;
  if (!active || !row) return null;
  return (
    <div className="prd-tooltip prd-tooltip--chart prd-tooltip--compare">
      <strong>
        {row.year}
        {row.year === incompleteYear ? " · " + incompleteLabel : ""}
      </strong>
      {series.map((s) => {
        const v = row[s.iso2 + "__v"];
        return (
          <span key={s.iso2} className="prd-tooltip__row">
            <Swatch i={s.index} />
            <span>{s.name}</span>
            <span className="prd-tabular">{typeof v === "number" ? papers(v) : "–"}</span>
          </span>
        );
      })}
    </div>
  );
}
