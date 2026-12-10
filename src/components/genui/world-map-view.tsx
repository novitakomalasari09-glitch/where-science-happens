"use client";

import { useIsStreaming, useTriggerAction } from "@openuidev/react-lang";
import { geoEqualEarth } from "d3-geo";
import { interpolateCividis } from "d3-scale-chromatic";
import type { Feature, GeoJsonObject, Geometry } from "geojson";
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { ComposableMap, Geographies, Geography, Graticule, ZoomableGroup } from "react-simple-maps";

import { ChartCaption, ChartCard, ChartSkeleton, ChartState, CountUp, MetaChips, StatChips } from "@/components/ui/chart-card";
import { ArrowRightIcon, MinusIcon, PlusIcon, ResetIcon } from "@/components/ui/icons";
import worldTopology from "@/data/countries-110m.json";
import { formatCompactId, formatDateId, formatNumberId, formatPercentId } from "@/lib/format";
import { countryNameId, NUMERIC_TO_ALPHA2, UNNUMBERED_SHAPES } from "@/lib/geo/countries";
import { flagEmoji } from "@/lib/geo/flag";
import type { CountryCount, ResearchByCountry } from "@/lib/openalex/types";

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
const REF_PATTERN = /^[A-Za-z0-9_-]{4,400}$/;
const KICKER = "Peta · OpenAlex";

/** Cividis, reversed so more papers = darker. Kept away from the palest yellow so it never reads as "no data". */
function colorAt(t: number): string {
  return interpolateCividis(0.92 - 0.92 * Math.min(Math.max(t, 0), 1));
}

type LoadState =
  | { ref: string; status: "ok"; data: ResearchByCountry }
  | { ref: string; status: "error"; message: string };

type Ranked = CountryCount & { rank: number; nameId: string };
type View = { center: [number, number]; zoom: number };

const HOME_VIEW: View = { center: HOME_CENTER, zoom: 1 };

export function WorldMapView({ dataRef, title, topicLabel }: WorldMapViewProps) {
  const isStreaming = useIsStreaming();
  const triggerAction = useTriggerAction();
  const ref = (dataRef ?? "").trim();
  const refValid = REF_PATTERN.test(ref);

  const [load, setLoad] = useState<LoadState | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [hover, setHover] = useState<{ iso2: string | null; name: string; x: number; y: number; flip: boolean } | null>(null);
  const [view, setView] = useState<View>(HOME_VIEW);
  const wrapRef = useRef<HTMLDivElement>(null);
  // react-simple-maps re-reads the latest filter on every render, so it can close over the zoom.
  const filterZoomEvent = useCallback((event: Event) => allowZoomGesture(event, view.zoom), [view.zoom]);

  // Fetch once the program has finished streaming (a streamed string prop may still be partial).
  useEffect(() => {
    if (isStreaming || !refValid) return;
    const controller = new AbortController();
    fetch(`/api/research/map?ref=${encodeURIComponent(ref)}`, { signal: controller.signal })
      .then(async (res) => {
        const body = (await res.json().catch(() => null)) as
          | (ResearchByCountry & { error?: undefined })
          | { error?: { message?: string } }
          | null;
        if (!res.ok || !body || ("error" in body && body.error)) {
          const message = (body && "error" in body && body.error?.message) || `HTTP ${res.status}`;
          setLoad({ ref, status: "error", message });
          return;
        }
        setLoad({ ref, status: "ok", data: body as ResearchByCountry });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setLoad({ ref, status: "error", message: error instanceof Error ? error.message : String(error) });
      });
    return () => controller.abort();
  }, [ref, refValid, isStreaming]);

  const current = load && load.ref === ref ? load : null;
  const data = current?.status === "ok" ? current.data : null;

  const model = useMemo(() => {
    if (!data) return null;
    const ranked: Ranked[] = data.countries.map((c, i) => ({ ...c, rank: i + 1, nameId: countryNameId(c.iso2, c.name) }));
    const byIso = new Map(ranked.map((c) => [c.iso2, c]));
    const counts = ranked.map((c) => c.count);
    const max = counts.length ? Math.max(...counts) : 0;
    const min = counts.length ? Math.min(...counts) : 0;
    const logMin = Math.log10(Math.max(min, 1));
    const logMax = Math.log10(Math.max(max, 1));
    const scale = (n: number) => (logMax === logMin ? 1 : (Math.log10(Math.max(n, 1)) - logMin) / (logMax - logMin));
    return { ranked, byIso, min, max, scale, ticks: logTicks(min, max, scale) };
  }, [data]);

  const topicText = topicLabel?.trim() || data?.query.search_terms || "";
  const yearText = data ? yearRange(data.query.from_year, data.query.to_year) : "";
  const cardTitle = title || "Peta riset per negara";

  if (!refValid && !isStreaming) {
    return (
      <ChartCard kicker={KICKER} title={cardTitle}>
        <ChartState tone="error">Data OpenAlex tidak dapat dimuat: data_ref tidak valid.</ChartState>
      </ChartCard>
    );
  }

  if (current?.status === "error") {
    return (
      <ChartCard kicker={KICKER} title={cardTitle}>
        <ChartState tone="error">Data OpenAlex tidak dapat dimuat: {current.message}</ChartState>
      </ChartCard>
    );
  }

  if (!data || !model) {
    return (
      <ChartCard kicker={KICKER} title={cardTitle} subtitle="Mengambil data dari OpenAlex…" busy>
        <ChartSkeleton variant="map" label="Memuat data OpenAlex" />
      </ChartCard>
    );
  }

  const subtitle = (
    <MetaChips
      items={[
        ...(topicText ? [{ label: topicText }] : []),
        ...(yearText ? [{ label: yearText }] : []),
        data.query.open_access_only ? { label: "Akses terbuka saja", accent: true } : { label: "Semua akses" },
      ]}
    />
  );

  const caption = <SourceCaption data={data} />;

  if (data.no_data) {
    return (
      <ChartCard kicker={KICKER} title={cardTitle} subtitle={subtitle} caption={caption}>
        <ChartState>Tidak ada paper yang cocok untuk pencarian ini.</ChartState>
      </ChartCard>
    );
  }

  const selectedCountry = selected ? model.byIso.get(selected) : undefined;
  const top10 = model.ranked.slice(0, 10);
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

  return (
    <ChartCard
      kicker={KICKER}
      title={cardTitle}
      subtitle={subtitle}
      caption={caption}
      stats={
        <StatChips
          items={[
            { label: "Total paper", value: <CountUp value={data.total_papers} format={formatCount} /> },
            {
              label: "Negara diketahui",
              value: <CountUp value={data.known_share} format={formatPercentId} />,
              hint: `${formatNumberId(data.known_country_papers)} paper`,
            },
            {
              label: "Negara",
              value: <CountUp value={model.ranked.length} format={formatCount} />,
              hint: "≥1 paper",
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
            aria-label={`Peta jumlah paper per negara: ${cardTitle}`}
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
                    const name = iso2 ? countryNameId(iso2, shapeName) : shapeName;
                    const isSelected = !!iso2 && iso2 === selected;
                    return (
                      <Geography
                        key={geo.rsmKey}
                        geography={geo}
                        fill={entry ? colorAt(model.scale(entry.count)) : NO_DATA_FILL}
                        className={`prd-geo${entry ? "" : " prd-geo--empty"}${isSelected ? " prd-geo--selected" : ""}`}
                        onPointerMove={(e) => onPointerMove(e, iso2, name)}
                        onClick={() => select(iso2)}
                        aria-label={entry ? `${name}: ${formatNumberId(entry.count)} paper` : `${name}: tidak ada data`}
                      />
                    );
                  });
                }}
              </Geographies>
            </ZoomableGroup>
          </ComposableMap>

          {view.zoom > 1 && <p className="prd-map__hint">Seret untuk menggeser peta</p>}

          {hover && (
            <div
              className={`prd-tooltip${hover.flip ? " prd-tooltip--left" : ""}`}
              style={{ left: hover.x, top: hover.y }} role="status" aria-live="polite">
              <strong>{hovered?.nameId ?? hover.name}</strong>
              <span>{hovered ? `${formatNumberId(hovered.count)} paper · peringkat ${hovered.rank}` : "Tidak ada data"}</span>
            </div>
          )}
        </div>
        <div className="prd-map__controls" role="group" aria-label="Kontrol peta">
          <button
            type="button"
            className="prd-icon-button"
            onClick={() => zoomBy(ZOOM_STEP)}
            disabled={view.zoom >= MAX_ZOOM}
            aria-label="Perbesar peta"
          >
            <PlusIcon />
          </button>
          <button
            type="button"
            className="prd-icon-button"
            onClick={() => zoomBy(1 / ZOOM_STEP)}
            disabled={view.zoom <= MIN_ZOOM}
            aria-label="Perkecil peta"
          >
            <MinusIcon />
          </button>
          <button
            type="button"
            className="prd-icon-button"
            onClick={() => setView(HOME_VIEW)}
            disabled={isHome}
            aria-label="Kembalikan tampilan peta"
          >
            <ResetIcon />
          </button>
        </div>
      </div>

      <div className="prd-legend" aria-label="Legenda warna: jumlah paper, skala logaritmik">
        <div className="prd-legend__scale">
          <span className="prd-legend__title">Jumlah paper (skala log)</span>
          <span className="prd-legend__bar" style={{ background: `linear-gradient(to right, ${legendStops})` }} />
          <span className="prd-legend__ticks" aria-hidden="true">
            {model.ticks.map((t) => (
              <span
                key={t.value}
                className={`prd-legend__tick prd-legend__tick--${t.align}`}
                style={{ left: `${t.pos * 100}%` }}
              >
                {formatCompactId(t.value)}
              </span>
            ))}
          </span>
        </div>
        <span className="prd-legend__nodata">
          <span className="prd-swatch" style={{ background: NO_DATA_FILL }} />
          Tidak ada data
        </span>
      </div>

      <div className="prd-map-grid">
        <section className="prd-callout" aria-live="polite" aria-label="Negara terpilih">
          {selected && selectedCountry ? (
            <>
              <p className="prd-kicker prd-kicker--plain">Negara terpilih</p>
              <h4 className="prd-callout__name prd-serif">
                <span className="prd-flag" aria-hidden="true">
                  {flagEmoji(selectedCountry.iso2)}
                </span>
                {selectedCountry.nameId}
              </h4>
              <p className="prd-callout__count prd-tabular">
                {formatNumberId(selectedCountry.count)} <span>paper</span>
              </p>
              <dl className="prd-callout__facts">
                <div>
                  <dt>Peringkat</dt>
                  <dd>
                    {selectedCountry.rank} dari {formatNumberId(model.ranked.length)} negara
                  </dd>
                </div>
                <div>
                  <dt>Pangsa</dt>
                  <dd>
                    {data.known_country_papers > 0
                      ? `${formatPercentId(selectedCountry.count / data.known_country_papers)} dari paper dengan negara diketahui`
                      : "-"}
                  </dd>
                </div>
              </dl>
              <button
                type="button"
                className="prd-button"
                onClick={() =>
                  void triggerAction(
                    `Tampilkan detail riset ${selectedCountry.nameId} (${selectedCountry.iso2}) untuk topik ${topicText}, ${yearText}`,
                  )
                }
              >
                Lihat detail {selectedCountry.nameId}
                <ArrowRightIcon />
              </button>
            </>
          ) : selected ? (
            <>
              <p className="prd-kicker prd-kicker--plain">Negara terpilih</p>
              <h4 className="prd-callout__name prd-serif">
                <span className="prd-flag" aria-hidden="true">
                  {flagEmoji(selected)}
                </span>
                {countryNameId(selected)}
              </h4>
              <p className="prd-callout__empty">Tidak ada paper tercatat untuk negara ini dalam pencarian ini.</p>
            </>
          ) : (
            <p className="prd-callout__hint">Ketuk negara di peta atau di daftar untuk melihat detailnya.</p>
          )}
        </section>

        <section className="prd-rank" aria-label="10 negara teratas">
          <p className="prd-kicker prd-kicker--plain">10 negara teratas</p>
          <ol className="prd-rank__list">
            {top10.map((c) => (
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
                  <span className="prd-rank__count prd-tabular">{formatNumberId(c.count)}</span>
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

const formatCount = (n: number) => formatNumberId(Math.round(n));

function yearRange(from: number, to: number): string {
  return from === to ? String(from) : `${from}–${to}`;
}

function SourceCaption({ data }: { data: ResearchByCountry }) {
  return (
    <ChartCaption
      source={
        <>
          Sumber:{" "}
          <a href="https://openalex.org" target="_blank" rel="noopener noreferrer">
            OpenAlex
          </a>
          , data diambil {formatDateId(data.fetched_at)} (
          <a href={data.source_url} target="_blank" rel="noopener noreferrer">
            lihat kueri
          </a>
          )
        </>
      }
      notes={[
        "Data negara tidak tersedia untuk semua paper; hitungan hanya mencakup paper dengan negara penulis yang diketahui.",
        `Negara diketahui: ${formatPercentId(data.known_share)} dari ${formatNumberId(data.total_papers)} paper.`,
        "Paper dengan penulis dari beberapa negara dihitung untuk setiap negara.",
      ]}
    />
  );
}
