"use client";

import { useId, useMemo } from "react";

import { ChartCard, ChartSkeleton, ChartState, CountUp, MiniRing, MetaChips, StatChips } from "@/components/ui/chart-card";
import { ArrowRightIcon } from "@/components/ui/icons";
import { flagEmoji } from "@/lib/geo/flag";
import { useI18n } from "@/lib/i18n/context";
import { localizeField, localizeTitle, localizeTopic } from "@/lib/i18n/topic-lang";
import type { NamedCount, ResearchCountryDetail, YearCount } from "@/lib/openalex/types";

import { ResearchCaption, ResearchError, yearRange } from "./research-caption";
import { useResearchData } from "./use-research-data";
import { CsvButton, csvFilename, FilterBar, sharePct, useCsvHeader, useRefFilters } from "./card-controls";

export type CountryDetailViewProps = {
  dataRef: string;
  title?: string | null;
  topicLabel?: string | null;
};

export function CountryDetailView({ dataRef, title, topicLabel }: CountryDetailViewProps) {
  const { t, num, pct, country, lang } = useI18n();
  const filters = useRefFilters(dataRef);
  const csvHeader = useCsvHeader();
  const loaded = useResearchData<ResearchCountryDetail>("detail", filters.ref);
  const refreshing = loaded.status === "ok" && !!loaded.refreshing;
  const filterBar = <FilterBar filters={filters} refreshing={refreshing} />;
  const data = loaded.status === "ok" ? loaded.data : null;
  const kicker = t.chart.kickerDetail;
  const topicText = localizeTopic(topicLabel?.trim() || (loaded.status === "ok" ? loaded.data.query.search_terms : ""), lang);
  const fallbackTitle = localizeTitle("detail", title, topicText, lang, t.detail.defaultTitle);

  if (loaded.status === "invalid" || loaded.status === "error") {
    return (
      <ChartCard kicker={kicker} title={fallbackTitle} filters={filters.changed ? filterBar : undefined}>
        <ResearchError code={loaded.status === "invalid" ? "invalid_ref" : loaded.code} />
      </ChartCard>
    );
  }
  if (!data) {
    return (
      <ChartCard kicker={kicker} title={fallbackTitle} subtitle={t.chart.loading} busy>
        <ChartSkeleton variant="bars" label={t.chart.loadingLabel} />
      </ChartCard>
    );
  }

  const { query } = data;
  const name = country(query.country);
  const years = yearRange(query.from_year, query.to_year);
  const heading = (
    <span className="prd-detail-title">
      <span className="prd-flag prd-flag--xl" aria-hidden="true">
        {flagEmoji(query.country)}
      </span>
      <span>{title?.trim() ? localizeTitle("detail", title, topicText, lang, name) : name}</span>
    </span>
  );
  const subtitle = (
    <MetaChips
      items={[
        { label: name, icon: <span className="prd-flag" aria-hidden="true">{flagEmoji(query.country)}</span> },
        { label: topicText },
        { label: years },
        query.open_access_only ? { label: t.chart.openAccessOnly, accent: true } : { label: t.chart.allAccess },
      ]}
    />
  );
  const caption = (
    <ResearchCaption
      fetchedAt={data.fetched_at}
      sourceUrl={data.source_url}
      notes={[
        t.chart.notes.countryCoverage,
        t.chart.notes.knownShare(pct(data.topic_known_share), num(data.topic_total_papers)),
        t.chart.notes.multiCountry,
        t.chart.notes.affiliations,
        t.chart.notes.institutionsInCountry,
        t.chart.notes.citations,
      ]}
    />
  );

  if (data.no_data) {
    return (
      <ChartCard kicker={kicker} title={heading} subtitle={subtitle} caption={caption} filters={filterBar} refreshing={refreshing} className="prd-detail-card">
        <ChartState>{t.detail.noData(name)}</ChartState>
      </ChartCard>
    );
  }

  const csvTitle = title?.trim() || name;
  const csvButton = (
    <CsvButton
      title={csvTitle}
      build={() => ({
        filename: csvFilename(topicText + "-" + query.country, "detail"),
        rows: [
          ...csvHeader({
            view: t.csv.viewDetail,
            title: csvTitle,
            topic: topicText,
            from: query.from_year,
            to: query.to_year,
            openAccess: query.open_access_only,
            countries: name + " (" + query.country + ")",
            sourceUrls: [data.source_url],
            fetchedAt: data.fetched_at,
            notes: [t.chart.notes.multiCountry, t.chart.notes.affiliations, t.chart.notes.institutionsInCountry, t.chart.notes.citations],
          }),
          [t.csv.summary],
          [t.csv.papers, data.country_papers],
          [t.csv.rank, data.rank],
          [t.csv.countriesCount, data.countries_count],
          [t.csv.sharePct, sharePct(data.share_of_known)],
          [],
          [t.csv.field, t.csv.papers],
          ...data.fields.map((f) => [f.name, f.count]),
          [],
          [t.csv.institution, t.csv.papers],
          ...data.institutions.map((f) => [f.name, f.count]),
          [],
          [t.csv.year, t.csv.papers, t.csv.incomplete],
          ...data.sparkline.map((y) => [y.year, y.count, y.incomplete ? t.csv.yes : ""]),
          [],
          [t.csv.rank, t.csv.paperTitle, t.csv.year, t.csv.citations, t.csv.venue, t.csv.link],
          ...data.top_papers.map((p, i) => [i + 1, p.title, p.year, p.cited_by_count, p.venue, p.doi ?? p.url]),
        ],
      })}
    />
  );

  return (
    <ChartCard
      kicker={kicker}
      title={heading}
      subtitle={subtitle}
      caption={caption}
      filters={filterBar}
      refreshing={refreshing}
      toolbar={csvButton}
      className="prd-detail-card"
      stats={
        <StatChips
          items={[
            { label: t.detail.stats.papers, value: <CountUp value={data.country_papers} format={(n) => num(Math.round(n))} />, hint: years },
            {
              label: t.detail.stats.rank,
              value: data.rank !== null ? "#" + num(data.rank) : "–",
              hint: t.detail.stats.rankHint(num(data.countries_count)),
            },
            {
              label: t.detail.stats.share,
              value: <CountUp value={data.share_of_known * 100} format={(v) => pct(v / 100)} />,
              hint: t.detail.stats.shareHint,
              accessory: <MiniRing value={data.share_of_known} />,
            },
          ]}
        />
      }
    >
      <div className="prd-detail-grid">
        <section className="prd-detail-section prd-enter" style={{ ["--prd-enter-index" as string]: 1 }}>
          <h4 className="prd-detail-section__title">{t.detail.fields}</h4>
          {data.fields.length ? <BarList items={data.fields.map((f) => ({ ...f, name: localizeField(f.name, lang) }))} tone="indigo" format={num} /> : <p className="prd-detail-empty">{t.detail.noFields}</p>}
        </section>
        <section className="prd-detail-section prd-enter" style={{ ["--prd-enter-index" as string]: 2 }}>
          <h4 className="prd-detail-section__title">{t.detail.institutions}</h4>
          {data.institutions.length ? (
            <BarList items={data.institutions} tone="teal" format={num} />
          ) : (
            <p className="prd-detail-empty">{t.detail.noInstitutions}</p>
          )}
        </section>
      </div>

      <section className="prd-detail-section prd-enter" style={{ ["--prd-enter-index" as string]: 3 }}>
        <div className="prd-detail-section__row">
          <h4 className="prd-detail-section__title">{t.detail.sparkline(years)}</h4>
        </div>
        <Sparkline years={data.sparkline} label={t.detail.sparklineAria(name)} format={num} />
      </section>

      <section className="prd-detail-section prd-enter" style={{ ["--prd-enter-index" as string]: 4 }}>
        <h4 className="prd-detail-section__title">{t.detail.papers}</h4>
        {data.top_papers.length ? (
          <ol className="prd-papers">
            {data.top_papers.map((p, i) => (
              <li key={p.id} className="prd-paper">
                <span className="prd-paper__rank prd-tabular">{i + 1}</span>
                <div className="prd-paper__body">
                  <a className="prd-paper__title" href={p.url} target="_blank" rel="noopener noreferrer">
                    {p.title}
                    <span className="prd-sr-only"> {t.detail.opensNewTab}</span>
                    <ArrowRightIcon />
                  </a>
                  <p className="prd-paper__meta">
                    {p.year !== null && <span className="prd-tabular">{p.year}</span>}
                    <span className="prd-paper__cites prd-tabular">{t.detail.citations(num(p.cited_by_count))}</span>
                    <span className="prd-paper__venue">{p.venue || t.detail.venueUnknown}</span>
                  </p>
                </div>
              </li>
            ))}
          </ol>
        ) : (
          <p className="prd-detail-empty">{t.detail.noPapers}</p>
        )}
      </section>
    </ChartCard>
  );
}

function BarList({ items, tone, format }: { items: NamedCount[]; tone: "indigo" | "teal"; format: (n: number) => string }) {
  const max = Math.max(...items.map((i) => i.count), 1);
  return (
    <ol className={`prd-barlist prd-barlist--${tone}`}>
      {items.map((item, i) => (
        <li key={item.id} className="prd-barlist__row" style={{ ["--prd-enter-index" as string]: i }}>
          <span className="prd-barlist__label">
            <span className="prd-barlist__name" title={item.name}>
              {item.name}
            </span>
            <span className="prd-barlist__count prd-tabular">{format(item.count)}</span>
          </span>
          <span className="prd-barlist__track" aria-hidden="true">
            <span className="prd-barlist__bar" style={{ width: `${Math.max((item.count / max) * 100, 2)}%` }} />
          </span>
        </li>
      ))}
    </ol>
  );
}

/** Tiny SVG area sparkline (no axes); the incomplete year, if any, is dashed. */
function Sparkline({ years, label, format }: { years: YearCount[]; label: string; format: (n: number) => string }) {
  const gid = "prd-spark-" + useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const W = 600;
  const H = 72;
  const P = 6;
  const shape = useMemo(() => {
    if (years.length < 2) return null;
    const max = Math.max(...years.map((y) => y.count), 1);
    const x = (i: number) => P + (i * (W - 2 * P)) / (years.length - 1);
    const y = (v: number) => H - P - (v / max) * (H - 2 * P);
    const full = years.map((yc, i) => ({ ...yc, x: x(i), y: y(yc.count) })).filter((p) => !p.incomplete);
    const all = years.map((yc, i) => ({ ...yc, x: x(i), y: y(yc.count) }));
    const line = full.map((p, i) => (i ? "L" : "M") + p.x.toFixed(1) + " " + p.y.toFixed(1)).join(" ");
    const area = full.length ? line + " L" + full[full.length - 1].x.toFixed(1) + " " + (H - P) + " L" + full[0].x.toFixed(1) + " " + (H - P) + " Z" : "";
    const partialStart = full[full.length - 1];
    const partial = all.filter((p) => p.incomplete);
    const dashed = partialStart && partial.length ? "M" + partialStart.x + " " + partialStart.y + " " + partial.map((p) => "L" + p.x + " " + p.y).join(" ") : "";
    const peak = full.reduce((b, p) => (p.count > b.count ? p : b), full[0]);
    return { line, area, dashed, peak, last: all[all.length - 1] };
  }, [years]);
  if (!shape) return null;
  const first = years[0];
  const last = years[years.length - 1];
  return (
    <figure className="prd-spark" role="img" aria-label={label + ": " + years.map((y) => y.year + " " + format(y.count)).join(", ")}>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--prd-accent)" stopOpacity="0.28" />
            <stop offset="100%" stopColor="var(--prd-accent)" stopOpacity="0.02" />
          </linearGradient>
        </defs>
        <path d={shape.area} fill={"url(#" + gid + ")"} />
        <path className="prd-spark__line" d={shape.line} fill="none" stroke="var(--prd-accent)" strokeWidth="2.25" vectorEffect="non-scaling-stroke" />
        {shape.dashed && <path d={shape.dashed} fill="none" stroke="var(--prd-accent)" strokeWidth="2" strokeDasharray="5 4" vectorEffect="non-scaling-stroke" />}
      </svg>
      <figcaption className="prd-spark__axis prd-tabular">
        <span>
          {first.year} · {format(first.count)}
        </span>
        {shape.peak && shape.peak.year !== last.year && shape.peak.year !== first.year && (
          <span className="prd-spark__peak">
            ▲ {shape.peak.year} · {format(shape.peak.count)}
          </span>
        )}
        <span>
          {last.year} · {format(last.count)}
          {last.incomplete ? " *" : ""}
        </span>
      </figcaption>
    </figure>
  );
}
