"use client";

import { useEffect, useState } from "react";

import { useI18n } from "@/lib/i18n/context";
import type { NewsItem } from "@/lib/monid/parse";

import { newsUrl, showDate } from "./latest-news-view";
import { useMonidData } from "./use-monid-data";

type NewsResponse = { available: boolean; news: NewsItem[] };

/**
 * Map drill-down: tap a country and Monid fetches local news about the field in that country, so OpenAlex
 * research output and real-world news sit side by side. Waits briefly so quick taps do not each spend a call.
 */
export function CountryNewsMini({ topic, iso2 }: { topic: string; iso2: string }) {
  const { t, date, country } = useI18n();
  const [armed, setArmed] = useState<string | null>(null);
  useEffect(() => {
    const id = setTimeout(() => setArmed(iso2), 600);
    return () => clearTimeout(id);
  }, [iso2]);
  const data = useMonidData<NewsResponse>(armed === iso2 ? newsUrl(topic, iso2) : null, false);
  const n = t.news;

  if (armed !== iso2 || data === undefined) {
    return (
      <div className="prd-cnews prd-cnews--loading" aria-busy="true">
        <p className="prd-cnews__kicker">{n.miniLoading(country(iso2))}</p>
        <div className="prd-news__skeleton" aria-hidden="true">
          <span />
          <span />
        </div>
      </div>
    );
  }
  if (!data || !data.available || data.news.length === 0) return null;
  return (
    <div className="prd-cnews" data-testid="country-news">
      <p className="prd-cnews__kicker">
        {n.miniTitle(country(iso2))}{" "}
        <a href="https://monid.ai" target="_blank" rel="noopener noreferrer" className="prd-cnews__badge">
          Monid
        </a>
      </p>
      <ul className="prd-cnews__list">
        {data.news.slice(0, 3).map((item) => (
          <li key={item.url}>
            <a href={item.url} target="_blank" rel="noopener noreferrer">
              {item.title}
            </a>
            <span className="prd-news__meta">
              {item.source && <span className="prd-news__source">{item.source}</span>}
              {showDate(item.date, date) && <span>{showDate(item.date, date)}</span>}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
