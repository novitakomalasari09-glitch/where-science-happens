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
  | { status: "ok"; data: T };

type LoadState<T> =
  | { ref: string; status: "ok"; data: T }
  | { ref: string; status: "error"; code: ResearchErrorCode; message: string };

/**
 * Loads the numbers for a chart from our own API route by data_ref (`/api/research/<endpoint>?ref=`).
 * The model only ever passes the ref, never numbers. Fetches once the program has finished
 * streaming, because a streamed string prop may still be partial.
 */
export function useResearchData<T>(endpoint: "map" | "trend" | "detail" | "compare", dataRef: string | null | undefined): ResearchData<T> {
  const isStreaming = useIsStreaming();
  const ref = (dataRef ?? "").trim();
  const refValid = REF_PATTERN.test(ref);
  const [load, setLoad] = useState<LoadState<T> | null>(null);

  useEffect(() => {
    if (isStreaming || !refValid) return;
    const controller = new AbortController();
    fetch(`/api/research/${endpoint}?ref=${encodeURIComponent(ref)}`, { signal: controller.signal })
      .then(async (res) => {
        const body = (await res.json().catch(() => null)) as (T & { error?: undefined }) | Partial<ResearchApiError> | null;
        if (!res.ok || !body || ("error" in body && body.error)) {
          const err = body && "error" in body ? body.error : undefined;
          setLoad({ ref, status: "error", code: err?.code ?? "unknown", message: err?.message || `HTTP ${res.status}` });
          return;
        }
        setLoad({ ref, status: "ok", data: body as T });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setLoad({ ref, status: "error", code: "network", message: error instanceof Error ? error.message : String(error) });
      });
    return () => controller.abort();
  }, [endpoint, ref, refValid, isStreaming]);

  if (!refValid) return isStreaming ? { status: "loading" } : { status: "invalid" };
  const current = load && load.ref === ref ? load : null;
  if (!current) return { status: "loading" };
  if (current.status === "error") return { status: "error", code: current.code, message: current.message };
  return { status: "ok", data: current.data };
}
