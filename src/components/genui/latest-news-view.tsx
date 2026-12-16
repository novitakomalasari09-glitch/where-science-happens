"use client";

import { useIsStreaming } from "@openuidev/react-lang";
import { useEffect, useState } from "react";

import { useI18n } from "@/lib/i18n/context";
import { localizeTopic } from "@/lib/i18n/topic-lang";
import type { NewsItem, VideoItem } from "@/lib/monid/client";

type NewsResponse = { available: boolean; topic: string; news: NewsItem[]; videos: VideoItem[]; sources: string[] };

const cache = new Map<string, NewsResponse>();

export type LatestNewsViewProps = { topic: string; topicLabel?: string | null };

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

/** Shows a parseable date in the UI language; leaves relative dates ("3 days ago") as the source wrote them. */
function showDate(raw: string | null, format: (iso: string) => string): string | null {
  if (!raw) return null;
  const d = new Date(raw);
  if (!Number.isNaN(d.getTime()) && /\d{4}/.test(raw)) return format(raw);
  return raw.replace(/\s*UTC.*$/, "").trim() || null;
}

/**
 * "Kabar terbaru / Latest news": recent news + popular YouTube videos about the topic, from Monid.
 * Renders nothing while loading fails or when there is nothing to show, so it never shows an error.
 */
export function LatestNewsView({ topic, topicLabel }: LatestNewsViewProps) {
  const { t, lang, date } = useI18n();
  const isStreaming = useIsStreaming();
  const key = topic.trim().toLowerCase();
  const [loaded, setLoaded] = useState<{ key: string; data: NewsResponse | null } | null>(null);

  useEffect(() => {
    if (isStreaming || !key || cache.has(key)) return;
    const controller = new AbortController();
    fetch("/api/news?topic=" + encodeURIComponent(key), { signal: controller.signal })
      .then(async (res) => (res.ok ? ((await res.json()) as NewsResponse) : null))
      .then((data) => {
        if (data) cache.set(key, data);
        setLoaded({ key, data });
      })
      .catch(() => {
        if (!controller.signal.aborted) setLoaded({ key, data: null });
      });
    return () => controller.abort();
  }, [key, isStreaming]);

  const data = cache.get(key) ?? (loaded && loaded.key === key ? loaded.data : undefined);
  const label = localizeTopic(topicLabel?.trim() || topic, lang);
  const n = t.news;

  if (data === undefined) {
    if (isStreaming) return null;
    return (
      <article className="prd-card prd-news prd-news--loading" aria-busy="true">
        <header className="prd-card__header">
          <div className="prd-card__heading">
            <p className="prd-kicker prd-kicker--pill">{n.kicker}</p>
            <h3 className="prd-card__title prd-serif">{n.title(label)}</h3>
            <p className="prd-card__subtitle">{n.loading}</p>
          </div>
        </header>
        <div className="prd-news__skeleton" aria-hidden="true">
          <span />
          <span />
          <span />
        </div>
      </article>
    );
  }
  if (!data || !data.available || (data.news.length === 0 && data.videos.length === 0)) return null;

  return (
    <article className="prd-card prd-news prd-enter" data-testid="latest-news">
      <header className="prd-card__header">
        <div className="prd-card__heading">
          <p className="prd-kicker prd-kicker--pill">{n.kicker}</p>
          <h3 className="prd-card__title prd-serif">{n.title(label)}</h3>
          <p className="prd-card__subtitle">{n.subtitle}</p>
        </div>
        <a className="prd-news__badge" href="https://monid.ai" target="_blank" rel="noopener noreferrer" title={n.poweredTitle}>
          {n.powered}
        </a>
      </header>

      {data.news.length > 0 && (
        <ol className="prd-news__list">
          {data.news.slice(0, 5).map((item, i) => {
            const when = showDate(item.date, date);
            const source = item.source || hostOf(item.url);
            return (
              <li key={item.url} className="prd-news__item prd-enter" style={{ ["--prd-enter-index" as string]: i }}>
                <a href={item.url} target="_blank" rel="noopener noreferrer" className="prd-news__link">
                  <span className="prd-news__headline">{item.title}</span>
                  <span className="prd-news__meta">
                    {source && <span className="prd-news__source">{source}</span>}
                    {when && <span className="prd-news__date">{when}</span>}
                  </span>
                </a>
              </li>
            );
          })}
        </ol>
      )}

      {data.videos.length > 0 && (
        <section className="prd-news__videos" aria-label={n.videos}>
          <h4 className="prd-news__videos-title">{n.videos}</h4>
          <ul className="prd-news__video-grid">
            {data.videos.slice(0, 3).map((v) => (
              <li key={v.url}>
                <a href={v.url} target="_blank" rel="noopener noreferrer" className="prd-news__video">
                  {v.thumbnail && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={v.thumbnail} alt="" loading="lazy" referrerPolicy="no-referrer" className="prd-news__thumb" />
                  )}
                  <span className="prd-news__video-title">{v.title}</span>
                  <span className="prd-news__meta">
                    {v.channel && <span className="prd-news__source">{v.channel}</span>}
                    {v.views && <span>{/^\d+$/.test(v.views) ? Number(v.views).toLocaleString(lang === "id" ? "id-ID" : "en-US") + " " + n.views : v.views}</span>}
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}

      <p className="prd-news__caption">
        {n.caption}
        {data.sources.length > 0 && <span className="prd-news__endpoints"> · Monid: {data.sources.join(", ")}</span>}
      </p>
    </article>
  );
}
