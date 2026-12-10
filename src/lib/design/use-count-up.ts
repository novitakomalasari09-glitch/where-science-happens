"use client";

import { useEffect, useState } from "react";

/**
 * Animates a number from 0 to `target` with requestAnimationFrame (ease-out cubic, ~700 ms).
 * The last frame always lands on `target` exactly. Under prefers-reduced-motion the first frame
 * already shows the final value.
 */
export function useCountUp(target: number, durationMs = 700): number {
  const [value, setValue] = useState(0);

  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    let startedAt: number | null = null;
    const tick = (now: number) => {
      if (reduce || !Number.isFinite(target)) {
        setValue(target);
        return;
      }
      startedAt ??= now;
      const t = Math.min((now - startedAt) / durationMs, 1);
      const eased = 1 - (1 - t) ** 3;
      setValue(t >= 1 ? target : target * eased);
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, durationMs]);

  return value;
}
