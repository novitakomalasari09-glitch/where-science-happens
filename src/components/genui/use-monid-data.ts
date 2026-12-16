"use client";

import { useIsStreaming } from "@openuidev/react-lang";
import { useEffect, useState } from "react";

const cache = new Map<string, unknown>();

/**
 * Loads a Monid-backed API route (/api/news, /api/pulse) once the OpenUI program has finished streaming.
 * undefined = loading, null = failed (cards hide themselves). Session cache per URL.
 * Pass streamingAware=false outside OpenUI programs (e.g. inside a map card's callout).
 */
export function useMonidData<T>(url: string | null, streamingAware = true): T | null | undefined {
  const streaming = useIsStreaming();
  const isStreaming = streamingAware && streaming;
  const [loaded, setLoaded] = useState<{ url: string; data: T | null } | null>(null);

  useEffect(() => {
    if (!url || isStreaming || cache.has(url)) return;
    const controller = new AbortController();
    fetch(url, { signal: controller.signal })
      .then(async (res) => (res.ok ? ((await res.json()) as T) : null))
      .then((data) => {
        if (data) cache.set(url, data);
        setLoaded({ url, data });
      })
      .catch(() => {
        if (!controller.signal.aborted) setLoaded({ url, data: null });
      });
    return () => controller.abort();
  }, [url, isStreaming]);

  if (!url) return null;
  if (cache.has(url)) return cache.get(url) as T;
  return loaded && loaded.url === url ? loaded.data : undefined;
}
