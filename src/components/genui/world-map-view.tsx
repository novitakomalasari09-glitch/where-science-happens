"use client";

import { useTriggerAction } from "@openuidev/react-lang";
import { geoEqualEarth } from "d3-geo";
import { interpolateCividis } from "d3-scale-chromatic";
import type { Feature, GeoJsonObject, Geometry } from "geojson";
import { useCallback, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { ComposableMap, Geographies, Geography, Graticule, ZoomableGroup } from "react-simple-maps";

import { ChartCard, ChartSkeleton, ChartState, CountUp, MiniRing, MetaChips, StatChips } from "@/components/ui/chart-card";
import { ArrowRightIcon, MinusIcon, PlusIcon, ResetIcon } from "@/components/ui/icons";
import worldTopology from "@/data/countries-110m.json";
import { NUMERIC_TO_ALPHA2, UNNUMBERED_SHAPES } from "@/lib/geo/countries";
import { flagEmoji } from "@/lib/geo/flag";
import { useI18n } from "@/lib/i18n/context";
import { localizeTitle, localizeTopic } from "@/lib/i18n/topic-lang";
import type { CountryCount, ResearchByCountry } from "@/lib/openalex/types";

import { ResearchCaption, ResearchError, yearRange } from "./research-caption";
import { CountryNewsMini } from "./country-news-mini";
import { detailActionPlan } from "./detail-action";
import { useResearchData } from "./use-research-data";
import { CsvButton, csvFilename, FilterBar, sharePct, useCsvHeader, useRefFilters } from "./card-controls";

export type WorldMapViewProps = {
  dataRef: string;
  title: string;
  topicLabel?: string | null;
};

// Equal Earth, without Antarctica, fitted to 800 px wide with a ~12 px margin of ocean around the
// land (Greenland 83.6°N to Tierra del Fuego), so nothing touches the tinted frame's edge.
const MAP_WIDTH = 800;
const MAP_HEIGHT = 364;
const projection = geoEqualEarth().scale(143.5).translate([MAP_WIDTH / 2, 202]);
// ZoomableGroup centres its `center` coordinate in the frame; start from whatever sits in the
// middle of the fitted projection so zoom level 1 is exactly the fitted view.
const HOME_CENTER = (projection.invert?.([MAP_WIDTH / 2, MAP_HEIGHT / 2]) ?? [0, 0]) as [number, number];
const MIN_ZOOM = 1;
const MAX_ZOOM = 8;
const ZOOM_STEP = 1.6;

const geography = worldTopology as unknown as GeoJsonObject;
const dropAntarctica = (features: Feature<Geometry>[]) => features.filter((f) => f.id !== "010");

const NO_DATA_FILL = "var(--prd-no-data)";

/** Cividis, reversed so more papers = darker. Kept away from the palest yellow so it never reads as "no data". */
function colorAt(t: number): string {
  return interpolateCividis(0.92 - 0.92 * Math.min(Math.max(t, 0), 1));
}

type Ranked = CountryCount & { rank: number; nameId: string };
type View = { center: [number, number]; zoom: number };

const HOME_VIEW: View = { center: HOME_CENTER, zoom: 1 };

export function WorldMapView({ dataRef, title, topicLabel }: WorldMapViewProps) {
  const triggerAction = useTriggerAction();
  const { t, num, pct, compact, country, lang } = useI18n();
  const filters = useRefFilters(dataRef);
  const csvHeader = useCsvHeader();
  const loaded = useResearchData<ResearchByCountry>("map", filters.ref);
  const refreshing = loaded.status === "ok" && !!loaded.refreshing;
  const filterBar = <FilterBar filters={filters} refreshing={refreshing} />;
  const [selected, setSelected] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [hover, setHover] = useState<{ iso2: string | null; name: string; x: number; y: number; flip: boolean } | null>(null);
  const [view, setView] = useState<View>(HOME_VIEW);
  const wrapRef = useRef<HTMLDivElement>(null);
  // react-simple-maps re-reads the latest filter on every render, so it can close over the zoom.
  const filterZoomEvent = useCallback((event: Event) => allowZoomGesture(event, view.zoom), [view.zoom]);

  const data = loaded.status === "ok" ? loaded.data : null;

  const model = useMemo(() => {
    if (!data) return null;
    const ranked: Ranked[] = data.countries.map((c, i) => ({ ...c, rank: i + 1, nameId: country(c.iso2, c.name) }));
    const byIso = new Map(ranked.map((c) => [c.iso2, c]));
    const counts = ranked.map((c) => c.count);
    const max = counts.length ? Math.max(...counts) : 0;
    const min = counts.length ? Math.min(...counts) : 0;
    const logMin = Math.log10(Math.max(min, 1));
    const logMax = Math.log10(Math.max(max, 1));
    const scale = (n: number) => (logMax === logMin ? 1 : (Math.log10(Math.max(n, 1)) - logMin) / (logMax - logMin));
    return { ranked, byIso, min, max, scale, ticks: logTicks(min, max, scale) };
  }, [data, country]);

  const formatCount = (n: number) => num(Math.round(n));
  const yearText = data ? yearRange(data.query.from_year, data.query.to_year) : "";
  const topicText = localizeTopic(topicLabel?.trim() || data?.query.search_terms || "", lang);
  const cardTitle = localizeTitle("map", title, topicText, lang, t.map.defaultTitle);
  const KICKER = t.chart.kickerMap;

  if (loaded.status === "invalid" || loaded.status === "error") {
    return (
      <ChartCard kicker={KICKER} title={cardTitle} filters={filters.changed ? filterBar : undefined}>
        <ResearchError code={loaded.status === "invalid" ? "invalid_ref" : loaded.code} />
      </ChartCard>
    );
  }

  if (!data || !model) {
    return (
      <ChartCard kicker={KICKER} title={cardTitle} subtitle={t.chart.loading} busy>
        <ChartSkeleton variant="map" label={t.chart.loadingLabel} />
      </ChartCard>
    );
  }

  const subtitle = (
    <MetaChips
      items={[
        ...(topicText ? [{ label: topicText }] : []),
        ...(yearText ? [{ label: yearText }] : []),
        data.query.open_access_only ? { label: t.chart.openAccessOnly, accent: true } : { label: t.chart.allAccess },
      ]}
    />
  );

  const caption = <CountryCaption data={data} />;

  if (data.no_data) {
    return (
      <ChartCard kicker={KICKER} title={cardTitle} subtitle={subtitle} caption={caption} filters={filterBar} refreshing={refreshing}>
        <ChartState>{t.chart.noData}</ChartState>
      </ChartCard>
    );
  }

  const selectedCountry = selected ? model.byIso.get(selected) : undefined;
  // The map colours every country with data; the list starts with the top 10 and can expand to all of them.
  const top10 = model.ranked.slice(0, 10);
  const listed = showAll ? model.ranked : top10;
  const canExpand = model.ranked.length > top10.length;
  const topMax = top10[0]?.count ?? 1;

  const select = (iso2: string | null) => setSelected((prev) => (iso2 && prev !== iso2 ? iso2 : null));

  const onPointerMove = (e: ReactPointerEvent, iso2: string | null, name: string) => {
    if (e.pointerType !== "mouse" || !wrapRef.current) return;
    const box = wrapRef.current.getBoundingClientRect();
    const x = e.clientX - box.left;
    // In the right third the tooltip opens to the left so the frame never clips it.
    setHover({ iso2, name, x, y: e.clientY - box.top, flip: x > box.width * 0.64 });
  };

  const zoomBy = (factor: number) =>
    setView((v) => ({ ...v, zoom: Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, v.zoom * factor)) }));

  const hovered = hover?.iso2 ? model.byIso.get(hover.iso2) : undefined;
  const legendStops = Array.from({ length: 11 }, (_, i) => `${colorAt(i / 10)} ${i * 10}%`).join(", ");
  const isHome = view.zoom === 1 && view.center[0] === HOME_CENTER[0] && view.center[1] === HOME_CENTER[1];

  const csvButton = (
    <CsvButton
      title={cardTitle}
      build={() => ({
        filename: csvFilename(topicText, "map"),
        rows: [
          ...csvHeader({
            view: t.csv.viewMap,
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
          ...model.ranked.map((c) => [
            c.rank,
            c.iso2,
            c.nameId,
            c.count,
            sharePct(data.known_country_papers > 0 ? c.count / data.known_country_papers : 0),
          ]),
        ],
      })}
    />
  );

  return (
    <ChartCard
      kicker={KICKER}
      title={cardTitle}
      subtitle={subtitle}
      caption={caption}
      filters={filterBar}
      refreshing={refreshing}
      toolbar={csvButton}
      className="prd-map-card"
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
              value: <CountUp value={model.ranked.length} format={formatCount} />,
              hint: t.chart.stats.countriesHint,
            },
          ]}
        />
      }
    >
      <div className="prd-map-frame">
        <div
          className="prd-map"
          ref={wrapRef}
          data-zoomed={view.zoom > 1 || undefined}
          onPointerLeave={() => setHover(null)}
        >
          <ComposableMap
            projection={projection}
            width={MAP_WIDTH}
            height={MAP_HEIGHT}
            className="prd-map__svg"
            role="img"
            aria-label={t.map.aria(cardTitle)}
          >
            <ZoomableGroup
              center={view.center}
              zoom={view.zoom}
              minZoom={MIN_ZOOM}
              maxZoom={MAX_ZOOM}
              translateExtent={[
                [0, 0],
                [MAP_WIDTH, MAP_HEIGHT],
              ]}
              filterZoomEvent={filterZoomEvent}
              onMoveEnd={({ coordinates, zoom }) => {
                if (!coordinates || zoom === undefined) return;
                setView({ center: coordinates, zoom });
              }}
            >
              <Graticule className="prd-graticule" step={[20, 20]} />
              <Geographies geography={geography} parseGeographies={dropAntarctica}>
                {({ geographies }) => {
                  const shapes = geographies.map((geo) => {
                    const shapeName = String((geo.properties as { name?: string } | null)?.name ?? "");
                    const iso2 =
                      (geo.id !== undefined ? NUMERIC_TO_ALPHA2[String(geo.id)] : undefined) ??
                      UNNUMBERED_SHAPES[shapeName] ??
                      null;
                    return { geo, iso2, shapeName };
                  });
                  // Paint the selected country last so its outline is not covered by neighbours.
                  shapes.sort((a, b) => Number(a.iso2 === selected && !!selected) - Number(b.iso2 === selected && !!selected));
                  return shapes.map(({ geo, iso2, shapeName }) => {
                    const entry = iso2 ? model.byIso.get(iso2) : undefined;
                    const name = iso2 ? country(iso2, shapeName) : shapeName;
                    const isSelected = !!iso2 && iso2 === selected;
                    return (
                      <Geography
                        key={geo.rsmKey}
                        geography={geo}
                        fill={entry ? colorAt(model.scale(entry.count)) : NO_DATA_FILL}
                        className={`prd-geo${entry ? "" : " prd-geo--empty"}${isSelected ? " prd-geo--selected" : ""}`}
                        onPointerMove={(e) => onPointerMove(e, iso2, name)}
                        onClick={() => select(iso2)}
                        aria-label={entry ? t.map.countryAria(name, num(entry.count)) : t.map.countryNoDataAria(name)}
                      />
                    );
                  });
                }}
              </Geographies>
            </ZoomableGroup>
          </ComposableMap>

          {view.zoom > 1 && <p className="prd-map__hint">{t.map.dragHint}</p>}

          {hover && (
            <div
              className={`prd-tooltip${hover.flip ? " prd-tooltip--left" : ""}`}
              style={{ left: hover.x, top: hover.y }} role="status" aria-live="polite">
              <strong>{hovered?.nameId ?? hover.name}</strong>
              <span>{hovered ? t.map.tooltip(num(hovered.count), hovered.rank) : t.map.noData}</span>
            </div>
          )}
        </div>
        <div className="prd-map__controls" role="group" aria-label={t.map.controls}>
          <button
            type="button"
            className="prd-icon-button"
            onClick={() => zoomBy(ZOOM_STEP)}
            disabled={view.zoom >= MAX_ZOOM}
            aria-label={t.map.zoomIn}
          >
            <PlusIcon />
          </button>
          <button
            type="button"
            className="prd-icon-button"
            onClick={() => zoomBy(1 / ZOOM_STEP)}
            disabled={view.zoom <= MIN_ZOOM}
            aria-label={t.map.zoomOut}
          >
            <MinusIcon />
          </button>
          <button
            type="button"
            className="prd-icon-button"
            onClick={() => setView(HOME_VIEW)}
            disabled={isHome}
            aria-label={t.map.reset}
          >
            <ResetIcon />
          </button>
        </div>
      </div>

      <div className="prd-legend" aria-label={t.map.legendAria}>
        <div className="prd-legend__scale">
          <span className="prd-legend__title">{t.map.legendTitle}</span>
          <span className="prd-legend__bar" style={{ background: `linear-gradient(to right, ${legendStops})` }} />
          <span className="prd-legend__ticks" aria-hidden="true">
            {model.ticks.map((tick) => (
              <span
                key={tick.value}
                className={`prd-legend__tick prd-legend__tick--${tick.align}`}
                style={{ left: `${tick.pos * 100}%` }}
              >
                {compact(tick.value)}
              </span>
            ))}
          </span>
        </div>
        <span className="prd-legend__nodata">
          <span className="prd-swatch" style={{ background: NO_DATA_FILL }} />
          {t.map.noData}
        </span>
      </div>

      <div className="prd-map-grid">
        <section className="prd-callout" aria-live="polite" aria-label={t.chart.selectedCountry}>
          {selected && selectedCountry ? (
            <>
              <p className="prd-kicker prd-kicker--plain">{t.chart.selectedCountry}</p>
              <h4 className="prd-callout__name prd-serif">
                <span className="prd-flag" aria-hidden="true">
                  {flagEmoji(selectedCountry.iso2)}
                </span>
                {selectedCountry.nameId}
              </h4>
              <p className="prd-callout__count prd-tabular">
                {num(selectedCountry.count)} <span>{t.chart.papersUnit}</span>
              </p>
              <dl className="prd-callout__facts">
                <div>
                  <dt>{t.chart.rank}</dt>
                  <dd>{t.chart.rankOf(selectedCountry.rank, num(model.ranked.length))}</dd>
                </div>
                <div>
                  <dt>{t.chart.share}</dt>
                  <dd>
                    {data.known_country_papers > 0
                      ? t.chart.shareOfKnown(pct(selectedCountry.count / data.known_country_papers))
                      : "-"}
                  </dd>
                </div>
              </dl>
              <button
                type="button"
                className="prd-button"
                onClick={() =>
                  void triggerAction(
                  t.chart.detailsRequest(selectedCountry.nameId, selectedCountry.iso2, topicText, yearText),
                  undefined,
                  detailActionPlan({
                    country: selectedCountry.iso2,
                    search_terms: data.query.search_terms,
                    from_year: data.query.from_year,
                    to_year: data.query.to_year,
                    open_access_only: data.query.open_access_only,
                  }),
                )
                }
              >
                {t.chart.details(selectedCountry.nameId)}
                <ArrowRightIcon />
              </button>
              <CountryNewsMini topic={data.query.search_terms} iso2={selectedCountry.iso2} />
            </>
          ) : selected ? (
            <>
              <p className="prd-kicker prd-kicker--plain">{t.chart.selectedCountry}</p>
              <h4 className="prd-callout__name prd-serif">
                <span className="prd-flag" aria-hidden="true">
                  {flagEmoji(selected)}
                </span>
                {country(selected)}
              </h4>
              <p className="prd-callout__empty">{t.map.noCountryPapers}</p>
            </>
          ) : (
            <p className="prd-callout__hint">{t.map.tapHint}</p>
          )}
        </section>

        <section className="prd-rank" aria-label={showAll ? t.map.allCountries(num(model.ranked.length)) : t.map.top10}>
          <p className="prd-kicker prd-kicker--plain">{showAll ? t.map.allCountries(num(model.ranked.length)) : t.map.top10}</p>
          <ol className={`prd-rank__list${showAll ? " prd-rank__list--all" : ""}`}>
            {listed.map((c) => (
              <li key={c.iso2}>
                <button
                  type="button"
                  className={`prd-rank__row${c.iso2 === selected ? " prd-rank__row--selected" : ""}`}
                  aria-pressed={c.iso2 === selected}
                  onClick={() => select(c.iso2)}
                >
                  <span className="prd-rank__pos prd-tabular">{c.rank}</span>
                  <span className="prd-flag" aria-hidden="true">
                    {flagEmoji(c.iso2)}
                  </span>
                  <span className="prd-rank__name">{c.nameId}</span>
                  <span className="prd-rank__count prd-tabular">{num(c.count)}</span>
                  <span className="prd-rank__track" aria-hidden="true">
                    <span
                      className="prd-rank__bar"
                      style={{ width: `${Math.max((c.count / topMax) * 100, 1.5)}%`, background: colorAt(model.scale(c.count)) }}
                    />
                  </span>
                </button>
              </li>
            ))}
          </ol>
          {canExpand && (
            <button type="button" className="prd-rank__more" aria-expanded={showAll} onClick={() => setShowAll((v) => !v)}>
              {showAll ? t.chart.showTop : t.chart.showAll(num(model.ranked.length))}
            </button>
          )}
        </section>
      </div>
    </ChartCard>
  );
}

/**
 * Gestures the map may capture, so page scrolling is never trapped: wheel/trackpad zoom only with
 * Ctrl/⌘ held (as on most embedded maps), and drag/touch panning only once the user has zoomed in
 * with the buttons. Double-click zoom is off (clicks select countries).
 */
function allowZoomGesture(event: Event, zoom: number): boolean {
  if (event.type === "wheel") {
    const wheel = event as WheelEvent;
    return wheel.ctrlKey || wheel.metaKey;
  }
  if (event.type === "dblclick") return false;
  if (event.type === "mousedown") return (event as MouseEvent).button === 0 && zoom > 1;
  if (event.type.startsWith("touch")) return zoom > 1;
  return false;
}

type Tick = { value: number; pos: number; align: "start" | "middle" | "end" };

/** 3–5 legend ticks on the log scale: the min, the max, and round numbers (1-2-5 × 10ⁿ) between. */
function logTicks(min: number, max: number, scale: (n: number) => number): Tick[] {
  if (max <= 0) return [];
  if (min === max) return [{ value: max, pos: 1, align: "end" }];
  const ends: Tick[] = [
    { value: min, pos: 0, align: "start" },
    { value: max, pos: 1, align: "end" },
  ];
  const candidates: number[] = [];
  for (let p = Math.floor(Math.log10(Math.max(min, 1))); p <= Math.ceil(Math.log10(max)); p++) {
    for (const m of [1, 2, 5]) candidates.push(m * 10 ** p);
  }
  const inner = candidates
    .filter((v) => v > min && v < max)
    .map((v) => ({ value: v, pos: scale(v), align: "middle" as const }))
    .filter((t) => t.pos > 0.14 && t.pos < 0.86);
  // Prefer powers of ten; keep at most 3 inner ticks that are not crowded.
  const powers = inner.filter((t) => Number.isInteger(Math.log10(t.value)));
  const pool = powers.length >= 2 ? powers : inner;
  const picked: Tick[] = [];
  for (const t of pool) {
    if ([...ends, ...picked].every((o) => Math.abs(o.pos - t.pos) > 0.16)) picked.push(t);
    if (picked.length === 3) break;
  }
  return [ends[0], ...picked.sort((a, b) => a.pos - b.pos), ends[1]];
}

function CountryCaption({ data }: { data: ResearchByCountry }) {
  const { t, num, pct } = useI18n();
  return (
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
}
