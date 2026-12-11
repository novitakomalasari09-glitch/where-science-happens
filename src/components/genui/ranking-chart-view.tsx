"use client";

import { useTriggerAction } from "@openuidev/react-lang";
import { useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, XAxis, YAxis } from "recharts";

import { ChartCard, ChartSkeleton, ChartState, CountUp, MiniRing, MetaChips, StatChips } from "@/components/ui/chart-card";
import { ArrowRightIcon } from "@/components/ui/icons";
import { colors, okabeIto } from "@/lib/design/tokens";
import { flagEmoji } from "@/lib/geo/flag";
import { useI18n } from "@/lib/i18n/context";
import { localizeTitle, localizeTopic } from "@/lib/i18n/topic-lang";
import type { ResearchByCountry } from "@/lib/openalex/types";

import { ResearchCaption, ResearchError, yearRange } from "./research-caption";
import { detailActionPlan } from "./detail-action";
import { useResearchData } from "./use-research-data";
import { CsvButton, csvFilename, FilterBar, sharePct, useCsvHeader, useRefFilters } from "./card-controls";

export type RankingChartViewProps = {
  dataRef: string;
  title: string;
  topicLabel?: string | null;
};

// Each row is one tap target: a label line (rank, flag, name, count, share) over a thin bar.
// The bars are drawn by recharts; the labels are an HTML list laid over the plot, so long
// country names wrap/ellipsize like text instead of being clipped by an SVG axis.
const ROW_H = 46;
const BAR_H = 10;
/** The bar sits in the lower part of its row: its centre is this far below the row's centre. */
const BAR_OFFSET = 9;
const AXIS_H = 22;
/** Left gutter for the rank number; bars start where the country name starts. */
const GUTTER = 30;
const TOP_N = 10;

const BAR_FILL = okabeIto.blue;
const BAR_FILL_SELECTED = colors.ink;
const TRACK_FILL = "rgba(17, 24, 54, 0.045)";

type Row = { iso2: string; name: string; count: number; share: number; rank: number };

type ShapeProps = { x?: number; y?: number; width?: number; height?: number; payload?: Row };

export function RankingChartView({ dataRef, title, topicLabel }: RankingChartViewProps) {
  const triggerAction = useTriggerAction();
  const { t, num, pct, compact, country, lang } = useI18n();
  const filters = useRefFilters(dataRef);
  const csvHeader = useCsvHeader();
  const loaded = useResearchData<ResearchByCountry>("map", filters.ref);
  const refreshing = loaded.status === "ok" && !!loaded.refreshing;
  const filterBar = <FilterBar filters={filters} refreshing={refreshing} />;
  const data = loaded.status === "ok" ? loaded.data : null;
  const [selected, setSelected] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);

  const rows = useMemo<Row[]>(() => {
    if (!data) return [];
    const known = data.known_country_papers;
    return data.countries.map((c, i) => ({
      iso2: c.iso2,
      name: country(c.iso2, c.name),
      count: c.count,
      share: known > 0 ? c.count / known : 0,
      rank: i + 1,
    }));
  }, [data, country]);

  const topicText = localizeTopic(topicLabel?.trim() || data?.query.search_terms || "", lang);
  const cardTitle = localizeTitle("ranking", title, topicText, lang, t.ranking.defaultTitle);
  const kicker = t.chart.kickerRanking;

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
        <ChartSkeleton variant="bars" label={t.chart.loadingLabel} />
      </ChartCard>
    );
  }

  const yearText = yearRange(data.query.from_year, data.query.to_year);
  const subtitle = (
    <MetaChips
      items={[
        { label: topicText },
        { label: yearText },
        data.query.open_access_only ? { label: t.chart.openAccessOnly, accent: true } : { label: t.chart.allAccess },
      ]}
    />
  );
  const caption = (
    <ResearchCaption
      fetchedAt={data.fetched_at}
      sourceUrl={data.source_url}
      notes={[
        t.chart.notes.countryCoverage,
        t.chart.notes.knownShare(pct(data.known_share), num(data.total_papers)),
        t.chart.notes.multiCountry,
      ]}
    />
  );

  if (data.no_data || rows.length === 0) {
    return (
      <ChartCard kicker={kicker} title={cardTitle} subtitle={subtitle} caption={caption} filters={filterBar} refreshing={refreshing}>
        <ChartState>{t.chart.noData}</ChartState>
      </ChartCard>
    );
  }

  const formatCount = (n: number) => num(Math.round(n));
  const max = rows[0].count;
  const selectedRow = rows.find((r) => r.iso2 === selected) ?? null;
  // Top 10 by default; "show all" lists every country with data (the CSV always has all of them).
  const shown = showAll ? rows : rows.slice(0, TOP_N);
  const canExpand = rows.length > TOP_N;
  const plotHeight = shown.length * ROW_H;

  // Bars and tracks share the row geometry: centre of the band, shifted down by BAR_OFFSET.
  const barY = (y = 0, height = 0) => y + height / 2 + BAR_OFFSET - BAR_H / 2;
  const renderBar = ({ x = 0, y = 0, width = 0, height = 0, payload }: ShapeProps) => (
    <rect
      x={x}
      y={barY(y, height)}
      width={Math.max(width, 2)}
      height={BAR_H}
      rx={2}
      fill={payload?.iso2 === selected ? BAR_FILL_SELECTED : BAR_FILL}
      className="prd-ranking__bar"
    />
  );
  const renderTrack = ({ x = 0, y = 0, width = 0, height = 0 }: ShapeProps) => (
    <rect x={x} y={barY(y, height)} width={width} height={BAR_H} rx={2} fill={TRACK_FILL} />
  );

  const csvButton = (
    <CsvButton
      title={cardTitle}
      build={() => ({
        filename: csvFilename(topicText, "ranking"),
        rows: [
          ...csvHeader({
            view: t.csv.viewRanking,
            title: cardTitle,
            topic: topicText,
            from: data.query.from_year,
            to: data.query.to_year,
            openAccess: data.query.open_access_only,
            sourceUrls: [data.source_url],
            fetchedAt: data.fetched_at,
            notes: [t.chart.notes.countryCoverage, t.chart.notes.multiCountry],
          }),
          [t.csv.summary],
          [t.csv.totalPapers, data.total_papers],
          [t.csv.knownCountryPapers, data.known_country_papers],
          [t.csv.knownSharePct, sharePct(data.known_share)],
          [t.csv.countriesCount, data.countries.length],
          [],
          [t.csv.rank, t.csv.countryCode, t.csv.country, t.csv.papers, t.csv.sharePct],
          ...rows.map((r) => [r.rank, r.iso2, r.name, r.count, sharePct(r.share)]),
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
      className="prd-ranking-card"
      stats={
        <StatChips
          items={[
            { label: t.chart.stats.totalPapers, value: <CountUp value={data.total_papers} format={formatCount} /> },
            {
              label: t.chart.stats.knownCountry,
              value: <CountUp value={data.known_share} format={pct} />,
              hint: t.chart.stats.knownHint(num(data.known_country_papers)),
              accessory: <MiniRing value={data.known_share} />,
            },
            {
              label: t.chart.stats.countries,
              value: <CountUp value={data.countries.length} format={formatCount} />,
              hint: t.chart.stats.countriesHint,
            },
          ]}
        />
      }
    >
      <figure className={`prd-ranking${showAll ? " prd-ranking--all" : ""}`} style={{ ["--prd-row-h" as string]: `${ROW_H}px`, ["--prd-gutter" as string]: `${GUTTER}px` }}>
        <div className="prd-ranking__plot" role="img" aria-label={t.ranking.aria(cardTitle)}>
          <ResponsiveContainer width="100%" height={plotHeight + AXIS_H} initialDimension={{ width: 600, height: plotHeight + AXIS_H }}>
            <BarChart
              layout="vertical"
              data={shown}
              margin={{ top: 0, right: 2, bottom: 0, left: GUTTER }}
              barCategoryGap={0}
              accessibilityLayer={false}
            >
              <CartesianGrid horizontal={false} stroke="var(--prd-border-subtle)" strokeDasharray="2 4" />
              <XAxis
                type="number"
                domain={[0, max]}
                height={AXIS_H}
                tickFormatter={(v: number) => compact(v)}
                tick={{ fill: "var(--prd-text-muted)", fontSize: 11 }}
                tickLine={false}
                axisLine={false}
                tickCount={5}
                allowDecimals={false}
              />
              <YAxis type="category" dataKey="iso2" hide width={0} />
              <Bar
                dataKey="count"
                barSize={BAR_H}
                shape={renderBar}
                background={renderTrack}
                isAnimationActive
                animationDuration={700}
                animationEasing="ease-out"
              />
            </BarChart>
          </ResponsiveContainer>
        </div>

        <ol className="prd-ranking__rows" style={{ height: plotHeight }}>
          {shown.map((r) => (
            <li key={r.iso2}>
              <button
                type="button"
                className="prd-ranking__row"
                aria-pressed={r.iso2 === selected}
                aria-label={t.ranking.rowAria(r.rank, r.name, num(r.count), pct(r.share))}
                onClick={() => setSelected((prev) => (prev === r.iso2 ? null : r.iso2))}
              >
                <span className="prd-ranking__rank prd-tabular" aria-hidden="true">
                  {r.rank}
                </span>
                <span className="prd-ranking__name" aria-hidden="true">
                  <span className="prd-flag">{flagEmoji(r.iso2)}</span>
                  <span className="prd-ranking__name-text">{r.name}</span>
                </span>
                <span className="prd-ranking__value prd-tabular" aria-hidden="true">
                  <strong>{num(r.count)}</strong>
                  <span className="prd-ranking__share">{pct(r.share)}</span>
                </span>
              </button>
            </li>
          ))}
        </ol>
      </figure>
      {canExpand && (
        <button type="button" className="prd-rank__more" aria-expanded={showAll} onClick={() => setShowAll((v) => !v)}>
          {showAll ? t.chart.showTop : t.chart.showAll(num(rows.length))}
        </button>
      )}

      <section className="prd-callout prd-ranking__callout" aria-live="polite" aria-label={t.chart.selectedCountry}>
        {selectedRow ? (
          <>
            <div className="prd-ranking__callout-main">
              <p className="prd-kicker prd-kicker--plain">{t.chart.selectedCountry}</p>
              <h4 className="prd-callout__name prd-serif">
                <span className="prd-flag" aria-hidden="true">
                  {flagEmoji(selectedRow.iso2)}
                </span>
                {selectedRow.name}
              </h4>
              <p className="prd-ranking__callout-facts">
                <span className="prd-tabular">
                  <strong>{num(selectedRow.count)}</strong> {t.chart.papersUnit}
                </span>
                <span>{t.chart.rankOf(selectedRow.rank, num(data.countries.length))}</span>
                <span>{t.chart.shareOfKnown(pct(selectedRow.share))}</span>
              </p>
            </div>
            <button
              type="button"
              className="prd-button"
              onClick={() =>
                void triggerAction(
                  t.chart.detailsRequest(selectedRow.name, selectedRow.iso2, topicText, yearText),
                  undefined,
                  detailActionPlan({
                    country: selectedRow.iso2,
                    search_terms: data.query.search_terms,
                    from_year: data.query.from_year,
                    to_year: data.query.to_year,
                    open_access_only: data.query.open_access_only,
                  }),
                )
              }
            >
              {t.chart.details(selectedRow.name)}
              <ArrowRightIcon />
            </button>
          </>
        ) : (
          <p className="prd-callout__hint">{t.ranking.hint}</p>
        )}
      </section>
    </ChartCard>
  );
}
