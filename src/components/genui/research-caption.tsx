"use client";

import type { ReactNode } from "react";

import { ChartCaption, ChartState } from "@/components/ui/chart-card";
import { useI18n } from "@/lib/i18n/context";

import type { ResearchErrorCode } from "./use-research-data";

/** "Source: OpenAlex, retrieved <date> (view query)" plus the chart's honest notes. */
export function ResearchCaption({ fetchedAt, sourceUrl, notes }: { fetchedAt: string; sourceUrl: string; notes: ReactNode[] }) {
  const { t, date } = useI18n();
  return (
    <ChartCaption
      source={
        <>
          {t.chart.source}{" "}
          <a href="https://openalex.org" target="_blank" rel="noopener noreferrer">
            OpenAlex
          </a>
          {t.chart.retrieved(date(fetchedAt))} (
          <a href={sourceUrl} target="_blank" rel="noopener noreferrer">
            {t.chart.viewQuery}
          </a>
          )
        </>
      }
      notes={notes}
    />
  );
}

/** Localized "OpenAlex data could not be loaded: …" inside a card body. */
export function ResearchError({ code }: { code: ResearchErrorCode }) {
  const { t } = useI18n();
  return (
    <ChartState tone="error">
      {t.chart.errorPrefix} {t.chart.errors[code] ?? t.chart.errors.unknown}
    </ChartState>
  );
}

export function yearRange(from: number, to: number): string {
  return from === to ? String(from) : `${from}–${to}`;
}
