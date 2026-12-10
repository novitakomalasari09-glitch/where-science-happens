import type { StarterKind } from "@/lib/starters";

/**
 * Decorative, data-free mini previews for the welcome bento cards (inline SVG + CSS only; styles and
 * keyframes in src/styles/welcome.css). Only transform, opacity and stroke-dashoffset animate, and
 * everything is static under prefers-reduced-motion.
 */
export function StarterPreview({ kind }: { kind: StarterKind }) {
  switch (kind) {
    case "map":
      return (
        <span className="prd-pv prd-pv--map" aria-hidden="true">
          <span className="prd-starter__art" />
          {/* Hotspots over the dot-world art (positions in % of the strip). */}
          <span className="prd-pv__hotspot" style={{ left: "23%", top: "34%" }} />
          <span className="prd-pv__hotspot" style={{ left: "50%", top: "27%" }} />
          <span className="prd-pv__hotspot" style={{ left: "72%", top: "48%" }} />
          <span className="prd-pv__hotspot" style={{ left: "79%", top: "33%" }} />
        </span>
      );
    case "ranking":
      return (
        <span className="prd-pv prd-pv--ranking" aria-hidden="true">
          <svg viewBox="0 0 120 58" preserveAspectRatio="none">
            {[100, 84, 66, 50, 36].map((w, i) => (
              <g key={w} transform={`translate(0 ${i * 12 + 1})`}>
                <rect className="prd-pv__track" width="120" height="7" rx="2" />
                <rect className="prd-pv__bar" width={w * 1.2} height="7" rx="2" style={{ animationDelay: `${i * 0.14}s` }} />
              </g>
            ))}
          </svg>
        </span>
      );
    case "trend":
      return (
        <span className="prd-pv prd-pv--trend" aria-hidden="true">
          <svg viewBox="0 0 170 56" preserveAspectRatio="xMidYMid meet">
            <line className="prd-pv__base" x1="2" y1="52" x2="168" y2="52" />
            <g className="prd-pv__draw">
              <path className="prd-pv__area" d="M4 46 L22 42 L40 44 L58 33 L76 35 L94 24 L112 18 L130 20 L148 9 L166 6 L166 52 L4 52 Z" />
              <path className="prd-pv__line" d="M4 46 L22 42 L40 44 L58 33 L76 35 L94 24 L112 18 L130 20 L148 9 L166 6" pathLength={174} />
              <g className="prd-pv__dot">
                <circle r="6" className="prd-pv__dot-halo" />
                <circle r="3" />
              </g>
            </g>
          </svg>
        </span>
      );
    case "compare":
      return (
        <span className="prd-pv prd-pv--compare" aria-hidden="true">
          <svg viewBox="0 0 120 58" preserveAspectRatio="xMidYMid meet">
            <line className="prd-pv__base" x1="8" y1="48" x2="112" y2="48" />
            {[0, 1, 2].map((i) => (
              <g key={i} transform={`translate(${20 + i * 34} 0)`}>
                <rect className={`prd-pv__col prd-pv__col--${i}`} x="-9" y="6" width="18" height="42" rx="3" />
                <circle className={`prd-pv__chip prd-pv__chip--${i}`} cy="54" r="3.2" />
              </g>
            ))}
          </svg>
        </span>
      );
  }
}
