"use client";

import { useId, useMemo } from "react";
import { Area, CartesianGrid, ComposedChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { ChartCard, ChartSkeleton, ChartState, CountUp, MiniSpark, MetaChips, StatChips } from "@/components/ui/chart-card";
import { flagEmoji } from "@/lib/geo/flag";
import { useI18n } from "@/lib/i18n/context";
import { localizeTitle, localizeTopic } from "@/lib/i18n/topic-lang";
import type { ResearchTrend } from "@/lib/openalex/types";

import { ResearchCaption, ResearchError, yearRange } from "./research-caption";
import { useResearchData } from "./use-research-data";
import { CsvButton, csvFilename, FilterBar, useCsvHeader, useRefFilters } from "./card-controls";

export type TrendChartViewProps = {
  dataRef: string;
  title: string;
  topicLabel?: string | null;
};

const ACCENT = "var(--prd-accent)";

type Point = {
  year: number;
  count: number;
  incomplete: boolean;
  /** Full years only (solid line + area). */
  full: number | null;
  /** Last full year + the incomplete year (dashed segment). */
  partial: number | null;
};

/** Below this many papers in the first full year, growth is flagged as "from a small base". */
const SMALL_BASE = 50;

type DotProps = { cx?: number; cy?: number; payload?: Point };

export function TrendChartView({ dataRef, title, topicLabel }: TrendChartViewProps) {
  const { t, num, compact, signedPct, country, lang } = useI18n();
  const filters = useRefFilters(dataRef);
  const csvHeader = useCsvHeader();
  const loaded = useResearchData<ResearchTrend>("trend", filters.ref);
  const refreshing = loaded.status === "ok" && !!loaded.refreshing;
  const filterBar = <FilterBar filters={filters} refreshing={refreshing} />;
  const data = loaded.status === "ok" ? loaded.data : null;
  const gradientId = `prd-trend-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;

  const points = useMemo<Point[]>(() => {
    if (!data) return [];
    const lastFull = data.last_full_year;
    return data.years.map((y) => ({
      year: y.year,
      count: y.count,
      incomplete: y.incomplete,
      full: y.incomplete ? null : y.count,
      partial: y.incomplete || (lastFull !== null && y.year === lastFull) ? y.count : null,
    }));
  }, [data]);

  const topicText = localizeTopic(topicLabel?.trim() || data?.query.search_terms || "", lang);
  const cardTitle = localizeTitle("trend", title, topicText, lang, t.trend.defaultTitle);
  const kicker = t.chart.kickerTrend;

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
        query.country
          ? {
              label: country(query.country),
              icon: (
                <span className="prd-flag" aria-hidden="true">
                  {flagEmoji(query.country)}
                </span>
              ),
            }
          : { label: t.chart.worldwide },
        query.open_access_only ? { label: t.chart.openAccessOnly, accent: true } : { label: t.chart.allAccess },
      ]}
    />
  );
  // Small base: a big percentage from a tiny first year is mostly noise, so say so.
  const smallBase =
    data.growth_percent !== null && data.first_full_year !== null && data.first_full_year_count !== null && data.first_full_year_count < SMALL_BASE;
  const caption = (
    <ResearchCaption
      fetchedAt={data.fetched_at}
      sourceUrl={data.source_url}
      notes={[
        smallBase ? t.dataNotes.smallBase(data.first_full_year as number, num(data.first_full_year_count as number)) : null,
        t.chart.notes.recentIndexing,
        data.incomplete_year !== null ? t.chart.notes.incompleteYear(data.incomplete_year) : null,
      ]}
    />
  );

  if (data.no_data) {
    return (
      <ChartCard kicker={kicker} title={cardTitle} subtitle={subtitle} caption={caption} filters={filterBar} refreshing={refreshing}>
        <ChartState>{t.chart.noData}</ChartState>
      </ChartCard>
    );
  }

  const formatCount = (n: number) => num(Math.round(n));
  const growth = data.growth_percent;
  const growthArrow = growth === null ? "" : growth > 0 ? "↑" : growth < 0 ? "↓" : "→";
  const growthTone = growth === null || growth === 0 ? "flat" : growth > 0 ? "up" : "down";

  // The incomplete year gets a hollow, dashed point; its label lives in the legend above the plot,
  // so it can never collide with the curve.
  const renderPartialDot = ({ cx, cy, payload }: DotProps) => {
    if (cx === undefined || cy === undefined || !payload?.incomplete) return <g key={`d-${payload?.year}`} />;
    return (
      <circle
        key={`d-${payload.year}`}
        cx={cx}
        cy={cy}
        r={4.5}
        fill="var(--prd-surface)"
        stroke={ACCENT}
        strokeWidth={2}
        strokeDasharray="2.5 2"
      />
    );
  };

  const placeText = query.country ? country(query.country) : t.chart.worldwide;
  const csvButton = (
    <CsvButton
      title={cardTitle}
      build={() => ({
        filename: csvFilename(topicText + (query.country ? "-" + query.country : ""), "trend"),
        rows: [
          ...csvHeader({
            view: t.csv.viewTrend,
            title: cardTitle,
            topic: topicText,
            from: query.from_year,
            to: query.to_year,
            openAccess: query.open_access_only,
            countries: placeText,
            sourceUrls: [data.source_url],
            fetchedAt: data.fetched_at,
            notes: [
              smallBase ? t.dataNotes.smallBase(data.first_full_year as number, String(data.first_full_year_count)) : "",
              data.incomplete_year !== null ? t.chart.notes.incompleteYear(data.incomplete_year) : "",
            ].filter(Boolean),
          }),
          [t.csv.summary],
          [t.csv.totalPapers, data.total_papers],
          [t.csv.growthPct, data.growth_percent],
          [t.csv.growthFrom, data.first_full_year],
          [t.csv.growthTo, data.last_full_year],
          [t.csv.peakYear, data.peak_year],
          [],
          [t.csv.year, t.csv.papers, t.csv.incomplete],
          ...data.years.map((y) => [y.year, y.count, y.incomplete ? t.csv.yes : ""]),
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
      className="prd-trend-card"
      stats={
        <StatChips
          items={[
            {
              label: t.trend.stats.total,
              value: <CountUp value={data.total_papers} format={formatCount} />,
              hint: yearRange(query.from_year, query.to_year),
              accessory: <MiniSpark values={data.years.filter((y) => !y.incomplete).map((y) => y.count)} />,
            },
            {
              label: t.trend.stats.growth,
              value:
                growth === null ? (
                  t.trend.stats.growthNone
                ) : smallBase && data.first_full_year_count !== null && data.last_full_year_count !== null ? (
                  <span className={`prd-growth prd-growth--${growthTone} prd-growth--counts`}>
                    <span>{num(data.first_full_year_count)}</span>
                    <span aria-hidden="true">→</span>
                    <span>{num(data.last_full_year_count)}</span>
                    <span className="prd-growth__unit">{t.chart.papersUnit}</span>
                  </span>
                ) : (
                  <span className={`prd-growth prd-growth--${growthTone}`}>
                    <span aria-hidden="true">{growthArrow}</span>
                    <span className="prd-sr-only">{growth > 0 ? t.trend.up : growth < 0 ? t.trend.down : ""}</span>
                    <CountUp value={growth} format={(v) => signedPct(Math.round(v * 10) / 10)} />
                  </span>
                ),
              hint:
                data.first_full_year !== null && data.last_full_year !== null
                  ? t.trend.stats.growthHint(data.first_full_year, data.last_full_year) +
                    (smallBase ? " · " + t.dataNotes.smallBaseTag : "")
                  : undefined,
            },
            {
              label: t.trend.stats.peak,
              value: data.peak_year !== null ? String(data.peak_year) : "–",
              hint: data.peak_count !== null ? t.trend.stats.peakHint(num(data.peak_count)) : undefined,
            },
          ]}
        />
      }
    >
      <ul className="prd-trend__legend" aria-hidden="true">
        <li>
          <span className="prd-trend__key prd-trend__key--solid" />
          {t.trend.legendSeries}
        </li>
        {data.incomplete_year !== null && (
          <li>
            <span className="prd-trend__key prd-trend__key--dashed" />
            {t.trend.legendIncomplete(data.incomplete_year)}
          </li>
        )}
      </ul>
      <figure className="prd-trend" role="img" aria-label={t.trend.aria(cardTitle)}>
        <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 600, height: 280 }}>
          <ComposedChart data={points} margin={{ top: 10, right: 10, bottom: 0, left: 0 }} accessibilityLayer>
            <defs>
              <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--prd-accent)" stopOpacity={0.26} />
                <stop offset="100%" stopColor="var(--prd-accent)" stopOpacity={0.02} />
              </linearGradient>
            </defs>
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
              content={<TrendTooltip papers={(n) => t.trend.tooltipPapers(num(n))} incomplete={t.trend.incompleteYear} />}
              isAnimationActive={false}
            />
            <Area
              type="monotone"
              dataKey="full"
              stroke={ACCENT}
              strokeWidth={2.25}
              fill={`url(#${gradientId})`}
              dot={false}
              activeDot={{ r: 4.5, fill: ACCENT, stroke: "var(--prd-surface)", strokeWidth: 2 }}
              connectNulls={false}
              isAnimationActive
              animationDuration={900}
            />
            <Area
              type="monotone"
              dataKey="partial"
              stroke={ACCENT}
              strokeWidth={2}
              strokeDasharray="5 4"
              fill={`url(#${gradientId})`}
              fillOpacity={0.45}
              dot={renderPartialDot}
              activeDot={false}
              connectNulls={false}
              isAnimationActive
              animationBegin={700}
              animationDuration={400}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </figure>
    </ChartCard>
  );
}

type TooltipEntry = { payload?: Point };

function TrendTooltip({
  active,
  payload,
  papers,
  incomplete,
}: {
  active?: boolean;
  payload?: readonly TooltipEntry[];
  papers: (n: number) => string;
  incomplete: string;
}) {
  const point = payload?.find((entry) => entry.payload)?.payload;
  if (!active || !point) return null;
  return (
    <div className="prd-tooltip prd-tooltip--chart">
      <strong>{point.year}</strong>
      <span className="prd-tabular">{papers(point.count)}</span>
      {point.incomplete && <em>{incomplete}</em>}
    </div>
  );
}
