"use client";

import { useIsStreaming } from "@openuidev/react-lang";
import { useEffect, useState } from "react";

import type { ResearchApiError } from "@/lib/openalex/types";

export const REF_PATTERN = /^[A-Za-z0-9_-]{4,400}$/;

export type ResearchErrorCode = ResearchApiError["error"]["code"];

export type ResearchData<T> =
  | { status: "invalid" }
  | { status: "loading" }
  | { status: "error"; code: ResearchErrorCode; message: string }
  /** refreshing: the data is from the previous ref while a new one (a filter chip change) loads. */
  | { status: "ok"; data: T; refreshing?: boolean };

type LoadState<T> =
  | { ref: string; status: "ok"; data: T }
  | { ref: string; status: "error"; code: ResearchErrorCode; message: string };

type Endpoint = "map" | "trend" | "detail" | "compare";

/**
 * Session cache of answers by endpoint + ref, so flipping a filter chip back (or re-rendering a card)
 * is instant and costs no OpenAlex call. The server and the browser HTTP cache sit behind it.
 */
const CACHE_MAX = 60;
const cache = new Map<string, unknown>();
function remember(key: string, data: unknown) {
  cache.delete(key);
  cache.set(key, data);
  if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value as string);
}

/**
 * Loads the numbers for a chart from our own API route by data_ref (`/api/research/<endpoint>?ref=`).
 * The model only ever passes the ref, never numbers. Fetches once the program has finished
 * streaming, because a streamed string prop may still be partial. While a new ref loads, the last
 * good data stays on screen with `refreshing: true`.
 */
export function useResearchData<T>(endpoint: Endpoint, dataRef: string | null | undefined): ResearchData<T> {
  const isStreaming = useIsStreaming();
  const ref = (dataRef ?? "").trim();
  const refValid = REF_PATTERN.test(ref);
  const key = `${endpoint}:${ref}`;
  const [load, setLoad] = useState<LoadState<T> | null>(null);
  const [lastOk, setLastOk] = useState<T | null>(null);
  const cached = refValid ? (cache.get(key) as T | undefined) : undefined;

  useEffect(() => {
    if (isStreaming || !refValid || cache.has(key)) return;
    const controller = new AbortController();
    fetch(`/api/research/${endpoint}?ref=${encodeURIComponent(ref)}`, { signal: controller.signal })
      .then(async (res) => {
        const body = (await res.json().catch(() => null)) as (T & { error?: undefined }) | Partial<ResearchApiError> | null;
        if (!res.ok || !body || ("error" in body && body.error)) {
          const err = body && "error" in body ? body.error : undefined;
          setLoad({ ref, status: "error", code: err?.code ?? "unknown", message: err?.message || `HTTP ${res.status}` });
          return;
        }
        remember(key, body);
        setLoad({ ref, status: "ok", data: body as T });
        setLastOk(body as T);
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setLoad({ ref, status: "error", code: "network", message: error instanceof Error ? error.message : String(error) });
      });
    return () => controller.abort();
  }, [endpoint, key, ref, refValid, isStreaming]);

  if (!refValid) return isStreaming ? { status: "loading" } : { status: "invalid" };
  if (cached !== undefined) return { status: "ok", data: cached };
  const current = load && load.ref === ref ? load : null;
  if (!current) return lastOk ? { status: "ok", data: lastOk, refreshing: true } : { status: "loading" };
  if (current.status === "error") return { status: "error", code: current.code, message: current.message };
  return { status: "ok", data: current.data };
}
