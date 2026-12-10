"use client";

/**
 * Decorative 3D dot globe for the welcome hero (cobe v2, ~15 KB, MIT).
 *
 * cobe v2 has no render loop of its own: every `update()` draws one frame, so this component owns
 * the requestAnimationFrame loop. That makes pausing easy: the loop only runs while the globe is
 * on screen and the tab is visible, auto-rotation is off under prefers-reduced-motion, and the
 * instance is destroyed on unmount (the Welcome screen unmounts as soon as a thread starts).
 *
 * Load it through next/dynamic with ssr:false (see welcome-hero.tsx) so cobe never runs on the server.
 */
import createGlobe, { type Arc, type Globe, type Marker } from "cobe";
import { useEffect, useRef, useState } from "react";

import { GlobeFallback } from "@/components/hero-globe-fallback";
import { globeColors } from "@/lib/design/tokens";

type LatLon = [number, number];

// Research hubs, decorative only (not data).
const PLACES: Record<string, LatLon> = {
  jakarta: [-6.2088, 106.8456],
  beijing: [39.9042, 116.4074],
  boston: [42.3601, -71.0589],
  london: [51.5074, -0.1278],
  saoPaulo: [-23.5505, -46.6333],
  nairobi: [-1.2921, 36.8219],
};

const MARKERS: Marker[] = [
  { location: PLACES.jakarta, size: 0.08, color: globeColors.marker },
  { location: PLACES.beijing, size: 0.05, color: globeColors.markerAlt },
  { location: PLACES.boston, size: 0.05, color: globeColors.markerAlt },
  { location: PLACES.london, size: 0.05, color: globeColors.markerCool },
  { location: PLACES.saoPaulo, size: 0.045, color: globeColors.markerCool },
  { location: PLACES.nairobi, size: 0.045, color: globeColors.markerAlt },
];

// Jakarta at the centre of a small research network.
const ARCS: Arc[] = [
  { from: PLACES.jakarta, to: PLACES.beijing },
  { from: PLACES.jakarta, to: PLACES.london },
  { from: PLACES.jakarta, to: PLACES.nairobi },
  { from: PLACES.boston, to: PLACES.london },
];

/** Longitude/latitude -> cobe's phi/theta, so the globe opens facing Indonesia. */
const START_PHI = Math.PI - ((PLACES.jakarta[1] * Math.PI) / 180 - Math.PI / 2);
const THETA = 0.18;
const AUTO_SPEED = 0.0028; // radians per frame (~1 turn / 37 s at 60 fps)
const DRAG_SPEED = 0.0065; // radians per CSS pixel

function hasWebGL(): boolean {
  try {
    const probe = document.createElement("canvas");
    return !!(probe.getContext("webgl2") || probe.getContext("webgl"));
  } catch {
    return false;
  }
}

export default function HeroGlobe() {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;
    if (!hasWebGL()) {
      // Deferred so the state change happens outside the effect body.
      const id = requestAnimationFrame(() => setFailed(true));
      return () => cancelAnimationFrame(id);
    }

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let globe: Globe | null = null;
    let size = 0;
    let raf = 0;
    let visible = true;
    let phi = START_PHI;
    let dragX: number | null = null;
    let dragVelocity = 0;
    // Reduced motion: render only until the map texture has loaded (and while dragging).
    let settleFrames = 90;

    const build = () => {
      const next = Math.round(wrap.clientWidth);
      if (!next || Math.abs(next - size) < 8) return;
      size = next;
      globe?.destroy();
      globe = createGlobe(canvas, {
        devicePixelRatio: Math.min(window.devicePixelRatio || 1, 2),
        width: size,
        height: size,
        phi,
        theta: THETA,
        dark: 1,
        diffuse: 1.5,
        mapSamples: size < 360 ? 12000 : 16000,
        mapBrightness: 10,
        mapBaseBrightness: 0.05,
        baseColor: globeColors.base,
        markerColor: globeColors.marker,
        glowColor: globeColors.glow,
        markers: MARKERS,
        arcs: ARCS,
        arcColor: globeColors.arc,
        arcWidth: 0.5,
        arcHeight: 0.16,
        markerElevation: 0.01,
      });
      settleFrames = Math.max(settleFrames, 60);
      start();
    };

    const frame = () => {
      raf = 0;
      if (!globe || !visible) return;
      const animate = !reduceMotion.matches;
      if (dragX === null) {
        if (animate) phi += AUTO_SPEED + dragVelocity;
        dragVelocity *= 0.92; // inertia after a flick
        if (Math.abs(dragVelocity) < 0.0001) dragVelocity = 0;
      }
      globe.update({ phi });
      if (animate || dragX !== null || dragVelocity !== 0 || settleFrames-- > 0) raf = requestAnimationFrame(frame);
    };

    function start() {
      if (!raf && visible) raf = requestAnimationFrame(frame);
    }

    build();
    const fadeIn = requestAnimationFrame(() => setReady(true));

    const resize = new ResizeObserver(build);
    resize.observe(wrap);

    const io = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting && document.visibilityState === "visible";
      if (visible) start();
    });
    io.observe(wrap);

    const onVisibility = () => {
      visible = document.visibilityState === "visible";
      if (visible) start();
    };
    document.addEventListener("visibilitychange", onVisibility);

    // Horizontal drag rotates; touch-action: pan-y (CSS) leaves vertical page scrolling to the browser.
    const onDown = (e: PointerEvent) => {
      dragX = e.clientX;
      dragVelocity = 0;
      canvas.setPointerCapture(e.pointerId);
      wrap.dataset.dragging = "";
      start();
    };
    const onMove = (e: PointerEvent) => {
      if (dragX === null) return;
      const delta = (e.clientX - dragX) * DRAG_SPEED;
      dragX = e.clientX;
      phi += delta;
      dragVelocity = delta * 0.35;
    };
    const onUp = (e: PointerEvent) => {
      if (dragX === null) return;
      dragX = null;
      delete wrap.dataset.dragging;
      if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
      start();
    };
    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerup", onUp);
    canvas.addEventListener("pointercancel", onUp);

    return () => {
      cancelAnimationFrame(raf);
      cancelAnimationFrame(fadeIn);
      resize.disconnect();
      io.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointercancel", onUp);
      globe?.destroy();
      globe = null;
    };
  }, []);

  return (
    <div ref={wrapRef} className="prd-globe" data-ready={ready || undefined} data-fallback={failed || undefined}>
      {failed ? (
        <GlobeFallback />
      ) : (
        <canvas
          ref={canvasRef}
          className="prd-globe__canvas"
          role="img"
          aria-label="Globe dekoratif dengan titik pusat riset dunia"
        />
      )}
    </div>
  );
}
