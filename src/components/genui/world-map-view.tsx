"use client";

import { useIsStreaming, useTriggerAction } from "@openuidev/react-lang";
import { geoEqualEarth } from "d3-geo";
import { interpolateCividis } from "d3-scale-chromatic";
import type { Feature, GeoJsonObject, Geometry } from "geojson";
import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { ComposableMap, Geographies, Geography } from "react-simple-maps";

import worldTopology from "@/data/countries-110m.json";
import { formatDateId, formatNumberId, formatPercentId } from "@/lib/format";
import { countryNameId, NUMERIC_TO_ALPHA2, UNNUMBERED_SHAPES } from "@/lib/geo/countries";
import type { CountryCount, ResearchByCountry } from "@/lib/openalex/types";

export type WorldMapViewProps = {
  dataRef: string;
  title: string;
  topicLabel?: string | null;
};

// Equal Earth fitted to 800 px wide without Antarctica (see projection fit in the step-2 notes).
const MAP_WIDTH = 800;
const MAP_HEIGHT = 352;
const projection = geoEqualEarth().scale(150.6).translate([MAP_WIDTH / 2, 196.6]);
const geography = worldTopology as unknown as GeoJsonObject;
const dropAntarctica = (features: Feature<Geometry>[]) => features.filter((f) => f.id !== "010");

const NO_DATA_FILL = "var(--prd-no-data)";
const REF_PATTERN = /^[A-Za-z0-9_-]{4,400}$/;

/** Cividis, reversed so more papers = darker. Kept away from the palest yellow so it never reads as "no data". */
function colorAt(t: number): string {
  return interpolateCividis(0.92 - 0.92 * Math.min(Math.max(t, 0), 1));
}

type LoadState =
  | { ref: string; status: "ok"; data: ResearchByCountry }
  | { ref: string; status: "error"; message: string };

type Ranked = CountryCount & { rank: number; nameId: string };

export function WorldMapView({ dataRef, title, topicLabel }: WorldMapViewProps) {
  const isStreaming = useIsStreaming();
  const triggerAction = useTriggerAction();
  const ref = (dataRef ?? "").trim();
  const refValid = REF_PATTERN.test(ref);

  const [load, setLoad] = useState<LoadState | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [hover, setHover] = useState<{ iso2: string | null; name: string; x: number; y: number } | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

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
    return { ranked, byIso, min, max, scale };
  }, [data]);

  const topicText = topicLabel?.trim() || data?.query.search_terms || "";
  const yearText = data ? yearRange(data.query.from_year, data.query.to_year) : "";

  if (!refValid && !isStreaming) {
    return (
      <Shell title={title}>
        <p className="prd-state prd-state--error" role="alert">
          Data OpenAlex tidak dapat dimuat: data_ref tidak valid.
        </p>
      </Shell>
    );
  }

  if (current?.status === "error") {
    return (
      <Shell title={title}>
        <p className="prd-state prd-state--error" role="alert">
          Data OpenAlex tidak dapat dimuat: {current.message}
        </p>
      </Shell>
    );
  }

  if (!data || !model) {
    return (
      <Shell title={title}>
        <div className="prd-skeleton" aria-busy="true" aria-label="Memuat data OpenAlex">
          <div className="prd-skeleton__map" />
          <div className="prd-skeleton__line" />
          <div className="prd-skeleton__line prd-skeleton__line--short" />
        </div>
      </Shell>
    );
  }

  const subtitle = [topicText && `Topik: ${topicText}`, yearText, data.query.open_access_only ? "Akses terbuka saja" : null]
    .filter(Boolean)
    .join(" · ");

  const footer = <SourceFooter data={data} />;

  if (data.no_data) {
    return (
      <Shell title={title} subtitle={subtitle} footer={footer}>
        <p className="prd-state">Tidak ada paper yang cocok untuk pencarian ini.</p>
      </Shell>
    );
  }

  const selectedCountry = selected ? model.byIso.get(selected) : undefined;
  const top10 = model.ranked.slice(0, 10);
  const topMax = top10[0]?.count ?? 1;

  const select = (iso2: string | null) => setSelected((prev) => (iso2 && prev !== iso2 ? iso2 : null));

  const onPointerMove = (e: ReactPointerEvent, iso2: string | null, name: string) => {
    if (e.pointerType !== "mouse" || !wrapRef.current) return;
    const box = wrapRef.current.getBoundingClientRect();
    setHover({ iso2, name, x: e.clientX - box.left, y: e.clientY - box.top });
  };

  const hovered = hover?.iso2 ? model.byIso.get(hover.iso2) : undefined;
  const legendStops = Array.from({ length: 9 }, (_, i) => `${colorAt(i / 8)} ${(i / 8) * 100}%`).join(", ");

  return (
    <Shell title={title} subtitle={subtitle} footer={footer}>
      <div className="prd-map" ref={wrapRef} onPointerLeave={() => setHover(null)}>
        <ComposableMap
          projection={projection}
          width={MAP_WIDTH}
          height={MAP_HEIGHT}
          className="prd-map__svg"
          role="img"
          aria-label={`Peta jumlah paper per negara: ${title}`}
        >
          <Geographies geography={geography} parseGeographies={dropAntarctica}>
            {({ geographies }) =>
              geographies.map((geo) => {
                const shapeName = String((geo.properties as { name?: string } | null)?.name ?? "");
                const iso2 =
                  (geo.id !== undefined ? NUMERIC_TO_ALPHA2[String(geo.id)] : undefined) ?? UNNUMBERED_SHAPES[shapeName] ?? null;
                const entry = iso2 ? model.byIso.get(iso2) : undefined;
                const name = iso2 ? countryNameId(iso2, shapeName) : shapeName;
                const isSelected = !!iso2 && iso2 === selected;
                return (
                  <Geography
                    key={geo.rsmKey}
                    geography={geo}
                    fill={entry ? colorAt(model.scale(entry.count)) : NO_DATA_FILL}
                    className={`prd-geo${isSelected ? " prd-geo--selected" : ""}`}
                    onPointerMove={(e) => onPointerMove(e, iso2, name)}
                    onClick={() => select(iso2)}
                    aria-label={entry ? `${name}: ${formatNumberId(entry.count)} paper` : `${name}: tidak ada data`}
                  />
                );
              })
            }
          </Geographies>
        </ComposableMap>

        {hover && (
          <div
            className="prd-tooltip"
            style={{ left: hover.x, top: hover.y }}
            role="status"
            aria-live="polite"
          >
            <strong>{hovered?.nameId ?? hover.name}</strong>
            <span>
              {hovered ? `${formatNumberId(hovered.count)} paper · #${hovered.rank}` : "Tidak ada data"}
            </span>
          </div>
        )}
      </div>

      <div className="prd-legend" aria-label="Legenda warna">
        <div className="prd-legend__scale">
          <span className="prd-legend__bar" style={{ background: `linear-gradient(to right, ${legendStops})` }} />
          <span className="prd-legend__labels">
            <span>{formatNumberId(model.min)}</span>
            <span className="prd-legend__mid">paper (skala log)</span>
            <span>{formatNumberId(model.max)}</span>
          </span>
        </div>
        <span className="prd-legend__nodata">
          <span className="prd-swatch" style={{ background: NO_DATA_FILL }} />
          Tidak ada data
        </span>
      </div>

      <div className="prd-map-grid">
        <section className="prd-detail" aria-live="polite">
          {selected && selectedCountry ? (
            <>
              <p className="prd-label">Negara terpilih</p>
              <h4 className="prd-detail__name">{selectedCountry.nameId}</h4>
              <p className="prd-detail__count">{formatNumberId(selectedCountry.count)} paper</p>
              <dl className="prd-detail__facts">
                <div>
                  <dt>Peringkat</dt>
                  <dd>
                    #{selectedCountry.rank} dari {formatNumberId(model.ranked.length)} negara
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
              </button>
            </>
          ) : selected ? (
            <>
              <p className="prd-label">Negara terpilih</p>
              <h4 className="prd-detail__name">{countryNameId(selected)}</h4>
              <p className="prd-detail__empty">Tidak ada paper tercatat untuk negara ini dalam pencarian ini.</p>
            </>
          ) : (
            <p className="prd-detail__hint">Ketuk negara di peta atau di daftar untuk melihat detailnya.</p>
          )}
        </section>

        <section className="prd-top">
          <p className="prd-label">10 negara teratas</p>
          <ol className="prd-top__list">
            {top10.map((c) => (
              <li key={c.iso2}>
                <button
                  type="button"
                  className={`prd-top__row${c.iso2 === selected ? " prd-top__row--selected" : ""}`}
                  aria-pressed={c.iso2 === selected}
                  onClick={() => select(c.iso2)}
                >
                  <span className="prd-top__rank">{c.rank}</span>
                  <span className="prd-top__name">
                    {c.nameId}
                    <span className="prd-top__bar" style={{ width: `${(c.count / topMax) * 100}%` }} />
                  </span>
                  <span className="prd-top__count">{formatNumberId(c.count)}</span>
                </button>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </Shell>
  );
}

function yearRange(from: number, to: number): string {
  return from === to ? String(from) : `${from}-${to}`;
}

function Shell({
  title,
  subtitle,
  footer,
  children,
}: {
  title: string;
  subtitle?: string;
  footer?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <article className="prd-map-card">
      <header className="prd-map-card__header">
        <p className="prd-label">Peta riset · OpenAlex</p>
        <h3 className="prd-map-card__title">{title || "Peta riset per negara"}</h3>
        {subtitle && <p className="prd-map-card__subtitle">{subtitle}</p>}
      </header>
      {children}
      {footer}
    </article>
  );
}

function SourceFooter({ data }: { data: ResearchByCountry }) {
  return (
    <footer className="prd-map-card__footer">
      <p>
        Sumber:{" "}
        <a href="https://openalex.org" target="_blank" rel="noopener noreferrer">
          OpenAlex
        </a>
        , data diambil {formatDateId(data.fetched_at)} (
        <a href={data.source_url} target="_blank" rel="noopener noreferrer">
          lihat kueri
        </a>
        )
      </p>
      <p>
        Data negara tidak tersedia untuk semua paper; hitungan hanya mencakup paper dengan negara penulis yang diketahui.
      </p>
      <p>
        Negara diketahui: {formatPercentId(data.known_share)} dari {formatNumberId(data.total_papers)} paper.
      </p>
      <p>Paper dengan penulis dari beberapa negara dihitung untuk setiap negara.</p>
    </footer>
  );
}
